/** Applies each pending SQL migration once, serializing concurrent startup processes and recording successful migrations atomically. */

import fs from 'node:fs';
import path from 'node:path';

const MIGRATION_LOCK_KEY = 710211;
const MIGRATIONS_DIR = path.join(import.meta.dirname, 'migrations');

/**
 * Run all pending SQL migrations safely under a PostgreSQL advisory lock.
 * @param {import('pg').Pool} pool
 * @returns {Promise<string[]>} List of newly applied migration filenames
 */
export async function runMigrations(pool) {
  const client = await pool.connect();
  const appliedNow = [];

  try {
    // The session-level advisory lock serializes schema changes across server instances.
    await client.query('SELECT pg_advisory_lock($1)', [MIGRATION_LOCK_KEY]);

    await client.query(`
      CREATE TABLE IF NOT EXISTS schema_migrations (
        version TEXT PRIMARY KEY,
        applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      )
    `);

    const existingResult = await client.query(
      'SELECT version FROM schema_migrations ORDER BY version ASC'
    );
    const appliedSet = new Set(existingResult.rows.map((row) => row.version));

    const files = fs
      .readdirSync(MIGRATIONS_DIR, { withFileTypes: true })
      .filter((entry) => entry.isFile() && entry.name.endsWith('.sql'))
      .map((entry) => entry.name)
      .sort();

    for (const fileName of files) {
      if (appliedSet.has(fileName)) {
        continue;
      }

      const sql = fs.readFileSync(path.join(MIGRATIONS_DIR, fileName), 'utf8');
      // Record the migration in the same transaction as its SQL so a failure can be retried.
      await client.query('BEGIN');
      try {
        await client.query(sql);
        await client.query(
          'INSERT INTO schema_migrations (version) VALUES ($1)',
          [fileName]
        );
        await client.query('COMMIT');
        appliedNow.push(fileName);
      } catch (err) {
        await client.query('ROLLBACK');
        throw err;
      }
    }

    return appliedNow;
  } finally {
    try {
      await client.query('SELECT pg_advisory_unlock($1)', [MIGRATION_LOCK_KEY]);
    } catch {
      // Ignore unlock error if connection already closed
    }
    client.release();
  }
}
