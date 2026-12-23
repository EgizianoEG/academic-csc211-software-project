/** Persists IP-based login failures and temporary block state. */

import { LoginAttempt } from '../../domain/LoginAttempt.js';

function mapRowToLoginAttempt(row) {
  return new LoginAttempt({
    ipAddress: row.ip_address,
    failedCount: row.failed_count,
    blockedUntil: row.blocked_until,
    updatedAt: row.updated_at
  });
}

export class LoginAttemptRepository {
  /**
   * @param {import('pg').Pool | { pool: import('pg').Pool }} poolOrOpts
   */
  constructor(poolOrOpts) {
    this.pool = poolOrOpts && poolOrOpts.pool ? poolOrOpts.pool : poolOrOpts;
  }

  /**
   * @param {string} ipAddress
   * @param {import('pg').PoolClient|null} [tx=null]
   * @returns {Promise<LoginAttempt|null>}
   */
  async findByIp(ipAddress, tx = null) {
    const db = tx || this.pool;
    const res = await db.query(
      `SELECT ip_address, failed_count, blocked_until, updated_at
       FROM login_attempts
       WHERE ip_address = $1`,
      [ipAddress]
    );
    return res.rows.length > 0 ? mapRowToLoginAttempt(res.rows[0]) : null;
  }

  /**
   * @param {LoginAttempt} loginAttempt
   * @param {import('pg').PoolClient|null} [tx=null]
   * @returns {Promise<LoginAttempt>}
   */
  async save(loginAttempt, tx = null) {
    const db = tx || this.pool;
    const res = await db.query(
      `INSERT INTO login_attempts (ip_address, failed_count, blocked_until, updated_at)
       VALUES ($1, $2, $3, $4)
       ON CONFLICT (ip_address)
       DO UPDATE SET
         failed_count = EXCLUDED.failed_count,
         blocked_until = EXCLUDED.blocked_until,
         updated_at = EXCLUDED.updated_at
       RETURNING ip_address, failed_count, blocked_until, updated_at`,
      [
        loginAttempt.ipAddress,
        loginAttempt.failedCount,
        loginAttempt.blockedUntil,
        loginAttempt.updatedAt
      ]
    );
    return mapRowToLoginAttempt(res.rows[0]);
  }
}

export default LoginAttemptRepository;
