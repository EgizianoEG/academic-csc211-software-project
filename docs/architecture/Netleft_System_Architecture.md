# Netleft: System Architecture

**Project:** Netleft (Personal Finance and Expense Tracker, CSC211)  
**Version:** 1.2 (Design deliverable)  
**Date:** 23 December 2026  
**Prepared by:** Mostafa Ahmed (320240015), Karim Hassan (320240020), Abdulrahman Salem (320240133)  
**References:** Netleft SRS v1.0 (Sections 2 to 5 and Appendix C); SRS Open Issues and Gap Discoveries (15 December 2026); CSC211 Lectures 8 to 9.

## 1. Architecture Overview

Netleft is a browser-based application for managing personal accounts, financial records, categories, budgets, and reports. Its architecture follows a **layered** structure within a **client-server** model.

The browser handles user interaction, while a single backend application enforces business rules and communicates with PostgreSQL. Inside the backend, code is organized into seven feature modules matching the SRS. This modular monolith keeps development, testing, and deployment simple while keeping responsibilities separate.

Object-oriented design models the main entities and their behavior. The [class diagrams](./Netleft_Class_Diagrams.md) detail each class, and the [all-classes one-sheet](./Netleft_All_Classes_OneSheet.md) maps every class connection across all four layers on a single page.

## 2. System Architecture Diagrams

### 2.1 Contextual Layered Overview

```mermaid
flowchart TB
    subgraph C["Client (browser)"]
        UI["1. Presentation layer (client)<br/>HTML, Tailwind CSS, JavaScript, Chart.js"]
    end
    subgraph B["Backend (single application)"]
        API["1. Presentation layer (server)<br/>REST routes, controllers and middleware"]
        APP["2. Application layer<br/>Feature services and use cases"]
        DOM["3. Domain layer<br/>Entities, monetary values and business rules"]
        DATA["4. Data and infrastructure layer<br/>Repositories and technical services"]
        API --> APP
        APP --> DOM
        APP --> DATA
        DATA -.->|maps domain objects| DOM
    end
    DB[("PostgreSQL")]
    EMAIL["SMTP email service"]
    UI <-->|"HTTPS / REST JSON"| API
    DATA <-->|"Parameterized SQL"| DB
    DATA -->|"Password-reset OTPs"| EMAIL
```

Logically, both the browser and API form the presentation layer, though only the browser runs on the user's device. The API and the other three layers run together on the Ubuntu LTS server. PostgreSQL and the email service are accessed only by the backend, not by the browser.

### 2.2 Internal Module and Component Connections

```mermaid
flowchart TB
    subgraph PRES["1. Presentation Layer (Express Routes and Controllers)"]
        direction LR
        MW["Middleware Pipeline<br/>RateLimit, SessionAuth, CSRF,<br/>Validation, ErrorHandler"]
        C_AUTH["AuthController"]
        C_ACC["AccountController"]
        C_REC["RecordController"]
        C_CAT["CategoryController"]
        C_BGT["BudgetController"]
        C_RPT["ReportController"]
        C_EXP["ExportController"]
    end

    subgraph APP["2. Application Layer (Feature Services)"]
        direction LR
        S_AUTH["AuthService"]
        S_CAT["CategoryService"]
        S_ACC["AccountService"]
        S_REC["RecordService"]
        S_BGT["BudgetService"]
        S_RPT["ReportService"]
        S_EXP["ExportService"]

        S_AUTH -->|"seed defaults"| S_CAT
        S_REC -->|"check alerts"| S_BGT
        S_EXP -->|"report data"| S_RPT
    end

    subgraph DOM["3. Domain Layer (Zero External Dependencies)"]
        direction LR
        D_AUTH["Auth Entities<br/>User, Session, ResetOtp,<br/>LoginAttempt"]
        D_FIN["Financial Entities<br/>Account, Record, Category,<br/>Budget"]
        D_VAL["Value Types and Enums<br/>Money (BigInt), AccountType,<br/>RecordType, CategoryType, BudgetStatus"]
    end

    subgraph INFRA["4. Data and Infrastructure Layer"]
        direction LR
        TX["TransactionManager"]
        REPOS["Repositories (Ownership-Scoped SQL)<br/>User, Account, Record, Category,<br/>Budget, ResetOtp, LoginAttempt"]
        TECH_AUTH["Auth Tech Services<br/>SessionStore, PasswordHasher,<br/>EmailService"]
        TECH_EXP["Export Tech Services<br/>CsvExporter, PdfExporter"]
    end

    MW --> C_AUTH & C_ACC & C_REC & C_CAT & C_BGT & C_RPT & C_EXP
    C_AUTH --> S_AUTH
    C_ACC --> S_ACC
    C_REC --> S_REC
    C_CAT --> S_CAT
    C_BGT --> S_BGT
    C_RPT --> S_RPT
    C_EXP --> S_EXP

    S_AUTH --> D_AUTH
    S_ACC & S_REC & S_CAT & S_BGT & S_RPT --> D_FIN
    D_FIN --> D_VAL

    S_AUTH --> TECH_AUTH
    S_EXP --> TECH_EXP
    S_AUTH & S_ACC & S_REC & S_CAT & S_BGT --> TX
    S_AUTH & S_ACC & S_REC & S_CAT & S_BGT & S_RPT & S_EXP --> REPOS
    REPOS -.->|"maps rows"| D_AUTH & D_FIN
```

