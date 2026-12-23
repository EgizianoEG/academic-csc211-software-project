/** Unit tests default category seeding, custom category rules and reassignment workflows. */

import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { CategoryService } from '../../../src/application/CategoryService.js';
import {
  Category,
  Budget,
  Money,
  CategoryType,
  DEFAULT_EXPENSE_CATEGORIES,
  DEFAULT_INCOME_CATEGORIES,
  ValidationError,
  NotFoundError,
  ConflictError
} from '../../../src/domain/index.js';

function createHarness() {
  const categories = new Map();
  let attachedBudget = null;
  let recordCount = 0;
  let lastReassign = null;

  const categoryRepository = {
    async findAllByUser(userId) {
      return [...categories.values()].filter((c) => c.userId === userId);
    },
    async findById(userId, categoryId) {
      const c = categories.get(categoryId);
      return c && c.userId === userId ? c : null;
    },
    async existsByNameAndType(userId, type, name, excludeId) {
      const lower = name.trim().toLowerCase();
      return [...categories.values()].some(
        (c) =>
          c.userId === userId &&
          c.type === type &&
          c.name.toLowerCase() === lower &&
          c.categoryId !== excludeId
      );
    },
    async createMany(list) {
      for (const c of list) categories.set(c.categoryId, c);
      return list;
    },
    async create(c) {
      categories.set(c.categoryId, c);
      return c;
    },
    async save(c) {
      if (!categories.has(c.categoryId)) return null;
      categories.set(c.categoryId, c);
      return c;
    },
    async delete(userId, categoryId) {
      const c = categories.get(categoryId);
      if (!c || c.userId !== userId) return false;
      categories.delete(categoryId);
      return true;
    }
  };

  const recordRepository = {
    async countByCategory() {
      return recordCount;
    },
    async reassignCategory(userId, fromId, toId) {
      lastReassign = { userId, fromId, toId };
      return recordCount;
    }
  };

  const budgetRepository = {
    async findByCategoryId() {
      return attachedBudget;
    }
  };

  const transactionManager = {
    async withTransaction(fn) {
      return fn({});
    }
  };

  const service = new CategoryService({
    categoryRepository,
    recordRepository,
    budgetRepository,
    transactionManager
  });

  return {
    service,
    categories,
    setBudget: (b) => {
      attachedBudget = b;
    },
    setRecordCount: (n) => {
      recordCount = n;
    },
    getLastReassign: () => lastReassign
  };
}

describe('CategoryService', () => {
  it('seeds 10 expense and 3 income default categories and skips when already seeded', async () => {
    const { service } = createHarness();
    await assert.rejects(() => service.seedDefaults(''), ValidationError);

    const seeded = await service.seedDefaults('u1');
    assert.equal(
      seeded.length,
      DEFAULT_EXPENSE_CATEGORIES.length + DEFAULT_INCOME_CATEGORIES.length
    );

    const secondRun = await service.seedDefaults('u1');
    assert.equal(secondRun.length, seeded.length);

    const listed = await service.list('u1');
    assert.equal(listed.length, seeded.length);
  });

  it('creates and renames custom categories while enforcing uniqueness and protecting Other', async () => {
    const { service, categories } = createHarness();

    const cat = await service.create('u1', { name: 'Dining', type: CategoryType.EXPENSE });
    assert.equal(cat.name, 'Dining');
    assert.equal(cat.predefined, false);

    await assert.rejects(
      () => service.create('u1', { name: 'dining', type: CategoryType.EXPENSE }),
      ConflictError
    );

    const renamed = await service.rename('u1', cat.categoryId, 'Restaurants');
    assert.equal(renamed.name, 'Restaurants');

    const cat2 = await service.create('u1', { name: 'Travel', type: CategoryType.EXPENSE });
    await assert.rejects(
      () => service.rename('u1', cat2.categoryId, 'restaurants'),
      ConflictError
    );

    await assert.rejects(() => service.rename('u1', 'missing', 'X'), NotFoundError);

    const other = new Category({
      categoryId: 'cat-other',
      userId: 'u1',
      name: 'Other',
      type: CategoryType.EXPENSE,
      predefined: true
    });
    categories.set(other.categoryId, other);
    await assert.rejects(() => service.rename('u1', 'cat-other', 'Misc'), ConflictError);
  });

  it('deletes custom categories with mandatory same-type reassignment and blocks protected/budgeted ones', async () => {
    const { service, categories, setBudget, setRecordCount, getLastReassign } = createHarness();

    const otherExp = new Category({
      categoryId: 'other-exp',
      userId: 'u1',
      name: 'Other',
      type: CategoryType.EXPENSE,
      predefined: true
    });
    const expCat = new Category({
      categoryId: 'exp-1',
      userId: 'u1',
      name: 'Snacks',
      type: CategoryType.EXPENSE,
      predefined: false
    });
    const incCat = new Category({
      categoryId: 'inc-1',
      userId: 'u1',
      name: 'Bonus',
      type: CategoryType.INCOME,
      predefined: false
    });
    categories.set(otherExp.categoryId, otherExp);
    categories.set(expCat.categoryId, expCat);
    categories.set(incCat.categoryId, incCat);

    await assert.rejects(() => service.deleteAndReassign('u1', 'missing'), NotFoundError);
    await assert.rejects(() => service.deleteAndReassign('u1', 'other-exp'), ConflictError);

    setBudget(
      new Budget({
        budgetId: 'b1',
        userId: 'u1',
        categoryId: 'exp-1',
        monthlyAmount: Money.fromMinorUnits(5000n)
      })
    );
    await assert.rejects(() => service.deleteAndReassign('u1', 'exp-1'), ConflictError);
    setBudget(null);

    setRecordCount(3);
    await assert.rejects(() => service.deleteAndReassign('u1', 'exp-1', null), ValidationError);
    await assert.rejects(() => service.deleteAndReassign('u1', 'exp-1', 'exp-1'), ValidationError);
    await assert.rejects(() => service.deleteAndReassign('u1', 'exp-1', 'missing'), NotFoundError);
    await assert.rejects(() => service.deleteAndReassign('u1', 'exp-1', 'inc-1'), ValidationError);

    const res = await service.deleteAndReassign('u1', 'exp-1', 'other-exp');
    assert.deepEqual(res, { deleted: true, reassignedCount: 3 });
    assert.deepEqual(getLastReassign(), { userId: 'u1', fromId: 'exp-1', toId: 'other-exp' });
    assert.equal(categories.has('exp-1'), false);

    setRecordCount(0);
    const res2 = await service.deleteAndReassign('u1', 'inc-1', null);
    assert.deepEqual(res2, { deleted: true, reassignedCount: 0 });
  });
});
