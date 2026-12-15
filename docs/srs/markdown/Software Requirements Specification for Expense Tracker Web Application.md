# Software Requirements Specification for Expense Tracker Web Application

**Version:** 0.2 (draft)\
**Prepared by:** \[Team members\]\
**Organization:** \[Course / University\]\
**Date created:** November 24, 2026\
**Template:** Karl E. Wiegers SRS template

## Revision History

| Name | Date | Reason for changes | Version |
| :-- | :-- | :-- | :-- |
| \[Team\] | \[date\] | Initial draft | 0.1 |
| \[Team\] | 2026-11-24 | Restructured to match template; scoped as a subset of BudgetBakers Wallet; added accounts, income and transfers; made requirements measurable; resolved inconsistencies | 0.2 |

## 1. Introduction

### 1.1 Purpose

This SRS specifies the requirements for release 1.0 of the Expense Tracker Web Application (ET), a browser-based personal finance tool for recording income and expenses, organizing them by account and category, tracking monthly budgets, and viewing reports. The product is modeled on a deliberately limited subset of the features of the BudgetBakers Wallet application and is developed as a demonstration project for a Software Engineering course. This SRS covers the whole of release 1.0; mobile apps, premium features and bank integrations are excluded (see Section 1.4).

### 1.2 Document Conventions

- Functional requirements are identified as **REQ-\<FEATURE>-\<n>** (for example, REQ-REC-3). Business rules are identified as **BR-\<n>**.
- Every requirement carries its own priority: **H** (High, release cannot ship without it), **M** (Medium, expected in release 1.0), **L** (Low, include if schedule permits).
- The word *shall* marks a mandatory requirement. *TBD* marks information not yet available; each TBD is tracked in Appendix C.
- Each requirement is written to be testable: it states a condition, a response and, where relevant, a measurable limit.

### 1.3 Intended Audience and Reading Suggestions

| Reader | Suggested sections |
| :-- | :-- |
| Project managers | 1, 2 and Appendix C |
| Developers | 2.5, 3, 4, 5 and Appendix B |
| Testers | 3 (every requirement), 5 and Section 1.2 conventions |
| Instructors / reviewers | All sections; start with 1.4 and 2 |
| End users | 2 and 3 |

The document is organized as follows: Section 2 describes the product in general terms; Section 3 specifies functional requirements by feature; Section 4 specifies external interfaces; Section 5 specifies nonfunctional requirements; Section 6 lists other requirements; the appendices contain a glossary, analysis models and an issues list.

### 1.4 Project Scope

ET helps individuals gain awareness of and control over their spending. Its objectives are to let a user (1) record every income, expense and transfer in under 30 seconds, (2) see where money goes through charts and summaries, and (3) be warned before exceeding a self-set budget.

Because ET is a course demo, only a subset of Wallet-style functionality is in scope:

| In scope (release 1.0) | Out of scope (not planned for 1.0) |
| :-- | :-- |
| User registration, login, password reset | Mobile apps (iOS, Android) and offline mode |
| Multiple accounts (cash, bank, card, savings) in one currency | Multi-currency and exchange rates |
| Income, expense and transfer records | Bank synchronization and automatic import |
| Predefined and custom categories | Labels, photos, location and recurring or planned payments |
| Monthly budgets per category with alerts | Shared accounts and multi-user access |
| Dashboard, monthly and yearly reports | Savings goals, debt tracking, premium subscription |
| CSV and PDF export | Multi-language UI, admin console |

### 1.5 References

1. ISO/IEC/IEEE 29148:2018, *Systems and software engineering – Life cycle processes – Requirements engineering* (supersedes IEEE 830-1998).
2. K. Wiegers, *Software Requirements Specification template*, 2002.
3. BudgetBakers, *Wallet* application, https://budgetbakers.com (used only as a feature reference; no internal documentation was used).
4. Flask documentation, https://flask.palletsprojects.com.
5. Tailwind CSS documentation, https://tailwindcss.com/docs.
6. Chart.js documentation, https://www.chartjs.org/docs.
7. Microsoft REST API Guidelines, https://github.com/microsoft/api-guidelines.
8. OWASP Application Security Verification Standard (ASVS) 4.0.