Every HTTP endpoint enters through the shared middleware pipeline and routes to one feature controller. Controllers delegate to their matching application service and never call repositories or other controllers directly. Cross-module coordination happens through three explicit, acyclic service calls: `AuthService` to `CategoryService`, `RecordService` to `BudgetService`, and `ExportService` to `ReportService`.

### 2.3 Internal Request Lifecycle and Transaction Pipeline

```mermaid
flowchart TB
    REQ["1. Incoming HTTPS Request<br/>Session Cookie + Anti-CSRF Token + JSON Payload"]

    subgraph MW["2. Presentation Middleware Pipeline"]
        direction LR
        RL["Rate Limiter<br/>100 req/min"] --> AUTH["Session Auth<br/>30-min timeout"] --> CSRF["CSRF Check"] --> VAL["Input Schema<br/>Validator"]
    end

    CTRL["3. RecordController<br/>Extract userId & DTO"]
    SVC["4. RecordService<br/>Coordinate Expense Creation"]

    subgraph TXBOX["5. TransactionManager (Atomic PostgreSQL Transaction)"]
        direction LR
        OWN["Verify Account &<br/>Category Ownership"] --> DOM["Record.validate()<br/>Money (BigInt) Rules"] --> SAVE["RecordRepository<br/>.save(record)"] --> BGT["BudgetService<br/>.checkStatusChange()"]
    end

    DB[("PostgreSQL<br/>Parameterized SQL")]
    OK["6a. 201 Created JSON<br/>Saved Record + Optional Budget Alert"]
    ERR["6b. Uniform Error Handler<br/>Rollback & JSON Error (400 / 401 / 403 / 409 / 429)"]

    REQ --> RL
    VAL --> CTRL --> SVC --> OWN
    SAVE <--> DB
    BGT <--> DB
    BGT -->|"Commit"| OK
    MW -.->|"Reject"| ERR
    TXBOX -.->|"Rollback on failure"| ERR
```

For an authenticated write such as creating an expense, middleware enforces rate limiting, session validity, CSRF verification, and payload schema checks before controller code runs. `RecordController` extracts the authenticated `userId` and typed input DTO and calls `RecordService`. `RecordService` opens a single transaction via `TransactionManager`, verifies ownership of the account and category, runs `Record.validate()` and `Money` rules, persists the row through `RecordRepository`, and invokes `BudgetService.checkStatusChange()` within the same transaction. Any failure rolls back the transaction and routes to the uniform error handler.

## 3. Layer Responsibilities

| Layer | Responsibility |
|---|---|
| **Presentation** | Display pages, forms, and charts; send API requests; receive and validate requests on the server; manage session authentication, rate limiting, CSRF checks, and HTTP responses. |
| **Application** | Handle use cases, verify resource ownership, manage database transaction boundaries, coordinate cross-module calls, and invoke domain logic. |
| **Domain** | Represent users, accounts, financial records, categories, budgets, and authentication entities. Define monetary arithmetic, balance calculations, and business rules independent of HTTP or PostgreSQL. |
| **Data and infrastructure** | Read and write PostgreSQL data through ownership-scoped repositories, manage connections and migrations, store sessions, hash passwords, send OTP emails, and generate export files. |

The presentation layer calls application services, which use domain objects along with persistence and technical services. The data layer maps stored rows to domain objects. Domain logic has no dependency on controllers, database drivers, or external services.

## 4. Functional Modules

