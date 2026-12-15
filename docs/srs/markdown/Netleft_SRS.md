# Software Requirements Specification

## for

# Netleft

**Version:** 1.0 (draft for team review)  
**Prepared by:** [Team members]  
**Organization:** [Course / University]  
**Date created:** 2026-11-24  
**Template:** Karl E. Wiegers, *Software Requirements Specification* template (2002)

---

## Table of Contents

1. [Introduction](#1-introduction)
   - [1.1 Purpose](#11-purpose)
   - [1.2 Document Conventions](#12-document-conventions)
   - [1.3 Intended Audience and Reading Suggestions](#13-intended-audience-and-reading-suggestions)
   - [1.4 Project Scope](#14-project-scope)
   - [1.5 References](#15-references)
2. [Overall Description](#2-overall-description)
   - [2.1 Product Perspective](#21-product-perspective)
   - [2.2 Product Features](#22-product-features)
   - [2.3 User Classes and Characteristics](#23-user-classes-and-characteristics)
   - [2.4 Operating Environment](#24-operating-environment)
   - [2.5 Design and Implementation Constraints](#25-design-and-implementation-constraints)
   - [2.6 User Documentation](#26-user-documentation)
   - [2.7 Assumptions and Dependencies](#27-assumptions-and-dependencies)
3. [System Features](#3-system-features)
   - [3.1 User Authentication](#31-user-authentication)
   - [3.2 Account Management](#32-account-management)
   - [3.3 Record Management](#33-record-management)
   - [3.4 Category Management](#34-category-management)
   - [3.5 Budgets and Alerts](#35-budgets-and-alerts)
   - [3.6 Dashboard and Reports](#36-dashboard-and-reports)
   - [3.7 Data Export](#37-data-export)
4. [External Interface Requirements](#4-external-interface-requirements)
   - [4.1 User Interfaces](#41-user-interfaces)
   - [4.2 Hardware Interfaces](#42-hardware-interfaces)
   - [4.3 Software Interfaces](#43-software-interfaces)
   - [4.4 Communications Interfaces](#44-communications-interfaces)
5. [Other Nonfunctional Requirements](#5-other-nonfunctional-requirements)
   - [5.1 Performance Requirements](#51-performance-requirements)
   - [5.2 Safety Requirements](#52-safety-requirements)
   - [5.3 Security Requirements](#53-security-requirements)
   - [5.4 Software Quality Attributes](#54-software-quality-attributes)
   - [5.5 Business Rules](#55-business-rules)
6. [Other Requirements](#6-other-requirements)
- [Appendix A: Glossary](#appendix-a-glossary)
- [Appendix B: Analysis Models](#appendix-b-analysis-models)
  - [B.1 Use Case Diagram](#b1-use-case-diagram)
  - [B.2 Context-Level Data Flow Diagram](#b2-context-level-data-flow-diagram)
  - [B.3 Level-1 Data Flow Diagram](#b3-level-1-data-flow-diagram)
  - [B.4 Entity-Relationship Diagram](#b4-entity-relationship-diagram)
  - [B.5 Sequence Diagrams](#b5-sequence-diagrams)
- [Appendix C: Issues List](#appendix-c-issues-list)

---

## Revision History

| Name | Date | Reason for changes | Version |
| :--- | :--- | :--- | :--- |
| [Team] | [date] | Initial draft | 0.1 |
| [Team] | 2026-11-24 | Restructured to match the template; scoped as a subset of a comparable product; added accounts, income and transfers; made requirements measurable | 0.2 |
| [Team] | 2026-11-24 | Customization: purpose statement no longer names a comparable product; backend stack left open (Java Spring Boot or Python 3.14) with PostgreSQL fixed; video tutorials dropped; OTP-based password reset (20 minutes); login blocking by IP address; 8-account and 64-bit limits; Budgets and Alerts reduced to 3 requirements | 0.3 |
| [Team] | 2026-11-24 | Product named **Netleft**; added use case, context and level-1 DFD, Chen ERD and sequence diagrams (Appendix B); consolidated into a single Markdown document | 1.0 |

---

# 1. Introduction

## 1.1 Purpose

This SRS specifies the requirements for release 1.0 of **Netleft**, a browser-based personal finance application for recording income and expenses, organizing them by account and category, tracking monthly budgets, and viewing reports. The product is developed as a demonstration project for a Software Engineering course. This SRS covers the whole of release 1.0; mobile apps, premium features and bank integrations are excluded (see [Section 1.4](#14-project-scope)).

## 1.2 Document Conventions

- Functional requirements are identified as **REQ-&lt;FEATURE&gt;-&lt;n&gt;** (for example, REQ-REC-3), nonfunctional requirements as **NFR-&lt;AREA&gt;-&lt;n&gt;**, and business rules as **BR-&lt;n&gt;**. Use cases are **UC-&lt;nn&gt;** and sequence diagrams **SD-&lt;n&gt;**.
- Every requirement carries its own priority: **H** (High, release cannot ship without it), **M** (Medium, expected in release 1.0), **L** (Low, include if schedule permits).
- The word *shall* marks a mandatory requirement. *TBD* marks information not yet available; each TBD is tracked in [Appendix C](#appendix-c-issues-list).
- Each requirement is written to be testable: it states a condition, a response and, where relevant, a measurable limit.
- Diagrams are written in [Mermaid](https://mermaid.js.org) and render in GitHub, GitLab, VS Code (with a Mermaid extension) and mermaid.live. Notation is explained in [Appendix B](#appendix-b-analysis-models).

## 1.3 Intended Audience and Reading Suggestions

| Reader | Suggested sections |
| :--- | :--- |
| Project managers | 1, 2 and Appendix C |
| Developers and designers | 2.5, 3, 4, 5 and Appendix B |
| Testers | 3 (every requirement), 5 and the conventions in 1.2 |
| Instructors / reviewers | All sections; start with 1.4, 2 and Appendix B |
| End users | 2 and 3 |

Section 2 describes the product in general terms; Section 3 specifies functional requirements by feature; Section 4 specifies external interfaces; Section 5 specifies nonfunctional requirements; Section 6 lists other requirements. The appendices contain the glossary, the analysis models and the issues list.

## 1.4 Project Scope

Netleft helps individuals gain awareness of and control over their spending. Its objectives are to let a user (1) record every income, expense and transfer in under 30 seconds, (2) see where money goes through charts and summaries, and (3) be warned before exceeding a self-set budget.

Because Netleft is a course demo, only a focused subset of the functionality typical of personal-finance apps is in scope:

| In scope (release 1.0) | Out of scope (not planned for 1.0) |
| :--- | :--- |
| User registration, login, OTP password reset | Mobile apps (iOS, Android) and offline mode |
| Multiple accounts (cash, bank, card, savings) in one currency | Multi-currency and exchange rates |
| Income, expense and transfer records | Bank synchronization and automatic import |
| Predefined and custom categories | Labels, photos, location, recurring and planned payments |
| Monthly budgets per category with in-app alerts | Shared accounts and multi-user access |
| Dashboard, monthly and yearly reports | Savings goals, debt tracking, premium subscription |
| CSV and PDF export | Multi-language UI, admin console, email notifications other than the reset OTP |

## 1.5 References

1. ISO/IEC/IEEE 29148:2018, *Systems and software engineering – Life cycle processes – Requirements engineering* (supersedes IEEE 830-1998).
2. K. Wiegers, *Software Requirements Specification* template, 2002.
3. BudgetBakers, *Wallet* application, <https://budgetbakers.com> (a comparable existing product, used only as a feature reference; no internal documentation was used).
4. Spring Boot reference documentation, <https://docs.spring.io/spring-boot/> (relevant if the Java option is chosen).
5. Python 3.14 documentation, <https://docs.python.org/3.14/> (relevant if the Python option is chosen).
6. PostgreSQL documentation, <https://www.postgresql.org/docs/>.
7. Tailwind CSS documentation, <https://tailwindcss.com/docs>.
8. Chart.js documentation, <https://www.chartjs.org/docs>.
9. Microsoft REST API Guidelines, <https://github.com/microsoft/api-guidelines>.
10. OWASP Application Security Verification Standard (ASVS) 4.0.
11. Mermaid documentation, <https://mermaid.js.org> (diagram syntax).
12. P. Chen, "The Entity-Relationship Model: Toward a Unified View of Data", *ACM TODS* 1(1), 1976 (ER notation used in B.4).

---

# 2. Overall Description

## 2.1 Product Perspective

Netleft is a new, self-contained product; it replaces no existing system. It is a single-page-style web front end that talks to a backend service (Java with Spring Boot or Python 3.14, to be decided) through a REST API over HTTPS, and the backend persists data in a PostgreSQL relational database. It sends email through an external SMTP service, used only to deliver password-reset OTPs. The system context is shown in [B.2](#b2-context-level-data-flow-diagram) and its internal data flows in [B.3](#b3-level-1-data-flow-diagram).

## 2.2 Product Features

- **User authentication:** registration, login, logout, OTP password reset, account deletion
- **Account management:** create and manage financial accounts with balances
- **Record management:** income, expense and transfer records with filtering
- **Category management:** predefined and custom categories
- **Budgets and alerts:** monthly category budgets with in-app status alerts
- **Dashboard and reports:** summary view, bar and pie charts, monthly and yearly reports
- **Data export:** CSV and PDF

## 2.3 User Classes and Characteristics

| User class | Characteristics | Priority |
| :--- | :--- | :--- |
| Registered user (favored) | Individual managing personal finances; basic financial literacy; uses a laptop or phone browser a few times per week; no technical expertise | Primary |
| Visitor (unauthenticated) | Can reach only the landing, registration, login and password-reset pages | Secondary |

No administrator class exists in release 1.0 (see BR-3 and Issue I-2).

## 2.4 Operating Environment

- **Client:** current and previous major versions of Chrome, Firefox, Edge and Safari, with JavaScript enabled; viewport widths from 360 px to 1920 px.
- **Server:** Linux (Ubuntu LTS); Java with Spring Boot or Python 3.14 (final choice open, see Issue I-5).
- **Database:** PostgreSQL in all environments (development, test and production), whichever backend is chosen.

## 2.5 Design and Implementation Constraints

- All client-server communication shall use HTTPS (TLS 1.2 or later).
- The backend shall be implemented either in Java with Spring Boot or in Python 3.14; this choice is open (Issue I-5) and shall be made before design starts. The UI shall use Tailwind CSS and Chart.js.
- The database shall be PostgreSQL for either backend option and shall support concurrent writes from at least 1,000 simultaneous users.
- Monetary amounts shall be stored as signed 64-bit integers in minor units (for example, piastres), never as floating point; no stored amount, balance or total shall exceed the signed 64-bit range (see REQ-REC-5).
- The system shall follow GDPR-like principles: data minimization, user access to their data, and deletion on request.
- The project is bounded by a single academic term; requirements marked L may be dropped.

## 2.6 User Documentation

- Online user guide covering every feature in Section 3 (delivered with release 1.0).
- FAQ page (delivered with release 1.0).
- Contextual help text on forms (delivered with release 1.0).

## 2.7 Assumptions and Dependencies

- Users have a stable internet connection and a supported browser.
- All of a user's accounts use one currency, chosen at registration.
- A single application time zone, set at deployment, defines calendar-month boundaries.
- An SMTP provider is available to deliver password-reset OTP emails (provider TBD, Issue I-3).
- Chart.js and a PDF generation library are available under licenses compatible with the course project.
- If any assumption fails (for example, no SMTP provider is available), REQ-AUTH-4 cannot be fulfilled as written.

---

# 3. System Features

## 3.1 User Authentication

### 3.1.1 Description and Priority

Secure registration, login, logout, session handling, OTP password reset and account deletion. **Priority: High.**

### 3.1.2 Stimulus/Response Sequences

- Visitor submits the registration form → system validates, creates the user with default categories, logs the user in.
- User submits valid credentials → system creates a session and shows the dashboard.
- User submits invalid credentials → system shows a generic error without revealing which field was wrong.
- User requests password reset → system emails a one-time password (OTP); the user enters the OTP and a new password to complete the reset.

See also SD-1 and SD-2 in [B.5](#b5-sequence-diagrams).

### 3.1.3 Functional Requirements

| ID | Requirement | Priority |
| :--- | :--- | :--- |
| REQ-AUTH-1 | The system shall allow a visitor to register with a unique email address, a password and a currency code. Duplicate emails shall be rejected with an error message. | H |
| REQ-AUTH-2 | The system shall require passwords of at least 8 characters containing at least one letter and one digit, and shall reject weaker passwords with an explanatory message. | H |
| REQ-AUTH-3 | The system shall store passwords only as salted hashes produced by bcrypt or Argon2; plaintext passwords shall never be stored or logged. | H |
| REQ-AUTH-4 | When a user requests a password reset, the system shall email a 6-digit one-time password (OTP) to the registered address. The OTP shall be single-use and shall expire 20 minutes after it is issued; the user may set a new password only by entering a valid, unexpired OTP. | H |
| REQ-AUTH-5 | After 5 consecutive failed login attempts from the same IP address, the system shall reject all further login attempts from that IP address for 15 minutes, regardless of the email entered. A successful login from that address resets its failure count. | M |
| REQ-AUTH-6 | The system shall end a session after 30 minutes of inactivity and when the user logs out. | H |
| REQ-AUTH-7 | The system shall let a logged-in user delete their account after re-entering the password, and shall permanently erase all of that user's data within 30 days. | M |

## 3.2 Account Management

### 3.2.1 Description and Priority

A user organizes money into accounts (for example, wallet cash, checking, credit card, savings), each with its own balance. **Priority: High.**

### 3.2.2 Stimulus/Response Sequences

- User fills in the new-account form → system creates the account and shows it with its opening balance.
- User opens the accounts page → system lists each account with its current balance and the total across accounts.

### 3.2.3 Functional Requirements

| ID | Requirement | Priority |
| :--- | :--- | :--- |
| REQ-ACC-1 | The system shall let a user create an account with a name (1–50 characters, unique per user), a type (cash, bank, card or savings) and an opening balance. | H |
| REQ-ACC-2 | The system shall let a user rename an account or change its type. | M |
| REQ-ACC-3 | The current balance of an account shall equal its opening balance plus income and incoming transfers minus expenses and outgoing transfers, and shall be recalculated whenever a record is added, edited or deleted. | H |
| REQ-ACC-4 | The system shall allow deleting an account only after the user confirms that all of its records will also be deleted; the system shall allow archiving as an alternative that hides the account but keeps its records. | M |
| REQ-ACC-5 | The system shall limit each user to a maximum of 8 accounts and shall reject creation of a ninth account with an explanatory message. | L |

## 3.3 Record Management

### 3.3.1 Description and Priority

Core function: create, view, edit, delete and filter income, expense and transfer records. **Priority: High.**

### 3.3.2 Stimulus/Response Sequences

- User submits the add-record form → system validates, stores the record, updates the account balance and refreshes the dashboard (see SD-3 in [B.5](#b5-sequence-diagrams)).
- User submits invalid data → system keeps the form contents and shows a message next to each invalid field.
- User applies filters → system shows only matching records, newest first, 20 per page.

### 3.3.3 Functional Requirements

| ID | Requirement | Priority |
| :--- | :--- | :--- |
| REQ-REC-1 | The system shall let a user add an expense or income record with date, amount, account, category and an optional note (up to 255 characters). | H |
| REQ-REC-2 | The system shall let a user add a transfer between two different accounts of the same user; a transfer shall not count as income or expense in budgets or reports. | M |
| REQ-REC-3 | The system shall let a user edit any field of an existing record and shall update affected balances. | H |
| REQ-REC-4 | The system shall let a user delete a record after confirmation and shall update affected balances. | H |
| REQ-REC-5 | The system shall validate that the amount is greater than 0, has at most 2 decimal places and, in minor units, does not exceed the signed 64-bit integer maximum (9,223,372,036,854,775,807). The system shall reject any create or edit that would push an account balance or stored total beyond that limit, and shall validate that the date is a valid calendar date. | H |
| REQ-REC-6 | The system shall filter the record list by date range, account, category, record type and free-text search of the note, and shall combine filters with logical AND. | H |
| REQ-REC-7 | The system shall list records sorted by date descending by default, with 20 records per page, and shall let the user sort by amount. | M |
| REQ-REC-8 | Records dated in the future shall be allowed and shall be flagged as upcoming; they shall not affect balances until their date arrives. | L |

## 3.4 Category Management

### 3.4.1 Description and Priority

Categories group records for budgets and reports. **Priority: Medium.**

### 3.4.2 Stimulus/Response Sequences

- New user registers → system creates a default set of categories.
- User deletes a category that has records → system asks which category to reassign them to, then deletes it.

### 3.4.3 Functional Requirements

| ID | Requirement | Priority |
| :--- | :--- | :--- |
| REQ-CAT-1 | The system shall provide at least 10 predefined expense categories (for example, Food, Transport, Housing, Health) and 3 predefined income categories (for example, Salary, Gifts, Other). | M |
| REQ-CAT-2 | The system shall let a user create, rename and delete custom categories, with names unique per user and record type. | M |
| REQ-CAT-3 | When a category with records is deleted, the system shall require the user to reassign those records to another category of the same type. | M |
| REQ-CAT-4 | The system shall not allow deletion of the predefined category "Other". | L |

## 3.5 Budgets and Alerts

### 3.5.1 Description and Priority

Users set a monthly spending limit per expense category and are warned as spending approaches and passes the limit. Alerts are shown in the application only. **Priority: Medium.**

### 3.5.2 Stimulus/Response Sequences

- User saves a budget for a category → system shows spent, remaining and percentage used for the current month.
- User saves a record that moves a budget into Warning or Overspent → system shows an in-app alert and updates the budget status.
- A new calendar month begins → system shows every budget with spending reset to zero.

### 3.5.3 Functional Requirements

| ID | Requirement | Priority |
| :--- | :--- | :--- |
| REQ-BGT-1 | The system shall let a user set, edit and delete one monthly budget amount per expense category; the amount shall be greater than 0 and within the limit of REQ-REC-5. | M |
| REQ-BGT-2 | For each budget, the system shall display the amount spent, the amount remaining (negative when overspent) and the percentage used, where spent is the sum of expense records in that category, across all accounts, within the current calendar month (transfers and income excluded); spending resets at the start of each calendar month. | M |
| REQ-BGT-3 | The system shall assign each budget a status of OK (below 90% used), Warning (90% to below 100%) or Overspent (100% or more), shall show it on the budgets page and dashboard, and shall show an in-app alert when saving a record changes a budget to Warning or Overspent. | M |

## 3.6 Dashboard and Reports

### 3.6.1 Description and Priority

Visual summaries of financial activity. **Priority: Medium.**

### 3.6.2 Stimulus/Response Sequences

- User opens the dashboard → system shows current-month totals, account balances and top categories.
- User selects a month or year on the reports page → system renders charts and totals for that period.

### 3.6.3 Functional Requirements

| ID | Requirement | Priority |
| :--- | :--- | :--- |
| REQ-RPT-1 | The dashboard shall show, for the current month, total income, total expenses, net amount, each account's balance, and the five categories with the highest spending. | M |
| REQ-RPT-2 | The reports page shall show a pie chart of expenses by category and a bar chart of income versus expenses, for a selected month or year. | M |
| REQ-RPT-3 | The reports page shall support monthly reports (bars per day) and yearly reports (bars per month). | M |
| REQ-RPT-4 | The reports page shall let the user restrict a report to one or more accounts. | L |
| REQ-RPT-5 | When no data exists for the selected period, the system shall display an empty-state message instead of an empty chart. | L |

## 3.7 Data Export

### 3.7.1 Description and Priority

Users can download their data. **Priority: Low.**

### 3.7.2 Stimulus/Response Sequences

- User chooses a date range and format, then clicks Export → system generates the file and the browser downloads it.

### 3.7.3 Functional Requirements

| ID | Requirement | Priority |
| :--- | :--- | :--- |
| REQ-EXP-1 | The system shall export the records matching the current filters to a UTF-8 CSV file with columns date, type, account, category, amount and note. | L |
| REQ-EXP-2 | The system shall export the currently selected report (totals and charts) as a PDF. | L |
| REQ-EXP-3 | Export of up to 10,000 records shall complete within 10 seconds. | L |

---

# 4. External Interface Requirements

## 4.1 User Interfaces

- **Pages:** landing, registration, login, password reset, dashboard, records list, add/edit record form, accounts, categories, budgets, reports, settings.
- **Common elements:** top navigation bar on every authenticated page, toast notifications for success and errors, modal dialogs for destructive confirmations, an indicator for budget alerts.
- **Behavior:** layouts shall be responsive from 360 px to 1920 px wide; forms shall show validation errors beside the field; error messages shall be in plain language without technical codes.
- **Standards:** Tailwind CSS utility styling; WCAG 2.1 level AA contrast and keyboard operability for all forms. Detailed screen designs belong in a separate UI specification (TBD, Issue I-4).

## 4.2 Hardware Interfaces

None. The product runs in a browser on any device that supports the browsers in [Section 2.4](#24-operating-environment).

## 4.3 Software Interfaces

| Interface | Purpose | Data exchanged |
| :--- | :--- | :--- |
| Relational database (PostgreSQL) | Persistent storage | Users, accounts, categories, records, budgets, reset OTPs, login attempts |
| SMTP email service | Delivery of password-reset OTP emails | Recipient address, subject, message body |
| Chart.js (client library) | Rendering charts | Aggregated totals per category and period |
| PDF and CSV generation libraries | Export | Records and report data |

## 4.4 Communications Interfaces

- The client and backend shall communicate through a REST API using JSON over HTTPS (TLS 1.2 or later); plain HTTP requests shall be redirected to HTTPS.
- The API shall use standard HTTP status codes and a consistent JSON error format.
- The API shall limit each client to 100 requests per minute and respond with HTTP 429 beyond that.
- Session cookies shall be marked Secure, HttpOnly and SameSite=Lax.

---

# 5. Other Nonfunctional Requirements

## 5.1 Performance Requirements

- **NFR-PERF-1:** The dashboard shall load within 3 seconds (95th percentile) for a user with 12 months of data and up to 5,000 records on a 10 Mbps connection.
- **NFR-PERF-2:** At least 95% of API requests shall complete in under 500 ms with 1,000 concurrent users, verified by load testing.
- **NFR-PERF-3:** Adding a record shall be reflected in the record list and balances within 1 second of submission.

*Rationale:* fast feedback keeps data entry quick, which drives the product objective of recording a transaction in under 30 seconds.

## 5.2 Safety Requirements

- **NFR-SAF-1:** The system shall back up the database daily and retain backups for 14 days (recovery point objective 24 hours).
- **NFR-SAF-2:** The system shall be restorable from backup within 4 hours (recovery time objective), verified by a restore test before release.
- **NFR-SAF-3:** Deleting a record, account or category shall require explicit user confirmation.

## 5.3 Security Requirements

- **NFR-SEC-1:** All data in transit shall be encrypted with TLS 1.2 or later.
- **NFR-SEC-2:** Passwords shall be hashed as specified in REQ-AUTH-3.
- **NFR-SEC-3:** Every API request that reads or changes user data shall verify that the authenticated user owns the data (see BR-1).
- **NFR-SEC-4:** The system shall protect against the OWASP Top 10 risks relevant to the design, in particular SQL injection (parameterized queries or ORM only), cross-site scripting (output escaping) and cross-site request forgery (anti-CSRF tokens).
- **NFR-SEC-5:** The application shall collect only the data needed to operate (email, password hash, currency, financial records, security counters) and shall not share it with third parties.

## 5.4 Software Quality Attributes

**Relative priorities** (highest first): security and data correctness, then usability, then performance, then maintainability, then portability. Where they conflict, for example a fast cache that could show a stale balance, correctness wins over speed; ease of use for first-time users wins over feature density.

- **Correctness:** balances and report totals shall match the underlying records exactly (no rounding drift); verified by automated tests covering at least 90% of balance and budget calculation code.
- **Usability:** a first-time user shall be able to register and add a first expense within 3 minutes without help, verified with at least 5 test participants; the add-record form shall need no more than 5 user inputs for a typical expense.
- **Reliability / availability:** the service shall be available at least 99% of each month, excluding announced maintenance.
- **Maintainability:** the codebase shall be modular (separate layers for routes, services and data access) with at least 80% automated test coverage overall and a documented REST API.
- **Portability:** the application shall work on the browsers in [Section 2.4](#24-operating-environment) without browser-specific code paths.
- **Accessibility:** WCAG 2.1 AA, as in [Section 4.1](#41-user-interfaces).

## 5.5 Business Rules

- **BR-1:** A user may view and modify only their own accounts, categories, records and budgets.
- **BR-2:** Transfers shall move money between a user's own accounts and shall never change total net worth.
- **BR-3:** Release 1.0 provides no administrator interface; operators shall not have any feature to view or edit users' financial data through the application.
- **BR-4:** Each user has exactly one currency; all amounts are shown in that currency.
- **BR-5:** Budgets apply per calendar month and are not carried over to the next month.

---

# 6. Other Requirements

- **Appearance:** the application shall offer a light and a dark theme, selectable in settings and defaulting to the browser preference (priority L).
- **Internationalization:** the UI shall be in English only, but all user-facing text shall be kept in resource files so that translation can be added later; dates shall display in the user's locale.
- **Legal:** the application shall provide a privacy notice and terms of use accepted at registration.
- **Database:** schema changes shall be managed through versioned migrations.

---

# Appendix A: Glossary

| Term | Definition |
| :--- | :--- |
| Account | A place where the user holds money (cash, bank, card, savings) with its own balance. |
| Balance | Opening balance plus income and incoming transfers minus expenses and outgoing transfers. |
| Budget | The maximum amount a user plans to spend in one expense category during one calendar month. |
| Category | A label such as Food or Salary used to group records. |
| Dashboard | The main summary page shown after login. |
| DFD | Data flow diagram: shows how data moves between external entities, processes and data stores. |
| ERD | Entity-relationship diagram: shows the data entities of the system and how they relate. |
| Expense / Income | A record of money leaving or entering an account. |
| IP address | The network address of the client making a request; used to block repeated failed logins. |
| Netleft | The name of the product specified in this document. |
| OTP | One-time password: a short numeric code, valid for a single use and a limited time, emailed to the user to authorize a password reset. |
| Record | Any income, expense or transfer entry. |
| REST | Representational State Transfer, an architectural style for web APIs. |
| SMTP | Simple Mail Transfer Protocol, used to send email. |
| SRS | Software Requirements Specification. |
| TLS | Transport Layer Security, the encryption used by HTTPS. |
| Transfer | A movement of money between two accounts of the same user. |
| Use case | A description of a goal a user (actor) achieves with the system. |
| WCAG | Web Content Accessibility Guidelines. |

---

# Appendix B: Analysis Models

This appendix holds the analysis models of the specification: a use case diagram, data flow diagrams (context and level 1), an entity-relationship diagram in Chen's notation, and black-box sequence diagrams. They describe *what* the system does and which data it holds, not how it is built. Class-level sequence diagrams and the physical database schema belong in a separate design document (Issue I-8).

All diagrams are Mermaid. Mermaid has no native use case, DFD or Chen notation, so these are drawn with flowchart shapes; each section states the notation used.

## B.1 Use Case Diagram

**Notation.** Rounded boxes outside the system boundary are actors; ellipses inside the boundary are use cases; solid lines are associations; dashed arrows are `«include»` (base → included) and `«extend»` (extension → base).

```mermaid
flowchart LR
    V("Visitor"):::actor
    U("Registered User"):::actor
    M("Email Service"):::sysactor

    subgraph SYS["Netleft"]
        direction TB
        UC01(["UC-01 Register"])
        UC02(["UC-02 Log in"])
        UC03(["UC-03 Log out"])
        UC04(["UC-04 Reset password with OTP"])
        UC05(["UC-05 Delete account"])
        UC06(["UC-06 Manage accounts"])
        UC07(["UC-07 Manage records"])
        UC08(["UC-08 Record a transfer"])
        UC09(["UC-09 Filter and search records"])
        UC10(["UC-10 Manage categories"])
        UC11(["UC-11 Manage budgets"])
        UC12(["UC-12 View budget status"])
        UC13(["UC-13 View dashboard"])
        UC14(["UC-14 View reports"])
        UC15(["UC-15 Export data"])
    end

    V --- UC01
    V --- UC02
    V --- UC04
    M --- UC04

    U --- UC03
    U --- UC05
    U --- UC06
    U --- UC07
    U --- UC10
    U --- UC11
    U --- UC12
    U --- UC13
    U --- UC14
    U --- UC15

    UC01 -.->|"«include»"| UC02
    UC08 -.->|"«extend»"| UC07
    UC09 -.->|"«extend»"| UC07
    UC13 -.->|"«include»"| UC12
    UC15 -.->|"«include»"| UC09

    classDef actor stroke-width:2px;
    classDef sysactor stroke-width:2px,stroke-dasharray:4 3;
```

*Figure B-1. Use case diagram of Netleft. The Email Service (dashed outline) is a secondary, external-system actor.*

| Use case | Primary actor | Related requirements | Diagram |
| :--- | :--- | :--- | :--- |
| UC-01 Register | Visitor | REQ-AUTH-1, REQ-AUTH-2, REQ-AUTH-3, REQ-CAT-1 | – |
| UC-02 Log in | Visitor | REQ-AUTH-5, REQ-AUTH-6 | SD-1 |
| UC-03 Log out | Registered User | REQ-AUTH-6 | – |
| UC-04 Reset password with OTP | Visitor (Email Service secondary) | REQ-AUTH-2, REQ-AUTH-3, REQ-AUTH-4 | SD-2 |
| UC-05 Delete account | Registered User | REQ-AUTH-7 | – |
| UC-06 Manage accounts | Registered User | REQ-ACC-1 to REQ-ACC-5 | – |
| UC-07 Manage records | Registered User | REQ-REC-1, REQ-REC-3, REQ-REC-4, REQ-REC-5, REQ-REC-8 | SD-3 |
| UC-08 Record a transfer | Registered User | REQ-REC-2, BR-2 | – |
| UC-09 Filter and search records | Registered User | REQ-REC-6, REQ-REC-7 | – |
| UC-10 Manage categories | Registered User | REQ-CAT-1 to REQ-CAT-4 | – |
| UC-11 Manage budgets | Registered User | REQ-BGT-1 | – |
| UC-12 View budget status | Registered User | REQ-BGT-2, REQ-BGT-3 | SD-3 |
| UC-13 View dashboard | Registered User | REQ-RPT-1 | – |
| UC-14 View reports | Registered User | REQ-RPT-2 to REQ-RPT-5 | – |
| UC-15 Export data | Registered User | REQ-EXP-1 to REQ-EXP-3 | – |

## B.2 Context-Level Data Flow Diagram

**Notation (Yourdon style).** Rectangles are external entities; the circle is the system as a single process; labeled arrows are data flows.

```mermaid
flowchart LR
    USER["User<br/>(Visitor or Registered User)"]:::ext
    MAIL["Email Service<br/>(SMTP)"]:::ext
    P0(("0<br/>Netleft<br/>System")):::proc

    USER -->|"registration data, credentials, password-reset request, OTP and new password, account, record, category and budget data, filters, report and export requests"| P0
    P0 -->|"pages and confirmations, balances, record lists, budget status and alerts, dashboard and charts, CSV and PDF files, validation errors"| USER
    P0 -->|"OTP email request (address, OTP)"| MAIL
    MAIL -->|"delivery status"| P0

    classDef ext stroke-width:2px;
    classDef proc stroke-width:3px;
```

*Figure B-2. Context diagram (level 0).*

## B.3 Level-1 Data Flow Diagram

**Notation.** Circles are numbered processes (each corresponds to a feature in Section 3); cylinders are data stores (each corresponds to an ERD entity); rectangles are external entities. Account deletion (REQ-AUTH-7) erases a user's rows in D1 and D4 to D7; those flows are omitted from the figure for readability.

```mermaid
flowchart LR
    USER["User"]:::ext
    MAIL["Email Service"]:::ext

    P1(("1.0<br/>Authenticate<br/>Users")):::proc
    P2(("2.0<br/>Manage<br/>Accounts")):::proc
    P3(("3.0<br/>Manage<br/>Records")):::proc
    P4(("4.0<br/>Manage<br/>Categories")):::proc
    P5(("5.0<br/>Manage<br/>Budgets")):::proc
    P6(("6.0<br/>Produce Dashboard<br/>and Reports")):::proc
    P7(("7.0<br/>Export<br/>Data")):::proc

    D1[("D1 Users")]:::store
    D2[("D2 Login Attempts")]:::store
    D3[("D3 Reset OTPs")]:::store
    D4[("D4 Accounts")]:::store
    D5[("D5 Categories")]:::store
    D6[("D6 Records")]:::store
    D7[("D7 Budgets")]:::store

    %% 1.0 Authenticate Users
    USER -->|"registration data, credentials, reset request, OTP, new password"| P1
    P1 -->|"session, login result, errors"| USER
    P1 <-->|"user data"| D1
    P1 <-->|"failed-attempt count per IP"| D2
    P1 <-->|"OTP and expiry"| D3
    P1 -->|"OTP email request"| MAIL
    P1 -->|"default categories"| D5

    %% 2.0 Manage Accounts
    USER -->|"account data"| P2
    P2 -->|"account list, balances"| USER
    P2 <-->|"account data"| D4
    D6 -->|"record totals"| P2

    %% 3.0 Manage Records
    USER -->|"record data, filters"| P3
    P3 -->|"record list, validation errors"| USER
    P3 <-->|"record data"| D6
    D4 -->|"account list"| P3
    D5 -->|"category list"| P3
    P3 -->|"saved expense"| P5

    %% 4.0 Manage Categories
    USER -->|"category data, reassignment choice"| P4
    P4 -->|"category list"| USER
    P4 <-->|"category data"| D5
    P4 -->|"reassigned records"| D6

    %% 5.0 Manage Budgets
    USER -->|"budget data"| P5
    P5 -->|"budget list, status, alerts"| USER
    P5 <-->|"budget data"| D7
    D6 -->|"monthly expense totals"| P5

    %% 6.0 Produce Dashboard and Reports
    USER -->|"period, account filter"| P6
    P6 -->|"dashboard, charts, reports"| USER
    D4 -->|"accounts"| P6
    D5 -->|"categories"| P6
    D6 -->|"records"| P6
    D7 -->|"budgets"| P6

    %% 7.0 Export Data
    USER -->|"export request"| P7
    P7 -->|"CSV or PDF file"| USER
    D6 -->|"records"| P7
    P6 -->|"report data"| P7

    classDef ext stroke-width:2px;
    classDef proc stroke-width:2px;
    classDef store stroke-dasharray:4 3;
```

*Figure B-3. Level-1 data flow diagram, decomposing process 0 of Figure B-2.*

| Process | Feature | Data stores accessed |
| :--- | :--- | :--- |
| 1.0 Authenticate Users | 3.1 | D1, D2, D3 (writes default categories to D5) |
| 2.0 Manage Accounts | 3.2 | D4 (reads D6 for balances) |
| 3.0 Manage Records | 3.3 | D6 (reads D4, D5) |
| 4.0 Manage Categories | 3.4 | D5 (updates D6 on reassignment) |
| 5.0 Manage Budgets | 3.5 | D7 (reads D6) |
| 6.0 Produce Dashboard and Reports | 3.6 | Reads D4, D5, D6, D7 |
| 7.0 Export Data | 3.7 | Reads D6; receives report data from 6.0 |

| Data store | ERD entity (B.4) |
| :--- | :--- |
| D1 Users | User |
| D2 Login Attempts | LoginAttempt |
| D3 Reset OTPs | ResetOtp |
| D4 Accounts | Account |
| D5 Categories | Category |
| D6 Records | Record |
| D7 Budgets | Budget |

## B.4 Entity-Relationship Diagram

**Notation (Chen).** Rectangles are entities; diamonds are relationships; ellipses are attributes. A **bold, underlined** ellipse is a key attribute; a **dashed** ellipse is a derived attribute. Edges between an entity and a relationship carry the cardinality (`1` or `N`); a **thick** edge means total participation (every instance of that entity must take part), a thin edge means partial participation.

```mermaid
flowchart TB
    %% Entities
    USER[User]:::entity
    ACC[Account]:::entity
    CAT[Category]:::entity
    REC[Record]:::entity
    BUD[Budget]:::entity
    OTP[ResetOtp]:::entity
    ATT[LoginAttempt]:::entity

    %% Relationships
    R1{Owns}:::rel
    R2{Defines}:::rel
    R3{Holds}:::rel
    R4{Classifies}:::rel
    R5{Limits}:::rel
    R6{Receives<br/>transfer}:::rel
    R7{Requests}:::rel

    %% Relationship edges: entity - cardinality - relationship - cardinality - entity
    USER ---|1| R1
    R1 ===|N| ACC

    USER ---|1| R2
    R2 ===|N| CAT

    ACC ---|1| R3
    R3 ===|N| REC

    CAT ---|1| R4
    R4 ===|N| REC

    CAT ---|1| R5
    R5 ===|1| BUD

    ACC ---|1| R6
    R6 ---|N| REC

    USER ---|1| R7
    R7 ===|N| OTP

    %% User attributes
    UA1(["user_id"]):::key
    UA2(["email"])
    UA3(["password_hash"])
    UA4(["currency"])
    USER --- UA1
    USER --- UA2
    USER --- UA3
    USER --- UA4

    %% Account attributes
    AA1(["account_id"]):::key
    AA2(["name"])
    AA3(["type"])
    AA4(["opening_balance"])
    AA5(["is_archived"])
    AA6(["current_balance"]):::derived
    ACC --- AA1
    ACC --- AA2
    ACC --- AA3
    ACC --- AA4
    ACC --- AA5
    ACC --- AA6

    %% Category attributes
    CA1(["category_id"]):::key
    CA2(["name"])
    CA3(["kind"])
    CA4(["is_predefined"])
    CAT --- CA1
    CAT --- CA2
    CAT --- CA3
    CAT --- CA4

    %% Record attributes
    RA1(["record_id"]):::key
    RA2(["kind"])
    RA3(["date"])
    RA4(["amount"])
    RA5(["note"])
    REC --- RA1
    REC --- RA2
    REC --- RA3
    REC --- RA4
    REC --- RA5

    %% Budget attributes
    BA1(["budget_id"]):::key
    BA2(["monthly_amount"])
    BA3(["spent"]):::derived
    BA4(["status"]):::derived
    BUD --- BA1
    BUD --- BA2
    BUD --- BA3
    BUD --- BA4

    %% ResetOtp attributes
    OA1(["otp_id"]):::key
    OA2(["code_hash"])
    OA3(["issued_at"])
    OA4(["expires_at"])
    OA5(["is_used"])
    OTP --- OA1
    OTP --- OA2
    OTP --- OA3
    OTP --- OA4
    OTP --- OA5

    %% LoginAttempt attributes
    LA1(["ip_address"]):::key
    LA2(["failed_count"])
    LA3(["blocked_until"])
    ATT --- LA1
    ATT --- LA2
    ATT --- LA3

    classDef entity stroke-width:3px;
    classDef rel stroke-width:2px;
    classDef key font-weight:bold,text-decoration:underline;
    classDef derived stroke-dasharray:4 3;
```

*Figure B-4. Entity-relationship diagram in Chen's notation. LoginAttempt is identified by IP address and deliberately has no relationship to User, because failed logins are tracked per address (REQ-AUTH-5).*

| Relationship | Entities | Cardinality | Meaning and notes |
| :--- | :--- | :--- | :--- |
| Owns | User – Account | 1 : N | A user owns up to 8 accounts (REQ-ACC-5); every account has exactly one owner. |
| Defines | User – Category | 1 : N | Predefined categories are copied to each user at registration (REQ-CAT-1). |
| Holds | Account – Record | 1 : N | Each record belongs to one account (the source account for a transfer). |
| Classifies | Category – Record | 1 : N | Each record has one category (income or expense type). |
| Limits | Category – Budget | 1 : 1 | At most one budget per expense category (REQ-BGT-1); a budget always belongs to a category. |
| Receives transfer | Account – Record | 1 : N | Only transfer records reference a second, destination account (REQ-REC-2). |
| Requests | User – ResetOtp | 1 : N | Each OTP belongs to the user who requested the reset (REQ-AUTH-4). |

**Derived attributes.** `Account.current_balance` follows REQ-ACC-3. `Budget.spent` and `Budget.status` follow REQ-BGT-2 and REQ-BGT-3 and are calculated from the month's records, not stored. All stored monetary attributes (`opening_balance`, `amount`, `monthly_amount`) are signed 64-bit integers in minor units (REQ-REC-5).

## B.5 Sequence Diagrams

**Notation.** These are black-box (system-level) diagrams: the actor and the system, plus the external email service where it takes part. They illustrate the stimulus/response sequences of Section 3 without exposing internal design.

### SD-1 Log in (UC-02, REQ-AUTH-5)

```mermaid
sequenceDiagram
    actor U as Visitor
    participant N as Netleft

    U->>N: Submit email and password
    alt Source IP address is blocked
        N-->>U: Reject login, blocked for 15 minutes
    else Credentials valid
        N-->>U: Create session and show dashboard
        Note over N: Successful login resets the failure count for this IP
    else Credentials invalid
        N->>N: Increase failed-attempt count for this IP
        N-->>U: Generic error, email or password incorrect
        opt Fifth consecutive failure from this IP
            N-->>U: Further logins from this IP are rejected for 15 minutes
        end
    end
```

*Figure B-5. SD-1: login with IP-based blocking.*

### SD-2 Reset password with OTP (UC-04, REQ-AUTH-4)

```mermaid
sequenceDiagram
    actor U as Visitor
    participant N as Netleft
    participant E as Email Service

    U->>N: Request password reset for an email address
    N->>E: Send 6-digit OTP to the registered address
    E-->>U: Email containing the OTP
    N-->>U: Prompt for OTP and new password
    U->>N: Submit OTP and new password
    alt OTP valid and issued within the last 20 minutes
        N-->>U: Password changed, redirect to login
        Note over N: OTP is now used and cannot be reused
    else OTP wrong, already used or expired
        N-->>U: Error message, offer to request a new OTP
    end
```

*Figure B-6. SD-2: password reset with a single-use OTP that expires after 20 minutes.*

### SD-3 Add an expense and check the budget (UC-07, UC-12, REQ-REC-5, REQ-BGT-3)

```mermaid
sequenceDiagram
    actor U as Registered User
    participant N as Netleft

    U->>N: Submit expense with date, amount, account, category and note
    alt Input invalid (amount not positive, more than 2 decimals, beyond 64-bit limit, bad date)
        N-->>U: Field-level error messages, form contents kept
    else Input valid
        N->>N: Store record and update account balance
        N->>N: Recalculate budget status for the category
        alt Budget is now Warning or Overspent
            N-->>U: Confirmation and in-app budget alert
        else Budget is OK or no budget exists
            N-->>U: Confirmation with updated record list and balance
        end
    end
```

*Figure B-7. SD-3: adding an expense, including validation and the in-app budget alert.*

---

# Appendix C: Issues List

| ID | Issue | Owner | Status |
| :--- | :--- | :--- | :--- |
| I-1 | Exact chart styles and colors | [UI lead] | Open |
| I-2 | Confirm that no admin role is needed in 1.0 (course demo); if one is needed, define its permissions consistently with BR-3 | [Team] | Open |
| I-3 | Select the email provider that delivers password-reset OTPs (affects REQ-AUTH-4) | [Backend lead] | Open |
| I-4 | Final UI styling rules and screen designs (separate UI specification) | [UI lead] | Open |
| I-5 | Choose the backend stack: Java with Spring Boot or Python 3.14 (PostgreSQL is fixed for both) | [Team] | Open |
| I-6 | Choose the PDF generation library (depends on I-5) | [Backend lead] | Open |
| I-7 | Confirm the in-scope feature subset with the instructor | [Team] | Open |
| I-8 | Produce the separate design document: class-level sequence diagrams and physical database schema (depends on I-5) | [Team] | Open |
| I-9 | Confirm that the IP block in REQ-AUTH-5 is timed (15 minutes assumed) rather than permanent, and how a blocked address is released | [Team] | Open |
| I-10 | Confirm that the REQ-REC-5 limit means the signed 64-bit integer maximum applied to amounts in minor units (assumed) | [Team] | Open |
| I-11 | Decide OTP length (6 digits assumed) and the maximum number of wrong OTP entries | [Team] | Open |
| I-12 | Choose the application time zone that defines calendar-month boundaries (REQ-BGT-2) | [Backend lead] | Open |