## 2. Overall Description

### 2.1 Product Perspective

ET is a new, self-contained product; it replaces no existing system. It is a single-page-style web front end that talks to a Python (Flask) backend through a REST API over HTTPS, and the backend persists data in a relational database. It sends email through an external SMTP service. Components: *Browser client* → *REST API (Flask)* → *Relational database*; *REST API* → *SMTP service*.

### 2.2 Product Features

- **User authentication:** registration, login, logout, password reset, account deletion
- **Account management:** create and manage financial accounts with balances
- **Record management:** income, expense and transfer records with filtering
- **Category management:** predefined and custom categories
- **Budgets and alerts:** monthly category budgets with threshold notifications
- **Dashboard and reports:** summary view, bar and pie charts, monthly and yearly reports
- **Data export:** CSV and PDF

### 2.3 User Classes and Characteristics

| User class | Characteristics | Priority |
| :-- | :-- | :-- |
| Registered user (favored) | Individual managing personal finances; basic financial literacy; uses a laptop or phone browser, a few times per week; no technical expertise | Primary |
| Visitor (unauthenticated) | Can see only the landing, registration, login and reset pages | Secondary |

No administrator class exists in release 1.0 (see BR-3 and Issue I-2).

### 2.4 Operating Environment

- **Client:** current and previous major versions of Chrome, Firefox, Edge and Safari, with JavaScript enabled; viewport widths from 360 px to 1920 px.
- **Server:** Linux (Ubuntu LTS), Python 3.11 or later, Flask.
- **Database:** PostgreSQL or MySQL in production; SQLite permitted for local development and automated tests only.

### 2.5 Design and Implementation Constraints

- All client-server communication shall use HTTPS (TLS 1.2 or later).
- The backend shall be implemented in Python with Flask (team decision); the UI shall use Tailwind CSS and Chart.js.
- The production database shall support concurrent writes from at least 1,000 simultaneous users, which excludes SQLite in production.
- Monetary amounts shall be stored as fixed-point decimals or integer minor units, never as binary floating point.
- The system shall follow GDPR-like principles: data minimization, user access to their data, and deletion on request.
- The project is bounded by a single academic term; features marked L may be dropped.

### 2.6 User Documentation

- Online user guide covering every feature in Section 3 (delivered with release 1.0).
- FAQ page (delivered with release 1.0).
- Contextual help text on forms (delivered with release 1.0).
- Video tutorials (optional; not part of release 1.0).

### 2.7 Assumptions and Dependencies

- Users have a stable internet connection and a supported browser.
- All of a user’s accounts use one currency, chosen at registration.
- An SMTP provider is available for password-reset and budget-alert emails (provider TBD, Issue I-3).
- Chart.js and a PDF generation library are available under licenses compatible with the course project.
- If any assumption fails (for example, no SMTP provider is available), REQ-AUTH-4 and REQ-BGT-5 cannot be fulfilled as written.

## 3. System Features

### 3.1 User Authentication

#### 3.1.1 Description and Priority

Secure registration, login, logout, session handling, password reset and account deletion. **Priority: High.**

#### 3.1.2 Stimulus/Response Sequences

- Visitor submits registration form → system validates, creates user with default categories, logs the user in.
- User submits valid credentials → system creates a session and shows the dashboard.
- User submits invalid credentials → system shows a generic error without revealing which field was wrong.
- User requests password reset → system emails a single-use link.

#### 3.1.3 Functional Requirements

