/** Persists financial records and provides owner-scoped filtering, pagination and aggregate input for balance calculations. */

import { Record } from '../../domain/Record.js';
import { Money } from '../../domain/Money.js';

function normalizeDateString(val) {
  if (typeof val === 'string') {
    return val.slice(0, 10);
  }
  if (val instanceof Date) {
    return val.toISOString().slice(0, 10);
  }
  return String(val);
}

function mapRowToRecord(row) {
  const record = new Record({
    recordId: row.record_id,
    userId: row.user_id,
    accountId: row.account_id,
    destinationAccountId: row.destination_account_id,
    categoryId: row.category_id,
    type: row.type,
    date: normalizeDateString(row.record_date),
    amount: Money.fromMinorUnits(BigInt(row.amount)),
    note: row.note,
    createdAt: row.created_at,
    updatedAt: row.updated_at
  });

  if (row.account_name !== undefined) {
    record.accountName = row.account_name;
  }
  if (row.destination_account_name !== undefined) {
    record.destinationAccountName = row.destination_account_name || null;
  }
  if (row.category_name !== undefined) {
    record.categoryName = row.category_name || null;
  }

  return record;
}

function escapeIlikePattern(value) {
  return String(value).replace(/[\\%_]/g, '\\$&');
}

export class RecordRepository {
  /**
   * @param {import('pg').Pool | { pool: import('pg').Pool }} poolOrOpts
   */
  constructor(poolOrOpts) {
    this.pool = poolOrOpts && poolOrOpts.pool ? poolOrOpts.pool : poolOrOpts;
  }

  /**
   * @param {string} userId
   * @param {string} recordId
   * @param {import('pg').PoolClient|null} [tx=null]
   * @returns {Promise<Record|null>}
   */
  async findById(userId, recordId, tx = null) {
    const db = tx || this.pool;
    const res = await db.query(
      `SELECT record_id, user_id, account_id, destination_account_id, category_id,
              type, TO_CHAR(record_date, 'YYYY-MM-DD') AS record_date, amount, note, created_at, updated_at
       FROM records
       WHERE user_id = $1 AND record_id = $2`,
      [userId, recordId]
    );
    return res.rows.length > 0 ? mapRowToRecord(res.rows[0]) : null;
  }

  /**
   * @param {string} userId
   * @param {string[]} accountIds
   * @param {import('pg').PoolClient|null} [tx=null]
   * @returns {Promise<Record[]>}
   */
  async findByAccountIds(userId, accountIds, tx = null) {
    const ids = [...new Set((accountIds || []).filter(Boolean))];
    if (ids.length === 0) {
      return [];
    }
    const db = tx || this.pool;
    const res = await db.query(
      `SELECT record_id, user_id, account_id, destination_account_id, category_id,
              type, TO_CHAR(record_date, 'YYYY-MM-DD') AS record_date, amount, note, created_at, updated_at
       FROM records
       WHERE user_id = $1 AND (account_id = ANY($2::uuid[]) OR destination_account_id = ANY($2::uuid[]))
       ORDER BY record_date DESC, created_at DESC`,
      [userId, ids]
    );
    return res.rows.map(mapRowToRecord);
  }

  /**
   * @param {string} userId
   * @param {string[]} categoryIds
   * @param {import('pg').PoolClient|null} [tx=null]
   * @returns {Promise<Record[]>}
   */
  async findByCategoryIds(userId, categoryIds, tx = null) {
    const ids = [...new Set((categoryIds || []).filter(Boolean))];
    if (ids.length === 0) {
      return [];
    }
    const db = tx || this.pool;
    const res = await db.query(
      `SELECT record_id, user_id, account_id, destination_account_id, category_id,
              type, TO_CHAR(record_date, 'YYYY-MM-DD') AS record_date, amount, note, created_at, updated_at
       FROM records
       WHERE user_id = $1 AND category_id = ANY($2::uuid[])
       ORDER BY record_date DESC, created_at DESC`,
      [userId, ids]
    );
    return res.rows.map(mapRowToRecord);
  }

