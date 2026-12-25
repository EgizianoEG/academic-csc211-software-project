# Netleft — Implementation Discussion Guide

**Project:** Netleft, Personal Finance and Expense Tracker  
**Course:** CSC211 Software Engineering  
**Implementation reference:** repository revision `2d865b2`

## 1. Discussion scope and design references

Netleft translates a personal-finance specification into a layered modular monolith using JavaScript, Express and PostgreSQL. The implementation discussion focuses on three related questions.

1. How are functional requirements and business rules expressed as executable code?
2. How do the UML classes, associations and operations appear in the implementation?
3. How are the architecture's layer responsibilities, module boundaries and request lifecycle enforced in code?

The primary design references are:

| Document | Relevant material |
|---|---|
| [Netleft SRS v1.0](srs/markdown/Netleft_SRS.md) | §3 functional requirements, §5.5 business rules, Appendix B use cases, sequence diagrams and data model |
| [UML class diagrams](architecture/Netleft_Class_Diagrams.md) | Financial and authentication domain models, value types, service and infrastructure relationships |
| [All-classes connection one-sheet](architecture/Netleft_All_Classes_OneSheet.md) | Structural and dependency connections across the architecture |
| [System architecture](architecture/Netleft_System_Architecture.md) | §2 architecture diagrams, §3 layer responsibilities, §4 modules, §5 cohesion/coupling, §7 constraints |
| [SRS open issues](srs/markdown/OIs_Dec_15.md) | Provisional backend stack revision and implementation decisions |

The implementation uses Node.js 24 and Express 5 with native ES modules, PostgreSQL persistence, and a browser interface built with HTML, CSS, JavaScript and Chart.js. The Node.js/Express choice follows the documented provisional stack decision in the open-issues document. The original SRS remains the functional baseline.

## 2. Suggested discussion sequence

| Stage | Source to open | Discussion focus |
|---|---|---|
| 1. Requirements | SRS §3.3, §3.5 and Appendix B SD-3 | Create an expense, update balances, evaluate a budget alert |
| 2. Domain model | Financial domain UML, then `Record.js`, `Money.js`, `Account.js`, `Budget.js` | Translate attributes, operations, associations and invariants |
| 3. Architecture | Architecture §2.3 and §5, then `src/app.js` | Show the dependency wiring and four-layer request path |
| 4. End-to-end implementation | Record route, controller, service, repository and transaction manager | Trace one request from input to persistence and response |
| 5. Wider scope | Authentication, category management, accounts, reports and exports | Show representative requirements and three directed service dependencies |
| 6. Verification | Unit tests and architecture checker | Demonstrate successful and rejected cases independently of deployment |

The expense workflow is the central example because it combines several domain classes, a transactional application service, persistence, ownership validation and a budget dependency. The remaining modules can be discussed as shorter variations of the same architectural structure.

## 3. Translating functional requirements into implementation

### 3.1 Requirements traceability

The following table uses identifiers from `Netleft_SRS.md`, including the current three budget requirements. It identifies the main implementation points and representative evidence to inspect.

