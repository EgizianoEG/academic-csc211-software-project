# Netleft System Design Document

**Project:** Netleft (Personal Finance and Expense Tracker, CSC211)  
**Architecture Baseline:** `Netleft_System_Architecture.md` v1.2, `Netleft_Class_Diagrams.md` v1.0, `Netleft_All_Classes_OneSheet.md` v1.1, `Netleft_SRS.md` v1.0, `OIs_Dec_15.md`  
**Stack:** Node.js 24 LTS + Express 5 (`Native ES Modules`) + PostgreSQL 17 + HTML/Tailwind CSS/Vanilla JS/Chart.js  
**Date:** 23 December 2026

---

## 1. Architectural Translation (4 Layers, 7 Modules, 40 Classes)

Netleft is implemented as a **layered modular monolith** in plain JavaScript (`Native ES Modules`, `"type": "module"`). All seven SRS feature slices run inside one Express application and communicate with a single PostgreSQL 17 database.

### 1.1 Concrete Directory Structure

```text
.
├── package.json
├── DESIGN.md
├── CODE_STYLE.md
├── AZURE_DEPLOYMENT.md
├── infra/                                     # Azure Bicep IaC
│   ├── main.bicep
│   └── main.parameters.json
├── scripts/
│   ├── migrate.js                             # CLI migration runner
│   ├── deploy-azure.ps1                       # Idempotent Azure deployment helper
│   ├── check-architecture.js                  # Enforces 4-layer & 3-link DAG import rules
│   └── check-coverage.js                      # Enforces >=90% line/function coverage on critical finance modules
├── src/
│   ├── app.js                                 # Dependency wiring + Express app factory
│   ├── server.js                              # Entrypoint: config, migration check, HTTP listen
│   ├── config/
│   │   └── env.js                             # Validated runtime configuration
│   ├── domain/                                # Layer 3: Zero external imports
│   │   ├── index.js                           # Barrel re-export for domain entities, enums, and errors
│   │   ├── errors.js
│   │   ├── enums.js
│   │   ├── Money.js
│   │   ├── User.js
│   │   ├── Session.js
│   │   ├── ResetOtp.js
│   │   ├── LoginAttempt.js
│   │   ├── Account.js
│   │   ├── Record.js
│   │   ├── Category.js
│   │   └── Budget.js
│   ├── infra/                                 # Layer 4: Data & Infrastructure
│   │   ├── db/
│   │   │   ├── pool.js
│   │   │   ├── TransactionManager.js
│   │   │   ├── migrator.js
│   │   │   └── migrations/
│   │   │       └── 001_initial_schema.sql
│   │   ├── repositories/
│   │   │   ├── UserRepository.js
│   │   │   ├── SessionStore.js
│   │   │   ├── ResetOtpRepository.js
│   │   │   ├── LoginAttemptRepository.js
│   │   │   ├── AccountRepository.js
│   │   │   ├── RecordRepository.js
│   │   │   ├── CategoryRepository.js
│   │   │   └── BudgetRepository.js
│   │   └── services/
│   │       ├── PasswordHasher.js
│   │       ├── EmailService.js
│   │       ├── CsvExporter.js
│   │       └── PdfExporter.js
│   ├── application/                           # Layer 2: Feature Application Services
│   │   ├── AuthService.js
│   │   ├── AccountService.js
│   │   ├── RecordService.js
│   │   ├── CategoryService.js
│   │   ├── BudgetService.js
│   │   ├── ReportService.js
│   │   └── ExportService.js
│   ├── presentation/                          # Layer 1 (Server): Middleware, Controllers, Routes
│   │   ├── middleware/
│   │   │   ├── rateLimiter.js
│   │   │   ├── sessionAuth.js
│   │   │   ├── csrfProtection.js
│   │   │   ├── requestValidator.js
│   │   │   └── errorHandler.js
│   │   ├── controllers/
│   │   │   ├── AuthController.js
│   │   │   ├── AccountController.js
│   │   │   ├── RecordController.js
│   │   │   ├── CategoryController.js
│   │   │   ├── BudgetController.js
│   │   │   ├── ReportController.js
│   │   │   └── ExportController.js
│   │   └── routes/
│   │       ├── index.js
│   │       ├── authRoutes.js
│   │       ├── accountRoutes.js
│   │       ├── recordRoutes.js
│   │       ├── categoryRoutes.js
│   │       ├── budgetRoutes.js
│   │       ├── reportRoutes.js
│   │       └── exportRoutes.js
│   └── public/                                # Layer 1 (Client): Browser UI
│       ├── index.html
│       ├── css/
│       │   ├── styles.css                     # Authoritative Netleft theme, layout, and component styles
│       │   ├── tailwind.css                   # Compiled Tailwind CSS v4 utilities (npm run build:css)
│       │   └── tailwind.input.css             # Tailwind CSS v4 source entry (utilities only, no preflight)
│       └── js/
│           ├── api.js
│           ├── app.js
│           ├── charts.js
│           ├── money.js
│           ├── state.js
│           └── views/
│               ├── accountsView.js
│               ├── authView.js
│               ├── budgetsView.js
│               ├── categoriesView.js
│               ├── dashboardView.js
│               ├── recordsView.js
│               ├── reportsView.js
│               └── settingsView.js
└── test/
    ├── unit/
    │   ├── domain/
    │   ├── application/
    │   └── infra/
    └── integration/
```

