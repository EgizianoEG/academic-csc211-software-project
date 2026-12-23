# Netleft Azure Deployment & Operations Guide

**Project:** Netleft (Personal Finance and Expense Tracker, CSC211)  
**Target Cloud:** Microsoft Azure (Subscription `9cdb1d5c-087d-4c1e-8ff4-c92bc7172c2a`, "Azure for Students")  
**Verified Allowed Region:** `polandcentral` (fallback: `switzerlandnorth`, per policy `sys.regionrestriction`)  
**Date:** 23 December 2026

---

## 1. Deployment Architecture Overview

```text
Browser (HTTPS TLS 1.2+)
   │
   ▼
Azure App Service (Linux, Node.js 24 LTS, B1) ──► Azure Key Vault (RBAC + Managed Identity)
   │                                             ──► Application Insights + Log Analytics
   │ (TLS + Parameterized SQL)
   ▼
Azure Database for PostgreSQL Flexible Server (v17, Standard_B1ms, 14-day backup retention)
   │
   ▼ (Optional external SMTP over TLS)
SMTP Provider (Password-reset OTP emails, or safe dev/test fallback when unset)
```

### Verified Subscription & Policy Constraints

- **Subscription ID:** `9cdb1d5c-087d-4c1e-8ff4-c92bc7172c2a`
- **Allowed Regions (`sys.regionrestriction`):** `austriaeast`, `polandcentral`, `spaincentral`, `switzerlandnorth`, `germanywestcentral`.
- **Quota-Verified Primary Region:** `polandcentral` (supports `Microsoft.Web/sites`, `Microsoft.DBforPostgreSQL/flexibleServers` Burstable `standardBSFamily`, `Microsoft.KeyVault/vaults`).

---

## 2. Infrastructure as Code (`infra/`)

All Azure resources are defined declaratively in Bicep under `infra/`:
- `infra/main.bicep`
- `infra/main.parameters.json`

### Resource Naming & IaC Rules

- Unique token: `var resourceToken = toLower(uniqueString(subscription().id, resourceGroup().id, location))`
- Naming prefix: `aznl${resourceToken}` (compact enough for Key Vault 24-character limit: `aznlkv${take(resourceToken, 16)}`).
- **User-Assigned Managed Identity (`Microsoft.ManagedIdentity/userAssignedIdentities`):** Attached to App Service and granted `Key Vault Secrets User` (`4633458b-17de-408a-b874-0445c86b69e6`) on the Key Vault.
- **Log Analytics + Application Insights (`Microsoft.OperationalInsights/workspaces`, `Microsoft.Insights/components`):** Connected to App Service via `APPLICATIONINSIGHTS_CONNECTION_STRING`.
- **Key Vault (`Microsoft.KeyVault/vaults`):** `enableRbacAuthorization: true`, `publicNetworkAccess: 'Enabled'`. Stores `SESSION-SECRET` and `DB-ADMIN-PASSWORD` (or `DATABASE-URL`) referenced by App Service via `@Microsoft.KeyVault(...)` or secure app settings.
- **PostgreSQL Flexible Server (`Microsoft.DBforPostgreSQL/flexibleServers`):**
  - `version: '17'`
  - `sku: { name: 'Standard_B1ms', tier: 'Burstable' }`
  - `storage: { storageSizeGB: 32 }`
  - `backup: { backupRetentionDays: 14, geoRedundantBackup: 'Disabled' }` (satisfies `NFR-SAF-1`)
  - Firewall rule `AllowAllAzureServicesAndResourcesWithinAzureIps` (`0.0.0.0` to `0.0.0.0`)
  - Application database named `netleft` (never `postgres`)
  - Admin username and password supplied via Bicep `@secure()` parameters (never hardcoded in repo)
- **App Service Plan & Linux Web App (`Microsoft.Web/serverfarms`, `Microsoft.Web/sites`):**
  - `kind: 'app,linux'`, `properties.reserved: true`
  - `identity: { type: 'UserAssigned', userAssignedIdentities: { '${userAssignedIdentity.id}': {} } }`
  - `properties.keyVaultReferenceIdentity: userAssignedIdentity.id` (required so `@Microsoft.KeyVault(...)` references resolve via the User-Assigned Managed Identity)
  - `linuxFxVersion: 'NODE|24-lts'`
  - `httpsOnly: true`, `minTlsVersion: '1.2'`, `ftpsState: 'Disabled'`
  - `healthCheckPath: '/api/v1/health'` (exempt from the 100 req/min API rate limiter)
  - `siteConfig.cors` configured for the app origin
  - `Microsoft.Insights/diagnosticSettings` configured for App Service HTTP & Console logs -> Log Analytics

---

## 3. Environment Variables

