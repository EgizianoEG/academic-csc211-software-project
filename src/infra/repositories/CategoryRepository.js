/** Persists user-owned categories and supports lookup and locking during category changes. */

import { Category } from '../../domain/Category.js';

function mapRowToCategory(row) {
  return new Category({
    categoryId: row.category_id,
    userId: row.user_id,
    name: row.name,
    type: row.type,
    predefined: row.is_predefined,
    createdAt: row.created_at
  });
}

export class CategoryRepository {
  /**
   * @param {import('pg').Pool | { pool: import('pg').Pool }} poolOrOpts
   */
  constructor(poolOrOpts) {
    this.pool = poolOrOpts && poolOrOpts.pool ? poolOrOpts.pool : poolOrOpts;
  }

  /**
   * @param {string} userId
   * @param {import('pg').PoolClient|null} [tx=null]
   * @returns {Promise<Category[]>}
   */
  async findAllByUser(userId, tx = null) {
    const db = tx || this.pool;
    const res = await db.query(
      `SELECT category_id, user_id, name, type, is_predefined, created_at
       FROM categories
       WHERE user_id = $1
       ORDER BY type ASC, is_predefined DESC, LOWER(name) ASC`,
      [userId]
    );
    return res.rows.map(mapRowToCategory);
  }

  /**
   * @param {string} userId
   * @param {string} categoryId
   * @param {import('pg').PoolClient|null} [tx=null]
   * @returns {Promise<Category|null>}
   */
  async findById(userId, categoryId, tx = null) {
    const db = tx || this.pool;
    const res = await db.query(
      `SELECT category_id, user_id, name, type, is_predefined, created_at
       FROM categories
       WHERE user_id = $1 AND category_id = $2`,
      [userId, categoryId]
    );
    return res.rows.length > 0 ? mapRowToCategory(res.rows[0]) : null;
  }

  /**
   * Lock a category row inside a transaction to serialize concurrent delete/record writes.
   * @param {string} userId
   * @param {string} categoryId
   * @param {import('pg').PoolClient|null} [tx=null]
   * @returns {Promise<Category|null>}
   */
  async findByIdForUpdate(userId, categoryId, tx = null) {
    const db = tx || this.pool;
    const res = await db.query(
      `SELECT category_id, user_id, name, type, is_predefined, created_at
       FROM categories
       WHERE user_id = $1 AND category_id = $2
       FOR UPDATE`,
      [userId, categoryId]
    );
    return res.rows.length > 0 ? mapRowToCategory(res.rows[0]) : null;
  }

  /**
   * @param {string} userId
   * @param {string} type
   * @param {string} name
   * @param {string|null} [excludeCategoryId=null]
   * @param {import('pg').PoolClient|null} [tx=null]
   * @returns {Promise<boolean>}
   */
  async existsByNameAndType(userId, type, name, excludeCategoryId = null, tx = null) {
    const db = tx || this.pool;
    const trimmed = String(name || '').trim();
    if (excludeCategoryId) {
      const res = await db.query(
        `SELECT EXISTS (
           SELECT 1 FROM categories
           WHERE user_id = $1 AND type = $2 AND LOWER(name) = LOWER($3) AND category_id <> $4
         ) AS exists_flag`,
        [userId, type, trimmed, excludeCategoryId]
      );
      return res.rows[0].exists_flag;
    }

    const res = await db.query(
      `SELECT EXISTS (
         SELECT 1 FROM categories
         WHERE user_id = $1 AND type = $2 AND LOWER(name) = LOWER($3)
       ) AS exists_flag`,
      [userId, type, trimmed]
    );
    return res.rows[0].exists_flag;
  }

  /**
   * Batch insert categories (used during atomic user registration seeding).
   * @param {Category[]} categories
   * @param {import('pg').PoolClient|null} [tx=null]
   * @returns {Promise<Category[]>}
   */
  async createMany(categories, tx = null) {
    if (!categories || categories.length === 0) {
      return [];
    }
    const db = tx || this.pool;
    const values = [];
    const params = [];
    let idx = 1;

    for (const cat of categories) {
      values.push(`($${idx++}, $${idx++}, $${idx++}, $${idx++}, $${idx++}, $${idx++})`);
      params.push(
        cat.categoryId,
        cat.userId,
        cat.name,
        cat.type,
        cat.predefined,
        cat.createdAt
      );
    }

    const res = await db.query(
      `INSERT INTO categories (category_id, user_id, name, type, is_predefined, created_at)
       VALUES ${values.join(', ')}
       RETURNING category_id, user_id, name, type, is_predefined, created_at`,
      params
    );
    return res.rows.map(mapRowToCategory);
  }

  /**
   * @param {Category} category
   * @param {import('pg').PoolClient|null} [tx=null]
   * @returns {Promise<Category>}
   */
  async create(category, tx = null) {
    const db = tx || this.pool;
    const res = await db.query(
      `INSERT INTO categories (category_id, user_id, name, type, is_predefined, created_at)
       VALUES ($1, $2, $3, $4, $5, $6)
       RETURNING category_id, user_id, name, type, is_predefined, created_at`,
      [
        category.categoryId,
        category.userId,
        category.name,
        category.type,
        category.predefined,
        category.createdAt
      ]
    );
    return mapRowToCategory(res.rows[0]);
  }

  /**
   * @param {Category} category
   * @param {import('pg').PoolClient|null} [tx=null]
   * @returns {Promise<Category|null>}
   */
  async save(category, tx = null) {
    const db = tx || this.pool;
    const res = await db.query(
      `UPDATE categories
       SET name = $3
       WHERE user_id = $1 AND category_id = $2
       RETURNING category_id, user_id, name, type, is_predefined, created_at`,
      [category.userId, category.categoryId, category.name]
    );
    return res.rows.length > 0 ? mapRowToCategory(res.rows[0]) : null;
  }

  /**
   * @param {string} userId
   * @param {string} categoryId
   * @param {import('pg').PoolClient|null} [tx=null]
   * @returns {Promise<boolean>}
   */
  async delete(userId, categoryId, tx = null) {
    const db = tx || this.pool;
    const res = await db.query(
      'DELETE FROM categories WHERE user_id = $1 AND category_id = $2',
      [userId, categoryId]
    );
    return res.rowCount > 0;
  }
}

export default CategoryRepository;