| Requirement | Implementation entry points | Demonstration |
|---|---|---|
| REQ-AUTH-1–3 | `AuthService.register`, `User`, `PasswordHasher`, `UserRepository` | Register a valid account, reject a duplicate email or weak password; inspect hashed persistence |
| REQ-AUTH-4 | `AuthService.forgotPassword/resetPassword`, `ResetOtp`, `EmailService` | Issue a six-digit OTP and reject expired, invalid or used codes; actual email requires SMTP |
| REQ-AUTH-5 | `AuthService.login`, `LoginAttempt`, `LoginAttemptRepository` | Five failed attempts from one IP, fifteen-minute block, successful login resets failures |
| REQ-AUTH-6 | `Session`, `sessionAuth`, `AuthService.logout` | Sliding thirty-minute inactivity expiry and logout invalidation |
| REQ-AUTH-7 | `AuthService.deleteAccount`, `UserRepository.delete`, schema | Password-confirmed deletion and cascading dependent data; operational retention verification is separate |
| REQ-ACC-1–2 | `Account`, `AccountService.create/update`, `AccountRepository` | Create an account with a valid name/type/opening balance and rename it |
| REQ-ACC-3 | `Account.calculateBalance`, `AccountService.list`, `RecordService` | Calculate from the opening balance and settled records; observe changes after record edits |
| REQ-ACC-4 | `AccountService.delete/setArchived`, `accountsView.js` | Archive while preserving history; confirm deletion of eligible accounts; linked transfers impose an extra restriction |
| REQ-ACC-5 | `AccountService.create`, `UserRepository.lockUserRow` | Reject a ninth account under the eight-account limit |
| REQ-REC-1 | `RecordController.create`, `RecordService.create`, `Record.validate`, `RecordRepository.create` | Add a categorized income or expense; validate optional note |
| REQ-REC-2, BR-2 | `Record.validate`, `RecordService`, `Account.calculateBalance`, `ReportService` | Transfer between two owned accounts without changing net worth or income/expense totals |
| REQ-REC-3–4 | `RecordService.update/delete`, `RecordRepository.save/delete`, `recordsView.js` | Edit and delete a record, then refresh the derived balance |
| REQ-REC-5 | `Money`, `Record.validate`, `RecordService.create/update`, browser `money.js` | Reject zero amounts, invalid calendar dates, more than two decimal places and signed 64-bit overflow |
| REQ-REC-6–7 | `RecordService.list`, `RecordRepository.findByFilter`, `recordsView.js` | Combine filters with AND, search notes, sort by amount and paginate (20 per page by default) |
| REQ-REC-8 | `Record.isUpcoming`, `Account.calculateBalance`, `Budget.calculateSpent` | Future-dated entry remains visible but is excluded from settled calculations |
| REQ-CAT-1–2 | `CategoryService.seedDefaults/create/rename`, `Category`, `CategoryRepository` | Inspect default categories and reject duplicate names within the same type/user |
| REQ-CAT-3–4 | `CategoryService.deleteAndReassign`, `Category.canBeDeleted`, `RecordRepository.reassignCategory` | Require a same-type replacement for a used category, protect Other |
| REQ-BGT-1 | `BudgetService.setBudget/deleteBudget`, `Budget`, `BudgetRepository` | Set one positive monthly limit for an expense category |
| REQ-BGT-2–3, BR-5 | `Budget.calculateSpent/calculateRemaining/calculatePercentUsed/evaluateStatus`, `BudgetService.checkStatusChange` | Calculate current-month spending and transition OK → Warning → Overspent |
| REQ-RPT-1 | `ReportService.getDashboard`, `dashboardView.js` | Monthly cash flow, account balances and top five expense categories |
| REQ-RPT-2–5 | `ReportService.getMonthlyReport/getYearlyReport`, `reportsView.js`, `charts.js` | Daily/monthly chart series, account filters and empty states |
| REQ-EXP-1 | `ExportService.exportCsv`, `RecordRepository.findByFilter`, `CsvExporter` | Export matching records as UTF-8 CSV with the prescribed columns |
| REQ-EXP-2 | `ExportService.exportPdf`, `ReportService`, `PdfExporter` | Generate a PDF from the same selected report data, including its expense breakdown |
| REQ-EXP-3 | Export query and serialization path | The ten-second target for 10,000 records requires a measured performance test |

### 3.2 Selected business rules

| SRS business rule | Code realization |
|---|---|
| BR-1 — ownership | The authenticated session supplies `req.user.userId`; services pass it to owner-scoped repositories. SQL selects and modifies records within that user's scope. |
| BR-2 — transfers preserve net worth | Account balances subtract the transfer on the source and add it on the destination. Budgets and reports exclude transfer records from income/expense totals. |
| BR-3 — no administrator interface | The application exposes normal user workflows and their protected API routes. |
| BR-4 — one currency per user | `User` stores a currency code; amounts are expressed in that currency and formatted through browser and export helpers. |
| BR-5 — monthly budgets | `Budget.calculateSpent` filters by calendar year/month; the application date comes from its configured time zone. A new month derives a fresh total from its own records. |

## 4. Translating the UML into JavaScript

### 4.1 Structural and behavioral mapping

The UML describes domain concepts and logical relationships. JavaScript supplies concrete objects and methods, and PostgreSQL supplies persistent identities and referential integrity.

| UML concept | Concrete implementation |
|---|---|
| Class | `export class Account` in `src/domain/Account.js` |
| Attribute and type | Constructor assignments such as `this.openingBalance = openingBalance`, with an `instanceof Money` validation guard |
| Operation | `Account.calculateBalance(records, todayYmd)` returning `Money` |
| Static operation | `Money.fromDecimalString(value)` |
| Enumeration | `RecordType`, `AccountType`, `CategoryType`, `BudgetStatus` in `src/domain/enums.js`, represented by frozen objects |
| Association | `Record.accountId`, `destinationAccountId` and `categoryId`, resolved by repositories |
| Composition and multiplicity | User ownership via foreign keys and cascading deletion; account maximum enforced in the application service |
| Dependency | `RecordService` receives a `BudgetService` and repositories through its constructor |

The UML uses private-member notation and abstract types such as UUID, Date and YearMonth. The current JavaScript entities use public instance properties, validation, string identifiers and `YYYY-MM-DD`/`YYYY-MM` calendar strings. These are concrete language and persistence decisions. `Money` additionally freezes its instance to prevent mutation.

### 4.2 Example — `Account` entity

The financial class diagram specifies account identity, name, type, opening balance, archived status and an operation to calculate the balance from records. The class constructor in [`Account.js`](../src/domain/Account.js) validates the inputs and assigns the attributes. Its balance operation directly implements REQ-ACC-3 and REQ-REC-8.

Actual calculation excerpt from `Account.calculateBalance`:

