/** Unit tests monthly spending, remaining balance, percentages and budget thresholds. */

import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  Budget,
  Record,
  Money,
  BudgetStatus,
  RecordType,
  ValidationError
} from '../../../src/domain/index.js';

function makeRecord(overrides = {}) {
  return new Record({
    recordId: overrides.recordId || 'rec-1',
    userId: 'user-1',
    accountId: 'acc-1',
    destinationAccountId: overrides.destinationAccountId ?? null,
    categoryId: overrides.categoryId !== undefined ? overrides.categoryId : 'cat-food',
    type: overrides.type || RecordType.EXPENSE,
    date: overrides.date || '2026-12-10',
    amount: overrides.amount || Money.fromMinorUnits(1000n),
    note: ''
  });
}

describe('Budget entity', () => {
  it('validates constructor inputs, updateAmount, and toJSON', () => {
    assert.throws(
      () =>
        new Budget({
          budgetId: '',
          userId: 'u1',
          categoryId: 'cat-1',
          monthlyAmount: Money.fromMinorUnits(1000n)
        }),
      ValidationError
    );
    assert.throws(
      () =>
        new Budget({
          budgetId: 'b1',
          userId: 'u1',
          categoryId: 'cat-1',
          monthlyAmount: Money.zero()
        }),
      ValidationError
    );
    assert.throws(
      () =>
        new Budget({
          budgetId: 'b1',
          userId: 'u1',
          categoryId: 'cat-1',
          monthlyAmount: Money.fromMinorUnits(-1n)
        }),
      ValidationError
    );

    const budget = new Budget({
      budgetId: 'b1',
      userId: 'u1',
      categoryId: 'cat-food',
      monthlyAmount: Money.fromMinorUnits(10000n)
    });

    budget.updateAmount(Money.fromMinorUnits(20000n));
    assert.equal(budget.monthlyAmount.toMinorUnitsString(), '20000');
    assert.throws(() => budget.updateAmount(Money.zero()), ValidationError);
    assert.throws(() => budget.updateAmount('10000'), ValidationError);

    assert.deepEqual(budget.toJSON(), {
      budgetId: 'b1',
      categoryId: 'cat-food',
      monthlyAmount: '20000'
    });
  });

  it('calculates spent for target category and month, honoring optional todayYmd exclusion', () => {
    const budget = new Budget({
      budgetId: 'b1',
      userId: 'user-1',
      categoryId: 'cat-food',
      monthlyAmount: Money.fromMinorUnits(50000n)
    });

    const records = [
      makeRecord({ recordId: 'r1', date: '2026-12-01', amount: Money.fromMinorUnits(4000n) }),
      makeRecord({ recordId: 'r2', date: '2026-12-15', amount: Money.fromMinorUnits(3000n) }),
      makeRecord({ recordId: 'r3', date: '2026-12-20', amount: Money.fromMinorUnits(2000n) }),
      makeRecord({
        recordId: 'r4',
        categoryId: 'cat-transport',
        date: '2026-12-05',
        amount: Money.fromMinorUnits(9000n)
      }),
      makeRecord({
        recordId: 'r5',
        type: RecordType.INCOME,
        date: '2026-12-05',
        amount: Money.fromMinorUnits(15000n)
      }),
      makeRecord({
        recordId: 'r6',
        type: RecordType.TRANSFER,
        destinationAccountId: 'acc-2',
        categoryId: null,
        date: '2026-12-05',
        amount: Money.fromMinorUnits(8000n)
      }),
      makeRecord({ recordId: 'r7', date: '2026-11-30', amount: Money.fromMinorUnits(6000n) })
    ];

    assert.equal(budget.calculateSpent(records, '2026-12', null).toMinorUnitsString(), '9000');
    assert.equal(
      budget.calculateSpent(records, '2026-12', '2026-12-15').toMinorUnitsString(),
      '7000'
    );

    assert.throws(() => budget.calculateSpent(records, '2026-12-01'), ValidationError);
  });

  it('computes remaining, percentUsed, and exact BigInt status thresholds', () => {
    const budget = new Budget({
      budgetId: 'b1',
      userId: 'user-1',
      categoryId: 'cat-food',
      monthlyAmount: Money.fromMinorUnits(10000n)
    });

    const thresholdCases = [
      [0n, BudgetStatus.OK, '10000', 0],
      [8999n, BudgetStatus.OK, '1001', 89.9],
      [9000n, BudgetStatus.WARNING, '1000', 90],
      [9999n, BudgetStatus.WARNING, '1', 99.9],
      [10000n, BudgetStatus.OVERSPENT, '0', 100],
      [12500n, BudgetStatus.OVERSPENT, '-2500', 125]
    ];

    for (const [spentMinor, expectedStatus, expectedRemaining, expectedPct] of thresholdCases) {
      const spent = Money.fromMinorUnits(spentMinor);
      assert.equal(budget.evaluateStatus(spent), expectedStatus);
      assert.equal(budget.calculateRemaining(spent).toMinorUnitsString(), expectedRemaining);
      assert.equal(budget.calculatePercentUsed(spent), expectedPct);
    }

    const hugeLimit = Money.fromMinorUnits(9000000000000000000n);
    const hugeBudget = new Budget({
      budgetId: 'b-huge',
      userId: 'user-1',
      categoryId: 'cat-food',
      monthlyAmount: hugeLimit
    });
    const justBelow90 = Money.fromMinorUnits(8099999999999999999n);
    const exact90 = Money.fromMinorUnits(8100000000000000000n);

    assert.equal(hugeBudget.evaluateStatus(justBelow90), BudgetStatus.OK);
    assert.equal(hugeBudget.evaluateStatus(exact90), BudgetStatus.WARNING);

    assert.throws(() => budget.calculateRemaining(100n), ValidationError);
    assert.throws(() => budget.calculatePercentUsed(100n), ValidationError);
    assert.throws(() => budget.evaluateStatus(100n), ValidationError);
  });
});
