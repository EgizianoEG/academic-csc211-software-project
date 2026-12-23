/** Provides shared PostgreSQL-backed HTTP integration test setup, database resets, request helpers and cleanup. */

import http from 'node:http';
import { loadConfig } from '../../src/config/env.js';
import { createPool } from '../../src/infra/db/pool.js';
import { runMigrations } from '../../src/infra/db/migrator.js';
import { createApp } from '../../src/app.js';

const SUITE_LOCK_ID = 912211;

function extractCookieHeader(setCookieHeader) {
  if (!setCookieHeader) return null;
  const first = Array.isArray(setCookieHeader) ? setCookieHeader[0] : setCookieHeader;
  if (!first) return null;
  return first.split(';')[0];
}

export async function startTestContext(configOverrides = {}) {
  const databaseUrl =
    process.env.TEST_DATABASE_URL ||
    process.env.DATABASE_URL ||
    'postgresql://netleft:netleft@127.0.0.1:5432/netleft_test';

  const config = loadConfig({
    nodeEnv: 'test',
    databaseUrl,
    otpTestFallback: true,
    smtp: { host: '' },
    trustProxy: 1,
    rateLimitMax: 1000,
    ...configOverrides
  });

  const pool = createPool(config);

  async function acquireAdvisoryLockWithRetry(maxAttempts = 8) {
    let lastErr;
    for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
      let client = null;
      try {
        client = await pool.connect();
        await client.query('SELECT pg_advisory_lock($1)', [SUITE_LOCK_ID]);
        return client;
      } catch (err) {
        lastErr = err;
        if (client) {
          try {
            client.release(true);
          } catch {
            // ignore
          }
        }
        await new Promise((r) => setTimeout(r, 150 * attempt));
      }
    }
    throw lastErr;
  }

  // Suites share a test database and truncate its tables, so hold a lock for each suite.
  const lockClient = await acquireAdvisoryLockWithRetry();

  await runMigrations(pool);

  async function resetDb() {
    await pool.query(
      'TRUNCATE TABLE budgets, records, categories, accounts, sessions, reset_otps, login_attempts, users RESTART IDENTITY CASCADE'
    );
  }

  await resetDb();

  const app = createApp({ pool, config });
  const server = http.createServer(app);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const address = server.address();
  const baseUrl = `http://127.0.0.1:${address.port}`;

  async function request(path, { method = 'GET', body, cookie, csrfToken, headers = {} } = {}) {
    const reqHeaders = { ...headers };
    if (cookie) reqHeaders.Cookie = cookie;
    if (csrfToken) reqHeaders['X-CSRF-Token'] = csrfToken;

    let payload;
    if (body !== undefined) {
      reqHeaders['Content-Type'] = 'application/json';
      payload = JSON.stringify(body);
    }

    const res = await fetch(`${baseUrl}${path}`, {
      method,
      headers: reqHeaders,
      body: payload
    });

    const contentType = res.headers.get('content-type') || '';
    const setCookie = res.headers.getSetCookie
      ? res.headers.getSetCookie()
      : res.headers.get('set-cookie');

    let parsedBody;
    if (contentType.includes('application/json')) {
      parsedBody = await res.json();
    } else if (contentType.includes('application/pdf')) {
      parsedBody = Buffer.from(await res.arrayBuffer());
    } else {
      parsedBody = await res.text();
    }

    return {
      status: res.status,
      headers: res.headers,
      cookie: extractCookieHeader(setCookie),
      body: parsedBody
    };
  }

  async function registerAndLogin({
    email = 'user@example.com',
    password = 'Password1',
    currency = 'USD',
    ip = '10.10.0.1'
  } = {}) {
    const reg = await request('/api/v1/auth/register', {
      method: 'POST',
      headers: { 'X-Forwarded-For': ip },
      body: { email, password, currency, acceptTerms: true }
    });
    if (reg.status !== 201) {
      throw new Error(`Expected 201 from register, got ${reg.status}: ${JSON.stringify(reg.body)}`);
    }

    return {
      user: reg.body.user,
      csrfToken: reg.body.csrfToken,
      cookie: reg.cookie
    };
  }

  async function close() {
    await new Promise((resolve) => server.close(resolve));
    try {
      await lockClient.query('SELECT pg_advisory_unlock($1)', [SUITE_LOCK_ID]);
    } finally {
      lockClient.release();
      await pool.end();
    }
  }

  return {
    pool,
    config,
    app,
    baseUrl,
    resetDb,
    request,
    registerAndLogin,
    close
  };
}
