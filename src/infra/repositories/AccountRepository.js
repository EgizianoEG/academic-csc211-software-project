/** Persists accounts and retrieves owner-scoped account rows, including row locks for balance-sensitive operations. */

import { Account } from '../../domain/Account.js';
import { Money } from '../../domain/Money.js';

function mapRowToAccount(row) {
  return new Account({
    accountId: row.account_id,
    userId: row.user_id,
    name: row.name,
    type: row.type,
    openingBalance: Money.fromMinorUnits(BigInt(row.opening_balance)),
    archived: row.is_archived,
    createdAt: row.created_at
  });
}

export class AccountRepository {
  /**
   * @param {import('pg').Pool | { pool: import('pg').Pool }} poolOrOpts
   */
  constructor(poolOrOpts) {
    this.pool = poolOrOpts && poolOrOpts.pool ? poolOrOpts.pool : poolOrOpts;
  }

  /**
   * @param {string} userId
   * @param {boolean} [includeArchived=true]
   * @param {import('pg').PoolClient|null} [tx=null]
   * @returns {Promise<Account[]>}
   */
  async findAllByUser(userId, includeArchived = true, tx = null) {
    const db = tx || this.pool;
    const sql = includeArchived
      ? `SELECT account_id, user_id, name, type, opening_balance, is_archived, created_at
         FROM accounts
         WHERE user_id = $1
         ORDER BY is_archived ASC, created_at ASC, LOWER(name) ASC`
      : `SELECT account_id, user_id, name, type, opening_balance, is_archived, created_at
         FROM accounts
         WHERE user_id = $1 AND is_archived = FALSE
         ORDER BY created_at ASC, LOWER(name) ASC`;

    const res = await db.query(sql, [userId]);
    return res.rows.map(mapRowToAccount);
  }

  /**
   * @param {string} userId
   * @param {string} accountId
   * @param {import('pg').PoolClient|null} [tx=null]
   * @returns {Promise<Account|null>}
   */
  async findById(userId, accountId, tx = null) {
    const db = tx || this.pool;
    const res = await db.query(
      `SELECT account_id, user_id, name, type, opening_balance, is_archived, created_at
       FROM accounts
       WHERE user_id = $1 AND account_id = $2`,
      [userId, accountId]
    );
    return res.rows.length > 0 ? mapRowToAccount(res.rows[0]) : null;
  }

  /**
   * Lock multiple accounts in deterministic sorted ID order to prevent deadlocks.
   * @param {string} userId
   * @param {string[]} accountIds
   * @param {import('pg').PoolClient} tx
   * @returns {Promise<Account[]>}
   */
  async findByIdsForUpdate(userId, accountIds, tx) {
    const uniqueSorted = [...new Set((accountIds || []).filter(Boolean))].sort();
    if (uniqueSorted.length === 0) {
      return [];
    }
    const db = tx || this.pool;
    const res = await db.query(
      `SELECT account_id, user_id, name, type, opening_balance, is_archived, created_at
       FROM accounts
       WHERE user_id = $1 AND account_id = ANY($2::uuid[])
       ORDER BY account_id ASC
       FOR UPDATE`,
      [userId, uniqueSorted]
    );
    return res.rows.map(mapRowToAccount);
  }

  /**
   * @param {string} userId
   * @param {import('pg').PoolClient|null} [tx=null]
   * @returns {Promise<number>}
   */
  async countByUser(userId, tx = null) {
    const db = tx || this.pool;
    const res = await db.query(
      'SELECT COUNT(*)::int AS cnt FROM accounts WHERE user_id = $1',
      [userId]
    );
    return res.rows[0].cnt;
  }

  /**
   * @param {string} userId
   * @param {string} name
   * @param {string|null} [excludeAccountId=null]
   * @param {import('pg').PoolClient|null} [tx=null]
   * @returns {Promise<boolean>}
   */
  async existsByName(userId, name, excludeAccountId = null, tx = null) {
    const db = tx || this.pool;
    const trimmed = String(name || '').trim();
    if (excludeAccountId) {
      const res = await db.query(
        `SELECT EXISTS (
           SELECT 1 FROM accounts
           WHERE user_id = $1 AND LOWER(name) = LOWER($2) AND account_id <> $3
         ) AS exists_flag`,
        [userId, trimmed, excludeAccountId]
      );
      return res.rows[0].exists_flag;
    }

    const res = await db.query(
      `SELECT EXISTS (
         SELECT 1 FROM accounts
         WHERE user_id = $1 AND LOWER(name) = LOWER($2)
       ) AS exists_flag`,
      [userId, trimmed]
    );
    return res.rows[0].exists_flag;
  }

  /**
   * @param {Account} account
   * @param {import('pg').PoolClient|null} [tx=null]
   * @returns {Promise<Account>}
   */
  async create(account, tx = null) {
    const db = tx || this.pool;
    const res = await db.query(
      `INSERT INTO accounts (account_id, user_id, name, type, opening_balance, is_archived, created_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7)
       RETURNING account_id, user_id, name, type, opening_balance, is_archived, created_at`,
      [
        account.accountId,
        account.userId,
        account.name,
        account.type,
        account.openingBalance.toMinorUnitsString(),
        account.archived,
        account.createdAt
      ]
    );
    return mapRowToAccount(res.rows[0]);
  }

  /**
   * @param {Account} account
   * @param {import('pg').PoolClient|null} [tx=null]
   * @returns {Promise<Account|null>}
   */
  async save(account, tx = null) {
    const db = tx || this.pool;
    const res = await db.query(
      `UPDATE accounts
       SET name = $3, type = $4, is_archived = $5
       WHERE user_id = $1 AND account_id = $2
       RETURNING account_id, user_id, name, type, opening_balance, is_archived, created_at`,
      [account.userId, account.accountId, account.name, account.type, account.archived]
    );
    return res.rows.length > 0 ? mapRowToAccount(res.rows[0]) : null;
  }

  /**
   * @param {string} userId
   * @param {string} accountId
   * @param {import('pg').PoolClient|null} [tx=null]
   * @returns {Promise<boolean>}
   */
  async delete(userId, accountId, tx = null) {
    const db = tx || this.pool;
    const res = await db.query(
      'DELETE FROM accounts WHERE user_id = $1 AND account_id = $2',
      [userId, accountId]
    );
    return res.rowCount > 0;
  }
}

export default AccountRepository;