| ID | Requirement | Priority |
| :-- | :-- | :-- |
| REQ-AUTH-1 | The system shall allow a visitor to register with a unique email address, a password and a currency code. Duplicate emails shall be rejected with an error message. | H |
| REQ-AUTH-2 | The system shall require passwords of at least 8 characters containing at least one letter and one digit, and shall reject weaker passwords with an explanatory message. | H |
| REQ-AUTH-3 | The system shall store passwords only as salted hashes produced by bcrypt or Argon2; plaintext passwords shall never be stored or logged. | H |
| REQ-AUTH-4 | The system shall email a password-reset link that is single-use and expires after 60 minutes. | H |
| REQ-AUTH-5 | The system shall temporarily block login for 15 minutes after 5 consecutive failed attempts for the same email. | M |
| REQ-AUTH-6 | The system shall end a session after 30 minutes of inactivity and when the user logs out. | H |
| REQ-AUTH-7 | The system shall let a logged-in user delete their account after re-entering the password, and shall permanently erase all of that user’s data within 30 days. | M |

### 3.2 Account Management

#### 3.2.1 Description and Priority

A user organizes money into accounts (for example, wallet cash, checking, credit card, savings), each with its own balance. **Priority: High.**

#### 3.2.2 Stimulus/Response Sequences

- User fills in the new-account form → system creates the account and shows it with its opening balance.
- User opens the accounts page → system lists each account with its current balance and the total across accounts.

#### 3.2.3 Functional Requirements

| ID | Requirement | Priority |
| :-- | :-- | :-- |
| REQ-ACC-1 | The system shall let a user create an account with a name (1–50 characters, unique per user), a type (cash, bank, card or savings) and an opening balance. | H |
| REQ-ACC-2 | The system shall let a user rename an account or change its type. | M |
| REQ-ACC-3 | The current balance of an account shall equal its opening balance plus income and incoming transfers minus expenses and outgoing transfers, and shall be recalculated whenever a record is added, edited or deleted. | H |
| REQ-ACC-4 | The system shall allow deleting an account only after the user confirms that all of its records will also be deleted; the system shall allow archiving as an alternative that hides the account but keeps its records. | M |
| REQ-ACC-5 | The system shall limit each user to 20 accounts. | L |

### 3.3 Record Management

#### 3.3.1 Description and Priority

Core function: create, view, edit, delete and filter income, expense and transfer records. **Priority: High.**

#### 3.3.2 Stimulus/Response Sequences

- User submits the add-record form → system validates, stores the record, updates the account balance and refreshes the dashboard.
- User submits invalid data → system keeps the form contents and shows a message next to each invalid field.
- User applies filters → system shows only matching records, newest first, 20 per page.

#### 3.3.3 Functional Requirements

| ID | Requirement | Priority |
| :-- | :-- | :-- |
| REQ-REC-1 | The system shall let a user add an expense or income record with date, amount, account, category and an optional note (up to 255 characters). | H |
| REQ-REC-2 | The system shall let a user add a transfer between two different accounts of the same user; a transfer shall not count as income or expense in budgets or reports. | M |
| REQ-REC-3 | The system shall let a user edit any field of an existing record and shall update affected balances. | H |
| REQ-REC-4 | The system shall let a user delete a record after confirmation and shall update affected balances. | H |
| REQ-REC-5 | The system shall validate that the amount is greater than 0, has at most 2 decimal places and does not exceed 999,999,999.99, and that the date is a valid calendar date. | H |
| REQ-REC-6 | The system shall filter the record list by date range, account, category, record type and free-text search of the note, and shall combine filters with logical AND. | H |
| REQ-REC-7 | The system shall list records sorted by date descending by default, with 20 records per page, and shall let the user sort by amount. | M |
| REQ-REC-8 | Records dated in the future shall be allowed and shall be flagged as upcoming; they shall not affect balances until their date arrives. | L |

### 3.4 Category Management

#### 3.4.1 Description and Priority

Categories group records for budgets and reports. **Priority: Medium.**

#### 3.4.2 Stimulus/Response Sequences

- New user registers → system creates a default set of categories.
- User deletes a category that has records → system asks which category to reassign them to, then deletes it.

#### 3.4.3 Functional Requirements

