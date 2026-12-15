# CSC211 Software Project — Netleft

Software Engineering (CSC211) project repository for **Netleft**, a personal finance and expense tracking web application.

## Structure

```text
.
├── docs/
│   └── srs/
│       ├── Netleft_SRS.pdf       # Compiled Software Requirements Specification
│       ├── latex/                # LaTeX source, diagrams (.tex/.mmd), and figures
│       └── markdown/             # Markdown drafts and SRS reference
└── README.md
```

## Building the SRS PDF

From `docs/srs/latex/`:

```powershell
mkdir build -Force
lualatex --interaction=nonstopmode --aux-directory=build --output-directory=.. Netleft_SRS.tex
lualatex --interaction=nonstopmode --aux-directory=build --output-directory=.. Netleft_SRS.tex
```

Or using `latexmk`:

```bash
cd docs/srs/latex
latexmk -interaction=nonstopmode Netleft_SRS.tex
```
