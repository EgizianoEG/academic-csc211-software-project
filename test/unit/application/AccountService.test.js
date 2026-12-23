/** Unit tests account workflows using in-memory dependencies, including balances and deletion restrictions. */

import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { AccountService } from '../../../src/application/AccountService.js';
import {
  Record,
  Money,
  AccountType,
  RecordType,
  ValidationError,
  NotFoundError,
  ConflictError
} from '../../../src/domain/index.js';

function createHarness() {
  const accounts = new Map();
  const records = [];
  let hasTransfers = false;
  let userExists = true;

  const accountRepository = {
    async findAllByUser(userId, includeArchived = true) {
      return [...accounts.values()].filter(
        (a) => a.userId === userId && (includeArchived || !a.archived)
      );
    },
    async findById(userId, accountId) {
      const a = accounts.get(accountId);
      return a && a.userId === userId ? a : null;
    },
    async countByUser(userId) {
      return [...accounts.values()].filter((a) => a.userId === userId).length;
    },
    async existsByName(userId, name, excludeId) {
      const lower = name.trim().toLowerCase();
      return [...accounts.values()].some(
        (a) =>
          a.userId === userId &&
          a.name.toLowerCase() === lower &&
          a.accountId !== excludeId
      );
    },
    async create(account) {
      accounts.set(account.accountId, account);
      return account;
    },
    async save(account) {
      if (!accounts.has(account.accountId)) return null;
      accounts.set(account.accountId, account);
      return account;
    },
    async delete(userId, accountId) {
      const a = accounts.get(accountId);
      if (!a || a.userId !== userId) return false;
      accounts.delete(accountId);
      return true;
    }
  };

  const recordRepository = {
    async findAllForBalance(userId) {
      return records.filter((r) => r.userId === userId);
    },
    async findByAccountIds(userId, ids) {
      const set = new Set(ids);
      return records.filter(
        (r) =>
          r.userId === userId &&
          (set.has(r.accountId) || (r.destinationAccountId && set.has(r.destinationAccountId)))
      );
    },
    async hasTransfersForAccount() {
      return hasTransfers;
    }
  };

  const userRepository = {
    async lockUserRow() {
      return userExists;
    }
  };

  const transactionManager = {
    async withTransaction(fn) {
      return fn({});
    }
  };

  const service = new AccountService({
    accountRepository,
    recordRepository,
    userRepository,
    transactionManager,
    config: { appTimezone: 'UTC' }
  });

  return {
    service,
    accounts,
    addRecord: (r) => records.push(r),
    setHasTransfers: (flag) => {
      hasTransfers = flag;
    },
    setUserExists: (flag) => {
      userExists = flag;
    }
  };
}

describe('AccountService', () => {
  it('creates accounts up to 8, enforces unique names, and rejects 9th account', async () => {
    const { service, setUserExists } = createHarness();

    await assert.rejects(
      () => service.create('u1', { name: 'Bad', type: AccountType.CASH, openingBalance: '12.34' }),
      ValidationError
    );

    setUserExists(false);
    await assert.rejects(
      () => service.create('u1', { name: 'Cash', type: AccountType.CASH, openingBalance: '0' }),
      NotFoundError
    );
    setUserExists(true);

    const first = await service.create('u1', {
      name: 'Wallet',
      type: AccountType.CASH,
      openingBalance: '-500'
    });
    assert.equal(first.openingBalance, '-500');
    assert.equal(first.currentBalance, '-500');

    await assert.rejects(
      () => service.create('u1', { name: 'wallet', type: AccountType.BANK, openingBalance: '0' }),
      ConflictError
    );

    for (let i = 2; i <= 8; i += 1) {
      await service.create('u1', {
        name: `Account ${i}`,
        type: AccountType.BANK,
        openingBalance: '1000'
      });
    }

    await assert.rejects(
      () =>
        service.create('u1', {
          name: 'Account 9',
          type: AccountType.SAVINGS,
          openingBalance: '0'
        }),
      ConflictError
    );
  });

  it('lists accounts with derived balances and net worth, updates, archives, and blocks delete on transfers', async () => {
    const { service, addRecord, setHasTransfers } = createHarness();

    const a1 = await service.create('u1', {
      name: 'Checking',
      type: AccountType.BANK,
      openingBalance: '10000'
    });
    await service.create('u1', {
      name: 'Savings',
      type: AccountType.SAVINGS,
      openingBalance: '20000'
    });

    addRecord(
      new Record({
        recordId: 'r1',
        userId: 'u1',
        accountId: a1.accountId,
        categoryId: 'cat-1',
        type: RecordType.EXPENSE,
        date: '2000-01-01',
        amount: Money.fromMinorUnits(2500n)
      })
    );
    addRecord(
      new Record({
        recordId: 'r2',
        userId: 'u1',
        accountId: a1.accountId,
        categoryId: 'cat-1',
        type: RecordType.EXPENSE,
        date: '2999-12-31',
        amount: Money.fromMinorUnits(99999n)
      })
    );

    const listed = await service.listWithBalances('u1');
    assert.equal(listed.accounts.length, 2);
    assert.equal(listed.totalNetWorth, '27500');

    await assert.rejects(() => service.update('u1', a1.accountId, {}), ValidationError);
    await assert.rejects(
      () => service.update('u1', a1.accountId, { name: 'savings' }),
      ConflictError
    );

    const updated = await service.update('u1', a1.accountId, {
      name: 'Main Checking',
      type: AccountType.CARD
    });
    assert.equal(updated.name, 'Main Checking');
    assert.equal(updated.type, AccountType.CARD);
    assert.equal(updated.currentBalance, '7500');

    await assert.rejects(() => service.setArchived('u1', a1.accountId, 'yes'), ValidationError);
    const archived = await service.archive('u1', a1.accountId);
    assert.equal(archived.archived, true);

    const activeOnly = await service.list('u1', { includeArchived: false });
    assert.equal(activeOnly.accounts.length, 1);
    assert.equal(activeOnly.totalNetWorth, '27500');

    const unarchived = await service.unarchive('u1', a1.accountId);
    assert.equal(unarchived.archived, false);

    setHasTransfers(true);
    await assert.rejects(() => service.delete('u1', a1.accountId), ConflictError);

    setHasTransfers(false);
    const deleted = await service.delete('u1', a1.accountId);
    assert.deepEqual(deleted, { deleted: true });
    await assert.rejects(() => service.delete('u1', a1.accountId), NotFoundError);
  });
});
