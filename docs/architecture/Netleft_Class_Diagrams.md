# Netleft: UML Class Diagrams

**Project:** Netleft (Personal Finance and Expense Tracker, CSC211)  
**Version:** 1.0 (Design deliverable)  
**Date:** 16 December 2026  
**References:** Netleft SRS v1.0 (Section 3, Business Rules and Appendix B.4); [System Architecture](./Netleft_System_Architecture.md); SRS Open Issues and Gap Discoveries (15 December 2026).

## 1. Design Overview

These diagrams show the main classes, responsibilities, and relationships. The domain model covers Netleft's financial concepts and authentication data, application services handle multi-object operations, and controllers, repositories, and technical services support the layered structure.

**UML notation:** `+` indicates a public member and `-` a private member. Attributes follow `name: Type`, operations follow `name(param: Type): ReturnType`, and static operations are underlined. A filled diamond marks composition (exclusive ownership and a dependent lifecycle), a plain or open-arrowed line marks association, and a dashed arrow marks dependency. Multiplicities show how many objects can participate in a relationship.

Data types and method signatures reflect the design rather than exact JavaScript or database types. Association lines represent object links, so foreign key fields are omitted from the domain classes.

## 2. Financial Domain Class Diagram

```mermaid
classDiagram
    direction TB
    class User {
        -userId: UUID
        -email: String
        -passwordHash: String
        -currency: String
        +changePasswordHash(hash: String) void
    }
    class Account {
        -accountId: UUID
        -name: String
        -type: AccountType
        -openingBalance: Money
        -archived: Boolean
        +rename(name: String) void
        +changeType(type: AccountType) void
        +archive() void
        +calculateBalance(records: Record[*], today: Date) Money
    }
    class Record {
        -recordId: UUID
        -type: RecordType
        -date: Date
        -amount: Money
        -note: String
        +isUpcoming(today: Date) Boolean
        +isTransfer() Boolean
        +validate() void
    }
    class Category {
        -categoryId: UUID
        -name: String
        -type: CategoryType
        -predefined: Boolean
        +rename(name: String) void
        +canBeDeleted() Boolean
    }
    class Budget {
        -budgetId: UUID
        -monthlyAmount: Money
        +updateAmount(amount: Money) void
        +calculateSpent(records: Record[*], month: YearMonth) Money
        +calculateRemaining(spent: Money) Money
        +calculatePercentUsed(spent: Money) Number
        +evaluateStatus(spent: Money) BudgetStatus
    }
    User "1" *-- "0..8" Account : owns
    User "1" *-- "1..*" Category : defines
    Account "1" *-- "0..*" Record : primary account
    Record "0..*" --> "0..1" Account : destination
    Category "0..1" -- "0..*" Record : classifies
    Category "1" -- "0..1" Budget : sets limit
```

### Value Types

```mermaid
classDiagram
    direction LR
    class Money {
        <<dataType>>
        -minorUnits: BigInt
        +add(other: Money) Money
        +subtract(other: Money) Money
        +isPositive() Boolean
        +fromDecimalString(value: String) Money$
        +toDecimalString() String
    }
    class AccountType {
        <<enumeration>>
        CASH
        BANK
        CARD
        SAVINGS
    }
    class RecordType {
        <<enumeration>>
        INCOME
        EXPENSE
        TRANSFER
    }
    class CategoryType {
        <<enumeration>>
        INCOME
        EXPENSE
    }
    class BudgetStatus {
        <<enumeration>>
        OK
        WARNING
        OVERSPENT
    }
```

`Money` represents an exact amount in minor currency units using `BigInt`. It checks the signed 64-bit range when creating a stored amount or producing a balance or monetary total. All financial data belonging to a user uses that user's currency (BR-4). The enumerations restrict the allowed values for those attributes.

### Relationships and Design Decisions

| Relationship | Meaning and justification |
|---|---|
| User to Account (composition) | Each financial account belongs to one user. A user can own zero to eight accounts, and accounts are removed when the user is deleted. (`REQ-ACC-5`, `REQ-AUTH-7`) |
| User to Category (composition) | Each category belongs to one user. Default categories are copied at registration, and the protected Other category ensures at least one category remains. (`REQ-CAT-1`, `REQ-CAT-4`, `BR-1`) |
| Account to Record (composition) | Each record has one primary account, which can have many records. The primary account owns the record. Transfer lifecycle rules are still open; see Section 6. (`REQ-ACC-4`) |
| Record to destination Account (association) | Only transfers have a second account. It is a reference rather than a second owner. Both accounts must be different and belong to the same user. (`REQ-REC-2`, `BR-2`) |
| Category to Record (association) | A category classifies zero or more records. Records survive category deletion through reassignment, so they are not owned by the category. Income and expenses require one matching category; transfers have none (working assumption). (`REQ-REC-1` to `2`, `REQ-CAT-3`) |
| Category to Budget (association) | Each budget refers to one expense category, with at most one budget per category. Using an association avoids assuming that deleting a category automatically deletes its budget. The deletion policy is open. (`REQ-BGT-1`) |