  /**
   * Fetch all records owned by user for balance/report aggregation.
   * @param {string} userId
   * @param {import('pg').PoolClient|null} [tx=null]
   * @returns {Promise<Record[]>}
   */
  async findAllForBalance(userId, tx = null) {
    const db = tx || this.pool;
    const res = await db.query(
      `SELECT record_id, user_id, account_id, destination_account_id, category_id,
              type, TO_CHAR(record_date, 'YYYY-MM-DD') AS record_date, amount, note, created_at, updated_at
       FROM records
       WHERE user_id = $1
       ORDER BY record_date ASC, created_at ASC`,
      [userId]
    );
    return res.rows.map(mapRowToRecord);
  }

  /**
   * Multi-criteria filtered, sorted, paginated record query with joined account & category names.
   * Matches account filters on both source and destination sides so transfers appear on both accounts.
   * @param {string} userId
   * @param {{ startDate?: string, endDate?: string, accountId?: string, accountIds?: string[], categoryId?: string, type?: string, search?: string, sortBy?: string, sortDir?: string, page?: number, pageSize?: (number|null) }} [filter={}]
   * @param {import('pg').PoolClient|null} [tx=null]
   * @returns {Promise<{ items: Record[], totalCount: number }>}
   */
  async findByFilter(userId, filter = {}, tx = null) {
    const db = tx || this.pool;
    const conditions = ['r.user_id = $1'];
    const params = [userId];
    // Build predicates from fixed SQL fragments while keeping filter values parameterized.
    let idx = 2;

    if (filter.startDate) {
      conditions.push(`r.record_date >= $${idx++}`);
      params.push(filter.startDate);
    }
    if (filter.endDate) {
      conditions.push(`r.record_date <= $${idx++}`);
      params.push(filter.endDate);
    }
    if (filter.accountId) {
      conditions.push(`(r.account_id = $${idx} OR r.destination_account_id = $${idx})`);
      params.push(filter.accountId);
      idx += 1;
    }
    if (Array.isArray(filter.accountIds) && filter.accountIds.length > 0) {
      conditions.push(
        `(r.account_id = ANY($${idx}::uuid[]) OR r.destination_account_id = ANY($${idx}::uuid[]))`
      );
      params.push(filter.accountIds);
      idx += 1;
    }
    if (filter.categoryId) {
      conditions.push(`r.category_id = $${idx++}`);
      params.push(filter.categoryId);
    }
    if (filter.type) {
      conditions.push(`r.type = $${idx++}`);
      params.push(filter.type);
    }
    if (filter.search && String(filter.search).trim() !== '') {
      const escaped = escapeIlikePattern(String(filter.search).trim());
      conditions.push(`r.note ILIKE $${idx++} ESCAPE '\\'`);
      params.push(`%${escaped}%`);
    }

    const whereClause = conditions.join(' AND ');

    // SQL identifiers cannot use value placeholders, so select from fixed sort alternatives.
    const sortColumn = filter.sortBy === 'amount' ? 'r.amount' : 'r.record_date';
    const sortDirection =
      String(filter.sortDir || 'desc').toLowerCase() === 'asc' ? 'ASC' : 'DESC';

    // Count all matching records before applying pagination for the returned page.
    const countRes = await db.query(
      `SELECT COUNT(*)::int AS total_count
       FROM records r
       WHERE ${whereClause}`,
      params
    );
    const totalCount = countRes.rows[0].total_count;

    let paginationClause = '';
    const dataParams = [...params];
    if (filter.pageSize !== null && filter.pageSize !== undefined) {
      const pageSize = Math.max(1, Math.min(100, Number(filter.pageSize) || 20));
      const page = Math.max(1, Number(filter.page) || 1);
      const offset = (page - 1) * pageSize;
      paginationClause = ` LIMIT $${idx++} OFFSET $${idx++}`;
      dataParams.push(pageSize, offset);
    }

    const dataRes = await db.query(
      `SELECT r.record_id, r.user_id, r.account_id, r.destination_account_id, r.category_id,
              r.type, TO_CHAR(r.record_date, 'YYYY-MM-DD') AS record_date, r.amount, r.note,
              r.created_at, r.updated_at,
              a.name AS account_name,
              da.name AS destination_account_name,
              c.name AS category_name
       FROM records r
       JOIN accounts a ON a.account_id = r.account_id
       LEFT JOIN accounts da ON da.account_id = r.destination_account_id
       LEFT JOIN categories c ON c.category_id = r.category_id
       WHERE ${whereClause}
       ORDER BY ${sortColumn} ${sortDirection}, r.created_at DESC${paginationClause}`,
      dataParams
    );

    return {
      items: dataRes.rows.map(mapRowToRecord),
      totalCount
    };
  }

