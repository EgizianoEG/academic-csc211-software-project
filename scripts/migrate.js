/** Applies pending PostgreSQL migrations as a standalone command and closes the connection pool when finished. Used to prepare or upgrade the database without starting the HTTP server. */

import 'dotenv/config';

import { loadConfig } from '../src/config/env.js';
import { createPool } from '../src/infra/db/pool.js';
import { runMigrations } from '../src/infra/db/migrator.js';

async function main() {
  const config = loadConfig();
  const pool = createPool(config);

  try {
    const applied = await runMigrations(pool);
    if (applied.length === 0) {
      console.log('Migrations up to date (0 new migrations applied).');
    } else {
      console.log(`Applied migrations: ${applied.join(', ')}`);
    }
  } finally {
    await pool.end();
  }
}

main().catch((err) => {
  console.error('Migration failed:', err);
  process.exit(1);
});
