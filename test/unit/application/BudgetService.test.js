/** Unit tests budget management and status transitions without a database. */

import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { BudgetService } from '../../../src/application/BudgetService.js';
import {
  Category,
  Record,
  Money,
  CategoryType,
  RecordType,
  BudgetStatus,
  ValidationError,
  NotFoundError
} from '../../../src/domain/index.js';
import { getCurrentAppDate } from '../../../src/config/env.js';

function createHarness() {
  const budgets = new Map();
  const categories = new Map();
  const records = [];

  categories.set(
    'cat-food',
    new Category({
      categoryId: 'cat-food',
      userId: 'u1',
      name: 'Food',
      type: CategoryType.EXPENSE,
      predefined: true
    })
  );
  categories.set(
    'cat-salary',
    new Category({
      categoryId: 'cat-salary',
      userId: 'u1',
      name: 'Salary',
      type: CategoryType.INCOME,
      predefined: true
    })
  );

  const budgetRepository = {
    async findAllByUser(userId) {
      return [...budgets.values()].filter((b) => b.userId === userId);
    },
    async findById(userId, budgetId) {
      const b = budgets.get(budgetId);
      return b && b.userId === userId ? b : null;
    },
    async findByCategoryId(userId, categoryId) {
      return (
        [...budgets.values()].find((b) => b.userId === userId && b.categoryId === categoryId) ||
        null
      );
    },
    async upsert(budget) {
      const cat = categories.get(budget.categoryId);
      budget.categoryName = cat ? cat.name : '';
      budgets.set(budget.budgetId, budget);
      return budget;
    },
    async delete(userId, budgetId) {
      const b = budgets.get(budgetId);
      if (!b || b.userId !== userId) return false;
      budgets.delete(budgetId);
      return true;
    }
  };

  const categoryRepository = {
    async findById(userId, categoryId) {
      const c = categories.get(categoryId);
      return c && c.userId === userId ? c : null;
    }
  };

  const recordRepository = {
    async findByCategoryIds(userId, categoryIds) {
      const set = new Set(categoryIds);
      return records.filter((r) => r.userId === userId && set.has(r.categoryId));
    }
  };

  const service = new BudgetService({
    budgetRepository,
    categoryRepository,
    recordRepository,
    config: { appTimezone: 'UTC' }
  });

  return { service, budgets, categories, records };
}

describe('BudgetService', () => {
  it('sets, updates, lists, and deletes budgets while validating expense category and positive amount', async () => {
    const { service, records } = createHarness();
    const todayYmd = getCurrentAppDate('UTC');

    assert.deepEqual(await service.listWithStatus('u1'), []);

    await assert.rejects(() => service.setBudget('u1', { categoryId: '' }), ValidationError);
    await assert.rejects(
      () => service.setBudget('u1', { categoryId: 'cat-food', monthlyAmount: '0' }),
      ValidationError
    );
    await assert.rejects(
      () => service.setBudget('u1', { categoryId: 'missing', monthlyAmount: '10000' }),
      NotFoundError
    );
    await assert.rejects(
      () => service.setBudget('u1', { categoryId: 'cat-salary', monthlyAmount: '10000' }),
      ValidationError
    );

    const created = await service.setBudget('u1', 'cat-food', '10000');
    assert.equal(created.categoryName, 'Food');
    assert.equal(created.status, BudgetStatus.OK);
    assert.equal(created.spent, '0');
    assert.equal(created.remaining, '10000');

    records.push(
      new Record({
        recordId: 'r1',
        userId: 'u1',
        accountId: 'acc-1',
        categoryId: 'cat-food',
        type: RecordType.EXPENSE,
        date: todayYmd,
        amount: Money.fromMinorUnits(9000n)
      }),
      new Record({
        recordId: 'r2',
        userId: 'u1',
        accountId: 'acc-1',
        categoryId: 'cat-food',
        type: RecordType.EXPENSE,
        date: '2999-12-31',
        amount: Money.fromMinorUnits(5000n)
      })
    );

    const updated = await service.setBudget('u1', {
      categoryId: 'cat-food',
      monthlyAmount: Money.fromMinorUnits(10000n)
    });
    assert.equal(updated.budgetId, created.budgetId);
    assert.equal(updated.spent, '9000');
    assert.equal(updated.status, BudgetStatus.WARNING);

    const listed = await service.listWithStatus('u1');
    assert.equal(listed.length, 1);
    assert.equal(listed[0].status, BudgetStatus.WARNING);

    await assert.rejects(() => service.deleteBudget('u1', 'missing'), NotFoundError);
    await service.deleteBudget('u1', created.budgetId);
    assert.deepEqual(await service.listWithStatus('u1'), []);
  });

  it('evaluates getCategoryStatus and checkStatusChange across OK -> WARNING -> OVERSPENT transitions', async () => {
    const { service, records } = createHarness();
    const todayYmd = getCurrentAppDate('UTC');

    assert.equal(await service.getCategoryStatus('u1', null), null);
    assert.equal(await service.getCategoryStatus('u1', 'cat-food'), null);
    assert.equal(await service.checkStatusChange('u1', 'cat-food', null), null);

    await service.setBudget('u1', { categoryId: 'cat-food', monthlyAmount: '10000' });

    records.push(
      new Record({
        recordId: 'r1',
        userId: 'u1',
        accountId: 'acc-1',
        categoryId: 'cat-food',
        type: RecordType.EXPENSE,
        date: todayYmd,
        amount: Money.fromMinorUnits(8000n)
      })
    );
    assert.equal(await service.checkStatusChange('u1', 'cat-food', BudgetStatus.OK), null);

    records.push(
      new Record({
        recordId: 'r2',
        userId: 'u1',
        accountId: 'acc-1',
        categoryId: 'cat-food',
        type: RecordType.EXPENSE,
        date: todayYmd,
        amount: Money.fromMinorUnits(1000n)
      })
    );
    const warnAlert = await service.checkStatusChange('u1', 'cat-food', {
      status: BudgetStatus.OK
    });
    assert.equal(warnAlert.status, BudgetStatus.WARNING);

    records.push(
      new Record({
        recordId: 'r3',
        userId: 'u1',
        accountId: 'acc-1',
        categoryId: 'cat-food',
        type: RecordType.EXPENSE,
        date: todayYmd,
        amount: Money.fromMinorUnits(500n)
      })
    );
    assert.equal(
      await service.checkStatusChange('u1', 'cat-food', BudgetStatus.WARNING),
      null
    );

    records.push(
      new Record({
        recordId: 'r4',
        userId: 'u1',
        accountId: 'acc-1',
        categoryId: 'cat-food',
        type: RecordType.EXPENSE,
        date: todayYmd,
        amount: Money.fromMinorUnits(1000n)
      })
    );
    const overAlert = await service.checkStatusChange('u1', 'cat-food', BudgetStatus.WARNING);
    assert.equal(overAlert.status, BudgetStatus.OVERSPENT);
    assert.equal(overAlert.remaining, '-500');
  });
});
