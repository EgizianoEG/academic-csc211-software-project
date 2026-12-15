# Netleft SRS: Open Issues, Provisional Discussion, and Gap Discoveries

**Project:** Netleft (Personal Finance and Expense Tracker)  
**Reference:** Netleft Software Requirements Specification (v1.0)  
**Date:** 15 December 2026  
**Status:** Provisional (pending instructor approval, if required)

---

## 1. Provisional Backend Stack Revision

In the current Netleft SRS (v1.0), Section 2.4 (Operating Environment), Section 2.5 (Design and Implementation Constraints), and Open Issue `I-5` specify **Java with Spring Boot** or **Python 3.14** as the candidate backend technologies, with **PostgreSQL** fixed as the database.

After reviewing our implementation timeline and team familiarity, we are proposing a move to **Node.js** with **Express.js** for the backend while keeping **PostgreSQL** and the existing frontend stack (**Tailwind CSS** and **Chart.js**) unchanged.

| Component | Current SRS (v1.0) | Proposed Revision |
|---|---|---|
| Backend runtime | Java or Python 3.14 (Open Issue `I-5`) | Node.js |
| Backend framework | Spring Boot (if Java) or TBD (if Python) | Express.js (provisional) |
| Database | PostgreSQL | PostgreSQL (unchanged) |
| Frontend | Browser UI with Tailwind CSS and Chart.js | Unchanged |

---

## 2. Why We Are Proposing This Change

This proposal is about delivery risk and schedule fit rather than any technical shortcoming in Java or Python. Netleft is scoped to a single academic term, and choosing a stack the team can move quickly with matters more than theoretical flexibility.

Specifically, moving to Node.js and Express.js helps us:

- **Match team familiarity:** More of the team is already comfortable with JavaScript/Node.js, which cuts down ramp-up time early in the build.
- **Share language across the stack:** Using JavaScript or TypeScript on both the frontend and backend reduces context switching and makes JSON payload handling between the REST API and UI simpler.
- **Keep setup and debugging lightweight:** Express.js has minimal boilerplate compared to Spring Boot, making local development, testing, and troubleshooting faster.
- **Protect the deadline:** Less time spent fighting unfamiliar tooling gives us a better chance of delivering a stable, tested release 1.0 on time.

---

## 3. Gaps Identified for Review

Before we lock in this change and update the SRS, several areas need clearer definition:

1. **Stack selection rationale:** Document the practical criteria behind moving from Java/Python to Node.js so the decision is traceable.
2. **Backend structure:** Define a clean separation between routes, controllers, services, and database access so an Express.js codebase stays organized as it grows.
3. **API contract:** Finalize the REST/JSON endpoint conventions, status codes, and error formats (Section 3.2 of the SRS).
4. **Auth, validation, and security:** Specify how session/token authentication, role/ownership checks, request validation, and timed IP blocking (`REQ-AUTH-5`, Issue `I-9`) will be implemented in Express.js.
5. **PostgreSQL integration and 64-bit integer handling:** Choose a query/ORM approach and migration tool, and verify how signed 64-bit minor-unit amounts (`REQ-REC-5`) are handled safely in Node.js (avoiding IEEE-754 floating-point precision loss).
6. **PDF export dependency:** Revisit Open Issue `I-6` (PDF generation library), since that choice depends directly on the backend runtime.
7. **Measurable NFRs and verification:** Confirm concrete targets and test procedures for performance, concurrency, and deployment on Ubuntu LTS.

---

## 4. Open Issues Tracker

The items below track the decisions needed to close this provisional revision and align it with the existing SRS Open Issues (`I-5`, `I-6`, `I-8`):

| ID | Open Issue | SRS Link | Status |
|---|---|---|---|
| OI-01 | Confirm Node.js as the backend runtime (instructor approval, if required) | Replaces options in `I-5` | Pending |
| OI-02 | Confirm Express.js as the backend framework | `I-5` | Pending |
| OI-03 | Decide between JavaScript and TypeScript for the backend | `I-5`, `I-8` | Pending |
| OI-04 | Select PostgreSQL client/ORM, migration tool, and 64-bit integer strategy | `REQ-REC-5`, `I-8` | Pending |
| OI-05 | Finalize authentication, authorization, and input validation details | `REQ-AUTH-4`, `REQ-AUTH-5`, `I-9` | Pending |
| OI-06 | Select a Node.js PDF generation library for report exports | `I-6` | Pending |
| OI-07 | Define testing, CI, and Ubuntu LTS deployment procedures | Section 2.4 | Pending |
| OI-08 | Update affected SRS sections (2.4, 2.5, Appendix B) | `I-5`, `I-8` | Pending |

---

## 5. Impact on Existing Netleft Requirements

This stack change does **not** alter Netleft's functional scope, user features, or database choice:

- All functional requirements (authentication, accounts, categories, income/expense records, budgets, dashboards, and exports) remain unchanged.
- All non-functional and data-integrity rules remain in force, including HTTPS (TLS 1.2+), PostgreSQL persistence, GDPR-aligned data handling, and storing monetary values in minor units as signed 64-bit integers.
- Only the backend runtime constraints (Sections 2.4 and 2.5) and dependent open issues (`I-5`, `I-6`, `I-8`) in `Netleft_SRS.tex` will be updated.

---

## 6. Provisional Conclusion

We provisionally recommend **Node.js (with Express.js)** and **PostgreSQL** as the Netleft backend stack. This keeps the architecture aligned with the SRS while giving the team the most practical path to a clean, tested release within the academic term.

Pending any required instructor confirmation, we will record the final decision and update `Netleft_SRS.tex` (v1.0) accordingly.
