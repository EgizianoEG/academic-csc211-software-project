/** Unit tests account invariants, balance calculation, upcoming records and integer overflow handling. */

import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  Account,
  Record,
  Money,
  AccountType,
  RecordType,
  ValidationError
} from '../../../src/domain/index.js';

function makeRecord(overrides = {}) {
  return new Record({
    recordId: overrides.recordId || 'rec-1',
    userId: overrides.userId || 'user-1',
    accountId: overrides.accountId || 'acc-1',
    destinationAccountId: overrides.destinationAccountId ?? null,
    categoryId: overrides.categoryId !== undefined ? overrides.categoryId : 'cat-1',
    type: overrides.type || RecordType.EXPENSE,
    date: overrides.date || '2026-12-10',
    amount: overrides.amount || Money.fromMinorUnits(1000n),
    note: overrides.note || ''
  });
}

describe('Account entity', () => {
  it('supports negative, zero, and positive opening balances and serializes to JSON', () => {
    for (const balStr of ['-50000', '0', '125000']) {
      const account = new Account({
        accountId: 'acc-1',
        userId: 'user-1',
        name: '  Main Wallet  ',
        type: AccountType.CARD,
        openingBalance: Money.fromMinorUnitsString(balStr)
      });

      assert.equal(account.name, 'Main Wallet');
      assert.equal(account.type, AccountType.CARD);
      assert.equal(account.archived, false);
      assert.deepEqual(account.toJSON(), {
        accountId: 'acc-1',
        name: 'Main Wallet',
        type: 'CARD',
        openingBalance: balStr,
        archived: false
      });
    }
  });

  it('validates constructor inputs, rename, changeType, archive, and unarchive', () => {
    assert.throws(
      () => new Account({ accountId: '', userId: 'u1', name: 'Cash', type: AccountType.CASH }),
      ValidationError
    );
    assert.throws(
      () => new Account({ accountId: 'a1', userId: '', name: 'Cash', type: AccountType.CASH }),
      ValidationError
    );
    assert.throws(
      () =>
        new Account({
          accountId: 'a1',
          userId: 'u1',
          name: 'Cash',
          type: AccountType.CASH,
          openingBalance: '100'
        }),
      ValidationError
    );
    assert.throws(
      () => new Account({ accountId: 'a1', userId: 'u1', name: '   ', type: AccountType.CASH }),
      ValidationError
    );
    assert.throws(
      () =>
        new Account({
          accountId: 'a1',
          userId: 'u1',
          name: 'a'.repeat(51),
          type: AccountType.CASH
        }),
      ValidationError
    );
    assert.throws(
      () => new Account({ accountId: 'a1', userId: 'u1', name: 'Cash', type: 'CRYPTO' }),
      ValidationError
    );

    const acc = new Account({
      accountId: 'a1',
      userId: 'u1',
      name: 'Wallet',
      type: AccountType.CASH
    });

    acc.rename('  Bank Checking  ');
    assert.equal(acc.name, 'Bank Checking');
    assert.throws(() => acc.rename(''), ValidationError);
    assert.throws(() => acc.rename(null), ValidationError);

    acc.changeType(AccountType.BANK);
    assert.equal(acc.type, AccountType.BANK);
    assert.throws(() => acc.changeType('INVALID'), ValidationError);

    acc.archive();
    assert.equal(acc.archived, true);
    acc.unarchive();
    assert.equal(acc.archived, false);
  });

  it('derives balance from openingBalance, income, expense, incoming/outgoing transfers, and excludes upcoming records', () => {
    const acc = new Account({
      accountId: 'acc-1',
      userId: 'user-1',
      name: 'Checking',
      type: AccountType.BANK,
      openingBalance: Money.fromMinorUnits(10000n)
    });

    const today = '2026-12-15';
    const records = [
      makeRecord({
        recordId: 'r1',
        type: RecordType.INCOME,
        accountId: 'acc-1',
        date: '2026-12-01',
        amount: Money.fromMinorUnits(5000n)
      }),
      makeRecord({
        recordId: 'r2',
        type: RecordType.EXPENSE,
        accountId: 'acc-1',
        date: '2026-12-15',
        amount: Money.fromMinorUnits(1200n)
      }),
      makeRecord({
        recordId: 'r3',
        type: RecordType.TRANSFER,
        accountId: 'acc-1',
        destinationAccountId: 'acc-2',
        categoryId: null,
        date: '2026-12-10',
        amount: Money.fromMinorUnits(3000n)
      }),
      makeRecord({
        recordId: 'r4',
        type: RecordType.TRANSFER,
        accountId: 'acc-2',
        destinationAccountId: 'acc-1',
        categoryId: null,
        date: '2026-12-12',
        amount: Money.fromMinorUnits(2500n)
      }),
      makeRecord({
        recordId: 'r5',
        type: RecordType.INCOME,
        accountId: 'acc-1',
        date: '2026-12-16',
        amount: Money.fromMinorUnits(99999n)
      }),
      makeRecord({
        recordId: 'r6',
        type: RecordType.TRANSFER,
        accountId: 'acc-2',
        destinationAccountId: 'acc-1',
        categoryId: null,
        date: '2026-12-20',
        amount: Money.fromMinorUnits(88888n)
      }),
      makeRecord({
        recordId: 'r7',
        type: RecordType.EXPENSE,
        accountId: 'acc-3',
        date: '2026-12-05',
        amount: Money.fromMinorUnits(77777n)
      })
    ];

    const balance = acc.calculateBalance(records, today);
    assert.equal(balance.toMinorUnitsString(), '13300');
  });

  it('accumulates in order-independent BigInt without false intermediate overflow, but rejects final 64-bit overflow', () => {
    const acc = new Account({
      accountId: 'acc-1',
      userId: 'user-1',
      name: 'High Limit',
      type: AccountType.SAVINGS,
      openingBalance: Money.fromMinorUnits(Money.MAX_MINOR_UNITS)
    });

    const largeIncomeFirst = [
      makeRecord({
        recordId: 'r-inc',
        type: RecordType.INCOME,
        accountId: 'acc-1',
        date: '2026-12-01',
        amount: Money.fromMinorUnits(5000n)
      }),
      makeRecord({
        recordId: 'r-exp',
        type: RecordType.EXPENSE,
        accountId: 'acc-1',
        date: '2026-12-02',
        amount: Money.fromMinorUnits(5000n)
      })
    ];

    assert.equal(
      acc.calculateBalance(largeIncomeFirst, '2026-12-15').minorUnits,
      Money.MAX_MINOR_UNITS
    );
    assert.equal(
      acc.calculateBalance([...largeIncomeFirst].reverse(), '2026-12-15').minorUnits,
      Money.MAX_MINOR_UNITS
    );

    assert.throws(
      () => acc.calculateBalance([largeIncomeFirst[0]], '2026-12-15'),
      ValidationError
    );

    const minAcc = new Account({
      accountId: 'acc-min',
      userId: 'user-1',
      name: 'Low Limit',
      type: AccountType.CARD,
      openingBalance: Money.fromMinorUnits(Money.MIN_MINOR_UNITS)
    });
    assert.throws(
      () =>
        minAcc.calculateBalance(
          [
            makeRecord({
              accountId: 'acc-min',
              type: RecordType.EXPENSE,
              date: '2026-12-01',
              amount: Money.fromMinorUnits(1n)
            })
          ],
          '2026-12-15'
        ),
      ValidationError
    );

    assert.throws(() => acc.calculateBalance([], '2026-12'), ValidationError);
  });
});