Each SRS feature has a corresponding vertical slice (controller, application service, and dedicated persistence support). All modules run inside the same backend rather than as separately deployed systems.

| Module | Responsibilities | SRS section |
|---|---|---|
| Authentication | Registration, login, logout, OTP password reset, and user deletion; trigger default category seeding at registration. | 3.1 |
| Accounts | Create, edit, archive, and delete financial accounts; calculate balances; enforce the eight-account limit. | 3.2 |
| Records | Add, edit, delete, filter, and paginate income, expense, and transfer records; validate amounts and reconcile affected balances. | 3.3 |
| Categories | Manage income and expense categories; protect Other and reassign records before category deletion. | 3.4 |
| Budgets | Maintain one monthly budget per expense category; calculate spending and status; return alerts when saving a record changes its status to Warning or Overspent. | 3.5 |
| Reports | Build current-month dashboard summaries and monthly or yearly reports; apply account filters; supply chart data. | 3.6 |
| Export | Generate UTF-8 CSV files from filtered records and PDF files from selected reports. | 3.7 |

## 5. Cohesion and Coupling Techniques

To keep the modular monolith maintainable and testable, Netleft applies explicit cohesion and coupling controls across all layers and modules.

### 5.1 Cohesion Techniques

| Technique | Application in Netleft | Benefit |
|---|---|---|
| **Functional cohesion by feature module** | Each of the seven SRS feature areas has its own controller and application service whose methods serve one business capability (for example, `BudgetService` only manages budget limits and threshold evaluation). | Changes to one feature stay local to its module and rarely require editing unrelated services. |
| **Entity-centric domain cohesion** | Business invariants live inside the domain objects that own the data: `Account.calculateBalance()`, `Budget.evaluateStatus()`, `Record.validate()`, and `ResetOtp.canBeUsed()`. | Rules are not duplicated across controllers or SQL queries and can be unit tested directly without a database. |
| **Value object encapsulation** | All exact monetary arithmetic and signed 64-bit range checks are centralized in the `Money` data type (`BigInt` minor units). | Prevents floating-point errors and keeps currency math consistent everywhere. |
| **Single-responsibility cross-cutting middleware** | Rate limiting, session lookup, CSRF validation, schema checking, and error formatting are separated into focused Express middleware components. | Controllers remain thin and focus only on HTTP-to-DTO translation. |

### 5.2 Coupling Reduction Techniques

| Technique | Coupling avoided | Implementation in Netleft |
|---|---|---|
| **Strict layered dependency direction** | Cyclic or upward dependencies | Dependencies flow downward only (`Presentation -> Application -> Domain` and `Application -> Data/Infrastructure`). The Domain layer imports nothing from Express, PostgreSQL, or SMTP libraries. |
| **Data and stamp coupling at boundaries** | Control coupling and HTTP leakage | Controllers translate HTTP requests into plain DTOs (`RecordInput`, `AccountInput`) and pass explicit `userId` values to services. Express `req`/`res` objects never cross into services or repositories. |
| **Narrow, acyclic inter-service contracts** | Tight mesh coupling between modules | Modules do not share internal state or reach into each other's controllers. Only three directed, acyclic service-to-service calls exist across the entire backend (listed in Sections 5.3 and 5.4). |
| **Repository abstraction** | Direct SQL coupling in business logic | Services call repository methods (`findById`, `save`, `delete`) rather than constructing SQL strings. Every repository method requires `userId` to enforce ownership scoping at the data boundary. |
| **Shared `TransactionManager` context** | Ad-hoc connection coupling | Multi-step operations receive a transaction client from `TransactionManager` so multiple repositories participate in one atomic commit without exposing pool internals to domain logic. |
| **Isolated technical adapters** | Vendor lock-in in services | `EmailService`, `PasswordHasher`, `SessionStore`, `CsvExporter`, and `PdfExporter` wrap external libraries behind small interfaces so providers (such as SMTP or PDF libraries) can change without editing services. |

### 5.3 Package and Module Dependency Diagram