```js
let sum = this.openingBalance.minorUnits;
for (const record of records) {
  if (record.date > todayYmd) {
    continue;
  }
  if (record.type === RecordType.INCOME && record.accountId === this.accountId) {
    sum += record.amount.minorUnits;
  } else if (record.type === RecordType.EXPENSE && record.accountId === this.accountId) {
    sum -= record.amount.minorUnits;
  } else if (record.type === RecordType.TRANSFER) {
    if (record.accountId === this.accountId) {
      sum -= record.amount.minorUnits;
    }
    if (record.destinationAccountId === this.accountId) {
      sum += record.amount.minorUnits;
    }
  }
}

return Money.fromMinorUnits(sum);
```

The balance is derived from the ledger rather than stored as a second independent value. This makes record edits and deletions naturally affect later balance queries. An arbitrary-precision `BigInt` accumulator allows exact addition across records, and converting the final sum to `Money` enforces the signed 64-bit bound.

### 4.3 Example — `Money` value object

The SRS §2.5 and REQ-REC-5 specify signed 64-bit minor-unit amounts. The UML represents this with a `Money` data type. [`Money.js`](../src/domain/Money.js) centralizes representation and arithmetic.

Actual excerpt from the decimal parser:

```js
const sign = match[1] === '-' ? -1n : 1n;
const whole = BigInt(match[2]);
const frac = BigInt((match[3] || '').padEnd(2, '0'));
const minorUnits = sign * (whole * 100n + frac);
return Money.fromMinorUnits(minorUnits);
```

The parser's regular expression accepts at most two fractional digits. The constructor rejects non-`BigInt` inputs and amounts outside `-9223372036854775808n` through `9223372036854775807n`. For API transport, minor units are serialized as decimal strings because JSON has no native `BigInt` representation. PostgreSQL then stores the amounts in `BIGINT` columns.

Example representations of the same value:

| Boundary | Representation |
|---|---|
| User input | `125.50` |
| JSON API | `"12550"` |
| Domain computation | `12550n` |
| PostgreSQL | `12550` (`BIGINT`) |
| Display/export | `125.50` in the user's currency |

The frontend conversion is implemented in `src/public/js/money.js`. Chart.js receives numerical values only at the visualization boundary; exact financial decisions use the domain arithmetic.

### 4.4 Associations, multiplicities and lifecycle

```mermaid
classDiagram
    User "1" *-- "0..8" Account : owns
    User "1" *-- "1..*" Category : defines
    Account "1" *-- "0..*" Record : primary account
    Record "0..*" --> "0..1" Account : destination
    Category "0..1" -- "0..*" Record : classifies
    Category "1" -- "0..1" Budget : sets limit
```

This is the financial relationship subset from the class diagrams. The implementation stores identifiers rather than nesting all related objects. For example, the record's optional destination association applies only to transfers. Income and expense records instead require a category.

The following constraint from [`001_initial_schema.sql`](../src/infra/db/migrations/001_initial_schema.sql) is an additional persistence-level check for the record relationship invariant.

```sql
CONSTRAINT chk_record_type_links CHECK (
  (type = 'TRANSFER' AND destination_account_id IS NOT NULL AND destination_account_id <> account_id AND category_id IS NULL)
  OR (type IN ('INCOME', 'EXPENSE') AND destination_account_id IS NULL AND category_id IS NOT NULL)
)
```

`Record.validate()` independently checks the same business relationship and provides field-specific validation errors. Application-level ownership checks are also essential because a foreign key alone establishes that the referenced account exists, rather than establishing that it belongs to the authenticated user.

The one-budget-per-category relationship is enforced through `budgets.category_id UNIQUE`. Account ownership uses `user_id`, while the maximum of eight accounts is enforced by `AccountService.create` inside a transaction after locking the user row. Archiving preserves the account's records. The implementation prevents deleting accounts referenced by transfers to preserve the integrity of both sides of those transactions.

### 4.5 Complete UML-to-code navigation map

| UML group | Files and implementation forms |
|---|---|
| Financial entities | `src/domain/Account.js`, `Record.js`, `Category.js`, `Budget.js` |
| Authentication entities | `src/domain/User.js`, `Session.js`, `ResetOtp.js`, `LoginAttempt.js` |
| Value types | `src/domain/Money.js` and the four enumerations in `enums.js` |
| Presentation classes | Seven `*Controller.js` files under `src/presentation/controllers/`; five middleware components are functions under `middleware/` |
| Application classes | Seven `*Service.js` files under `src/application/`, named Auth, Account, Record, Category, Budget, Report and Export |
| Persistence classes | `UserRepository`, `SessionStore`, `ResetOtpRepository`, `LoginAttemptRepository`, `AccountRepository`, `RecordRepository`, `CategoryRepository`, `BudgetRepository` under `src/infra/repositories/` |
| Infrastructure classes | `TransactionManager` in `src/infra/db/`, and `PasswordHasher`, `EmailService`, `CsvExporter`, `PdfExporter` in `src/infra/services/` |

The all-classes sheet provides the high-level mapping; individual methods and attributes can be compared against the detailed UML diagrams. Express middleware functions implement the modeled middleware responsibilities, which is equivalent behavior without requiring a JavaScript class for each component.

