/** Constructs the PostgreSQL connection pool and configures database type handling for exact amounts and dates. */

import pg from 'pg';

const { Pool, types } = pg;

// Keep PostgreSQL DATE (OID 1082) as raw YYYY-MM-DD strings without local TZ drift.
types.setTypeParser(1082, (value) => value);

/**
 * Strip any sslmode query parameter from connection string so explicit ssl config controls TLS.
 * @param {string} databaseUrl
 * @returns {string}
 */
export function stripSslModeParam(databaseUrl) {
  const url = new URL(databaseUrl);
  url.searchParams.delete('sslmode');
  return url.toString();
}

/**
 * Create a configured pg Pool instance.
 * @param {{ databaseUrl: string, dbSsl?: boolean, dbSslRejectUnauthorized?: boolean }} config
 * @returns {import('pg').Pool}
 */
export function createPool(config) {
  const connectionString = stripSslModeParam(config.databaseUrl);
  const ssl = config.dbSsl
    ? { rejectUnauthorized: config.dbSslRejectUnauthorized !== false }
    : false;

  const pool = new Pool({
    connectionString,
    ssl
  });

  // Idle connections can fail outside a query; handle the pool event to keep the process alive.
  pool.on('error', (err) => {
    console.error('[pg pool] idle client error:', err.message);
  });

  return pool;
}