### Main Business Rules

- A single `Record` class uses `RecordType` to distinguish income, expenses, and transfers. No inheritance hierarchy is needed because all three types share most attributes and operations.
- All record amounts are positive and valid monetary values; a note is optional and at most 255 characters. Under the current assumption, a transfer requires a destination and has no category, while income and expenses require a category and have no destination.
- Account balance equals opening balance plus income and incoming transfers, minus expenses and outgoing transfers. Upcoming records do not affect balances until their date arrives. A transfer never changes total net worth or counts as income or expense.
- Budgets apply to expense categories for the current calendar month, excluding transfers and income. Spent, remaining, and status are calculated from records rather than stored. Status is OK below 90%, Warning from 90% to below 100%, and Overspent at 100% or more. Exact amount comparisons determine status thresholds; percentages are for display.
- Only the owner can access their financial data. Names are unique per user for accounts and per user and type for categories. Predefined Other cannot be deleted.

## 3. Authentication Class Diagram

```mermaid
classDiagram
    direction TB
    class User {
        -userId: UUID
        -email: String
        -passwordHash: String
        -currency: String
        +changePasswordHash(hash: String) void
    }
    class Session {
        -sessionId: String
        -lastAccessedAt: DateTime
        -expiresAt: DateTime
        +isExpired(now: DateTime) Boolean
        +refresh(now: DateTime) void
    }
    class ResetOtp {
        -otpId: UUID
        -codeHash: String
        -issuedAt: DateTime
        -expiresAt: DateTime
        -used: Boolean
        -wrongAttempts: Integer
        +canBeUsed(now: DateTime, maxAttempts: Integer) Boolean
        +recordWrongAttempt() void
        +markUsed() void
    }
    class LoginAttempt {
        -ipAddress: String
        -failedCount: Integer
        -blockedUntil: DateTime
        +isBlocked(now: DateTime) Boolean
        +recordFailure(now: DateTime) void
        +reset() void
    }
    User "1" *-- "0..*" Session : holds
    User "1" *-- "0..*" ResetOtp : requests
```

`User` is the same class shown in Section 2, not a separate authentication user type. Passwords are stored as salted hashes. Reset OTPs are six-digit, single-use codes valid for 20 minutes, and sessions expire after 30 minutes of inactivity or on logout. `LoginAttempt` has no association with `User` because blocking is based on IP address regardless of the email entered. Five consecutive failed login attempts trigger a 15-minute block, and a successful login resets the count (`REQ-AUTH-3` to `6`).

Deleting a registered user, after password confirmation, removes their active financial and authentication data, including sessions and OTPs. The SRS requires permanent erasure within 30 days; retained backups must also respect that deadline. This is different from deleting a financial `Account`.

## 4. Application Service Class Diagram

Application services handle operations that span multiple domain objects, permission checks, or database transactions. The operations below cover the main use cases; all user-data operations take the authenticated user's ID. List, report, and export operations accept filters and pagination settings where specified in the SRS.

```mermaid
classDiagram
    direction TB
    class AuthService {
        +register(email: String, password: String, currency: String) User
        +login(email: String, password: String, ip: String) Session
        +logout(sessionId: String) void
        +requestOtp(email: String) void
        +resetPassword(email: String, otp: String, password: String) void
        +deleteUser(userId: UUID, password: String) void
    }
    class AccountService {
        +listWithBalances(userId: UUID) AccountSummary[*]
        +create(userId: UUID, accountData: AccountInput) Account
        +update(userId: UUID, accountId: UUID, changes: AccountInput) Account
        +archive(userId: UUID, accountId: UUID) Account
        +delete(userId: UUID, accountId: UUID) void
    }
    class RecordService {
        +list(userId: UUID, filters: RecordFilter) RecordPage
        +create(userId: UUID, recordData: RecordInput) RecordResult
        +update(userId: UUID, recordId: UUID, changes: RecordInput) RecordResult
        +delete(userId: UUID, recordId: UUID) void
    }
    class CategoryService {
        +seedDefaults(userId: UUID) void
        +list(userId: UUID) Category[*]
        +create(userId: UUID, categoryData: CategoryInput) Category
        +rename(userId: UUID, categoryId: UUID, name: String) Category
        +deleteAndReassign(userId: UUID, categoryId: UUID, targetId: UUID) void
    }
    class BudgetService {
        +listWithStatus(userId: UUID) BudgetSummary[*]
        +setBudget(userId: UUID, categoryId: UUID, amount: Money) Budget
        +deleteBudget(userId: UUID, budgetId: UUID) void
        +checkStatusChange(userId: UUID, categoryId: UUID) BudgetStatus
    }
    class ReportService {
        +getDashboard(userId: UUID) DashboardSummary
        +getMonthlyReport(userId: UUID, year: Integer, month: Integer, accountIds: UUID[*]) MonthlyReport
        +getYearlyReport(userId: UUID, year: Integer, accountIds: UUID[*]) YearlyReport
    }
    class ExportService {
        +exportCsv(userId: UUID, filters: RecordFilter) Bytes
        +exportPdf(userId: UUID, reportOptions: ReportFilter) Bytes
    }
    AuthService ..> CategoryService : seed defaults
    RecordService ..> BudgetService : check alerts
    ExportService ..> ReportService : report data
```

