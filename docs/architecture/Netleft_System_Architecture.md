# Netleft: System Architecture

**Project:** Netleft (Personal Finance and Expense Tracker, CSC211)  
**Version:** 1.0 (Design deliverable)  
**Date:** 16 December 2026  
**References:** Netleft SRS v1.0 (Sections 2 to 5 and Appendix C); SRS Open Issues and Gap Discoveries (15 December 2026); CSC211 Lectures 8 to 9.

## 1. Architecture Overview

Netleft is a browser-based application for managing personal accounts, financial records, categories, budgets, and reports. Its architecture follows a **layered** structure within a **client-server** model.

The browser handles user interaction, while a single backend application enforces business rules and communicates with PostgreSQL. Inside the backend, code is organized into modules for the seven feature areas in the SRS. This modular monolith keeps development, testing, and deployment simple while keeping responsibilities separate.

Object-oriented design models the main entities and their behavior. The [class diagrams](./Netleft_Class_Diagrams.md) show this design in detail.

## 2. System Architecture Diagram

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

## 3. Layer Responsibilities

| Layer | Responsibility |
|---|---|
| **Presentation** | Display pages, forms, and charts; send API requests; receive and validate requests on the server; manage session authentication, rate limiting, and HTTP responses. |
| **Application** | Handle use cases, verify resource ownership, manage database transactions, and call domain logic. |
| **Domain** | Represent users, accounts, financial records, categories, budgets, and authentication entities. Define monetary arithmetic, balance calculations, and business rules independent of HTTP or PostgreSQL. |
| **Data and infrastructure** | Read and write PostgreSQL data, manage connections and migrations, store sessions, hash passwords, send OTP emails, and generate export files. |

The presentation layer calls application services, which use domain objects along with persistence and technical services. The data layer maps stored rows to domain objects. Domain logic has no dependency on controllers, database drivers, or external services.

## 4. Functional Modules

Each SRS feature has a corresponding application service. All services run inside the same backend rather than as separately deployed systems.

| Module | Responsibilities | SRS section |
|---|---|---|
| Authentication | Registration, login, logout, OTP password reset and user deletion; create predefined categories at registration. | 3.1 |
| Accounts | Create, edit, archive and delete financial accounts; calculate balances; enforce the eight-account limit. | 3.2 |
| Records | Add, edit, delete, filter and paginate income, expense and transfer records; validate amounts and reconcile affected balances. | 3.3 |
| Categories | Manage income and expense categories; protect Other and reassign records before category deletion. | 3.4 |
| Budgets | Maintain one monthly budget per expense category; calculate spending and status; return alerts when saving a record changes its status to Warning or Overspent. | 3.5 |
| Reports | Build current-month dashboard summaries and monthly or yearly reports; apply account filters; supply chart data. | 3.6 |
| Export | Generate UTF-8 CSV files from filtered records and PDF files from selected reports. | 3.7 |

For example, when a user submits an expense, the API forwards the request to `RecordService`. The service checks ownership of the account and category, validates the record, saves it inside a database transaction, and checks the matching budget for a status change. Once the transaction commits, the API returns the result and any alert, and the browser updates the affected balance and record list.

## 5. Technology and Deployment

| Component | Technology |
|---|---|
| Web interface | HTML, JavaScript, Tailwind CSS, and Chart.js |
| Backend | Node.js (LTS) with Express.js (see open issue I-5) |
| Database | PostgreSQL with versioned schema migrations |
| Email | External SMTP provider for password-reset OTPs only |
| Hosting | Ubuntu LTS with HTTPS (TLS 1.2 or later) |
| Communication | REST API using JSON, standard HTTP status codes, and uniform error responses |

Using Node.js lowers delivery risk because the team already knows the language. PostgreSQL, the project scope, and all functional and nonfunctional requirements stay the same. Section 7 notes the required SRS revision.

## 6. Architectural Constraints