## 5. Translating the software architecture into code

### Architecture rationale: three tiers, four logical layers, and MVC

Netleft uses a three-tier client-server deployment structure with a layered modular monolith in the application tier. The tiers describe where responsibilities execute; the logical layers describe how the source code is organized. The browser is the presentation tier, the Express backend is the application tier, and PostgreSQL is the data tier. Within the backend, the four logical architectural responsibilities are Presentation (server-side API), Application, Domain, and Data and Infrastructure. The browser and server-side API together form the logical Presentation layer.

| Physical tier | Main role | Actual Netleft component |
|---|---|---|
| Presentation tier | User interaction and rendering | Browser UI in `src/public/` |
| Application tier | HTTP handling, use cases, business rules and persistence access | Single Node.js/Express application |
| Data tier | Persistent relational data | PostgreSQL |

MVC (Model–View–Controller) is a presentation-oriented design pattern that structures application interaction around a model, a view and a controller. It can be used within a three-tier application. Netleft has analogous responsibilities: browser views render data, Express controllers translate requests, and domain entities and services supply business behavior. The explicit service and repository boundaries refine the model-side responsibilities so financial calculations, use-case orchestration and database access have distinct locations.

The architectural choice follows the nature of the requirements. Expense creation involves ownership validation, monetary constraints, balance calculations, persistence and budget transitions. Password reset involves OTP state, a password update, session invalidation and an email adapter. A presentation pattern alone leaves the organization of those multi-object workflows, transactional boundaries and persistence interfaces open. The layered structure gives each concern a clear location while still supporting MVC-style controllers and views.

| Design option | Implication for Netleft |
|---|---|
| Layered modular monolith | Seven cohesive feature modules share one process and database. Cross-module use cases can reuse the same transaction and domain types. |
| MVC | Useful separation of request handling, display and model behavior. Services and repositories can sit behind the controller as additional structure. |
| Microservices | Separate deployment and network communication for each service introduce distributed failure handling, coordination and data consistency concerns, especially for expense creation plus budget evaluation. The current scale and functional requirements provide no need for independent feature deployments. |
| Hexagonal / Clean Architecture | Dependency inversion and ports/adapters can further isolate external systems. Netleft already adopts constructor injection and repository boundaries; a full formal port/interface structure would add design and maintenance effort in this JavaScript project. |

The choice balances simplicity and the actual sources of complexity. Separation of concerns is visible in the four code layers, testability is demonstrated by domain and service tests without PostgreSQL, and transactional consistency is supported by repository calls sharing a PostgreSQL transaction. Deployment remains simple because the feature modules execute together. The architecture can accommodate future features through module and layer boundaries; independent scaling or separately deployed services would require a new design decision if those needs arise.

In concise discussion terms, Netleft's three tiers establish the client-server-database structure. Its four logical layers establish the business and technical boundaries inside that structure. MVC is compatible with this design and describes a narrower aspect of application interaction. The layered modular monolith was selected to organize Netleft's financial rules and multi-step use cases explicitly while retaining a single backend and database.

### 5.1 Four layers and seven modules

| Layer | Actual directory | Responsibility in code |
|---|---|---|
| Presentation | `src/public/`, `src/presentation/` | Forms, charts, REST routes, HTTP validation, authentication middleware and response formatting |
| Application | `src/application/` | Use-case orchestration, authorization, transaction boundaries, collaboration between services |
| Domain | `src/domain/` | Entities, monetary arithmetic, business invariants and domain errors |
| Data and Infrastructure | `src/infra/` | SQL, row-to-entity mapping, transactions, password hashing, email and file generation |

Authentication, Accounts, Records, Categories, Budgets, Reports and Export are vertical functional modules. Each has a presentation entry point and application service, with shared domain and infrastructure support. The modules execute in a single Express backend and share one PostgreSQL database.

```mermaid
flowchart TD
    Browser[Browser UI] --> Routes[Presentation: routes and middleware]
    Routes --> Controller[Presentation: controller]
    Controller --> Service[Application: feature service]
    Service --> Domain[Domain: entity and value object]
    Service --> Infra[Data and infrastructure: repository]
    Infra --> DB[(PostgreSQL)]
    Infra --> Domain
```

This dependency direction follows architecture §§3 and 5. Domain classes are independent of HTTP and database drivers. The application layer coordinates the domain and repositories, while the infrastructure layer maps stored rows back into domain entities.

### 5.2 Composition root and dependency injection

[`src/app.js`](../src/app.js) constructs concrete dependencies and connects them when `createApp` is called. The following is an actual excerpt from the composition root.

```js
const recordService = new RecordService({
  recordRepository,
  accountRepository,
  categoryRepository,
  budgetService,
  transactionManager,
  config
});
```

This translates the dependency arrows on the one-sheet into constructor arguments. The controller receives `recordService`, while the service receives the required repositories, budget collaborator, transaction manager and configuration. Unit tests can supply in-memory implementations through the same constructor.

