/** Checks backend import dependencies against the four-layer architecture and the allowed cross-service links, failing the command on violations. */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const SCRIPT_DIR = path.dirname(fileURLToPath(import.meta.url));

const ALLOWED_SERVICE_LINKS = new Map([
  ['AuthService.js', new Set(['CategoryService.js'])],
  ['RecordService.js', new Set(['BudgetService.js'])],
  ['ExportService.js', new Set(['ReportService.js'])]
]);

const FORBIDDEN_PRESENTATION_PACKAGES = new Set([
  'pg',
  'bcryptjs',
  'nodemailer',
  'pdfkit'
]);

function walkJsFiles(dir, excludedDirNames = new Set(['public', 'node_modules'])) {
  const results = [];
  if (!fs.existsSync(dir)) {
    return results;
  }

  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const fullPath = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (!excludedDirNames.has(entry.name)) {
        results.push(...walkJsFiles(fullPath, excludedDirNames));
      }
    } else if (entry.isFile() && entry.name.endsWith('.js')) {
      results.push(fullPath);
    }
  }
  return results;
}

function stripComments(source) {
  // Ignore commented examples so they do not count as active dependencies.
  return source
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/\/\/.*$/gm, '');
}

/** Collects static `import ... from 'x'`, `export ... from 'x'`, bare `import 'x'`, and `import('x')` specifiers. */
function extractImports(source) {
  const cleaned = stripComments(source);
  const specs = [];
  const regex = /(?:\bfrom\s*|\bimport\s*\(?\s*)(['"])([^'"]+)\1/g;
  let match;
  while ((match = regex.exec(cleaned)) !== null) {
    specs.push(match[2]);
  }
  return specs;
}

function normalizeRel(rootDir, filePath) {
  return path.relative(rootDir, filePath).replace(/\\/g, '/');
}

function resolveImport(rootDir, fromFile, spec) {
  if (!spec.startsWith('.')) {
    return { isExternal: true, target: spec };
  }
  let resolved = path.resolve(path.dirname(fromFile), spec);
  if (!resolved.endsWith('.js') && fs.existsSync(`${resolved}.js`)) {
    resolved = `${resolved}.js`;
  } else if (fs.existsSync(resolved) && fs.statSync(resolved).isDirectory()) {
    resolved = path.join(resolved, 'index.js');
  }
  return {
    isExternal: false,
    target: normalizeRel(rootDir, resolved)
  };
}

export function checkArchitecture(rootDir = path.resolve(SCRIPT_DIR, '..')) {
  const srcDir = path.join(rootDir, 'src');
  const files = walkJsFiles(srcDir);
  const violations = [];

  for (const file of files) {
    const relFile = normalizeRel(rootDir, file);
    const content = fs.readFileSync(file, 'utf8');
    const imports = extractImports(content);

    for (const spec of imports) {
      const imp = resolveImport(rootDir, file, spec);

      // 1. Domain layer: zero external imports, zero non-domain imports
      if (relFile.startsWith('src/domain/')) {
        if (imp.isExternal) {
          violations.push(`${relFile}: Domain must not import external module "${imp.target}"`);
        } else if (!imp.target.startsWith('src/domain/')) {
          violations.push(`${relFile}: Domain must not import non-domain file "${imp.target}"`);
        }
        continue;
      }

      // 2. Infra layer: must not import Application or Presentation or express
      if (relFile.startsWith('src/infra/')) {
        if (imp.isExternal && imp.target === 'express') {
          violations.push(`${relFile}: Infra must not import "express"`);
        } else if (
          !imp.isExternal &&
          (imp.target.startsWith('src/application/') || imp.target.startsWith('src/presentation/'))
        ) {
          violations.push(`${relFile}: Infra must not import "${imp.target}"`);
        }
        continue;
      }

      // 3. Application layer: no express, no presentation, no pg/pool, only 3 DAG service links
      if (relFile.startsWith('src/application/')) {
        if (imp.isExternal && (imp.target === 'express' || imp.target === 'pg')) {
          violations.push(`${relFile}: Application must not import "${imp.target}"`);
        } else if (!imp.isExternal) {
          if (imp.target.startsWith('src/presentation/')) {
            violations.push(`${relFile}: Application must not import Presentation "${imp.target}"`);
          } else if (imp.target === 'src/infra/db/pool.js') {
            violations.push(`${relFile}: Application must not import db pool directly`);
          } else if (imp.target.startsWith('src/application/')) {
            const fromName = path.basename(relFile);
            const toName = path.basename(imp.target);
            const allowedTargets = ALLOWED_SERVICE_LINKS.get(fromName);
            if (!allowedTargets || !allowedTargets.has(toName)) {
              violations.push(
                `${relFile}: Forbidden cross-module service dependency "${fromName} -> ${toName}"`
              );
            }
          }
        }
        continue;
      }

      // 4. Presentation layer: never import Infra repositories/TransactionManager/db drivers
      if (relFile.startsWith('src/presentation/')) {
        if (imp.isExternal && FORBIDDEN_PRESENTATION_PACKAGES.has(imp.target)) {
          violations.push(`${relFile}: Presentation must not import "${imp.target}"`);
        } else if (!imp.isExternal && imp.target.startsWith('src/infra/')) {
          violations.push(`${relFile}: Presentation must not import Infra "${imp.target}"`);
        }
      }
    }
  }

  return {
    checkedFiles: files.length,
    violations
  };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const result = checkArchitecture();
  if (result.violations.length > 0) {
    console.error('Architecture boundary violations found:');
    for (const v of result.violations) {
      console.error(`  - ${v}`);
    }
    process.exit(1);
  }
  console.log(`Architecture check passed (${result.checkedFiles} backend JS files verified).`);
}

