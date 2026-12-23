# Netleft Code Style & Engineering Standards

**Project:** Netleft (Personal Finance and Expense Tracker, CSC211)  
**Runtime:** Node.js 24 LTS (`v24.1.0+`)  
**Language:** Plain JavaScript (`ES Modules`)  
**Date:** 23 December 2026

---

## 1. Runtime, Module System, and Packages

- **Module system:** Native ES Modules (`"type": "module"` in `package.json`). Every backend `.js` file uses `import` / `export` syntax (strict mode is automatic in ESM; **zero `require()` and zero `module.exports`**).
- **Explicit extensions & directory paths:** Always include explicit `.js` extensions on relative imports (e.g., `import { Money } from '../domain/Money.js';`). Use Node 24's `import.meta.dirname` (or `fileURLToPath(import.meta.url)`) for filesystem paths—never `__dirname` or `__filename`.
- **Export convention:** Prefer named exports (`export class Account`, `export function createApp`) consistently across backend modules so cross-milestone imports stay explicit and uniform. For third-party CommonJS packages without named ESM exports (such as `pg`), use default import destructuring (`import pg from 'pg'; const { Pool } = pg;`).
- **Rationale:** Native ESM unifies backend and browser module syntax across Node.js 24 LTS (`v24.1.0`), works cleanly with `node:test`, `c8`, and all verified dependencies (`express@5.3.0`, `pg@8.23.1`, `bcryptjs@3.0.3`, `nodemailer@11.1.0`, `pdfkit@0.21.0`, `helmet@9.0.0`, `cookie-parser@1.4.7`, `dotenv@18.0.10`, `express-rate-limit@8.7.6`), and aligns modern JS standards across the stack.
- **Browser JavaScript:** Frontend files under `src/public/js/` use native browser ES modules (`<script type="module" src="/js/app.js">`) with zero build-step bundler required.
- **Express 5 conventions:**
  - Async controller handlers may return promises directly; Express 5 automatically forwards rejections to `errorHandler`.
  - Never use bare `*` wildcard route strings (Express 5 requires named wildcards such as `/{*splat}`).
  - Do not mutate `req.query` directly (it is a read-only getter in Express 5); read normalized query values into local variables or DTOs.

---

## 2. Naming & File Layout Conventions

| Artifact | Convention | Example |
| --- | --- | --- |
| Classes (Domain, Services, Controllers, Repositories, Exporters) | `PascalCase` file and class name matching the UML diagram | `src/domain/Account.js` (`class Account`), `src/application/RecordService.js` |
| Enumerations & constants | `PascalCase` object name with `Object.freeze(...)`, `UPPER_SNAKE_CASE` keys/values | `AccountType.CASH`, `BudgetStatus.OVERSPENT` |
| Middleware, routes, config, helpers | `camelCase` filenames | `src/presentation/middleware/sessionAuth.js`, `src/config/env.js` |
| Database migration SQL files | `NNN_snake_case.sql` zero-padded sequence | `src/infra/db/migrations/001_initial_schema.sql` |
| Methods, functions, local variables | `camelCase` | `calculateBalance()`, `recordFilter` |
| SQL tables & columns | `snake_case` plural table names, singular PKs | `users`, `user_id`, `opening_balance` |
| JSON API fields | `camelCase` | `accountId`, `openingBalance`, `isUpcoming` |
| Test files | `*.test.js` mirroring module structure under `test/unit/` and `test/integration/` | `test/unit/domain/Money.test.js` |

---

## 3. Layer Boundaries & Import Rules

The 4-layer dependency direction is strictly enforced:

```text
Presentation (src/presentation/) ──► Application (src/application/) ──► Domain (src/domain/)
                                  └──► Data & Infra (src/infra/) ───────► Domain (src/domain/)
```

1. **Domain (`src/domain/`):**
   - **MUST have zero external package imports** (`express`, `pg`, `bcryptjs`, `nodemailer`, `pdfkit`, `helmet`, `cookie-parser`, `express-rate-limit`, `dotenv`).
   - **MUST NOT import** from `src/presentation/`, `src/application/`, or `src/infra/`.
   - May use only pure JavaScript and Node built-ins if strictly deterministic (prefer pure JS; avoid I/O).
2. **Application (`src/application/`):**
   - **MUST NOT import** `express` or access `req` / `res` / cookies / HTTP headers.
   - Coordinates repositories, `TransactionManager`, infrastructure adapters, domain entities, and only the **3 permitted acyclic cross-module service links**:
     - `AuthService` -> `CategoryService`
     - `RecordService` -> `BudgetService`
     - `ExportService` -> `ReportService`
   - No other service-to-service imports are permitted.