[`src/server.js`](../src/server.js) creates the configuration and PostgreSQL pool, applies migrations and calls `createApp`. It starts the HTTP listener only after the schema is ready. The separate `scripts/migrate.js` command provides a schema-only operation for tooling and maintenance.

### 5.3 Cohesion and coupling

| Architectural technique | Concrete evidence |
|---|---|
| Functional cohesion | `BudgetService` implements budget use cases, while `RecordService` handles financial record workflows. |
| Entity-centric cohesion | `Account.calculateBalance`, `Budget.evaluateStatus`, `Record.validate` and `ResetOtp.canBeUsed` express rules close to their data. |
| Data coupling | Controllers pass an explicit user ID and plain input object to services, keeping Express request/response objects at the presentation boundary. |
| Repository abstraction | Application services call methods such as `findById`, `create`, `save` and `delete`; repository files own the SQL. |
| Dependency injection | `createApp` wires concrete implementations; service tests inject substitutes. |
| Cross-cutting responsibilities | Session authentication, CSRF, rate limits, request validation and HTTP error handling are separate middleware functions. |

The architecture permits exactly three directed cross-module service relationships.

```mermaid
flowchart LR
    AuthService -->|seedDefaults| CategoryService
    RecordService -->|getCategoryStatus / checkStatusChange| BudgetService
    ExportService -->|getMonthlyReport / getYearlyReport| ReportService
```

These dependencies are acyclic. Registration creates a usable category structure; record saving evaluates budget status; PDF export reuses report calculations. Shared repositories and domain entities provide additional common building blocks.

[`scripts/check-architecture.js`](../scripts/check-architecture.js) scans backend import specifiers and enforces layer restrictions, including the permitted service links. `npm run lint:arch` verifies import boundaries, and `npm test` runs it before the test suite. Constructor-supplied runtime dependencies are separately visible in the composition root; the static checker does not prove the entire runtime dependency graph.

## 6. Central end-to-end example — create an expense

**SRS links:** REQ-REC-1, REQ-REC-5, REQ-ACC-3, REQ-BGT-2–3, BR-1; use cases UC-07 and UC-12; sequence diagram SD-3.

```mermaid
sequenceDiagram
    participant P as Browser / Presentation
    participant C as RecordController
    participant S as RecordService
    participant D as Record / Money / Account
    participant B as BudgetService
    participant R as Repositories / TransactionManager
    P->>C: POST /api/v1/records (authenticated)
    C->>S: create(userId, input)
    S->>D: Parse money and validate record
    S->>R: Begin transaction and lock affected accounts
    S->>R: Load category and existing records
    S->>D: Validate projected balances
    S->>B: Read previous budget status
    S->>R: Insert expense
    S->>B: Check new budget status
    S->>R: Commit transaction
    S-->>C: Record and optional budgetAlert
    C-->>P: HTTP 201 JSON response
```

### Step 1 — route and security middleware

File: [`src/presentation/routes/recordRoutes.js`](../src/presentation/routes/recordRoutes.js).

```js
router.use(sessionAuth);

// Other route definitions omitted.
router.post(
  '/',
  csrfProtection,
  validateBody(requireObjectBody),
  (req, res) => recordController.create(req, res)
);
```

Session authentication resolves the cookie to an authenticated user. CSRF protection checks the session-bound token for state-changing requests. The body validator establishes that the input is a JSON object. The route then invokes the record controller.

### Step 2 — controller translates the HTTP request

File: [`src/presentation/controllers/RecordController.js`](../src/presentation/controllers/RecordController.js), `create`.

```js
const result = await this.recordService.create(req.user.userId, {
  type: body.type,
  date: body.date,
  amount: body.amount,
  accountId,
  destinationAccountId: destinationAccountId || null,
  categoryId: categoryId || null,
  note: body.note ?? ''
});

return res.status(201).json(result);
```

The identity comes from the authenticated session. Before this excerpt, the controller validates account/category identifiers. The service receives a plain input object instead of Express-specific objects. This is the Presentation → Application transition.

### Step 3 — application service coordinates domain objects

File: [`src/application/RecordService.js`](../src/application/RecordService.js), `create`.

The service converts the minor-unit amount into `Money`, creates a `Record` instance, and starts a transaction. It loads and locks the accounts associated with the record, verifies ownership and archival state, and validates category compatibility. `Record.validate()` enforces positive amounts, real calendar dates, note length and transfer/category associations.

The projected balance check uses the account entity's operation before any INSERT.

```js
const existingRecords = await this.recordRepository.findByAccountIds(userId, accountIds, tx);
const projectedRecords = [...existingRecords, record];
for (const acc of lockedAccounts) {
  acc.calculateBalance(projectedRecords, todayYmd);
  acc.calculateBalance(projectedRecords, '9999-12-31');
}
```

The first calculation evaluates the settled balance. The second evaluates the projection with future records included up to the maximum four-digit date used by the implementation. Both pass through `Money`'s range validation. This is an explicit implementation of REQ-REC-5's balance constraint. Record updates use a similar projection, replacing the old record and considering both the previous and new account sets.

