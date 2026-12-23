import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

function collectTestFiles(dir) {
  const files = [];
  if (!fs.existsSync(dir)) {
    return files;
  }

  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const fullPath = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      files.push(...collectTestFiles(fullPath));
    } else if (entry.isFile() && entry.name.endsWith('.test.js')) {
      files.push(fullPath);
    }
  }
  return files;
}

function main() {
  const scope = process.argv[2];
  const dirs = [];

  if (scope === 'unit') {
    dirs.push(path.join(ROOT_DIR, 'test', 'unit'));
  } else if (scope === 'integration') {
    dirs.push(path.join(ROOT_DIR, 'test', 'integration'));
  } else if (!scope) {
    dirs.push(path.join(ROOT_DIR, 'test', 'unit'));
    dirs.push(path.join(ROOT_DIR, 'test', 'integration'));
  } else {
    console.error(`Unknown test scope "${scope}". Expected "unit", "integration", or omit.`);
    process.exit(1);
  }

  const testFiles = dirs.flatMap((d) => collectTestFiles(d)).sort();
  if (testFiles.length === 0) {
    console.log('No test files found for the requested scope.');
    process.exit(0);
  }

  const result = spawnSync(process.execPath, ['--test', ...testFiles], {
    cwd: ROOT_DIR,
    stdio: 'inherit'
  });

  if (result.error) {
    console.error('Failed to execute test runner:', result.error);
    process.exit(1);
  }

  process.exit(result.status === null ? 1 : result.status);
}

main();