3. **Presentation (`src/presentation/`):**
   - Controllers **MUST NOT import** repositories (`src/infra/repositories/*`) or `TransactionManager` directly; they translate HTTP requests to plain DTOs + `userId`, call their matching Application Service, and serialize the response.
4. **Data & Infrastructure (`src/infra/`):**
   - Repositories map PostgreSQL rows to/from Domain entities and **MUST NOT import** Application services or Presentation modules.

A lightweight automated check (`scripts/check-architecture.js`, wired into `npm test` / `npm run lint:arch`) parses static/dynamic ESM `import` statements across `src/` to verify these layer/DAG rules and also fails if any `require(` or `module.exports` usage appears.

---

## 4. JSDoc & Readability Standards

Because Netleft uses plain JavaScript for academic evaluation, use concise JSDoc blocks on exported classes, service methods, and repository methods so parameter shapes and return types remain self-documenting:

```js
/**
 * Create a new financial record and check affected category budget alerts.
 * @param {string} userId
 * @param {{ type: string, accountId: string, destinationAccountId?: (string|null), categoryId?: (string|null), date: string, amount: string, note?: string }} recordData
 * @returns {Promise<{ record: object, budgetAlert: (object|null) }>}
 */
async create(userId, recordData) { ... }
```

Keep functions short and cohesive, prefer early returns for guard clauses, and write comments only to explain *why* (business invariants, concurrency locks, non-obvious protocol constraints), never narrating obvious syntax.

---

## 5. Monetary Math & `BigInt` Rules (`REQ-REC-5`)

1. **Never use JavaScript `Number` (IEEE-754 float) for monetary amounts, balances, or budget thresholds.**
2. All monetary arithmetic goes through the `Money` value object (`src/domain/Money.js`), which wraps a JS `BigInt` (`minorUnits`) constrained to signed 64-bit integer bounds:
   - Minimum: `-9223372036854775808n`
   - Maximum: `9223372036854775807n`
3. **Parsing & formatting:**
   - **JSON API wire format:** Exchange monetary values as **minor-unit integer decimal strings** (`BigInt.prototype.toString(10)`, e.g. `"12550"`, `"-500"`, `"0"`). Parse API payloads with `Money.fromMinorUnitsString(str)` (accepts `/^[+-]?\d+$/` within signed 64-bit bounds) and serialize JSON fields with `money.toMinorUnitsString()`.
   - **Human-readable display & export boundaries (UI / CSV / PDF):** Parse user-entered decimal strings with `Money.fromDecimalString(str)` (accepts `/^[+-]?\d+(?:\.\d{1,2})?$/`; throws `ValidationError` on invalid format, >2 decimal places, or 64-bit overflow) and format for display/export with `money.toDecimalString()` (e.g., `1250n -> "12.50"`, `-5n -> "-0.05"`).
   - `JSON.stringify` throws on raw `BigInt` values; Domain entities and DTO mappers must always emit minor-unit strings via `toMinorUnitsString()` and never leak raw `BigInt` or JS `Number` into `res.json(...)`.
4. **PostgreSQL `BIGINT` parsing:**
   - `node-postgres` (`pg`) returns `INT8`/`BIGINT` (OID `20`) as strings by default (`"12550"`). Convert using `Money.fromMinorUnits(BigInt(row.amount))`. Never wrap `row.amount` in `Number(...)` or `parseInt(..., 10)`.
5. **Budget threshold math (`REQ-BGT-3`):**
   - Compare `spent` against `limit` using exact `BigInt` cross-multiplication:
     - Overspent: `spent.minorUnits >= limit.minorUnits`
     - Warning: `10n * spent.minorUnits >= 9n * limit.minorUnits`
     - OK: otherwise
   - Compute `percentUsed` as a 1-decimal display value from `BigInt` division only after determining `status`.

---

## 6. SQL, Ownership Scoping, and Transactions