### Step 4 — transaction and database persistence

File: [`src/infra/db/TransactionManager.js`](../src/infra/db/TransactionManager.js), `withTransaction`.

```js
const client = await this.pool.connect();
try {
  await client.query('BEGIN');
  const result = await callback(client);
  await client.query('COMMIT');
  return result;
} catch (err) {
  try {
    await client.query('ROLLBACK');
  } catch {
    // Ignore rollback failure on broken socket
  }
  throw err;
} finally {
  client.release();
}
```

The transaction manager shares a PostgreSQL client with repository calls. A failure during validation or persistence rolls back the transaction. The connection is released even when an error occurs. Account row locks serialize cooperating balance-sensitive operations on the same accounts.

File: [`src/infra/repositories/RecordRepository.js`](../src/infra/repositories/RecordRepository.js), `create`.

The actual INSERT uses positional parameters `$1` through `$11`, passes `record.amount.toMinorUnitsString()` as the amount value, and maps the returned row back into a `Record`. The repository selects `tx || this.pool`, allowing the same CRUD method to participate in a service-controlled transaction or execute independently.

Ownership-scoped lookups in the same repository use conditions such as:

```sql
WHERE user_id = $1 AND (account_id = ANY($2::uuid[]) OR destination_account_id = ANY($2::uuid[]))
```

This predicate also demonstrates how the optional transfer association is included in account-based record lookup.

### Step 5 — budget status and response

File: [`src/domain/Budget.js`](../src/domain/Budget.js), `evaluateStatus`.

```js
if (spent.minorUnits >= this.monthlyAmount.minorUnits) {
  return BudgetStatus.OVERSPENT;
}
if (10n * spent.minorUnits >= 9n * this.monthlyAmount.minorUnits) {
  return BudgetStatus.WARNING;
}
return BudgetStatus.OK;
```

The current-month total is calculated from settled expense records in the budgeted category. Cross-multiplication implements the exact 90% comparison independently of the rounded display percentage.

`RecordService` reads the previous budget status before inserting the record and then invokes `BudgetService.checkStatusChange` with the transaction. The service returns a budget alert when the new status is WARNING or OVERSPENT and differs from the previous status. An unchanged status returns `null`. The response carries the created record and optional `budgetAlert`; `recordsView.js` presents the alert in the browser.

### Step 6 — demonstrate expected outcomes

Illustrative test data for a fresh account and Food budget, with every settled record dated in the current application month:

| Action | Cash balance | Food spending | Food budget status |
|---|---:|---:|---|
| Create Cash account with 1,000 opening balance and set a 500 Food budget | 1,000.00 | 0.00 | OK |
| Add Food expense of 400 | 600.00 | 400.00 | OK (80%) |
| Add Food expense of 50 | 550.00 | 450.00 | WARNING (90%), alert |
| Add Food expense of 50 | 500.00 | 500.00 | OVERSPENT (100%), alert |
| Add future Food expense of 20 | 500.00 | 500.00 | OVERSPENT, upcoming record excluded |
| Create Savings with 0 opening balance and transfer 100 from Cash | 400.00 | 500.00 | OVERSPENT; Cash + Savings remains 500.00 |

Invalid inputs to demonstrate include a zero expense, a nonexistent calendar date such as `2026-02-30`, a same-account transfer, an expense using an income category, or a mutation targeting an archived account. Expected behavior is validation or conflict rejection and no persisted invalid record.

## 7. Supporting implementation examples

### 7.1 Registration and authentication — SRS §3.1, UC-01–05, SD-1 and SD-2

Open [`AuthService.js`](../src/application/AuthService.js), then the authentication class diagram and `User`, `Session`, `LoginAttempt` and `ResetOtp` domain classes.

Registration contains this actual transactional excerpt:

```js
const createdUser = await this.userRepository.create(candidateUser, tx);
await this.categoryService.seedDefaults(createdUser.userId, tx);
const session = this.buildSession(createdUser.userId);
await this.sessionStore.create(session, tx);
```

Before the transaction, `PasswordHasher.hash` produces a bcrypt hash. The transaction ensures that user creation, default categories and session creation succeed together. Login uses `LoginAttempt` for IP-based blocking and resets failure state after successful password verification. `Session` models inactivity expiry; `sessionAuth` refreshes valid sessions and synchronizes the cookie lifetime.

OTP password reset generates a six-digit code, stores its hash, invalidates existing reset codes, and passes the code to `EmailService`. Resetting the password consumes the OTP, updates the password hash and revokes sessions in a transaction. Real email delivery is conditional on the SMTP configuration; the test fallback allows the reset logic to be exercised independently of an email provider.

Relevant tests: [`AuthService.test.js`](../test/unit/application/AuthService.test.js), [`AuthAndCategory.test.js`](../test/unit/domain/AuthAndCategory.test.js), [`auth.test.js`](../test/integration/auth.test.js).

### 7.2 Accounts and categories — SRS §3.2 and §3.4