| ID | Requirement | Priority |
| :-- | :-- | :-- |
| REQ-CAT-1 | The system shall provide at least 10 predefined expense categories (for example, Food, Transport, Housing, Health) and 3 predefined income categories (for example, Salary, Gifts, Other). | M |
| REQ-CAT-2 | The system shall let a user create, rename and delete custom categories, with names unique per user and record type. | M |
| REQ-CAT-3 | When a category with records is deleted, the system shall require the user to reassign those records to another category of the same type. | M |
| REQ-CAT-4 | The system shall not allow deletion of the predefined category “Other”. | L |

### 3.5 Budgets and Alerts

#### 3.5.1 Description and Priority

Users set a monthly spending limit per expense category and are warned as spending approaches and passes the limit. **Priority: Medium.**

#### 3.5.2 Stimulus/Response Sequences

- User saves a budget for a category → system shows spent, remaining and percentage used for the current month.
- A new expense raises a category to 90% or more of its budget → system shows an in-app warning and sends an email.
- A new expense raises a category to 100% or more → system shows an in-app overspend alert and sends an email.

#### 3.5.3 Functional Requirements

| ID | Requirement | Priority |
| :-- | :-- | :-- |
| REQ-BGT-1 | The system shall let a user set, edit and delete a monthly budget amount (greater than 0) for each expense category; one budget per category. | M |
| REQ-BGT-2 | Spending for a budget shall be the sum of expense records in that category, across all accounts, within the calendar month; transfers and income shall be excluded. | M |
| REQ-BGT-3 | The system shall display, for each budget, the amount spent, the amount remaining (negative when overspent) and the percentage used. | M |
| REQ-BGT-4 | The system shall show an in-app notification when spending first reaches 90% of a budget in a month (warning) and again when it first reaches 100% (overspent). | M |
| REQ-BGT-5 | The system shall send an email for each notification in REQ-BGT-4 unless the user has disabled email alerts in settings. | L |
| REQ-BGT-6 | Each threshold notification shall be generated at most once per budget per month, and spending counters shall reset at the start of each calendar month in the user’s time zone. | M |

### 3.6 Dashboard and Reports

#### 3.6.1 Description and Priority

Visual summaries of financial activity. **Priority: Medium.**

#### 3.6.2 Stimulus/Response Sequences

- User opens the dashboard → system shows current-month totals, account balances and top categories.
- User selects a month or year on the reports page → system renders charts and totals for that period.

#### 3.6.3 Functional Requirements

| ID | Requirement | Priority |
| :-- | :-- | :-- |
| REQ-RPT-1 | The dashboard shall show, for the current month, total income, total expenses, net amount, each account’s balance, and the five categories with the highest spending. | M |
| REQ-RPT-2 | The reports page shall show a pie chart of expenses by category and a bar chart of income versus expenses, for a selected month or year. | M |
| REQ-RPT-3 | The reports page shall support monthly reports (bars per day) and yearly reports (bars per month). | M |
| REQ-RPT-4 | The reports page shall let the user restrict a report to one or more accounts. | L |
| REQ-RPT-5 | When no data exists for the selected period, the system shall display an empty-state message instead of an empty chart. | L |

### 3.7 Data Export

#### 3.7.1 Description and Priority

Users can download their data. **Priority: Low.**

#### 3.7.2 Stimulus/Response Sequences

- User chooses a date range and format, then clicks Export → system generates the file and the browser downloads it.

#### 3.7.3 Functional Requirements

| ID | Requirement | Priority |
| :-- | :-- | :-- |
| REQ-EXP-1 | The system shall export the records matching the current filters to a UTF-8 CSV file with columns date, type, account, category, amount and note. | L |
| REQ-EXP-2 | The system shall export the currently selected report (totals and charts) as a PDF. | L |
| REQ-EXP-3 | Export of up to 10,000 records shall complete within 10 seconds. | L |

## 4. External Interface Requirements

### 4.1 User Interfaces

