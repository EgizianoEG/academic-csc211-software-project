/** Manages default and custom income/expense categories, including reassignment when deleting categories. */

import crypto from 'node:crypto';
import { Category } from '../domain/Category.js';
import {
  CategoryType,
  DEFAULT_EXPENSE_CATEGORIES,
  DEFAULT_INCOME_CATEGORIES
} from '../domain/enums.js';
import {
  ValidationError,
  NotFoundError,
  ConflictError
} from '../domain/errors.js';

export class CategoryService {
  /**
   * @param {{ categoryRepository: object, recordRepository: object, budgetRepository: object, transactionManager: object }} deps
   */
  constructor({
    categoryRepository,
    recordRepository,
    budgetRepository,
    transactionManager
  }) {
    this.categoryRepository = categoryRepository;
    this.recordRepository = recordRepository;
    this.budgetRepository = budgetRepository;
    this.transactionManager = transactionManager;
  }

  /**
   * Seed the 10 default expense and 3 default income categories for a new user.
   * Skips gracefully if categories are already present for the user.
   * @param {string} userId
   * @param {import('pg').PoolClient|null} [tx=null]
   * @returns {Promise<Category[]>}
   */
  async seedDefaults(userId, tx = null) {
    if (!userId || typeof userId !== 'string') {
      throw new ValidationError('Valid userId is required.');
    }

    const existing = await this.categoryRepository.findAllByUser(userId, tx);
    if (existing.length > 0) {
      return existing;
    }

    const defaults = [
      ...DEFAULT_EXPENSE_CATEGORIES.map(
        (name) =>
          new Category({
            categoryId: crypto.randomUUID(),
            userId,
            name,
            type: CategoryType.EXPENSE,
            predefined: true
          })
      ),
      ...DEFAULT_INCOME_CATEGORIES.map(
        (name) =>
          new Category({
            categoryId: crypto.randomUUID(),
            userId,
            name,
            type: CategoryType.INCOME,
            predefined: true
          })
      )
    ];

    return this.categoryRepository.createMany(defaults, tx);
  }

  /**
   * List all categories belonging to a user.
   * @param {string} userId
   * @returns {Promise<Category[]>}
   */
  async list(userId) {
    return this.categoryRepository.findAllByUser(userId);
  }

  /**
   * Create a custom category after enforcing per-user, per-type uniqueness.
   * @param {string} userId
   * @param {{ name: string, type: string }} input
   * @returns {Promise<Category>}
   */
  async create(userId, { name, type }) {
    const category = new Category({
      categoryId: crypto.randomUUID(),
      userId,
      name,
      type,
      predefined: false
    });

    const duplicate = await this.categoryRepository.existsByNameAndType(
      userId,
      category.type,
      category.name,
      null
    );
    if (duplicate) {
      throw new ConflictError('A category with this name and type already exists.', {
        details: [
          {
            field: 'name',
            message: 'A category with this name already exists for this type.'
          }
        ]
      });
    }

    return this.categoryRepository.create(category);
  }

  /**
   * Rename a category (protected predefined "Other" cannot be renamed).
   * @param {string} userId
   * @param {string} categoryId
   * @param {string} name
   * @returns {Promise<Category>}
   */
  async rename(userId, categoryId, name) {
    const category = await this.categoryRepository.findById(userId, categoryId);
    if (!category) {
      throw new NotFoundError('Category not found.');
    }

    category.rename(name);

    const duplicate = await this.categoryRepository.existsByNameAndType(
      userId,
      category.type,
      category.name,
      categoryId
    );
    if (duplicate) {
      throw new ConflictError('A category with this name and type already exists.', {
        details: [
          {
            field: 'name',
            message: 'A category with this name already exists for this type.'
          }
        ]
      });
    }

    const saved = await this.categoryRepository.save(category);
    if (!saved) {
      throw new NotFoundError('Category not found.');
    }
    return saved;
  }

  /**
   * Atomically delete a category, reassigning any existing records to a same-type target category.
   * Blocks deleting protected predefined "Other" or any category with an active budget.
   * @param {string} userId
   * @param {string} categoryId
   * @param {string|null} [reassignToCategoryId=null]
   * @returns {Promise<{ deleted: boolean, reassignedCount: number }>}
   */
  async deleteAndReassign(userId, categoryId, reassignToCategoryId = null) {
    return this.transactionManager.withTransaction(async (tx) => {
      const category =
        typeof this.categoryRepository.findByIdForUpdate === 'function'
          ? await this.categoryRepository.findByIdForUpdate(userId, categoryId, tx)
          : await this.categoryRepository.findById(userId, categoryId, tx);
      if (!category) {
        throw new NotFoundError('Category not found.');
      }

      if (!category.canBeDeleted()) {
        throw new ConflictError('The predefined "Other" category cannot be deleted.');
      }

      const attachedBudget = await this.budgetRepository.findByCategoryId(
        userId,
        categoryId,
        tx
      );
      if (attachedBudget) {
        throw new ConflictError(
          'Cannot delete a category that has an active budget. Delete its budget first.'
        );
      }

      const recordCount = await this.recordRepository.countByCategory(
        userId,
        categoryId,
        tx
      );
      const targetId =
        typeof reassignToCategoryId === 'string' && reassignToCategoryId.trim() !== ''
          ? reassignToCategoryId.trim()
          : null;

      let reassignedCount = 0;
      // Preserve the existing record history by moving it to a category of the same type.
      if (recordCount > 0 || targetId !== null) {
        if (!targetId) {
          throw new ValidationError(
            'A replacement category of the same type is required before deleting a category with records.',
            {
              details: [
                {
                  field: 'targetCategoryId',
                  message: 'Please select a replacement category of the same type.'
                }
              ]
            }
          );
        }

        if (targetId === categoryId) {
          throw new ValidationError(
            'Replacement category must be different from the category being deleted.',
            {
              details: [
                {
                  field: 'targetCategoryId',
                  message: 'Replacement category must be different.'
                }
              ]
            }
          );
        }

        const targetCategory = await this.categoryRepository.findById(
          userId,
          targetId,
          tx
        );
        if (!targetCategory) {
          throw new NotFoundError('Replacement category not found.');
        }

        if (targetCategory.type !== category.type) {
          throw new ValidationError(
            'Replacement category must have the same type as the category being deleted.',
            {
              details: [
                {
                  field: 'targetCategoryId',
                  message: 'Replacement category must match the category type.'
                }
              ]
            }
          );
        }

        if (recordCount > 0) {
          reassignedCount = await this.recordRepository.reassignCategory(
            userId,
            categoryId,
            targetId,
            tx
          );
        }
      }

      try {
        await this.categoryRepository.delete(userId, categoryId, tx);
      } catch (err) {
        if (err && err.code === '23503') {
          throw new ConflictError(
            'Category received concurrent records and cannot be deleted without reassignment.',
            { code: 'CATEGORY_IN_USE' }
          );
        }
        throw err;
      }
      return { deleted: true, reassignedCount };
    });
  }
}