Open [`AccountService.js`](../src/application/AccountService.js), `create`. The service locks the user through `userRepository.lockUserRow` and checks `accountRepository.countByUser` before inserting an account. This is the implementation of the UML's `0..8` account multiplicity. A case-insensitive database unique index provides an additional name-uniqueness guarantee.

Open [`CategoryService.js`](../src/application/CategoryService.js), `deleteAndReassign`. The use case checks whether the category is protected or has a budget. When records reference it, the service validates a replacement category of the same type, reassigns those records and deletes the original category in one transaction. This translates the category-record association and REQ-CAT-3 into a safe lifecycle operation.

Relevant tests: [`AccountService.test.js`](../test/unit/application/AccountService.test.js), [`CategoryService.test.js`](../test/unit/application/CategoryService.test.js).

### 7.3 Record filtering and search — REQ-REC-6–7

Open [`RecordRepository.js`](../src/infra/repositories/RecordRepository.js), `findByFilter`. The method starts with mandatory user ownership and adds fixed predicates for selected date, account, category, type and note filters. Parameters are accumulated separately and combined with `conditions.join(' AND ')`. ILIKE wildcard characters are escaped for literal note searching. Sort columns and directions are selected from fixed alternatives, and total count is queried before the paginated results.

This example demonstrates that complex querying belongs in the repository, while the service validates business-level filter options and the controller handles HTTP query inputs.

### 7.4 Reports and exports — SRS §3.6–3.7

Open [`ReportService.js`](../src/application/ReportService.js). `getDashboard` calculates account and current-month summaries. `getMonthlyReport` and `getYearlyReport` aggregate settled income and expense records into the required periods and return chart data. `charts.js` transforms the resulting data into Chart.js datasets.

Open [`ExportService.js`](../src/application/ExportService.js), `exportPdf`. The following actual excerpt shows monthly report reuse (the surrounding branch also handles yearly reports).

```js
reportData = await this.reportService.getMonthlyReport(
  userId,
  reportOptions.year,
  reportOptions.month,
  accountIds
);
```

The service supplies this report data to `PdfExporter.toPdfBuffer`. Reusing the report service avoids independent financial aggregation in the PDF exporter. Similarly, CSV export uses the record repository with the selected filters and delegates CSV formatting to `CsvExporter`. The infrastructure adapters handle serialization and formatting, while the application services own the use-case decisions.

Relevant tests: [`ReportService.test.js`](../test/unit/application/ReportService.test.js), [`ExportService.test.js`](../test/unit/application/ExportService.test.js), [`CsvExporter.test.js`](../test/unit/infra/CsvExporter.test.js), [`PdfExporter.test.js`](../test/unit/infra/PdfExporter.test.js).

## 8. Verification and live implementation demonstration

### 8.1 Database-independent demonstration

From the repository root, after installing dependencies:

```powershell
npm run lint:arch
npm run test:unit
```

On a Windows PowerShell setup that blocks `npm.ps1`, use `npm.cmd` in place of `npm`.

For a focused discussion, the following commands execute the representative domain and service tests directly.

```powershell
node --test test/unit/domain/Account.test.js
node --test test/unit/domain/Money.test.js
node --test test/unit/domain/Budget.test.js
node --test test/unit/application/RecordService.test.js
```

| Test | Evidence |
|---|---|
| `Account.test.js` | Opening balance, incoming/outgoing transfers, exclusion of upcoming records, final overflow checks |
| `Money.test.js` | Exact conversion and arithmetic; invalid money formats and 64-bit bounds |
| `Budget.test.js` | Category/month filtering, remaining allowance and exact threshold boundaries |
| `RecordService.test.js` | CRUD orchestration, archived accounts, category compatibility and budget alerts using injected repositories |

The most recent local verification of the implementation passed 48 unit tests and the architecture checker (57 backend JavaScript files). The full integration suite was unavailable during that verification because local PostgreSQL could not be reached. Tests validate the behaviors they exercise; additional load, concurrency and operational testing is separate evidence.

### 8.2 Small executable domain example

The following example can be pasted into a Node.js ES module or the terminal using `node --input-type=module` with standard input. It uses the actual domain classes directly and needs no database or server.

```js
import { Account, Record, Budget, Money, AccountType, RecordType } from './src/domain/index.js';

const cash = new Account({
  accountId: 'cash', userId: 'user', name: 'Cash', type: AccountType.CASH,
  openingBalance: Money.fromDecimalString('1000.00')
});
const food = new Budget({
  budgetId: 'budget', userId: 'user', categoryId: 'food',
  monthlyAmount: Money.fromDecimalString('500.00')
});
const expense = new Record({
  recordId: 'expense', userId: 'user', accountId: 'cash', categoryId: 'food',
  date: '2026-12-10', type: RecordType.EXPENSE,
  amount: Money.fromDecimalString('450.00')
});
const tomorrow = new Record({
  recordId: 'upcoming', userId: 'user', accountId: 'cash', categoryId: 'food',
  date: '2026-12-24', type: RecordType.EXPENSE,
  amount: Money.fromDecimalString('20.00')
});
const records = [expense, tomorrow];
const today = '2026-12-23';
const spent = food.calculateSpent(records, '2026-12', today);

console.log(cash.calculateBalance(records, today).toDecimalString());
console.log(spent.toDecimalString());
console.log(food.calculatePercentUsed(spent), food.evaluateStatus(spent));
```

