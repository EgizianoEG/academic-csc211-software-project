/** Starts Netleft, applies pending database migrations before accepting HTTP requests, and closes the server and pool on shutdown. */

import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';

import { loadConfig } from './config/env.js';
import { createPool } from './infra/db/pool.js';
import { runMigrations } from './infra/db/migrator.js';
import { createApp } from './app.js';

dotenv.config({ quiet: true });

export async function startServer() {
  const config = loadConfig();
  const pool = createPool(config);

  try {
    // Complete schema changes before any request can reach repositories using the new schema.
    const applied = await runMigrations(pool);
    if (applied.length > 0) {
      console.log(`Applied database migrations: ${applied.join(', ')}`);
    }
  } catch (err) {
    console.error('Database migration failed on startup:', err.message);
    await pool.end().catch(() => {});
    process.exit(1);
  }

  const app = createApp({ pool, config });
  const server = app.listen(config.port, () => {
    console.log(`Netleft server listening on port ${config.port} (${config.nodeEnv})`);
  });

  let shuttingDown = false;
  async function shutdown(signal) {
    if (shuttingDown) return;
    shuttingDown = true;
    console.log(`Received ${signal}; shutting down Netleft server...`);

    server.close(async () => {
      try {
        await pool.end();
      } catch (err) {
        console.error('Error closing PostgreSQL pool:', err.message);
      }
      process.exit(0);
    });

    // Bound shutdown time if an open connection or request prevents graceful completion.
    setTimeout(() => {
      console.error('Forced shutdown after timeout.');
      process.exit(1);
    }, 10000).unref();
  }

  process.on('SIGINT', () => shutdown('SIGINT'));
  process.on('SIGTERM', () => shutdown('SIGTERM'));

  return { app, server, pool };
}

const isMainModule =
  Boolean(process.argv[1]) &&
  fileURLToPath(import.meta.url) === path.resolve(process.argv[1]);

if (isMainModule) {
  startServer();
}