  /**
   * @param {string} userId
   * @param {string} accountId
   * @param {import('pg').PoolClient|null} [tx=null]
   * @returns {Promise<boolean>}
   */
  async hasTransfersForAccount(userId, accountId, tx = null) {
    const db = tx || this.pool;
    const res = await db.query(
      `SELECT EXISTS (
         SELECT 1 FROM records
         WHERE user_id = $1
           AND type = 'TRANSFER'
           AND (account_id = $2 OR destination_account_id = $2)
       ) AS has_transfers`,
      [userId, accountId]
    );
    return res.rows[0].has_transfers;
  }

  /**
   * @param {string} userId
   * @param {string} categoryId
   * @param {import('pg').PoolClient|null} [tx=null]
   * @returns {Promise<number>}
   */
  async countByCategory(userId, categoryId, tx = null) {
    const db = tx || this.pool;
    const res = await db.query(
      'SELECT COUNT(*)::int AS cnt FROM records WHERE user_id = $1 AND category_id = $2',
      [userId, categoryId]
    );
    return res.rows[0].cnt;
  }

  /**
   * @param {string} userId
   * @param {string} fromCategoryId
   * @param {string} toCategoryId
   * @param {import('pg').PoolClient|null} [tx=null]
   * @returns {Promise<number>}
   */
  async reassignCategory(userId, fromCategoryId, toCategoryId, tx = null) {
    const db = tx || this.pool;
    const res = await db.query(
      `UPDATE records
       SET category_id = $3, updated_at = NOW()
       WHERE user_id = $1 AND category_id = $2`,
      [userId, fromCategoryId, toCategoryId]
    );
    return res.rowCount;
  }

  /**
   * @param {Record} record
   * @param {import('pg').PoolClient|null} [tx=null]
   * @returns {Promise<Record>}
   */
  async create(record, tx = null) {
    const db = tx || this.pool;
    const res = await db.query(
      `INSERT INTO records (
         record_id, user_id, account_id, destination_account_id, category_id,
         type, record_date, amount, note, created_at, updated_at
       )
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)
       RETURNING record_id, user_id, account_id, destination_account_id, category_id,
                 type, TO_CHAR(record_date, 'YYYY-MM-DD') AS record_date, amount, note, created_at, updated_at`,
      [
        record.recordId,
        record.userId,
        record.accountId,
        record.destinationAccountId,
        record.categoryId,
        record.type,
        record.date,
        record.amount.toMinorUnitsString(),
        record.note,
        record.createdAt,
        record.updatedAt
      ]
    );
    return mapRowToRecord(res.rows[0]);
  }

  /**
   * @param {Record} record
   * @param {import('pg').PoolClient|null} [tx=null]
   * @returns {Promise<Record|null>}
   */
  async save(record, tx = null) {
    const db = tx || this.pool;
    const res = await db.query(
      `UPDATE records
       SET account_id = $3,
           destination_account_id = $4,
           category_id = $5,
           type = $6,
           record_date = $7,
           amount = $8,
           note = $9,
           updated_at = NOW()
       WHERE user_id = $1 AND record_id = $2
       RETURNING record_id, user_id, account_id, destination_account_id, category_id,
                 type, TO_CHAR(record_date, 'YYYY-MM-DD') AS record_date, amount, note, created_at, updated_at`,
      [
        record.userId,
        record.recordId,
        record.accountId,
        record.destinationAccountId,
        record.categoryId,
        record.type,
        record.date,
        record.amount.toMinorUnitsString(),
        record.note
      ]
    );
    return res.rows.length > 0 ? mapRowToRecord(res.rows[0]) : null;
  }

  /**
   * @param {string} userId
   * @param {string} recordId
   * @param {import('pg').PoolClient|null} [tx=null]
   * @returns {Promise<boolean>}
   */
  async delete(userId, recordId, tx = null) {
    const db = tx || this.pool;
    const res = await db.query(
      'DELETE FROM records WHERE user_id = $1 AND record_id = $2',
      [userId, recordId]
    );
    return res.rowCount > 0;
  }
}

export default RecordRepository;