```mermaid
flowchart TB
    subgraph MODS["Feature Modules (Presentation + Application Slices)"]
        direction LR
        M_AUTH["Authentication<br/>(SRS 3.1)"]
        M_CAT["Categories<br/>(SRS 3.4)"]
        M_ACC["Accounts<br/>(SRS 3.2)"]
        M_REC["Records<br/>(SRS 3.3)"]
        M_BGT["Budgets<br/>(SRS 3.5)"]
        M_EXP["Export<br/>(SRS 3.7)"]
        M_RPT["Reports<br/>(SRS 3.6)"]

        M_AUTH -->|"seedDefaults"| M_CAT
        M_REC -->|"checkStatusChange"| M_BGT
        M_EXP -->|"reportData"| M_RPT
    end

    subgraph SHARED["Shared Core Packages"]
        direction LR
        PKG_DOM["Domain Package<br/>Entities, Money (BigInt),<br/>Enums, Business Rules<br/>(Zero External Imports)"]
        PKG_INFRA["Data & Infrastructure Package<br/>Repositories, TransactionManager,<br/>SessionStore, PasswordHasher,<br/>EmailService, Csv/Pdf Exporters"]
    end

    M_AUTH & M_CAT & M_ACC & M_REC & M_BGT & M_RPT --> PKG_DOM
    M_AUTH & M_CAT & M_ACC & M_REC & M_BGT & M_RPT & M_EXP --> PKG_INFRA
    PKG_INFRA -.->|"maps domain objects"| PKG_DOM
```

### 5.4 Cross-Module Service Dependencies

| Caller service | Target service | Operation called | Coupling type and reason |
|---|---|---|---|
| `AuthService` | `CategoryService` | `seedDefaults(userId)` | Data coupling (passes `userId` inside the registration transaction). Avoids duplicating default category creation logic inside Authentication. |
| `RecordService` | `BudgetService` | `checkStatusChange(userId, categoryId)` | Data coupling (passes IDs inside the expense write transaction). Keeps budget threshold rules inside Budgets instead of Records. |
| `ExportService` | `ReportService` | `getMonthlyReport(...)` / `getYearlyReport(...)` | Stamp coupling (passes filter DTO). Ensures PDF exports always match the exact totals computed by Reports. |

Because these three links form a directed acyclic graph (DAG), modules can be unit tested in isolation by substituting mock collaborators or repositories.

## 6. Technology and Deployment

### 6.1 Deployment View (Physical Architecture)

```mermaid
flowchart LR
    subgraph CLIENT["Client Device"]
        BR["Web Browser<br/>HTML, Tailwind CSS,<br/>JavaScript, Chart.js"]
    end

    subgraph CLOUD["Microsoft Azure (Deployment Trial) / Ubuntu LTS Baseline"]
        direction TB
        subgraph APPNODE["Application Host (Azure App Service / Linux VM)"]
            NODE["Node.js (LTS) + Express.js<br/>REST API, Middleware,<br/>7 Feature Modules"]
        end
        subgraph DBNODE["Database Host (Azure Database for PostgreSQL / Local PG)"]
            PG[("PostgreSQL<br/>BIGINT Minor Units,<br/>Versioned Migrations")]
            BK["Automated Daily Backups<br/>14-Day Retention<br/>(<= 4h Restore Target)"]
            PG --- BK
        end
    end

    subgraph EXT["External Service"]
        SMTP["External SMTP Provider<br/>Password-Reset OTPs Only"]
    end

    BR <-->|"HTTPS (TLS 1.2+)<br/>REST JSON + Cookies"| NODE
    NODE <-->|"TLS / Parameterized SQL<br/>Connection Pool"| PG
    NODE -->|"SMTP over TLS<br/>6-Digit OTP"| SMTP
```

### 6.2 Technology Stack

| Component | Technology |
|---|---|
| Web interface | HTML, JavaScript, Tailwind CSS, and Chart.js |
| Backend | Node.js (LTS) with Express.js (see open issue I-5) |
| Database | PostgreSQL (Azure Database for PostgreSQL during trial, or local PostgreSQL on Ubuntu LTS) with versioned schema migrations |
| Email | External SMTP provider for password-reset OTPs only |
| Hosting | Microsoft Azure (deployment trial: Azure App Service or Linux VM) / Ubuntu LTS baseline, with HTTPS (TLS 1.2 or later) |
| Communication | REST API using JSON, standard HTTP status codes, and uniform error responses |

Using Node.js lowers delivery risk because the team already knows the language. The team is also evaluating Microsoft Azure for hosting the backend and PostgreSQL database, using managed TLS 1.2+ termination and automated daily backups while keeping the Ubuntu LTS server baseline from the SRS viable. PostgreSQL, the project scope, and all functional and nonfunctional requirements stay the same. Section 8 notes the required SRS revision and deployment trial status.