### 1.2 Layer Dependency Matrix & Acyclic Service Links

| Source Layer | Allowed Targets | Forbidden Targets |
| --- | --- | --- |
| `Presentation` (`src/presentation/`) | `Application` (own module service), `Domain` (`errors`, `enums`, `Money`), `Middleware` | `Repositories`, `TransactionManager`, `pg`, `bcryptjs`, `nodemailer`, `pdfkit` |
| `Application` (`src/application/`) | `Domain`, `Infra` (`repositories`, `TransactionManager`, tech services), **only the 3 DAG service links** | `Presentation` (`express`, `req`, `res`, controllers) |
| `Domain` (`src/domain/`) | Only other `Domain` modules | **Everything else** (zero `express`, `pg`, `bcryptjs`, `nodemailer`, `pdfkit`, `dotenv`, `infra`, `application`, `presentation`) |
| `Data & Infra` (`src/infra/`) | `Domain` (entities, value objects, errors), external drivers (`pg`, `bcryptjs`, `nodemailer`, `pdfkit`, `node:crypto`) | `Application`, `Presentation` |

**Exact 3 Acyclic Cross-Module Service Links:**
1. `AuthService` -> `CategoryService.seedDefaults(userId, tx)` (during atomic user registration).
2. `RecordService` -> `BudgetService.checkStatusChange(userId, categoryId, previousSpentOrStatus, tx)` (during atomic expense create/update).
3. `ExportService` -> `ReportService.getMonthlyReport(...)` / `ReportService.getYearlyReport(...)` (to guarantee PDF report totals match the Reports screen).

### 1.3 Class-to-File Mapping (All 40 UML Classes)

- **Domain (13):** `User` (`src/domain/User.js`), `Session` (`src/domain/Session.js`), `ResetOtp` (`src/domain/ResetOtp.js`), `LoginAttempt` (`src/domain/LoginAttempt.js`), `Account` (`src/domain/Account.js`), `Record` (`src/domain/Record.js`), `Category` (`src/domain/Category.js`), `Budget` (`src/domain/Budget.js`), `Money` (`src/domain/Money.js`), `AccountType` / `RecordType` / `CategoryType` / `BudgetStatus` (`src/domain/enums.js`).
- **Presentation (7 Controllers + 5 Middleware):** `AuthController`, `AccountController`, `RecordController`, `CategoryController`, `BudgetController`, `ReportController`, `ExportController` in `src/presentation/controllers/`; `rateLimiter`, `sessionAuth`, `csrfProtection`, `requestValidator`, `errorHandler` in `src/presentation/middleware/`.
- **Application (7 Services):** `AuthService`, `AccountService`, `RecordService`, `CategoryService`, `BudgetService`, `ReportService`, `ExportService` in `src/application/`.
- **Data & Infrastructure (13):** `TransactionManager` (`src/infra/db/TransactionManager.js`), `UserRepository`, `ResetOtpRepository`, `LoginAttemptRepository`, `AccountRepository`, `RecordRepository`, `CategoryRepository`, `BudgetRepository`, `SessionStore` (`src/infra/repositories/`), `PasswordHasher`, `EmailService`, `CsvExporter`, `PdfExporter` (`src/infra/services/`).

---

## 2. Verified Package Selection (Resolving `OIs_Dec_15.md` & Appendix C)

