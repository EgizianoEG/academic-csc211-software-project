# CSC211 Software Project: Netleft

Software Engineering (CSC211) project repository for **Netleft**, a personal finance and expense tracking web application.

## Structure

```text
.
├── src/
│   ├── presentation/   # Express routes, controllers, middleware
│   ├── application/    # Feature services (one per SRS module)
│   ├── domain/         # Entities, Money, enums, business rules (no external imports)
│   ├── infra/          # PostgreSQL repositories, migrations, SMTP, password hashing, CSV/PDF export
│   ├── public/         # Browser UI (HTML, CSS, ES modules, Chart.js)
│   ├── app.js          # Composition root
│   └── server.js       # Startup (runs migrations, then listens)
├── test/               # Unit and integration tests (node:test)
├── scripts/            # Migrate, test runner, coverage and architecture checks, Azure deploy
├── infra/              # Azure Bicep templates
├── docs/               # SRS, architecture, class diagrams, compiled PDFs
├── DESIGN.md  CODE_STYLE.md  AZURE_DEPLOYMENT.md
└── README.md
```

## Run locally

### Prerequisites

- Node.js 24 LTS or newer
- PostgreSQL 15 or newer, running locally

### 1. Install dependencies

```powershell
npm install
```

### 2. Create the database

```sql
CREATE USER netleft WITH PASSWORD 'netleft';
CREATE DATABASE netleft OWNER netleft;
```

### 3. Configure the environment

Copy `.env.example` to `.env`. The defaults work for the database above:

```text
PORT=3000
NODE_ENV=development
DATABASE_URL=postgresql://netleft:netleft@localhost:5432/netleft
```

Password-reset codes need an SMTP server. Without one, add `OTP_TEST_FALLBACK=true` and the reset response includes the code so you can test the flow. To send real email, set `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS` and `SMTP_FROM`. All variables are listed in `AZURE_DEPLOYMENT.md`.

### 4. Start the app

```powershell
npm start
```

Migrations run automatically on startup. Open <http://localhost:3000>. Use `npm run migrate` to apply them without starting the server.

### 5. Rebuild the stylesheet (only after changing Tailwind classes)

```powershell
npm run build:css
```

## Tests and checks

```powershell
npm test            # architecture checks, unit + integration tests, and coverage thresholds
npm run test:unit
npm run test:int
npm run lint:arch   # verifies layer boundaries and the three allowed service links
```

On Windows PowerShell, use `npm.cmd` if script execution is disabled.

## Deploy to Azure

Sign in with `az login`, then run:

```powershell
.\scripts\deploy-azure.ps1 -ResourceGroup rg-netleft-demo -EnvironmentName demo -OtpTestFallback
```

This provisions App Service, PostgreSQL, Key Vault and monitoring from `infra/main.bicep`, deploys the code and checks `/api/v1/health`. Delete everything afterwards with `az group delete --name rg-netleft-demo`. See `AZURE_DEPLOYMENT.md` for details.

## Building the PDFs

From `docs/srs/latex/` (or `docs/architecture/latex/`):

```powershell
mkdir build -Force
lualatex --interaction=nonstopmode --aux-directory=build --output-directory=../../pdfs Netleft_SRS.tex
lualatex --interaction=nonstopmode --aux-directory=build --output-directory=../../pdfs Netleft_SRS.tex
```