Expected output:

```text
550.00
450.00
90 WARNING
```

This example shows class instantiation, enum usage, object associations, exact monetary arithmetic and two domain operations from the UML. The fixed date makes the outcome reproducible, including exclusion of the upcoming expense.

### 8.3 Optional HTTP and browser demonstration

With a configured local PostgreSQL instance and development environment, `npm start` applies the schema and opens the web application at the configured port (default 3000). Follow the scenario in §6. Use the browser developer tools Network panel to inspect the `POST /api/v1/records` request and its JSON response, then show the corresponding balance and budget values in the interface.

PostgreSQL-backed integration tests can be executed with `npm run test:int` against a dedicated test database. The test helper truncates its database tables between cases, so a disposable database is needed. The full `npm test` command additionally enforces overall and critical-module coverage thresholds.

## 9. Common implementation questions

| Question | Explanation |
|---|---|
| Why use a layered modular monolith? | A single deployable backend simplifies the academic-scale application, while feature modules and four layer boundaries provide maintainability, cohesive responsibilities and testable dependencies. |
| Where are the classes from UML? | Domain entities, controllers, application services and repositories live in their corresponding `src/` layer directories. Enumerations and middleware use JavaScript objects and functions. |
| Why is `Money` a separate class? | Every financial entity needs consistent exact arithmetic and range enforcement. `Money` centralizes those rules and controls conversions between input, domain, storage and output. |
| Why is the balance calculated instead of stored? | The ledger is the source of truth. Recalculating from its settled records automatically incorporates edits and deletions and avoids maintaining a separate balance field. |
| How do transfers preserve net worth? | The amount is subtracted from the source and added to the destination. Their sum is unchanged; transfer records are excluded from income and expense totals. |
| Where is authorization enforced? | Authentication resolves the current session, the service checks relevant resource relationships, and repository queries use owner-scoped predicates. |
| Why is a transaction needed? | Related writes and validations must succeed together, such as user registration with category seeding or expense saving with balance validation and budget evaluation. |
| Why place balance and budget formulas in the domain? | They are business invariants shared by services and reports. Domain classes permit direct tests without Express or SQL. |
| How is the eight-account UML multiplicity implemented? | `AccountService.create` checks the user's account count while holding a user-row lock; this coordinates concurrent creation attempts. |
| How does category deletion preserve history? | The application transaction reassigns existing records to a valid same-type category before deleting the original category. |
| How does a new month reset budget spending? | Budget spending is derived from records matching the selected calendar month, so a different month produces a different total. |
| How do the diagram dependencies become executable? | `createApp` in `src/app.js` instantiates classes and injects their dependencies through constructors. The dependency graph can be traced there. |
| How is coupling controlled across modules? | The architecture restricts service dependencies to three directed relationships and relies on shared domain/repository abstractions. The import checker validates the static restrictions. |
| How are authentication errors handled? | Domain errors carry operational error information; the presentation error handler maps them into consistent HTTP responses. |
| Why have both `migrate.js` and automatic startup migration? | The shared migrator manages schema versions; the standalone command applies them without starting HTTP, and server startup invokes the same migration routine before serving requests. |

## 10. Implementation boundaries and evidence

- The SRS's original backend candidates differ from the implemented Node.js/Express stack. The open-issues document records the provisional revision, and the architecture/design documents reflect the implemented stack. Formal SRS approval status should be treated as a documentation matter.
- REQ-BGT-3 in the current SRS requires in-app alerts on status transitions. The implementation compares previous and current states; it does not maintain a separate once-per-month notification history. Budget email notifications from older requirement drafts are outside the current three budget requirements.
- REQ-ACC-4 allows confirmed deletion. The implementation adds a restriction for accounts participating in transfers, favoring archival to preserve transfer integrity. The eight-account count includes existing archived accounts, so archival alone does not free a slot.
- REQ-AUTH-4 real email delivery requires SMTP. The implementation's fallback demonstrates OTP logic under local/test conditions; it does not establish email delivery performance. User deletion executes the application/database deletion path; verification of any external backups or thirty-day operational retention is outside this code demonstration.
- REQ-EXP-3's 10,000-record, ten-second performance requirement requires a measured benchmark. The presence of an export implementation and passing unit tests does not establish that target.
- Azure Bicep, deployment automation and production monitoring exist in the repository. They provide deployment context, while the implementation-phase discussion is supported by the domain model, layer wiring, use cases, source excerpts and tests.

The central trace from a written requirement to a running use case is visible in the expense workflow: the SRS defines the behavior; the UML assigns business operations to the financial entities; the architecture assigns HTTP, orchestration, domain calculations and database responsibilities; and the code and tests provide executable evidence of those decisions.