| Concern | Chosen Package (Verified on npm) | Engine Requirement | Rationale |
| --- | --- | --- | --- |
| Web Framework | `express@^5.3.0` | `>= 18` | Native async error forwarding; lightweight routing and middleware. |
| PostgreSQL Driver | `pg@^8.23.1` | `>= 16.0.0` | Parameterized queries, connection pooling, returns `BIGINT` as string safely. |
| Password Hashing | `bcryptjs@^3.0.3` | Pure JS | Zero native C++ build toolchain needed on Windows or Azure Linux; meets `REQ-AUTH-3`. |
| Email (OTP) | `nodemailer@^11.1.0` | `>= 20.0.0` | Standard SMTP TLS transport for password-reset OTPs (`REQ-AUTH-4`, `I-3`). |
| PDF Generation | `pdfkit@^0.21.0` | Pure JS | Pure JS PDF generation (resolves `I-6`/`OI-06`); no headless Chromium dependency on Azure B1. |
| Security Headers | `helmet@^9.0.0` | `>= 22.0.0` | Standard HTTP security headers with explicit CSP (`scriptSrc: ["'self'"]`, `styleSrc: ["'self'", "'unsafe-inline'"]` in `src/app.js`) matching locally compiled `/css/tailwind.css` and `/vendor/chart.umd.js`. |
| CSS Build (Dev) | `@tailwindcss/cli@^4.3.5` + `tailwindcss@^4.3.5` | `>= 20` | Compiles `src/public/css/tailwind.input.css` to `src/public/css/tailwind.css` via `npm run build:css` (zero external CDN scripts). |
| Charting | `chart.js@^4.6.3` | Pure JS / UMD | Installed locally and served at `/vendor/chart.umd.js` under `script-src 'self'` (zero external CDN runtime failure). |
| Cookies | `cookie-parser@^1.4.7` | `>= 0.8.0` | Parses `HttpOnly` session cookie. |
| Rate Limiting | `express-rate-limit@^8.7.6` | `>= 16` | Enforces 100 req/min API limit (`429`). |
| Env Config | `dotenv@^18.0.10` | `>= 12` | Loads `.env` in local development. |
| Testing & Coverage | `node --test "test/**/*.test.js"` + `c8@^12.0.0` + `scripts/check-coverage.js` | `v24.1.0` | Built-in Node test runner with V8 coverage thresholds (`>=80%` overall lines/functions, `>=75%` branches, `>=90%` balance/budget modules). |

---

## 3. PostgreSQL Schema & Versioned Migrations (`001_initial_schema.sql`)

All monetary values are stored as PostgreSQL `BIGINT` in minor units (1/100th of currency unit, e.g. piastres/cents). All IDs are UUIDs generated via `crypto.randomUUID()` (or `gen_random_uuid()`).

### 3.1 Tables, Constraints, and Indexes

1. **`schema_migrations`**: `version TEXT PRIMARY KEY`, `applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW()`.
2. **`users`**:
   - `user_id UUID PRIMARY KEY`
   - `email TEXT NOT NULL UNIQUE` (stored normalized lowercase/trimmed)
   - `password_hash TEXT NOT NULL`
   - `currency VARCHAR(3) NOT NULL`
   - `terms_accepted_at TIMESTAMPTZ NOT NULL DEFAULT NOW()`
   - `created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()`
3. **`sessions`**:
   - `session_id TEXT PRIMARY KEY` (64-hex random token)
   - `user_id UUID NOT NULL REFERENCES users(user_id) ON DELETE CASCADE`
   - `csrf_token TEXT NOT NULL`
   - `last_accessed_at TIMESTAMPTZ NOT NULL`
   - `expires_at TIMESTAMPTZ NOT NULL`
   - `created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()`
   - Index: `idx_sessions_user_id (user_id)`, `idx_sessions_expires_at (expires_at)`
4. **`reset_otps`**:
   - `otp_id UUID PRIMARY KEY`
   - `user_id UUID NOT NULL REFERENCES users(user_id) ON DELETE CASCADE`
   - `code_hash TEXT NOT NULL`
   - `issued_at TIMESTAMPTZ NOT NULL`
   - `expires_at TIMESTAMPTZ NOT NULL`
   - `is_used BOOLEAN NOT NULL DEFAULT FALSE`
   - `wrong_attempts INTEGER NOT NULL DEFAULT 0 CHECK (wrong_attempts >= 0)`
   - Index: `idx_reset_otps_user_active (user_id, is_used, expires_at)`