For an expense create or edit, `RecordService` compares affected budget statuses before and after saving the record within the same transaction, returning an alert only when a budget moves to Warning or Overspent. Record edits and deletions account for both the old and new effects on balances. Account deletion and category reassignment are also transactional; unresolved transfer and budget deletion rules are listed in Section 6.

## 5. Supporting Classes and Layer Mapping

Controllers, repositories, and technical services follow the same pattern across all features. The record module below illustrates this layout, and the table lists the matching classes for the other features.

```mermaid
classDiagram
    direction TB
    class RecordController {
        +list(request: HttpRequest) HttpResponse
        +create(request: HttpRequest) HttpResponse
        +update(request: HttpRequest) HttpResponse
        +delete(request: HttpRequest) HttpResponse
    }
    class RecordService {
        +create(userId: UUID, recordData: RecordInput) RecordResult
        +update(userId: UUID, recordId: UUID, changes: RecordInput) RecordResult
        +delete(userId: UUID, recordId: UUID) void
        +list(userId: UUID, filters: RecordFilter) RecordPage
    }
    class RecordRepository {
        +findByFilter(userId: UUID, filters: RecordFilter) Record[*]
        +findById(userId: UUID, recordId: UUID) Record
        +save(record: Record) Record
        +delete(userId: UUID, recordId: UUID) void
    }
    class Record
    class AccountRepository
    class CategoryRepository
    class BudgetService
    RecordController ..> RecordService
    RecordService ..> RecordRepository
    RecordService ..> AccountRepository
    RecordService ..> CategoryRepository
    RecordService ..> BudgetService
    RecordService ..> Record
    RecordRepository ..> Record : maps
```

The classes shown here are the same classes named in the other diagrams.

| Feature | Controller | Service | Repositories or technical services used |
|---|---|---|---|
| Authentication (3.1) | AuthController | AuthService | UserRepository, ResetOtpRepository, LoginAttemptRepository, SessionStore, PasswordHasher, EmailService, CategoryService |
| Accounts (3.2) | AccountController | AccountService | AccountRepository, RecordRepository |
| Records (3.3) | RecordController | RecordService | RecordRepository, AccountRepository, CategoryRepository, BudgetService |
| Categories (3.4) | CategoryController | CategoryService | CategoryRepository, RecordRepository, BudgetRepository |
| Budgets (3.5) | BudgetController | BudgetService | BudgetRepository, CategoryRepository, RecordRepository |
| Reports (3.6) | ReportController | ReportService | AccountRepository, RecordRepository, CategoryRepository, BudgetRepository |
| Export (3.7) | ExportController | ExportService | RecordRepository, ReportService, CsvExporter, PdfExporter |

Each controller handles HTTP input and output and delegates to its service. Repositories run ownership-scoped reads and writes against PostgreSQL, including lookups by user and resource ID, filtered record queries, inserts/updates, and permitted deletes. A shared database transaction manager coordinates changes across repositories. Middleware handles authenticated sessions, rate limits, CSRF checks, and standard API errors. These classes belong to the presentation or data/infrastructure layers rather than the domain model.

## 6. Open Issues and Working Assumptions

| SRS reference | Open issue | Provisional assumption |
|---|---|---|
| Appendix B.4, REQ-REC-1 to 2 | Mandatory record category in the ERD does not fit transfers. | `Record` to `Category` multiplicity is `0..1`, with a category required only for income and expenses. |
| REQ-ACC-4, BR-2 | Deleting either participating account in a transfer has undefined financial consequences. | Keep primary-account composition for now; block deletion of accounts with linked transfers and offer archiving until the deletion policy is agreed. |
| REQ-CAT-3, REQ-BGT-1 | Deleting the category associated with a budget and possible reassignment conflicts are unspecified. | Use association rather than composition. Do not automatically delete or reassign a budget; block category deletion while a budget is attached until review. |
| REQ-REC-8, REQ-BGT-2, I-12 | Upcoming records and the exact calendar boundary for budget/report calculations need clarification. | Recalculate balances using the current application date, excluding upcoming records from actual spending totals pending review. |
| REQ-ACC-4, REQ-RPT-1 | Archived-account treatment in aggregate reports and net worth needs confirmation. | Keep archived accounts and their records; confirm the aggregation policy. |
| REQ-AUTH-4, I-11 | OTP retry limits, replacement OTPs, and post-reset session invalidation need confirmation. | Keep OTP attempt tracking in the model; finalize the security rules before implementation. |
| SRS 2.5, I-5 | Node.js with Express.js is a proposed change to the allowed stack. | Use the technology-neutral class model; confirm the stack revision before finalizing implementation. |

The SRS remains the requirements baseline. These assumptions are listed here so the team can review them without changing requirements implicitly.