| Concern | Design approach and SRS target |
|---|---|
| Financial correctness | Store money in minor units using PostgreSQL `BIGINT` and JavaScript `BigInt` for exact math. Validate the signed 64-bit range on amounts and totals. Exchange monetary minor units as decimal strings in JSON to prevent precision loss. Derive balances from records, excluding upcoming records until their date arrives. (`REQ-ACC-3`, `REQ-REC-5`, `REQ-REC-8`, `BR-2`) |
| Transaction integrity | Use database transactions for multi-step changes such as transfers, record edits, registration, and category reassignment. Serialize or lock concurrent writes where needed to prevent inconsistent balances or limit violations. Roll back partial changes if validation fails. |
| Security | Use HTTPS, bcrypt or Argon2 password hashes, server-managed sessions, `Secure`/`HttpOnly`/`SameSite=Lax` cookies, anti-CSRF tokens, input validation, parameterized queries, output escaping, and per-request ownership checks. Limit API clients to 100 requests per minute, block IPs after repeated login failures, and expire sessions after 30 minutes of inactivity. (`REQ-AUTH-3` to `6`, `NFR-SEC-1` to `5`, SRS 4.4) |
| Performance | Use indexed queries, pagination, and database connection pooling. Target 95% of API requests under 500 ms at 1,000 concurrent users, dashboard loading within 3 seconds under the SRS workload, and record updates visible within 1 second. Export up to 10,000 records within 10 seconds. Verify these targets with performance testing. (`NFR-PERF-1` to `3`, `REQ-EXP-3`) |
| Reliability and safety | Back up the database daily, retain backups for 14 days, test restoration within four hours, and require confirmation before destructive actions. Target 99% monthly availability, excluding announced maintenance. (`NFR-SAF-1` to `3`, SRS 5.4) |
| Maintainability and usability | Separate routes, services, and data access; document the REST API; target 80% overall automated test coverage and 90% for balance and budget calculations. Support the SRS browser, responsive UI, and accessibility requirements. (SRS 2.4, 4.1, 5.4) |

## 7. Open Issues and Working Assumptions

These items need review before the affected behavior is finalized, though they do not block the rest of the design.

| Reference | Open issue | Provisional handling |
|---|---|---|
| SRS 2.5, I-5; OI-01 to 03 | The SRS currently permits only Java/Spring Boot or Python 3.14. | Design around Node.js and Express.js, pending approval of the SRS revision. JavaScript versus TypeScript remains open. |
| Appendix B.4; REQ-REC-1 to 2 | The ERD requires a category for every record, although categories apply only to income and expenses. | Require a matching category for income and expenses; leave it empty for transfers. |
| REQ-ACC-4, BR-2 | Deleting either account in a transfer has undefined effects on the transfer and the surviving account's balance. | Do not automatically delete or convert transfers. Until a policy is agreed, block deletion of accounts with linked transfers and offer archiving instead. |
| REQ-CAT-3, REQ-BGT-1 | Category deletion does not define what happens to its budget, including reassignment to a category that already has one. | Keep budgets independent of category deletion; block deleting a category that still has a budget until a policy is agreed (the user can delete the budget first). |
| REQ-REC-8, REQ-BGT-2, I-12 | The posting date is defined for balances, but treatment of upcoming expenses in budgets/reports and the application time zone need clarification. | Derive balances using the current application date and exclude upcoming records from actual spending totals until their date arrives, pending review. |
| REQ-ACC-4, REQ-RPT-1 | The effect of archiving on aggregate reports and net worth is not fully specified. | Retain archived accounts and records; confirm the display and aggregation rules before implementation. |
| REQ-AUTH-4, I-11 | OTP retry limit, replacement OTP handling, and session invalidation after password reset are not specified. | Confirm these security rules before finishing password-reset behavior. |

Other implementation choices, including the SMTP provider (I-3), PDF library (I-6), and PostgreSQL client library, are tracked in the SRS and issue notes and do not affect this architecture.
