/** Persists authenticated session state and supports refresh, expiry and invalidation. */

import { Session } from '../../domain/Session.js';

function mapRowToSession(row) {
  return new Session({
    sessionId: row.session_id,
    userId: row.user_id,
    csrfToken: row.csrf_token,
    lastAccessedAt: row.last_accessed_at,
    expiresAt: row.expires_at,
    createdAt: row.created_at
  });
}

export class SessionStore {
  /**
   * @param {import('pg').Pool | { pool: import('pg').Pool }} poolOrOpts
   */
  constructor(poolOrOpts) {
    this.pool = poolOrOpts && poolOrOpts.pool ? poolOrOpts.pool : poolOrOpts;
  }

  /**
   * @param {Session} session
   * @param {import('pg').PoolClient|null} [tx=null]
   * @returns {Promise<Session>}
   */
  async create(session, tx = null) {
    const db = tx || this.pool;
    const res = await db.query(
      `INSERT INTO sessions (session_id, user_id, csrf_token, last_accessed_at, expires_at, created_at)
       VALUES ($1, $2, $3, $4, $5, $6)
       RETURNING session_id, user_id, csrf_token, last_accessed_at, expires_at, created_at`,
      [
        session.sessionId,
        session.userId,
        session.csrfToken,
        session.lastAccessedAt,
        session.expiresAt,
        session.createdAt
      ]
    );
    return mapRowToSession(res.rows[0]);
  }

  /**
   * @param {string} sessionId
   * @param {import('pg').PoolClient|null} [tx=null]
   * @returns {Promise<Session|null>}
   */
  async findById(sessionId, tx = null) {
    const db = tx || this.pool;
    const res = await db.query(
      `SELECT session_id, user_id, csrf_token, last_accessed_at, expires_at, created_at
       FROM sessions
       WHERE session_id = $1`,
      [sessionId]
    );
    return res.rows.length > 0 ? mapRowToSession(res.rows[0]) : null;
  }

  /**
   * @param {Session} session
   * @param {import('pg').PoolClient|null} [tx=null]
   * @returns {Promise<boolean>}
   */
  async save(session, tx = null) {
    const db = tx || this.pool;
    const res = await db.query(
      `UPDATE sessions
       SET last_accessed_at = $3, expires_at = $4
       WHERE session_id = $1 AND user_id = $2`,
      [session.sessionId, session.userId, session.lastAccessedAt, session.expiresAt]
    );
    return res.rowCount > 0;
  }

  /**
   * @param {string} sessionId
   * @param {import('pg').PoolClient|null} [tx=null]
   * @returns {Promise<boolean>}
   */
  async delete(sessionId, tx = null) {
    const db = tx || this.pool;
    const res = await db.query('DELETE FROM sessions WHERE session_id = $1', [sessionId]);
    return res.rowCount > 0;
  }

  /**
   * @param {string} userId
   * @param {import('pg').PoolClient|null} [tx=null]
   * @returns {Promise<number>}
   */
  async deleteByUserId(userId, tx = null) {
    const db = tx || this.pool;
    const res = await db.query('DELETE FROM sessions WHERE user_id = $1', [userId]);
    return res.rowCount;
  }

  /**
   * @param {Date} [now=new Date()]
   * @param {import('pg').PoolClient|null} [tx=null]
   * @returns {Promise<number>}
   */
  async deleteExpired(now = new Date(), tx = null) {
    const db = tx || this.pool;
    const res = await db.query('DELETE FROM sessions WHERE expires_at <= $1', [now]);
    return res.rowCount;
  }
}

export default SessionStore;