5. **`login_attempts`**:
   - `ip_address TEXT PRIMARY KEY`
   - `failed_count INTEGER NOT NULL DEFAULT 0 CHECK (failed_count >= 0)`
   - `blocked_until TIMESTAMPTZ NULL`
   - `updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()`
6. **`accounts`**:
   - `account_id UUID PRIMARY KEY`
   - `user_id UUID NOT NULL REFERENCES users(user_id) ON DELETE CASCADE`
   - `name VARCHAR(50) NOT NULL`
   - `type VARCHAR(16) NOT NULL CHECK (type IN ('CASH', 'BANK', 'CARD', 'SAVINGS'))`
   - `opening_balance BIGINT NOT NULL DEFAULT 0`
   - `is_archived BOOLEAN NOT NULL DEFAULT FALSE`
   - `created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()`
   - Unique constraint: `UNIQUE (user_id, LOWER(name))` (case-insensitive per-user uniqueness)
   - Index: `idx_accounts_user_id (user_id)`
7. **`categories`**:
   - `category_id UUID PRIMARY KEY`
   - `user_id UUID NOT NULL REFERENCES users(user_id) ON DELETE CASCADE`
   - `name VARCHAR(50) NOT NULL`
   - `type VARCHAR(16) NOT NULL CHECK (type IN ('INCOME', 'EXPENSE'))`
   - `is_predefined BOOLEAN NOT NULL DEFAULT FALSE`
   - `created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()`
   - Unique constraint: `UNIQUE (user_id, type, LOWER(name))`
   - Index: `idx_categories_user_id (user_id)`
8. **`records`**:
   - `record_id UUID PRIMARY KEY`
   - `user_id UUID NOT NULL REFERENCES users(user_id) ON DELETE CASCADE`
   - `account_id UUID NOT NULL REFERENCES accounts(account_id) ON DELETE CASCADE`
   - `destination_account_id UUID NULL REFERENCES accounts(account_id) ON DELETE RESTRICT`
   - `category_id UUID NULL REFERENCES categories(category_id) ON DELETE RESTRICT`
   - `type VARCHAR(16) NOT NULL CHECK (type IN ('INCOME', 'EXPENSE', 'TRANSFER'))`
   - `record_date DATE NOT NULL`
   - `amount BIGINT NOT NULL CHECK (amount > 0)`
   - `note VARCHAR(255) NOT NULL DEFAULT ''`
   - `created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()`
   - `updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()`
   - Check constraint `chk_record_type_links`:
     - `(type = 'TRANSFER' AND destination_account_id IS NOT NULL AND destination_account_id <> account_id AND category_id IS NULL)`
     - `OR (type IN ('INCOME', 'EXPENSE') AND destination_account_id IS NULL AND category_id IS NOT NULL)`
   - Indexes: `idx_records_user_date (user_id, record_date DESC, created_at DESC)`, `idx_records_account (user_id, account_id)`, `idx_records_dest_account (user_id, destination_account_id)`, `idx_records_category (user_id, category_id)`
9. **`budgets`**:
   - `budget_id UUID PRIMARY KEY`
   - `user_id UUID NOT NULL REFERENCES users(user_id) ON DELETE CASCADE`
   - `category_id UUID NOT NULL UNIQUE REFERENCES categories(category_id) ON DELETE RESTRICT`
   - `monthly_amount BIGINT NOT NULL CHECK (monthly_amount > 0)`
   - `created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()`
   - `updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()`
   - Index: `idx_budgets_user_id (user_id)`

---

## 4. Resolution of Section 8 Open Issues & Business Rules