## 7. Architectural Constraints

| Concern | Design approach and SRS target |
|---|---|
| Financial correctness | Store money in minor units using PostgreSQL `BIGINT` and JavaScript `BigInt` for exact math. Validate the signed 64-bit range on amounts and totals. Exchange monetary minor units as decimal strings in JSON to prevent precision loss. Derive balances from records, excluding upcoming records until their date arrives. (`REQ-ACC-3`, `REQ-REC-5`, `REQ-REC-8`, `BR-2`) |
| Transaction integrity | Use database transactions via `TransactionManager` for multi-step changes such as transfers, record edits, registration, and category reassignment. Serialize or lock concurrent writes where needed to prevent inconsistent balances or limit violations. Roll back partial changes if validation fails. |
| Security | Use HTTPS, bcrypt or Argon2 password hashes, server-managed sessions, `Secure`/`HttpOnly`/`SameSite=Lax` cookies, anti-CSRF tokens, input validation, parameterized queries, output escaping, and per-request ownership checks. Limit API clients to 100 requests per minute, block IPs after repeated login failures, and expire sessions after 30 minutes of inactivity. (`REQ-AUTH-3` to `6`, `NFR-SEC-1` to `5`, SRS 4.4) |
| Performance | Use indexed queries, pagination, and database connection pooling. Target 95% of API requests under 500 ms at 1,000 concurrent users, dashboard loading within 3 seconds under the SRS workload, and record updates visible within 1 second. Export up to 10,000 records within 10 seconds. Verify these targets with performance testing. (`NFR-PERF-1` to `3`, `REQ-EXP-3`) |
| Reliability and safety | Back up the database daily, retain backups for 14 days, test restoration within four hours, and require confirmation before destructive actions. Target 99% monthly availability, excluding announced maintenance. (`NFR-SAF-1` to `3`, SRS 5.4) |
| Maintainability and usability | Separate routes, services, and data access; document the REST API; target 80% overall automated test coverage and 90% for balance and budget calculations. Support the SRS browser, responsive UI, and accessibility requirements. (SRS 2.4, 4.1, 5.4) |

## 8. Open Issues and Working Assumptions

These items need review before the affected behavior is finalized, though they do not block the rest of the design.

| Reference | Open issue | Provisional handling |
|---|---|---|
| SRS 2.5, I-5; OI-01 to 03 | The SRS currently permits only Java/Spring Boot or Python 3.14. | Design around Node.js and Express.js, pending approval of the SRS revision. JavaScript versus TypeScript remains open. |
| SRS 2.4 | The SRS specifies Ubuntu LTS hosting; the team is currently trialing deployment on Microsoft Azure. | Keep the application host-agnostic (Node.js + PostgreSQL over TLS 1.2+) so it deploys cleanly to either Azure (App Service / Linux VM + Azure Database for PostgreSQL) or a standalone Ubuntu LTS server. |
| Appendix B.4; REQ-REC-1 to 2 | The ERD requires a category for every record, although categories apply only to income and expenses. | Require a matching category for income and expenses; leave it empty for transfers. |
| REQ-ACC-4, BR-2 | Deleting either account in a transfer has undefined effects on the transfer and the surviving account's balance. | Do not automatically delete or convert transfers. Until a policy is agreed, block deletion of accounts with linked transfers and offer archiving instead. |
| REQ-CAT-3, REQ-BGT-1 | Category deletion does not define what happens to its budget, including reassignment to a category that already has one. | Keep budgets independent of category deletion; block deleting a category that still has a budget until a policy is agreed (the user can delete the budget first). |
| REQ-REC-8, REQ-BGT-2, I-12 | The posting date is defined for balances, but treatment of upcoming expenses in budgets/reports and the application time zone need clarification. | Derive balances using the current application date and exclude upcoming records from actual spending totals until their date arrives, pending review. |
| REQ-ACC-4, REQ-RPT-1 | The effect of archiving on aggregate reports and net worth is not fully specified. | Retain archived accounts and records; confirm the display and aggregation rules before implementation. |
| REQ-AUTH-4, I-11 | OTP retry limit, replacement OTP handling, and session invalidation after password reset are not specified. | Confirm these security rules before finishing password-reset behavior. |

Other implementation choices, including the SMTP provider (I-3), PDF library (I-6), and PostgreSQL client library, are tracked in the SRS and issue notes and do not affect this architecture.
