/** Maps PostgreSQL user rows to domain users and handles account persistence, lookup and deletion. */

import { User } from '../../domain/User.js';

function mapRowToUser(row) {
  return new User({
    userId: row.user_id,
    email: row.email,
    passwordHash: row.password_hash,
    currency: row.currency,
    termsAcceptedAt: row.terms_accepted_at,
    createdAt: row.created_at
  });
}

export class UserRepository {
  /**
   * @param {import('pg').Pool | { pool: import('pg').Pool }} poolOrOpts
   */
  constructor(poolOrOpts) {
    this.pool = poolOrOpts && poolOrOpts.pool ? poolOrOpts.pool : poolOrOpts;
  }

  /**
   * @param {string} userId
   * @param {import('pg').PoolClient|null} [tx=null]
   * @returns {Promise<User|null>}
   */
  async findById(userId, tx = null) {
    const db = tx || this.pool;
    const res = await db.query(
      `SELECT user_id, email, password_hash, currency, terms_accepted_at, created_at
       FROM users
       WHERE user_id = $1`,
      [userId]
    );
    return res.rows.length > 0 ? mapRowToUser(res.rows[0]) : null;
  }

  /**
   * @param {string} email
   * @param {import('pg').PoolClient|null} [tx=null]
   * @returns {Promise<User|null>}
   */
  async findByEmail(email, tx = null) {
    const db = tx || this.pool;
    const normalized = String(email || '').trim().toLowerCase();
    const res = await db.query(
      `SELECT user_id, email, password_hash, currency, terms_accepted_at, created_at
       FROM users
       WHERE email = $1`,
      [normalized]
    );
    return res.rows.length > 0 ? mapRowToUser(res.rows[0]) : null;
  }

  /**
   * @param {User} user
   * @param {import('pg').PoolClient|null} [tx=null]
   * @returns {Promise<User>}
   */
  async create(user, tx = null) {
    const db = tx || this.pool;
    const res = await db.query(
      `INSERT INTO users (user_id, email, password_hash, currency, terms_accepted_at, created_at)
       VALUES ($1, $2, $3, $4, $5, $6)
       RETURNING user_id, email, password_hash, currency, terms_accepted_at, created_at`,
      [
        user.userId,
        user.email,
        user.passwordHash,
        user.currency,
        user.termsAcceptedAt,
        user.createdAt
      ]
    );
    return mapRowToUser(res.rows[0]);
  }

  /**
   * @param {string} userId
   * @param {string} passwordHash
   * @param {import('pg').PoolClient|null} [tx=null]
   * @returns {Promise<boolean>}
   */
  async updatePasswordHash(userId, passwordHash, tx = null) {
    const db = tx || this.pool;
    const res = await db.query(
      `UPDATE users
       SET password_hash = $2
       WHERE user_id = $1`,
      [userId, passwordHash]
    );
    return res.rowCount > 0;
  }

  /**
   * Lock user row for concurrency-safe account count checks.
   * @param {string} userId
   * @param {import('pg').PoolClient} tx
   * @returns {Promise<boolean>}
   */
  async lockUserRow(userId, tx) {
    const db = tx || this.pool;
    const res = await db.query(
      'SELECT user_id FROM users WHERE user_id = $1 FOR UPDATE',
      [userId]
    );
    return res.rowCount > 0;
  }

  /**
   * Permanently delete a user and all owned records in FK-safe order.
   * @param {string} userId
   * @param {import('pg').PoolClient|null} [tx=null]
   * @returns {Promise<boolean>}
   */
  async delete(userId, tx = null) {
    const runDeletes = async (db) => {
      await db.query('DELETE FROM budgets WHERE user_id = $1', [userId]);
      await db.query('DELETE FROM records WHERE user_id = $1', [userId]);
      await db.query('DELETE FROM categories WHERE user_id = $1', [userId]);
      await db.query('DELETE FROM accounts WHERE user_id = $1', [userId]);
      await db.query('DELETE FROM sessions WHERE user_id = $1', [userId]);
      await db.query('DELETE FROM reset_otps WHERE user_id = $1', [userId]);
      const res = await db.query('DELETE FROM users WHERE user_id = $1', [userId]);
      return res.rowCount > 0;
    };

    if (tx) {
      return runDeletes(tx);
    }

    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');
      const deleted = await runDeletes(client);
      await client.query('COMMIT');
      return deleted;
    } catch (err) {
      try {
        await client.query('ROLLBACK');
      } catch {
        // Ignore rollback failure
      }
      throw err;
    } finally {
      client.release();
    }
  }
}

export default UserRepository;
