/** Unit tests dashboard and period-report calculations using in-memory financial records. */

import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { ReportService } from '../../../src/application/ReportService.js';
import {
  Account,
  Category,
  Record,
  Budget,
  Money,
  AccountType,
  CategoryType,
  RecordType,
  BudgetStatus,
  ValidationError
} from '../../../src/domain/index.js';
import { getCurrentAppDate } from '../../../src/config/env.js';

describe('ReportService', () => {
  function setup() {
    const todayYmd = getCurrentAppDate('UTC');
    const [yStr, mStr] = todayYmd.split('-');
    const year = Number(yStr);
    const month = Number(mStr);

    const accounts = [
      new Account({
        accountId: 'acc-1',
        userId: 'u1',
        name: 'Bank',
        type: AccountType.BANK,
        openingBalance: Money.fromMinorUnits(10000n)
      }),
      new Account({
        accountId: 'acc-2',
        userId: 'u1',
        name: 'Cash',
        type: AccountType.CASH,
        openingBalance: Money.fromMinorUnits(5000n)
      })
    ];

    const categories = [
      new Category({
        categoryId: 'cat-food',
        userId: 'u1',
        name: 'Food',
        type: CategoryType.EXPENSE,
        predefined: true
      }),
      new Category({
        categoryId: 'cat-rent',
        userId: 'u1',
        name: 'Rent',
        type: CategoryType.EXPENSE,
        predefined: true
      }),
      new Category({
        categoryId: 'cat-sal',
        userId: 'u1',
        name: 'Salary',
        type: CategoryType.INCOME,
        predefined: true
      })
    ];

    const records = [
      new Record({
        recordId: 'r1',
        userId: 'u1',
        accountId: 'acc-1',
        categoryId: 'cat-sal',
        type: RecordType.INCOME,
        date: todayYmd,
        amount: Money.fromMinorUnits(100000n)
      }),
      new Record({
        recordId: 'r2',
        userId: 'u1',
        accountId: 'acc-1',
        categoryId: 'cat-rent',
        type: RecordType.EXPENSE,
        date: todayYmd,
        amount: Money.fromMinorUnits(40000n)
      }),
      new Record({
        recordId: 'r3',
        userId: 'u1',
        accountId: 'acc-2',
        categoryId: 'cat-food',
        type: RecordType.EXPENSE,
        date: todayYmd,
        amount: Money.fromMinorUnits(10000n)
      }),
      new Record({
        recordId: 'r4',
        userId: 'u1',
        accountId: 'acc-1',
        destinationAccountId: 'acc-2',
        categoryId: null,
        type: RecordType.TRANSFER,
        date: todayYmd,
        amount: Money.fromMinorUnits(2000n)
      }),
      new Record({
        recordId: 'r5',
        userId: 'u1',
        accountId: 'acc-1',
        categoryId: 'cat-food',
        type: RecordType.EXPENSE,
        date: '2999-12-31',
        amount: Money.fromMinorUnits(99999n)
      })
    ];

    const budgets = [
      new Budget({
        budgetId: 'b1',
        userId: 'u1',
        categoryId: 'cat-food',
        monthlyAmount: Money.fromMinorUnits(10000n)
      })
    ];

    const service = new ReportService({
      accountRepository: { async findAllByUser() { return accounts; } },
      recordRepository: { async findAllForBalance() { return records; } },
      categoryRepository: { async findAllByUser() { return categories; } },
      budgetRepository: { async findAllByUser() { return budgets; } },
      config: { appTimezone: 'UTC' }
    });

    return { service, year, month, todayYmd };
  }

  it('produces dashboard summary with net worth, cashflow, top categories, and budget alerts', async () => {
    const { service } = setup();
    const dash = await service.getDashboard('u1');

    assert.equal(dash.totalNetWorth, '65000');
    assert.equal(dash.totalIncome, '100000');
    assert.equal(dash.totalExpenses, '50000');
    assert.equal(dash.netAmount, '50000');
    assert.equal(dash.topExpenseCategories[0].categoryName, 'Rent');
    assert.equal(dash.budgetAlerts.length, 1);
    assert.equal(dash.budgetAlerts[0].status, BudgetStatus.OVERSPENT);
    assert.equal(dash.upcomingCount, 1);
    assert.equal(dash.hasData, true);
  });

  it('produces monthly and yearly reports with account filtering and empty-state detection', async () => {
    const { service, year, month } = setup();

    await assert.rejects(() => service.getMonthlyReport('u1', 1800, 1), ValidationError);
    await assert.rejects(() => service.getMonthlyReport('u1', 2026, 13), ValidationError);
    await assert.rejects(() => service.getYearlyReport('u1', 2200), ValidationError);

    const monthlyAll = await service.getMonthlyReport('u1', year, month);
    assert.equal(monthlyAll.hasData, true);
    assert.equal(monthlyAll.totalIncome, '100000');
    assert.equal(monthlyAll.totalExpenses, '50000');
    assert.equal(monthlyAll.expensesByCategory.length, 2);

    const monthlyAcc2 = await service.getMonthlyReport('u1', year, month, ['acc-2']);
    assert.equal(monthlyAcc2.totalIncome, '0');
    assert.equal(monthlyAcc2.totalExpenses, '10000');
    assert.equal(monthlyAcc2.netAmount, '-10000');

    const yearly = await service.getYearlyReport('u1', year);
    assert.equal(yearly.hasData, true);
    assert.equal(yearly.monthlySeries.length, 12);
    assert.equal(yearly.totalExpenses, '50000');

    const emptyYear = await service.getYearlyReport('u1', 1995);
    assert.equal(emptyYear.hasData, false);
    assert.equal(emptyYear.totalIncome, '0');
  });
});