- **Pages:** landing, registration, login, password reset, dashboard, records list, add/edit record form, accounts, categories, budgets, reports, settings.
- **Common elements:** top navigation bar on every authenticated page, toast notifications for success and errors, modal dialogs for destructive confirmations, a notification indicator for budget alerts.
- **Behavior:** layouts shall be responsive from 360 px to 1920 px wide; forms shall show validation errors beside the field; error messages shall be in plain language without technical codes.
- **Standards:** Tailwind CSS utility styling; WCAG 2.1 level AA contrast and keyboard operability for all forms. Detailed screen designs belong in a separate UI specification (TBD, Issue I-4).

### 4.2 Hardware Interfaces

None. The product runs in a browser on any device that supports the browsers in Section 2.4.

### 4.3 Software Interfaces

| Interface | Purpose | Data exchanged |
| :-- | :-- | :-- |
| Relational database (PostgreSQL or MySQL) | Persistent storage | Users, accounts, categories, records, budgets, notifications |
| SMTP email service | Password reset and alerts | Recipient address, subject, message body |
| Chart.js (client library) | Rendering charts | Aggregated totals per category and period |
| PDF and CSV generation libraries | Export | Records and report data |

### 4.4 Communications Interfaces

- The client and backend shall communicate through a REST API using JSON over HTTPS (TLS 1.2 or later); plain HTTP requests shall be redirected to HTTPS.
- The API shall use standard HTTP status codes and a consistent JSON error format.
- The API shall limit each client to 100 requests per minute and respond with HTTP 429 beyond that.
- Session cookies shall be marked Secure, HttpOnly and SameSite=Lax.

## 5. Other Nonfunctional Requirements

### 5.1 Performance Requirements

- **NFR-PERF-1:** The dashboard shall load within 3 seconds (95th percentile) for a user with 12 months of data and up to 5,000 records on a 10 Mbps connection.
- **NFR-PERF-2:** At least 95% of API requests shall complete in under 500 ms with 1,000 concurrent users, verified by load testing.
- **NFR-PERF-3:** Adding a record shall be reflected in the record list and balances within 1 second of submission.

*Rationale:* fast feedback keeps data entry quick, which drives the product objective of recording a transaction in under 30 seconds.

### 5.2 Safety Requirements

- **NFR-SAF-1:** The system shall back up the database daily and retain backups for 14 days (recovery point objective 24 hours).
- **NFR-SAF-2:** The system shall be restorable from backup within 4 hours (recovery time objective), verified by a restore test before release.
- **NFR-SAF-3:** Deleting a record, account or category shall require explicit user confirmation.

### 5.3 Security Requirements

- **NFR-SEC-1:** All data in transit shall be encrypted with TLS 1.2 or later.
- **NFR-SEC-2:** Passwords shall be hashed as in REQ-AUTH-3.
- **NFR-SEC-3:** Every API request that reads or changes user data shall verify that the authenticated user owns the data (see BR-1).
- **NFR-SEC-4:** The system shall protect against the OWASP Top 10 risks relevant to the design, in particular SQL injection (parameterized queries or ORM only), cross-site scripting (output escaping) and cross-site request forgery (anti-CSRF tokens).
- **NFR-SEC-5:** The application shall collect only the data needed to operate (email, password hash, currency, financial records) and shall not share it with third parties.

### 5.4 Software Quality Attributes

**Relative priorities** (highest first): security and data correctness, then usability, then performance, then maintainability, then portability. Where they conflict, for example a fast cache that could show a stale balance, correctness wins over speed; ease of use for first-time users wins over feature density.

- **Correctness:** balances and report totals shall match the underlying records exactly (no rounding drift); verified by automated tests covering at least 90% of balance and budget calculation code.
- **Usability:** a first-time user shall be able to register and add a first expense within 3 minutes without help, verified with at least 5 test participants; the add-record form shall need no more than 5 user inputs for a typical expense.
- **Reliability / availability:** the service shall be available at least 99% of each month, excluding announced maintenance.
- **Maintainability:** the codebase shall be modular (separate layers for routes, services and data access) with at least 80% automated test coverage overall and a documented REST API.
- **Portability:** the application shall work on the browsers in Section 2.4 without browser-specific code paths.
- **Accessibility:** WCAG 2.1 AA, as in Section 4.1.

