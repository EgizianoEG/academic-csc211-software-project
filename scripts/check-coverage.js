import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DEFAULT_SUMMARY_PATH = path.join(ROOT_DIR, 'coverage', 'coverage-summary.json');

const OVERALL_THRESHOLD = 80;
const CRITICAL_THRESHOLD = 90;
const CRITICAL_FILES = [
  'src/domain/Money.js',
  'src/domain/Account.js',
  'src/domain/Record.js',
  'src/domain/Budget.js',
  'src/application/BudgetService.js'
];

function normalizePath(p) {
  return p.replace(/\\/g, '/');
}

function findEntryBySuffix(summary, relativePath) {
  const targetSuffix = normalizePath(relativePath);
  for (const [key, value] of Object.entries(summary)) {
    if (key === 'total') {
      continue;
    }
    const normalizedKey = normalizePath(key);
    if (normalizedKey === targetSuffix || normalizedKey.endsWith(`/${targetSuffix}`)) {
      return value;
    }
  }
  return null;
}

function main() {
  const summaryPath = process.argv[2] ? path.resolve(process.argv[2]) : DEFAULT_SUMMARY_PATH;
  if (!fs.existsSync(summaryPath)) {
    console.error(`Coverage summary not found at ${summaryPath}`);
    process.exit(1);
  }

  const summary = JSON.parse(fs.readFileSync(summaryPath, 'utf8'));
  const total = summary.total || {};
  const totalLines = Number(total.lines?.pct ?? 0);
  const totalFuncs = Number(total.functions?.pct ?? 0);
  const totalBranches = Number(total.branches?.pct ?? 0);

  const failures = [];
  const rows = [];

  rows.push({
    target: 'OVERALL',
    lines: totalLines,
    functions: totalFuncs,
    branches: totalBranches,
    required: OVERALL_THRESHOLD,
    ok: totalLines >= OVERALL_THRESHOLD && totalFuncs >= OVERALL_THRESHOLD
  });

  if (totalLines < OVERALL_THRESHOLD || totalFuncs < OVERALL_THRESHOLD) {
    failures.push(
      `Overall coverage below ${OVERALL_THRESHOLD}% (lines: ${totalLines.toFixed(2)}%, functions: ${totalFuncs.toFixed(2)}%)`
    );
  }

  for (const relFile of CRITICAL_FILES) {
    const entry = findEntryBySuffix(summary, relFile);
    if (!entry) {
      rows.push({
        target: relFile,
        lines: 0,
        functions: 0,
        branches: 0,
        required: CRITICAL_THRESHOLD,
        ok: false
      });
      failures.push(`${relFile}: missing from coverage summary (required >= ${CRITICAL_THRESHOLD}%)`);
      continue;
    }

    const lines = Number(entry.lines?.pct ?? 0);
    const functions = Number(entry.functions?.pct ?? 0);
    const branches = Number(entry.branches?.pct ?? 0);
    const ok = lines >= CRITICAL_THRESHOLD && functions >= CRITICAL_THRESHOLD;

    rows.push({
      target: relFile,
      lines,
      functions,
      branches,
      required: CRITICAL_THRESHOLD,
      ok
    });

    if (!ok) {
      failures.push(
        `${relFile} below ${CRITICAL_THRESHOLD}% (lines: ${lines.toFixed(2)}%, functions: ${functions.toFixed(2)}%)`
      );
    }
  }

  console.log('\nCoverage Threshold Summary:');
  console.log('Target'.padEnd(36) + 'Lines'.padStart(9) + 'Funcs'.padStart(9) + 'Branch'.padStart(9) + 'Min'.padStart(7) + '  Status');
  console.log('-'.repeat(78));
  for (const r of rows) {
    console.log(
      r.target.padEnd(36) +
        `${r.lines.toFixed(1)}%`.padStart(9) +
        `${r.functions.toFixed(1)}%`.padStart(9) +
        `${r.branches.toFixed(1)}%`.padStart(9) +
        `${r.required}%`.padStart(7) +
        `  ${r.ok ? 'PASS' : 'FAIL'}`
    );
  }
  console.log('');

  if (failures.length > 0) {
    console.error('Coverage check failed:');
    for (const f of failures) {
      console.error(`  - ${f}`);
    }
    process.exit(1);
  }

  console.log('All coverage thresholds passed.');
}

main();
