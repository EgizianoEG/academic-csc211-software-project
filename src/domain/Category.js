/** Defines an income or expense category with rules for names and predefined categories. */

import { ValidationError, ConflictError } from './errors.js';
import { CategoryType } from './enums.js';

const VALID_CATEGORY_TYPES = new Set(Object.values(CategoryType));

function validateCategoryName(name) {
  if (typeof name !== 'string') {
    throw new ValidationError('Category name is required.', {
      details: [{ field: 'name', message: 'Category name is required.' }]
    });
  }
  const trimmed = name.trim();
  if (trimmed.length < 1 || trimmed.length > 50) {
    throw new ValidationError('Category name must be between 1 and 50 characters.', {
      details: [{ field: 'name', message: 'Category name must be between 1 and 50 characters.' }]
    });
  }
  return trimmed;
}

export class Category {
  /**
   * @param {{ categoryId: string, userId: string, name: string, type: string, predefined?: boolean, createdAt?: Date }} props
   */
  constructor({
    categoryId,
    userId,
    name,
    type,
    predefined = false,
    createdAt = new Date()
  }) {
    if (!categoryId || typeof categoryId !== 'string') {
      throw new ValidationError('Valid categoryId is required.');
    }
    if (!userId || typeof userId !== 'string') {
      throw new ValidationError('Valid userId is required.');
    }
    if (!VALID_CATEGORY_TYPES.has(type)) {
      throw new ValidationError('Category type must be INCOME or EXPENSE.', {
        details: [{ field: 'type', message: 'Category type must be INCOME or EXPENSE.' }]
      });
    }

    this.categoryId = categoryId;
    this.userId = userId;
    this.name = validateCategoryName(name);
    this.type = type;
    this.predefined = Boolean(predefined);
    this.createdAt = createdAt instanceof Date ? createdAt : new Date(createdAt);
  }

  /**
   * @returns {boolean}
   */
  isProtectedOther() {
    return this.predefined && this.name === 'Other';
  }

  /**
   * @param {string} name
   */
  rename(name) {
    if (this.isProtectedOther()) {
      throw new ConflictError('The predefined "Other" category cannot be renamed.');
    }
    this.name = validateCategoryName(name);
  }

  /**
   * @returns {boolean}
   */
  canBeDeleted() {
    return !this.isProtectedOther();
  }

  /**
   * @returns {{ categoryId: string, name: string, type: string, predefined: boolean }}
   */
  toJSON() {
    return {
      categoryId: this.categoryId,
      name: this.name,
      type: this.type,
      predefined: this.predefined
    };
  }
}

export default Category;
