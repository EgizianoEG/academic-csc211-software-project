/** Stores and retrieves password-reset code state for a user, including expiry and attempts. */

import { ResetOtp } from '../../domain/ResetOtp.js';

function mapRowToResetOtp(row) {
  return new ResetOtp({
    otpId: row.otp_id,
    userId: row.user_id,
    codeHash: row.code_hash,
    issuedAt: row.issued_at,
    expiresAt: row.expires_at,
    used: row.is_used,
    wrongAttempts: row.wrong_attempts
  });
}

export class ResetOtpRepository {
  /**
   * @param {import('pg').Pool | { pool: import('pg').Pool }} poolOrOpts
   */
  constructor(poolOrOpts) {
    this.pool = poolOrOpts && poolOrOpts.pool ? poolOrOpts.pool : poolOrOpts;
  }

  /**
   * @param {ResetOtp} resetOtp
   * @param {import('pg').PoolClient|null} [tx=null]
   * @returns {Promise<ResetOtp>}
   */
  async create(resetOtp, tx = null) {
    const db = tx || this.pool;
    const res = await db.query(
      `INSERT INTO reset_otps (otp_id, user_id, code_hash, issued_at, expires_at, is_used, wrong_attempts)
       VALUES ($1, $2, $3, $4, $5, $6, $7)
       RETURNING otp_id, user_id, code_hash, issued_at, expires_at, is_used, wrong_attempts`,
      [
        resetOtp.otpId,
        resetOtp.userId,
        resetOtp.codeHash,
        resetOtp.issuedAt,
        resetOtp.expiresAt,
        resetOtp.used,
        resetOtp.wrongAttempts
      ]
    );
    return mapRowToResetOtp(res.rows[0]);
  }

  /**
   * @param {string} userId
   * @param {import('pg').PoolClient|null} [tx=null]
   * @returns {Promise<ResetOtp|null>}
   */
  async findLatestActiveByUserId(userId, tx = null) {
    const db = tx || this.pool;
    const res = await db.query(
      `SELECT otp_id, user_id, code_hash, issued_at, expires_at, is_used, wrong_attempts
       FROM reset_otps
       WHERE user_id = $1 AND is_used = FALSE
       ORDER BY issued_at DESC
       LIMIT 1`,
      [userId]
    );
    return res.rows.length > 0 ? mapRowToResetOtp(res.rows[0]) : null;
  }

  /**
   * @param {string} userId
   * @param {import('pg').PoolClient|null} [tx=null]
   * @returns {Promise<number>}
   */
  async invalidateAllForUser(userId, tx = null) {
    const db = tx || this.pool;
    const res = await db.query(
      `UPDATE reset_otps
       SET is_used = TRUE
       WHERE user_id = $1 AND is_used = FALSE`,
      [userId]
    );
    return res.rowCount;
  }

  /**
   * @param {ResetOtp} resetOtp
   * @param {import('pg').PoolClient|null} [tx=null]
   * @returns {Promise<boolean>}
   */
  async save(resetOtp, tx = null) {
    const db = tx || this.pool;
    const res = await db.query(
      `UPDATE reset_otps
       SET is_used = $3, wrong_attempts = $4
       WHERE otp_id = $1 AND user_id = $2`,
      [resetOtp.otpId, resetOtp.userId, resetOtp.used, resetOtp.wrongAttempts]
    );
    return res.rowCount > 0;
  }
}

export default ResetOtpRepository;