| Issue | Resolution in Release 1.0 |
| --- | --- |
| **Stack & Hosting (`I-5`, `OI-01` to `03`)** | Plain JavaScript (`Native ES Modules`) on Node.js 24 LTS + Express 5 + PostgreSQL 17. Deploys cleanly to Azure App Service Linux + Azure Database for PostgreSQL or Ubuntu LTS. |
| **Transfer Category (`Appendix B.4`, `REQ-REC-1/2`)** | `records.category_id` is nullable (`NULL` for `TRANSFER`, required with matching `CategoryType` for `INCOME` and `EXPENSE`). |
| **Deleting Account with Transfers (`REQ-ACC-4`, `BR-2`)** | `AccountService.delete()` checks if any record has `account_id = id OR destination_account_id = id` with `type = 'TRANSFER'`. If yes, throws `ConflictError` (`409`) advising archiving instead. Otherwise, requires `confirm: true` and deletes account + non-transfer records in one transaction. |
| **Deleting Category with Budget (`REQ-CAT-3`, `REQ-BGT-1`)** | `CategoryService.deleteAndReassign()` checks if a `Budget` exists on `categoryId`. If yes, throws `ConflictError` (`409`) advising the user to delete the budget first. Protected predefined `'Other'` cannot be deleted (`409`). Categories with records require `targetCategoryId` of the same type owned by the user; records are reassigned atomically before deleting the category. |
| **Upcoming Records & App Time Zone (`REQ-REC-8`, `REQ-BGT-2`, `I-12`)** | `APP_TIMEZONE` (default `'UTC'`) determines `today` (`YYYY-MM-DD`) and current calendar month (`YYYY-MM`). Records with `recordDate > today` are flagged `isUpcoming: true` and excluded from `Account.calculateBalance()`, `Budget.calculateSpent()`, and `ReportService` totals until `recordDate <= today`. |
| **Archived Accounts (`REQ-ACC-4`, `REQ-RPT-1`)** | Archived accounts remain in net worth and report totals (so historical spending is accurate) and are separated visually on Accounts and hidden from new-record account dropdowns. |
| **OTP Retry & Session Invalidation (`REQ-AUTH-4`, `I-11`)** | 6-digit OTP expires in 20 minutes; max `5` wrong attempts per OTP (`newPassword` strength checked before incrementing `wrongAttempts`); requesting a new OTP marks prior unused OTPs for that user as `is_used = true`; completing password reset marks the OTP used and deletes all active sessions for that user. Failed `LoginAttempt` and wrong `ResetOtp` counters commit outside rolled-back transactions. `UserRepository.delete()` deletes child tables in FK-safe order (`budgets`, `records`, `categories`, `accounts`, `sessions`, `reset_otps`, then `users`). |
| **8-Account Limit & 64-bit Overflow (`REQ-ACC-5`, `REQ-REC-5`)** | `AccountService.create()` locks the user row (`SELECT user_id FROM users WHERE user_id = $1 FOR UPDATE`) inside a transaction before counting accounts so concurrent requests cannot create a 9th account. `RecordService` locks affected accounts (`FOR UPDATE`) and runs `Account.calculateBalance()` before committing to reject any edit/create pushing an account balance outside signed 64-bit bounds. |
| **SMTP & Dev/Test OTP Fallback (`R5`, `I-3`)** | Configured via `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, `SMTP_FROM`, `SMTP_SECURE`. When `SMTP_HOST` is set, OTPs are emailed via `nodemailer` and never logged or returned in HTTP responses. When `SMTP_HOST` is empty, `EmailService` uses a safe fallback transport: in `NODE_ENV=test` it stores the OTP in an in-memory test outbox; when `OTP_TEST_FALLBACK=true` (non-SMTP demo/test mode), `POST /api/v1/auth/forgot-password` returns `devOtp` in JSON and logs a safe demo notice so automated tests and demo evaluation work without an external mail relay. |

---

## 5. REST API Contract (`/api/v1`)

### 5.1 Cross-Cutting Conventions

- **Base path:** `/api/v1` (plus `GET /api/v1/health` returning `200 { status: "ok", db: "connected", appDate: "YYYY-MM-DD" }`, exempted from rate limiting).
- **Monetary JSON format:** **Minor-unit integer decimal strings** (`BigInt.prototype.toString(10)`, e.g., `"12550"` for `$125.50`, `"-1000"` for `-$10.00`, `"0"` for `$0.00`). Human-readable major-unit conversion (`"125.50"`) happens at the browser UI input/display boundary (using pure integer string math, never float math), `CsvExporter`, and `PdfExporter`. Chart.js converts minor-unit strings to major-unit values (`Number(minorUnits) / 100`) strictly inside the chart rendering adapter (`src/public/js/money.js` `minorToChartNumber` called by `src/public/js/charts.js`).
- **Session cookie:** `netleft_sid` (`HttpOnly`, `SameSite=Lax`, `Secure` when `COOKIE_SECURE=true`, 30-min sliding inactivity expiry).
- **CSRF header:** Authenticated state-changing endpoints (`POST`, `PUT`, `PATCH`, `DELETE`) require `X-CSRF-Token` matching `session.csrfToken` (`403 CSRF_INVALID` if missing/wrong).
- **Rate limit:** 100 requests/min per IP across `/api/v1/*` except `GET /api/v1/health` (`429 RATE_LIMIT_EXCEEDED`).

### 5.2 Endpoints

#### Authentication (`/api/v1/auth`)

- `POST /register` — Body: `{ email, password, currency, acceptTerms: true }`. Creates user, seeds 10 expense + 3 income default categories, creates session + sets cookie. Returns `201 { user, csrfToken }`.
- `POST /login` — Body: `{ email, password }`. Enforces IP block (5 failures -> 15 min block). Resets IP counter on success, creates session + sets cookie. Returns `200 { user, csrfToken }`.
- `POST /logout` (auth + CSRF) — Deletes session, clears cookie. Returns `200 { message }`.
- `GET /me` (auth) — Returns `200 { user, csrfToken, appDate }`.
- `POST /forgot-password` — Body: `{ email }`. Generates 6-digit OTP (20-min TTL), invalidates prior unused OTPs, emails via SMTP or safe fallback. Always returns `200 { message }` (plus `devOtp` ONLY when `!SMTP_HOST && OTP_TEST_FALLBACK=true` and user exists).
- `POST /reset-password` — Body: `{ email, otp, newPassword }`. Validates OTP (single-use, unexpired, `< 5` wrong attempts) and password rules, updates hash, invalidates all user sessions. Returns `200 { message }`.
- `DELETE /account` (auth + CSRF) — Body: `{ password }`. Verifies password, permanently deletes user & cascading data, clears cookie. Returns `200 { message }`.

#### Accounts (`/api/v1/accounts`, auth required)

- `GET /` — Lists all user accounts with derived `currentBalance` (excluding upcoming records) and `totalNetWorth`. Query `?includeArchived=true|false` (default `true`).
- `POST /` (CSRF) — Body: `{ name, type, openingBalance }` (`openingBalance` is a signed minor-unit string, e.g., `"0"`, `"10000"`, `"-5000"`). Enforces max 8 accounts (`409` on 9th) and unique name (`409`). Returns `201 { account }` with `{ accountId, name, type, openingBalance, currentBalance, archived }`.
- `PATCH /:accountId` (CSRF) — Body: `{ name?, type? }`. Validates uniqueness and 64-bit bounds. Returns `200 { account }`.
- `PATCH /:accountId/archive` (CSRF) — Body: `{ archived: boolean }`. Archives or unarchives account. Returns `200 { account }`.
- `DELETE /:accountId` (CSRF) — Body: `{ confirm: true }`. Blocks (`409`) if linked transfers exist; otherwise deletes account + records atomically. Returns `200 { message }`.

#### Categories (`/api/v1/categories`, auth required)

- `GET /` — Lists user categories ordered by type (`EXPENSE`, `INCOME`), predefined status, and name.
- `POST /` (CSRF) — Body: `{ name, type }`. Enforces unique `(userId, type, name)` (`409`). Returns `201 { category }`.
- `PATCH /:categoryId` (CSRF) — Body: `{ name }`. Blocks renaming protected predefined `'Other'` (`409`). Returns `200 { category }`.
- `DELETE /:categoryId` (CSRF) — Body: `{ confirm: true, targetCategoryId? }`. Blocks protected `'Other'` (`409`) and categories with an attached budget (`409`). If records exist, requires `targetCategoryId` of same `type` and reassigns atomically. Returns `200 { message, reassignedCount }`.

#### Records (`/api/v1/records`, auth required)

- `GET /` — Query: `startDate`, `endDate`, `accountId`, `categoryId`, `type`, `search`, `sortBy` (`date`|`amount`), `sortDir` (`asc`|`desc`), `page` (default `1`), `pageSize` (default `20`, max `100`). Returns `200 { items, totalCount, page, pageSize, totalPages }`.
- `POST /` (CSRF) — Body: `{ type, date, amount, accountId, destinationAccountId?, categoryId?, note? }` (`amount` is a positive minor-unit string, e.g., `"2550"`). Validates fields, verifies ownership, rejects archived `accountId`/`destinationAccountId` (`409`), locks affected accounts, enforces 64-bit balance invariant, saves record, checks budget alert if `EXPENSE` in current month & not upcoming. Returns `201 { record, budgetAlert }` where `budgetAlert` is `null` or `{ budgetId, categoryId, categoryName, status, monthlyAmount, spent, remaining, percentUsed }`.
- `PUT /:recordId` (CSRF) — Body: same fields as `POST`. Updates record atomically, rejects archived accounts (`409`), verifies 64-bit bounds for both old and new affected accounts, checks budget status transition. Returns `200 { record, budgetAlert }`.
- `DELETE /:recordId` (CSRF) — Body: `{ confirm: true }`. Deletes record atomically and recalculates affected balances. Returns `200 { message }`.

#### Budgets (`/api/v1/budgets`, auth required)

- `GET /` — Lists all budgets for current month (`YYYY-MM` in `APP_TIMEZONE`) with `monthlyAmount`, `spent`, `remaining` (all minor-unit strings), `percentUsed` (1-decimal number), `status` (`OK`, `WARNING`, `OVERSPENT`), and `alertCount`.
- `PUT /` (CSRF) — Body: `{ categoryId, monthlyAmount }` (`monthlyAmount` positive minor-unit string). Creates or updates the single monthly budget for an `EXPENSE` category (`> 0` and signed 64-bit valid). Returns `200 { budget }`.
- `DELETE /:budgetId` (CSRF) — Body: `{ confirm: true }`. Deletes budget. Returns `200 { message }`.

#### Reports (`/api/v1/reports`, auth required)

- `GET /dashboard` — Current month summary (monetary fields as minor-unit strings): `{ month, appDate, totalIncome, totalExpenses, netAmount, totalNetWorth, accounts, topExpenseCategories (top 5: [{ categoryId, categoryName, totalAmount }]), budgetAlerts }`.
- `GET /monthly` — Query: `year`, `month`, `accountIds` (optional comma-separated or repeated query param). Returns `{ year, month, hasData, totalIncome, totalExpenses, netAmount, expensesByCategory: [{ categoryId, categoryName, totalAmount, percentOfTotal }], dailySeries: [{ date, income, expenses }] }`.
- `GET /yearly` — Query: `year`, `accountIds` (optional). Returns `{ year, hasData, totalIncome, totalExpenses, netAmount, expensesByCategory: [{ categoryId, categoryName, totalAmount, percentOfTotal }], monthlySeries: [{ month, income, expenses }] }`.

#### Export (`/api/v1/export`, auth required)

- `GET /csv` — Same filter query params as `GET /records` (no pagination cap, streams/builds up to 10,000+ records cleanly). Returns `200` `text/csv; charset=utf-8` with `Content-Disposition: attachment; filename="netleft-records.csv"` and columns `date,type,account,category,amount,note`.
- `GET /pdf` — Query: `period=monthly|yearly`, `year`, `month?`, `accountIds?`. Uses `ReportService` + `PdfExporter` (`pdfkit`). Returns `200` `application/pdf` with `Content-Disposition: attachment; filename="netleft-report.pdf"`.

---

## 6. UI Design Direction (`/antislop-ui` Compliant)

> **Design Read:** Reading this as: personal finance ledger and spending workspace for everyday individuals, in a crisp editorial-ledger visual language, dial **ENERGY 2 / RHYTHM 2 / MOTION 1**.

### 6.1 Visual Identity & Purpose Decisions (`R-01`, `R-20`, `R-29`, `R-31`)

- **Local Styling & CSP Delivery:** Browser views combine locally compiled Tailwind CSS v4 utilities (`src/public/css/tailwind.css` built from `src/public/css/tailwind.input.css` via `npm run build:css` using `@tailwindcss/cli@^4.3.5` and `tailwindcss@^4.3.5`, without preflight) and the authoritative custom theme/layout stylesheet (`src/public/css/styles.css`), plus local `/vendor/chart.umd.js`, conforming to `helmet` CSP `scriptSrc: ["'self'"]` and `styleSrc: ["'self'", "'unsafe-inline'"]` in `src/app.js` with zero external CDN requests.

- **Palette (2 core colors + 1 accent + neutrals, all WCAG AA verified):**
  - *Light Theme:* Surface `#F8FAFC`, Card `#FFFFFF`, Border `#CBD5E1`, Primary Text `#0F172A` (17.4:1), Secondary Text `#475569` (7.1:1), Primary Core (Deep Pine) `#0F5132` with white text (9.3:1), Secondary Core (Slate Ink) `#1E293B`, Deliberate Accent (Warm Amber, used only for warning/focus highlights and key CTA badges) `#B45309` (5.0:1 on white) / `#FEF3C7` surface with `#78350F` text (8.8:1). Semantic Danger `#991B1B` on `#FEE2E2` (7.2:1).
  - *Dark Theme:* Surface `#0B1120`, Card `#111827`, Border `#334155`, Primary Text `#F8FAFC` (17.9:1), Secondary Text `#CBD5E1` (11.5:1), Primary Core `#10B981` with `#052E16` text (7.8:1) or `#065F46` fill with `#ECFDF5` text (7.6:1), Warning `#FBBF24` on `#451A03` (10.2:1), Danger `#FCA5A5` on `#450A0A` (8.5:1).
  - **Rationale (`R-31`):** Deep Pine + Slate + Warm Amber evokes physical ledger ink and financial clarity without generic blue-purple AI gradients (`R-01`) or rainbow palettes (`R-29`).
- **Typography (`R-06`):** Clean system sans stack (`'Plus Jakarta Sans', 'Segoe UI', system-ui, sans-serif`) for readability with `font-variant-numeric: tabular-nums` on monetary columns so digits align vertically. No decorative monospace headers.
- **Layout & Shell (`R-03`, `R-05`, `antislop-ui` App & Dashboard):**
  - Responsive navigation shell: collapsible left rail on desktop (`>= 1024px`) with clear active state (weight + solid indicator bar, never color alone) and mobile top bar + slide-over navigation drawer (`Escape` closes, returns focus to trigger) with `>= 44px` tap targets.
  - Every screen centers on its primary user decision rather than copy-paste 4-card templates:
    - *Landing:* Product summary, live capabilities grounded strictly in release 1.0 features (no fake stats, no fake testimonials, no em dashes), and direct Sign In / Create Account actions.
    - *Auth (Register / Login / OTP Reset):* Single focused form with inline field validation, password rules helper, and clear Terms/Privacy modal acceptance.
    - *Dashboard:* Hero net-worth & current-month cashflow ledger strip, quick "+ Add Record" action (5 inputs max for expense/income), active budget warning banner if any category is Warning/Overspent, top 5 expense categories list, and account balances list.
    - *Records:* Multi-criteria AND filter bar (date range, account, category, type, note search), sort toggle (`date` / `amount`), 20-per-page pagination, "Upcoming" badge on future records, quick Edit/Delete with confirmation modal, and "Export CSV" trigger using current filters.
    - *Accounts:* Up to 8-account capacity indicator (`X / 8 accounts`), active account rows with derived balance, rename/type edit, archive toggle, and confirmation modal on delete.
    - *Categories:* Expense and Income category groups, custom category create/rename, protected `Other` badge, and reassignment selector modal when deleting a category that has records.
    - *Budgets:* Monthly spending progress bars with exact `OK` / `WARNING` / `OVERSPENT` status labels (text + icon + color, never color alone), spent/remaining amounts, and monthly limit editor.
    - *Reports:* Period selector (`Monthly` / `Yearly`), year/month pickers, multi-account filter checkboxes, Chart.js doughnut/pie (expenses by category) and bar chart (income vs expense per day/month) with clear question titles, explicit empty-state messaging when `hasData === false` (`REQ-RPT-5`), and "Export PDF" button.
    - *Settings:* Working Light/Dark theme toggle (`R-21`, `R-34`), Online User Guide & FAQ tabs (`SRS 2.6`), Privacy Notice & Terms of Use (`SRS 6`), and password-confirmed Account Deletion (`REQ-AUTH-7`).
- **Strict Copy & Accessibility Guardrails (`R-02`, `R-25`, `R-27`, `R-32`, `R-39`):**
  - Zero em dashes (`—`) anywhere in HTML, JS UI strings, or copy.
  - Zero emoji as UI decoration.
  - Every data view implements distinct **Loading**, **Empty** (explaining why + next action), and **Error** (actionable plain-language message) states.
  - Full keyboard operability (`Tab`, `Enter`/`Space`, `Escape` on modals/drawers) with visible `:focus-visible` outlines (`>= 3:1` contrast).
