# Netleft: All-Classes Connection One-Sheet

**Project:** Netleft (Personal Finance and Expense Tracker, CSC211)  
**Version:** 1.1 (Design reference one-sheet)  
**Date:** 23 December 2026  
**Prepared by:** Mostafa Ahmed (320240015), Karim Hassan (320240020), Abdulrahman Salem (320240133)  
**Companion documents:** [System Architecture](./Netleft_System_Architecture.md) and [UML Class Diagrams](./Netleft_Class_Diagrams.md)

This one-sheet maps every class in Netleft across all four architectural layers (Presentation, Application, Data and Infrastructure, and Domain) and shows all structural and dependency connections in standard UML 2.5 notation. Attribute and operation signatures are detailed in [Netleft_Class_Diagrams.md](./Netleft_Class_Diagrams.md).

```mermaid
classDiagram
    direction LR

    namespace Presentation {
        class AuthController {
            <<controller>>
        }
        class AccountController {
            <<controller>>
        }
        class RecordController {
            <<controller>>
        }
        class CategoryController {
            <<controller>>
        }
        class BudgetController {
            <<controller>>
        }
        class ReportController {
            <<controller>>
        }
        class ExportController {
            <<controller>>
        }
    }

    namespace Application {
        class AuthService {
            <<service>>
        }
        class AccountService {
            <<service>>
        }
        class RecordService {
            <<service>>
        }
        class CategoryService {
            <<service>>
        }
        class BudgetService {
            <<service>>
        }
        class ReportService {
            <<service>>
        }
        class ExportService {
            <<service>>
        }
    }

    namespace Domain {
        class User {
            <<entity>>
        }
        class Session {
            <<entity>>
        }
        class ResetOtp {
            <<entity>>
        }
        class LoginAttempt {
            <<entity>>
        }
        class Account {
            <<entity>>
        }
        class Record {
            <<entity>>
        }
        class Category {
            <<entity>>
        }
        class Budget {
            <<entity>>
        }
        class Money {
            <<dataType>>
        }
        class AccountType {
            <<enumeration>>
        }
        class RecordType {
            <<enumeration>>
        }
        class CategoryType {
            <<enumeration>>
        }
        class BudgetStatus {
            <<enumeration>>
        }
    }

    namespace DataAndInfrastructure {
        class TransactionManager {
            <<infrastructure>>
        }
        class UserRepository {
            <<repository>>
        }
        class ResetOtpRepository {
            <<repository>>
        }
        class LoginAttemptRepository {
            <<repository>>
        }
        class AccountRepository {
            <<repository>>
        }
        class RecordRepository {
            <<repository>>
        }
        class CategoryRepository {
            <<repository>>
        }
        class BudgetRepository {
            <<repository>>
        }
        class SessionStore {
            <<infrastructure>>
        }
        class PasswordHasher {
            <<infrastructure>>
        }
        class EmailService {
            <<infrastructure>>
        }
        class CsvExporter {
            <<infrastructure>>
        }
        class PdfExporter {
            <<infrastructure>>
        }
    }

    AuthController ..> AuthService
    AccountController ..> AccountService
    RecordController ..> RecordService
    CategoryController ..> CategoryService
    BudgetController ..> BudgetService
    ReportController ..> ReportService
    ExportController ..> ExportService

    AuthService ..> CategoryService : seed defaults
    RecordService ..> BudgetService : check alerts
    ExportService ..> ReportService : report data

    User "1" *-- "0..*" Session : holds
    User "1" *-- "0..*" ResetOtp : requests
    User "1" *-- "0..8" Account : owns
    User "1" *-- "1..*" Category : defines
    Account "1" *-- "0..*" Record : primary
    Record "0..*" --> "0..1" Account : destination
    Category "0..1" -- "0..*" Record : classifies
    Category "1" -- "0..1" Budget : sets limit

    Account ..> Money
    Account ..> AccountType
    Record ..> Money
    Record ..> RecordType
    Category ..> CategoryType
    Budget ..> Money
    Budget ..> BudgetStatus

    AuthService ..> UserRepository
    AuthService ..> ResetOtpRepository
    AuthService ..> LoginAttemptRepository
    AuthService ..> SessionStore
    AuthService ..> PasswordHasher
    AuthService ..> EmailService
    AuthService ..> TransactionManager

    AccountService ..> AccountRepository
    AccountService ..> RecordRepository
    AccountService ..> TransactionManager

    RecordService ..> RecordRepository
    RecordService ..> AccountRepository
    RecordService ..> CategoryRepository
    RecordService ..> TransactionManager

    CategoryService ..> CategoryRepository
    CategoryService ..> RecordRepository
    CategoryService ..> BudgetRepository
    CategoryService ..> TransactionManager

    BudgetService ..> BudgetRepository
    BudgetService ..> CategoryRepository
    BudgetService ..> RecordRepository

    ReportService ..> AccountRepository
    ReportService ..> RecordRepository
    ReportService ..> CategoryRepository
    ReportService ..> BudgetRepository

    ExportService ..> RecordRepository
    ExportService ..> CsvExporter
    ExportService ..> PdfExporter

    UserRepository ..> User : maps
    ResetOtpRepository ..> ResetOtp : maps
    LoginAttemptRepository ..> LoginAttempt : maps
    AccountRepository ..> Account : maps
    RecordRepository ..> Record : maps
    CategoryRepository ..> Category : maps
    BudgetRepository ..> Budget : maps
    SessionStore ..> Session : persists
```

## Quick Connection Summary

- **Layer count:** 40 classes across 4 namespaces (7 controllers, 7 application services, 8 domain entities, 1 data type, 4 enumerations, 7 repositories, 6 infrastructure services).
- **Dependency direction:** Strictly acyclic from Presentation to Application to Data/Infrastructure and Domain; Domain classes have zero outward dependencies to HTTP, SQL, or external libraries.
- **UML 2.5 notation:** Filled diamond (`*--`) = composition; solid line (`--` / `-->`) = association (open arrow indicates navigability); dashed open arrow (`..>`) = dependency.