| Variable | Required | Default / Example | Description |
| --- | --- | --- | --- |
| `PORT` | No | `8080` (Azure injects `PORT`) | HTTP listening port |
| `NODE_ENV` | Yes | `production` (Azure) / `development` | Runtime mode |
| `DATABASE_URL` | Yes | `postgresql://user:pass@host:5432/netleft` | PostgreSQL 17 connection string (omit `?sslmode=...`; TLS is controlled cleanly by `DB_SSL` in `pool.js` so `pg@8.23.1` `ssl` options do not conflict) |
| `DB_SSL` | No | `true` in production, `false` locally | Enables TLS connection to PostgreSQL (`src/infra/db/pool.js` strips any `sslmode` query param and passes `ssl: { rejectUnauthorized: config.dbSslRejectUnauthorized }` when `true`; standard Azure PostgreSQL Flexible Server uses DigiCert/Microsoft CA trusted by Node 24's root store so `rejectUnauthorized: true` works cleanly) |
| `SESSION_SECRET` | Yes | 64-hex secret (via Key Vault) | Server secret for session/OTP HMAC |
| `COOKIE_SECURE` | No | `true` in production, `false` locally | Marks `netleft_sid` cookie `Secure` |
| `TRUST_PROXY` | No | `1` in Azure, `0` locally | Express `trust proxy` hops for `req.ip` |
| `APP_TIMEZONE` | No | `UTC` | IANA time zone for calendar month & upcoming cutoff |
| `RATE_LIMIT_MAX` | No | `100` | Max API requests per minute per IP |
| `BCRYPT_ROUNDS` | No | `12` (`10` in test) | bcrypt cost factor |
| `SMTP_HOST` | No | *(empty)* | SMTP server host for OTP delivery |
| `SMTP_PORT` | No | `587` | SMTP server port |
| `SMTP_SECURE` | No | `false` (`true` for port 465) | Use implicit TLS |
| `SMTP_USER` | No | *(empty)* | SMTP username |
| `SMTP_PASS` | No | *(empty)* | SMTP password |
| `SMTP_FROM` | No | `Netleft <no-reply@netleft.local>` | Sender header |
| `OTP_TEST_FALLBACK` | No | `false` (`true` for non-SMTP demo/tests) | When `SMTP_HOST` is unset and `OTP_TEST_FALLBACK=true`, returns `devOtp` in `forgot-password` JSON and logs safe demo notice. Ignored when `SMTP_HOST` is set. |

### Safe SMTP & OTP Fallback Behavior

1. **Production with SMTP configured (`SMTP_HOST` non-empty):** `EmailService` sends the 6-digit OTP via `nodemailer` over TLS. OTP codes are **never** logged and **never** returned in HTTP responses.
2. **Demo / Test without SMTP (`SMTP_HOST` empty):**
   - `EmailService` never crashes on registration/reset requests.
   - If `OTP_TEST_FALLBACK=true`, `POST /api/v1/auth/forgot-password` returns `{ message, devOtp }` for existing users so academic reviewers and automated checks can verify the full OTP password-reset flow even without an external SMTP relay.
   - If `OTP_TEST_FALLBACK=false` and `SMTP_HOST` is empty, the reset endpoint still succeeds without leaking the OTP in HTTP responses, logging only a diagnostic warning.

---

## 4. Database Migrations & Startup Behavior

- Versioned SQL files live in `src/infra/db/migrations/` (e.g., `001_initial_schema.sql`).
- Migrations run via `npm run migrate` (`node scripts/migrate.js`) AND automatically on server startup before `app.listen(...)` (guarded by a PostgreSQL advisory lock `pg_advisory_lock(710211)` so multi-instance startup never races).
- Because startup runs idempotent versioned migrations cleanly, deploying a new revision to Azure App Service automatically brings the PostgreSQL schema up to date.

---

## 5. Deployment Runbook (Azure MCP & Azure CLI)

1. **Pre-flight checks:**
   - Confirm active subscription is `9cdb1d5c-087d-4c1e-8ff4-c92bc7172c2a` and region is `polandcentral`.
   - Ensure `npm test` passes locally with coverage thresholds met (`>=80%` overall, `>=90%` balance/budget).
2. **Resource Group & Bicep Provisioning:**
   - Create resource group `rg-netleft-csc211` in `polandcentral` via `azure-mcp` (`group_list` / `az group create`).
   - Deploy `infra/main.bicep` with strong generated `dbAdminPassword` and `sessionSecret` parameters (`az deployment group create`).
3. **Key Vault & App Settings Verification:**
   - Confirm Key Vault secrets and App Service settings (`DATABASE_URL`, `SESSION_SECRET`, `NODE_ENV=production`, `COOKIE_SECURE=true`, `TRUST_PROXY=1`, `DB_SSL=true`, and either `SMTP_*` or `OTP_TEST_FALLBACK=true` for demo without SMTP).
4. **Application Package Deployment:**
   - Build clean zip deployment artifact containing `package.json`, `package-lock.json`, `src/`, `scripts/`, excluding `node_modules` (with `SCM_DO_BUILD_DURING_DEPLOYMENT=true` so Oryx installs production dependencies for Linux) OR pre-installed Linux-compatible pure-JS `node_modules` (since all dependencies are pure JS, `npm ci --omit=dev` works on both Windows and Linux!).
   - Deploy via `az webapp deploy --type zip` (or `azure-mcp` deploy/appservice tool) and wait for startup/health probe `/api/v1/health`.
5. **Post-Deploy Verification Checklist:**
   - `GET https://<app>.azurewebsites.net/api/v1/health` returns `200` with `{ status: "ok", db: "connected" }`.
   - `GET https://<app>.azurewebsites.net/` serves the HTML UI (`200 text/html`) with TLS 1.2+.
   - Register a verification user, seed categories, create an account, add an expense, inspect dashboard/report/export, and test password-reset OTP flow (via SMTP or safe `OTP_TEST_FALLBACK`), then delete the verification user via `DELETE /api/v1/auth/account`.
   - Inspect Application Insights / App Service logs to verify zero unhandled exceptions and zero leaked secrets/passwords.