- **Parameterized SQL only:** Every query uses `$1, $2, ...` placeholders via `db.query(sql, params)`. String concatenation or template interpolation of user values into SQL is strictly forbidden.
- **Dynamic filtering (`RecordRepository.findByFilter`):** Build `WHERE` clauses from a fixed whitelist of conditions pushing values onto `params`, never interpolating raw field names or user values; sort column/direction must be validated against an explicit allowlist (`date` or `amount`, `ASC` or `DESC`).
- **Mandatory `userId` scoping (`BR-1`, `NFR-SEC-3`):** Every repository method on user-owned tables (`accounts`, `categories`, `records`, `budgets`, `sessions`, `reset_otps`) requires `userId` as an explicit parameter and includes `WHERE user_id = $...` in every `SELECT`, `UPDATE`, and `DELETE`.
- **Atomic multi-step operations:** Services wrap multi-step writes (registration + category seeding, transfers, record updates, account deletion, category reassignment, OTP replacement + password reset) inside `transactionManager.withTransaction(async (tx) => { ... })` and pass `tx` to all participating repository calls.

---

## 7. Error Hierarchy & HTTP Mapping

All operational errors inherit from `DomainError` (`src/domain/errors.js`):

| Class | HTTP Status | Error Code Default | Typical Use |
| --- | --- | --- | --- |
| `ValidationError` | `400` | `VALIDATION_ERROR` | Invalid input fields (`details: [{ field, message }]`), bad amount/date, 64-bit overflow |
| `AuthError` | `401` | `UNAUTHORIZED` | Bad credentials, missing/expired session, invalid/expired OTP |
| `ForbiddenError` | `403` | `FORBIDDEN` | CSRF mismatch, policy denial |
| `NotFoundError` | `404` | `NOT_FOUND` | Resource missing or not owned by user |
| `ConflictError` | `409` | `CONFLICT` | Duplicate email/account/category name, 8-account limit, linked transfers blocking delete, budget attached to category, protected `Other` category |
| `RateLimitError` | `429` | `RATE_LIMIT_EXCEEDED` | API 100 req/min limit or 15-min IP login block |

Uniform JSON error response shape:

```json
{
  "error": {
    "code": "VALIDATION_ERROR",
    "message": "Please correct the highlighted fields.",
    "details": [
      { "field": "amount", "message": "Amount must be greater than 0 with at most 2 decimal places." }
    ]
  }
}
```

Error messages returned to the browser must be plain, helpful language and never leak SQL statements, stack traces, or internal file paths.

---

## 8. Security & Logging Hygiene

- **Passwords & OTPs:** Hash passwords with `bcryptjs` (cost factor `10` in test/dev or configurable `BCRYPT_ROUNDS` defaulting to `12` in production). Hash 6-digit OTPs before persistence (`ResetOtp.codeHash`). Never store or log plaintext passwords, password hashes, session IDs, or real SMTP OTPs.
- **XSS prevention:** Frontend DOM rendering must use `textContent` or explicit HTML escaping (`escapeHtml()`) for all user-supplied strings (`account.name`, `category.name`, `record.note`, `user.email`). Never pass raw user strings to `innerHTML`.
- **Headers & cookies:** Use `helmet` with an explicit Content Security Policy (`scriptSrc: ["'self'", 'https://cdn.tailwindcss.com']`, `styleSrc: ["'self'", "'unsafe-inline'"]`, serving `chart.js` locally from `/vendor/chart.umd.js`), `HttpOnly`, `SameSite=Lax`, and `Secure` (enabled when `COOKIE_SECURE=true` / HTTPS in production).

---

## 9. Testing Standards

- **Runner & coverage:** Built-in `node --test` (`node:test` + `node:assert/strict`) executed via `node scripts/run-tests.js` under `c8` with a post-run coverage-summary check (`scripts/check-coverage.js`) through a single command: `npm test`.
- **Targets (`Netleft_System_Architecture.md` Section 7):**
  - Overall codebase coverage: **>= 80%**
  - Balance and budget calculation modules (`src/domain/Money.js`, `src/domain/Account.js`, `src/domain/Budget.js`, `src/domain/Record.js`, `src/application/BudgetService.js`): **>= 90%**
- **Unit tests (`test/unit/`):** Test all Domain classes (`Money`, `Account`, `Record`, `Category`, `Budget`, `ResetOtp`, `LoginAttempt`, `Session`) and Application Services with mock repositories in memory (no DB required).
- **Integration tests (`test/integration/`):** Run against real PostgreSQL (local Docker PostgreSQL 17 on port `5432` or CI `DATABASE_URL`) executing migrations from scratch and testing all 7 modules over HTTP via `fetch` against an ephemeral `server.listen(0)` instance.
- **Isolation:** Each integration test suite truncates/resets test data cleanly or uses unique users/IPs so tests are deterministic and repeatable.
