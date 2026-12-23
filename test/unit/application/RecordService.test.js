/** Unit tests financial record mutations, validation and budget alerts using mock repositories. */

import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { RecordService } from '../../../src/application/RecordService.js';
import {
  Account,
  Category,
  Money,
  AccountType,
  CategoryType,
  RecordType,
  BudgetStatus,
  ValidationError,
  NotFoundError,
  ConflictError
} from '../../../src/domain/index.js';
import { getCurrentAppDate } from '../../../src/config/env.js';

function createHarness() {
  const accounts = new Map();
  const categories = new Map();
  const records = new Map();
  let nextStatus = null;
  const prevStatus = { status: BudgetStatus.OK };

  accounts.set(
    'acc-1',
    new Account({
      accountId: 'acc-1',
      userId: 'u1',
      name: 'Checking',
      type: AccountType.BANK,
      openingBalance: Money.fromMinorUnits(50000n)
    })
  );
  accounts.set(
    'acc-2',
    new Account({
      accountId: 'acc-2',
      userId: 'u1',
      name: 'Savings',
      type: AccountType.SAVINGS,
      openingBalance: Money.fromMinorUnits(10000n)
    })
  );
  accounts.set(
    'acc-arch',
    new Account({
      accountId: 'acc-arch',
      userId: 'u1',
      name: 'Old Card',
      type: AccountType.CARD,
      openingBalance: Money.zero(),
      archived: true
    })
  );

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
    'cat-sal',
    new Category({
      categoryId: 'cat-sal',
      userId: 'u1',
      name: 'Salary',
      type: CategoryType.INCOME,
      predefined: true
    })
  );

  const accountRepository = {
    async findByIdsForUpdate(userId, ids) {
      return ids
        .map((id) => accounts.get(id))
        .filter((a) => a && a.userId === userId);
    }
  };

  const categoryRepository = {
    async findById(userId, id) {
      const c = categories.get(id);
      return c && c.userId === userId ? c : null;
    }
  };

  const recordRepository = {
    async findById(userId, recordId) {
      const r = records.get(recordId);
      return r && r.userId === userId ? r : null;
    },
    async findByAccountIds(userId, ids) {
      const set = new Set(ids);
      return [...records.values()].filter(
        (r) =>
          r.userId === userId &&
          (set.has(r.accountId) || (r.destinationAccountId && set.has(r.destinationAccountId)))
      );
    },
    async findByFilter(userId, filter) {
      let items = [...records.values()].filter((r) => r.userId === userId);
      if (filter.type) items = items.filter((r) => r.type === filter.type);
      const totalCount = items.length;
      const offset = (filter.page - 1) * filter.pageSize;
      items = items.slice(offset, offset + filter.pageSize);
      return { items, totalCount };
    },
    async create(record) {
      records.set(record.recordId, record);
      return record;
    },
    async save(record) {
      if (!records.has(record.recordId)) return null;
      records.set(record.recordId, record);
      return record;
    },
    async delete(userId, recordId) {
      const r = records.get(recordId);
      if (!r || r.userId !== userId) return false;
      records.delete(recordId);
      return true;
    }
  };

  const budgetService = {
    async getCategoryStatus() {
      return prevStatus;
    },
    async checkStatusChange() {
      return nextStatus;
    }
  };

  const transactionManager = {
    async withTransaction(fn) {
      return fn({});
    }
  };

  const service = new RecordService({
    recordRepository,
    accountRepository,
    categoryRepository,
    budgetService,
    transactionManager,
    config: { appTimezone: 'UTC' }
  });

  return {
    service,
    accounts,
    records,
    setNextAlert: (a) => {
      nextStatus = a;
    }
  };
}

describe('RecordService', () => {
  it('creates, gets, lists, updates, and deletes records while enforcing archived, category match, and budget alerts', async () => {
    const { service, setNextAlert } = createHarness();
    const todayYmd = getCurrentAppDate('UTC');

    await assert.rejects(
      () =>
        service.create('u1', {
          type: RecordType.EXPENSE,
          accountId: 'acc-arch',
          categoryId: 'cat-food',
          date: todayYmd,
          amount: '500'
        }),
      ConflictError
    );

    await assert.rejects(
      () =>
        service.create('u1', {
          type: RecordType.EXPENSE,
          accountId: 'acc-1',
          categoryId: 'cat-sal',
          date: todayYmd,
          amount: '500'
        }),
      ValidationError
    );

    await assert.rejects(
      () =>
        service.create('u1', {
          type: RecordType.EXPENSE,
          accountId: 'missing-acc',
          categoryId: 'cat-food',
          date: todayYmd,
          amount: '500'
        }),
      NotFoundError
    );

    setNextAlert({ status: BudgetStatus.WARNING, categoryId: 'cat-food' });
    const created = await service.create('u1', {
      type: RecordType.EXPENSE,
      accountId: 'acc-1',
      categoryId: 'cat-food',
      date: todayYmd,
      amount: '45000',
      note: 'Groceries'
    });
    assert.equal(created.record.amount, '45000');
    assert.equal(created.record.isUpcoming, false);
    assert.equal(created.budgetAlert.status, BudgetStatus.WARNING);

    const fetched = await service.getById('u1', created.record.recordId);
    assert.equal(fetched.recordId, created.record.recordId);
    await assert.rejects(() => service.getById('u1', 'missing'), NotFoundError);

    setNextAlert(null);
    const transfer = await service.create('u1', {
      type: RecordType.TRANSFER,
      accountId: 'acc-1',
      destinationAccountId: 'acc-2',
      date: '2999-01-01',
      amount: '10000'
    });
    assert.equal(transfer.record.isUpcoming, true);
    assert.equal(transfer.budgetAlert, null);

    await assert.rejects(
      () => service.list('u1', { startDate: '2026-12-20', endDate: '2026-12-10' }),
      ValidationError
    );
    await assert.rejects(() => service.list('u1', { sortBy: 'note' }), ValidationError);
    const listRes = await service.list('u1', { type: RecordType.EXPENSE, page: 1, pageSize: 20 });
    assert.equal(listRes.totalCount, 1);
    assert.equal(listRes.totalPages, 1);

    await assert.rejects(
      () => service.update('u1', created.record.recordId, { accountId: 'acc-arch' }),
      ConflictError
    );
    const updated = await service.update('u1', created.record.recordId, {
      amount: '12000',
      note: 'Updated'
    });
    assert.equal(updated.record.amount, '12000');
    assert.equal(updated.record.note, 'Updated');

    await assert.rejects(
      () =>
        service.create('u1', {
          type: RecordType.INCOME,
          accountId: 'acc-1',
          categoryId: 'cat-sal',
          date: '2099-12-31',
          amount: Money.MAX_MINOR_UNITS.toString(10)
        }),
      ValidationError
    );

    await service.delete('u1', created.record.recordId);
    await assert.rejects(() => service.delete('u1', created.record.recordId), NotFoundError);
  });
});