### 5.5 Business Rules

- **BR-1:** A user may view and modify only their own accounts, categories, records and budgets.
- **BR-2:** Transfers shall move money between a user’s own accounts and shall never change total net worth.
- **BR-3:** Release 1.0 provides no administrator interface; operators shall not have any feature to view or edit users’ financial data through the application.
- **BR-4:** Each user has exactly one currency; all amounts are shown in that currency.
- **BR-5:** Budgets apply per calendar month and are not carried over to the next month.

## 6. Other Requirements

- **Appearance:** the application shall offer a light and a dark theme, selectable in settings and defaulting to the browser preference (priority L).
- **Internationalization:** the UI shall be in English only, but all user-facing text shall be kept in resource files so that translation can be added later; dates shall display in the user’s locale.
- **Legal:** the application shall provide a privacy notice and terms of use accepted at registration.
- **Database:** schema changes shall be managed through versioned migrations.

## Appendix A: Glossary

| Term | Definition |
| :-- | :-- |
| Account | A place where the user holds money (cash, bank, card, savings) with its own balance. |
| Balance | Opening balance plus income and incoming transfers minus expenses and outgoing transfers. |
| Budget | The maximum amount a user plans to spend in one expense category during one calendar month. |
| Category | A label such as Food or Salary used to group records. |
| Dashboard | The main summary page shown after login. |
| Expense / Income | A record of money leaving or entering an account. |
| Record | Any income, expense or transfer entry. |
| Transfer | A movement of money between two accounts of the same user. |
| REST | Representational State Transfer, an architectural style for web APIs. |
| SMTP | Simple Mail Transfer Protocol, used to send email. |
| SRS | Software Requirements Specification. |
| TLS | Transport Layer Security, the encryption used by HTTPS. |
| WCAG | Web Content Accessibility Guidelines. |

## Appendix B: Analysis Models

The diagrams below are still to be drawn (use case diagram, ER diagram, state diagram for budget alerts). The core data entities and relationships are:

| Entity | Key attributes | Relationships |
| :-- | :-- | :-- |
| User | id, email, password hash, currency, time zone | owns many Accounts, Categories, Budgets, Notifications |
| Account | id, name, type, opening balance, archived flag | belongs to one User; has many Records |
| Category | id, name, type (income or expense), predefined flag | belongs to one User; has many Records and at most one Budget |
| Record | id, type, date, amount, note | belongs to one Account and one Category; a transfer references a second (destination) Account |
| Budget | id, monthly amount | belongs to one expense Category |
| Notification | id, kind (warning or overspent), month, created at, read flag | belongs to one User and one Budget |

**Budget alert states (per budget, per month):** Under 90% → Warning (at ≥ 90%) → Overspent (at ≥ 100%); the state returns to Under 90% when the month rolls over or when edits or deletions bring spending back below 90%.

## Appendix C: Issues List

| ID | Issue | Owner | Status |
| :-- | :-- | :-- | :-- |
| I-1 | Exact chart styles and colors | \[UI lead\] | Open |
| I-2 | Confirm that no admin role is needed in 1.0 (course demo); if one is needed, define its permissions consistently with BR-3 | \[Team\] | Open |
| I-3 | Select the email provider (affects REQ-AUTH-4 and REQ-BGT-5) | \[Backend lead\] | Open |
| I-4 | Final UI styling rules and screen designs (separate UI specification) | \[UI lead\] | Open |
| I-5 | Choose production database (PostgreSQL or MySQL) | \[Backend lead\] | Open |
| I-6 | Choose PDF generation library | \[Backend lead\] | Open |
| I-7 | Confirm the in-scope subset of Wallet features with the instructor | \[Team\] | Open |
| I-8 | Draw use case, ER and state diagrams for Appendix B | \[Team\] | Open |
