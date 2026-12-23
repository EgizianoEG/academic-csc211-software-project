/** Unit tests financial record types, calendar dates, account/category links and upcoming status. */

import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { Record, Money, RecordType, ValidationError } from '../../../src/domain/index.js';

function baseExpense(overrides = {}) {
  return {
    recordId: 'rec-1',
    userId: 'user-1',
    accountId: 'acc-1',
    destinationAccountId: null,
    categoryId: 'cat-food',
    type: RecordType.EXPENSE,
    date: '2026-12-15',
    amount: Money.fromMinorUnits(2550n),
    note: 'Lunch',
    ...overrides
  };
}

describe('Record entity', () => {
  it('validates INCOME, EXPENSE, and TRANSFER records and serializes JSON cleanly', () => {
    const expense = new Record(baseExpense({ note: 'a'.repeat(255) }));
    assert.equal(expense.isTransfer(), false);
    assert.equal(expense.toJSON().amount, '2550');

    const income = new Record(
      baseExpense({
        type: RecordType.INCOME,
        categoryId: 'cat-salary',
        note: null
      })
    );
    assert.equal(income.note, '');
    assert.equal(income.isTransfer(), false);

    const transfer = new Record({
      recordId: 'rec-t1',
      userId: 'user-1',
      accountId: 'acc-1',
      destinationAccountId: 'acc-2',
      categoryId: null,
      type: RecordType.TRANSFER,
      date: '2024-02-29',
      amount: Money.fromMinorUnits(10000n),
      note: 'Move to savings'
    });
    assert.equal(transfer.isTransfer(), true);
    assert.deepEqual(transfer.toJSON(), {
      recordId: 'rec-t1',
      accountId: 'acc-1',
      destinationAccountId: 'acc-2',
      categoryId: null,
      type: 'TRANSFER',
      date: '2024-02-29',
      amount: '10000',
      note: 'Move to savings'
    });
  });

  it('validates real calendar dates including leap years', () => {
    for (const validDate of ['2024-02-29', '2000-02-29', '2026-01-31', '2026-04-30']) {
      assert.doesNotThrow(() => new Record(baseExpense({ date: validDate })));
    }

    for (const invalidDate of [
      '2026-02-29',
      '1900-02-29',
      '2026-04-31',
      '2026-13-01',
      '2026-00-10',
      '2026-12-00',
      '2026/12/15',
      '15-12-2026',
      ''
    ]) {
      assert.throws(() => new Record(baseExpense({ date: invalidDate })), ValidationError);
    }
  });

  it('rejects invalid types, non-positive amounts, wrong category/destination links, same-account transfers, and notes > 255', () => {
    const invalidCases = [
      { recordId: '' },
      { userId: '' },
      { accountId: '' },
      { type: 'REFUND' },
      { amount: Money.zero() },
      { amount: Money.fromMinorUnits(-100n) },
      { amount: '100' },
      { note: 'x'.repeat(256) },
      { note: 123 },
      { type: RecordType.EXPENSE, categoryId: null },
      { type: RecordType.INCOME, categoryId: '' },
      { type: RecordType.EXPENSE, destinationAccountId: 'acc-2' },
      {
        type: RecordType.TRANSFER,
        categoryId: null,
        destinationAccountId: null
      },
      {
        type: RecordType.TRANSFER,
        categoryId: null,
        destinationAccountId: 'acc-1'
      },
      {
        type: RecordType.TRANSFER,
        categoryId: 'cat-food',
        destinationAccountId: 'acc-2'
      }
    ];

    for (const override of invalidCases) {
      assert.throws(() => new Record(baseExpense(override)), ValidationError);
    }
  });

  it('evaluates isUpcoming(todayYmd) accurately', () => {
    const record = new Record(baseExpense({ date: '2026-12-20' }));
    assert.equal(record.isUpcoming('2026-12-19'), true);
    assert.equal(record.isUpcoming('2026-12-20'), false);
    assert.equal(record.isUpcoming('2026-12-21'), false);
  });
});
