/** Persists and retrieves user-owned monthly budgets and their associated category information. */

import { Budget } from '../../domain/Budget.js';
import { Money } from '../../domain/Money.js';

function mapRowToBudget(row) {
  const budget = new Budget({
    budgetId: row.budget_id,
    userId: row.user_id,
    categoryId: row.category_id,
    monthlyAmount: Money.fromMinorUnits(BigInt(row.monthly_amount)),
    createdAt: row.created_at,
    updatedAt: row.updated_at
  });
  if (row.category_name !== undefined) {
    budget.categoryName = row.category_name;
  }
  return budget;
}

export class BudgetRepository {
  /**
   * @param {import('pg').Pool | { pool: import('pg').Pool }} poolOrOpts
   */
  constructor(poolOrOpts) {
    this.pool = poolOrOpts && poolOrOpts.pool ? poolOrOpts.pool : poolOrOpts;
  }

  /**
   * @param {string} userId
   * @param {import('pg').PoolClient|null} [tx=null]
   * @returns {Promise<Budget[]>}
   */
  async findAllByUser(userId, tx = null) {
    const db = tx || this.pool;
    const res = await db.query(
      `SELECT b.budget_id, b.user_id, b.category_id, b.monthly_amount, b.created_at, b.updated_at,
              c.name AS category_name
       FROM budgets b
       JOIN categories c ON c.category_id = b.category_id
       WHERE b.user_id = $1
       ORDER BY LOWER(c.name) ASC`,
      [userId]
    );
    return res.rows.map(mapRowToBudget);
  }

  /**
   * @param {string} userId
   * @param {string} budgetId
   * @param {import('pg').PoolClient|null} [tx=null]
   * @returns {Promise<Budget|null>}
   */
  async findById(userId, budgetId, tx = null) {
    const db = tx || this.pool;
    const res = await db.query(
      `SELECT b.budget_id, b.user_id, b.category_id, b.monthly_amount, b.created_at, b.updated_at,
              c.name AS category_name
       FROM budgets b
       JOIN categories c ON c.category_id = b.category_id
       WHERE b.user_id = $1 AND b.budget_id = $2`,
      [userId, budgetId]
    );
    return res.rows.length > 0 ? mapRowToBudget(res.rows[0]) : null;
  }

  /**
   * @param {string} userId
   * @param {string} categoryId
   * @param {import('pg').PoolClient|null} [tx=null]
   * @returns {Promise<Budget|null>}
   */
  async findByCategoryId(userId, categoryId, tx = null) {
    const db = tx || this.pool;
    const res = await db.query(
      `SELECT b.budget_id, b.user_id, b.category_id, b.monthly_amount, b.created_at, b.updated_at,
              c.name AS category_name
       FROM budgets b
       JOIN categories c ON c.category_id = b.category_id
       WHERE b.user_id = $1 AND b.category_id = $2`,
      [userId, categoryId]
    );
    return res.rows.length > 0 ? mapRowToBudget(res.rows[0]) : null;
  }

  /**
   * Create or update the single monthly budget for a category.
   * @param {Budget} budget
   * @param {import('pg').PoolClient|null} [tx=null]
   * @returns {Promise<Budget>}
   */
  async upsert(budget, tx = null) {
    const db = tx || this.pool;
    const res = await db.query(
      `INSERT INTO budgets (budget_id, user_id, category_id, monthly_amount, created_at, updated_at)
       VALUES ($1, $2, $3, $4, $5, $6)
       ON CONFLICT (category_id)
       DO UPDATE SET
         monthly_amount = EXCLUDED.monthly_amount,
         updated_at = EXCLUDED.updated_at
       WHERE budgets.user_id = EXCLUDED.user_id
       RETURNING budget_id, user_id, category_id, monthly_amount, created_at, updated_at`,
      [
        budget.budgetId,
        budget.userId,
        budget.categoryId,
        budget.monthlyAmount.toMinorUnitsString(),
        budget.createdAt,
        budget.updatedAt
      ]
    );

    const saved = mapRowToBudget(res.rows[0]);
    const catRes = await db.query(
      'SELECT name FROM categories WHERE user_id = $1 AND category_id = $2',
      [budget.userId, saved.categoryId]
    );
    if (catRes.rows.length > 0) {
      saved.categoryName = catRes.rows[0].name;
    }
    return saved;
  }

  /**
   * @param {string} userId
   * @param {string} budgetId
   * @param {import('pg').PoolClient|null} [tx=null]
   * @returns {Promise<boolean>}
   */
  async delete(userId, budgetId, tx = null) {
    const db = tx || this.pool;
    const res = await db.query(
      'DELETE FROM budgets WHERE user_id = $1 AND budget_id = $2',
      [userId, budgetId]
    );
    return res.rowCount > 0;
  }
}

export default BudgetRepository;
