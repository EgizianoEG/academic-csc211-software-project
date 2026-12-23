/** Aggregates account balances, monthly and annual cash flow, expense breakdowns and budget status for reports and dashboard. */

import { Money } from '../domain/Money.js';
import { RecordType, BudgetStatus } from '../domain/enums.js';
import { ValidationError } from '../domain/errors.js';
import { getCurrentAppDate } from '../config/env.js';

function buildCategoryBreakdown(expenseByCategoryMap, categoryMap, totalExpensesMinor) {
  const rows = [];
  for (const [categoryId, sumMinor] of expenseByCategoryMap.entries()) {
    if (sumMinor <= 0n) {
      continue;
    }
    const category = categoryMap.get(categoryId);
    // Compute tenths of a percent with integer arithmetic before converting for display.
    const percentOfTotal =
      totalExpensesMinor > 0n
        ? Number((sumMinor * 1000n) / totalExpensesMinor) / 10
        : 0;
    rows.push({
      categoryId,
      categoryName: category ? category.name : 'Uncategorized',
      totalAmount: Money.fromMinorUnits(sumMinor).toMinorUnitsString(),
      percentOfTotal,
      _minor: sumMinor
    });
  }

  // Sort by exact minor units, retaining the temporary BigInt only until serialization.
  rows.sort((a, b) => {
    if (a._minor > b._minor) return -1;
    if (a._minor < b._minor) return 1;
    return a.categoryName.localeCompare(b.categoryName);
  });

  return rows.map(({ _minor, ...rest }) => rest);
}

export class ReportService {
  /**
   * @param {{ accountRepository: object, recordRepository: object, categoryRepository: object, budgetRepository: object, config?: object }} deps
   */
  constructor({
    accountRepository,
    recordRepository,
    categoryRepository,
    budgetRepository,
    config = {}
  }) {
    this.accountRepository = accountRepository;
    this.recordRepository = recordRepository;
    this.categoryRepository = categoryRepository;
    this.budgetRepository = budgetRepository;
    this.config = config || { appTimezone: 'UTC' };
  }

  /**
   * Compute dashboard summary for current month through appDate (excluding upcoming records and transfers from income/expenses).
   * @param {string} userId
   * @returns {Promise<object>}
   */
  async getDashboard(userId) {
    const todayYmd = getCurrentAppDate(this.config.appTimezone);
    const currentMonth = todayYmd.slice(0, 7);

    const [accounts, records, categories, budgets] = await Promise.all([
      this.accountRepository.findAllByUser(userId, true),
      this.recordRepository.findAllForBalance(userId),
      this.categoryRepository.findAllByUser(userId),
      this.budgetRepository.findAllByUser(userId)
    ]);

    const accountMap = new Map(accounts.map((a) => [a.accountId, a]));
    const categoryMap = new Map(categories.map((c) => [c.categoryId, c]));

    let netWorthMinor = 0n;
    const accountSummaries = accounts.map((acc) => {
      const currentBalance = acc.calculateBalance(records, todayYmd);
      netWorthMinor += currentBalance.minorUnits;
      return {
        ...acc.toJSON(),
        currentBalance: currentBalance.toMinorUnitsString()
      };
    });
    const totalNetWorth = Money.fromMinorUnits(netWorthMinor);

    let incomeMinor = 0n;
    let expenseMinor = 0n;
    let upcomingCount = 0;
    let settledCurrentMonthCount = 0;
    const expenseByCategoryMap = new Map();

    for (const record of records) {
      if (record.date > todayYmd) {
        upcomingCount += 1;
        continue;
      }
      if (!record.date.startsWith(currentMonth)) {
        continue;
      }
      if (record.type === RecordType.INCOME) {
        incomeMinor += record.amount.minorUnits;
        settledCurrentMonthCount += 1;
      } else if (record.type === RecordType.EXPENSE) {
        expenseMinor += record.amount.minorUnits;
        settledCurrentMonthCount += 1;
        const prev = expenseByCategoryMap.get(record.categoryId) || 0n;
        expenseByCategoryMap.set(record.categoryId, prev + record.amount.minorUnits);
      }
    }

    const totalIncome = Money.fromMinorUnits(incomeMinor);
    const totalExpenses = Money.fromMinorUnits(expenseMinor);
    const netAmount = totalIncome.subtract(totalExpenses);

    const expensesByCategory = buildCategoryBreakdown(
      expenseByCategoryMap,
      categoryMap,
      expenseMinor
    );
    const topExpenseCategories = expensesByCategory.slice(0, 5).map((item) => ({
      categoryId: item.categoryId,
      categoryName: item.categoryName,
      totalAmount: item.totalAmount
    }));

    const budgetSummaries = budgets.map((budget) => {
      const spent = budget.calculateSpent(records, currentMonth, todayYmd);
      const remaining = budget.calculateRemaining(spent);
      const percentUsed = budget.calculatePercentUsed(spent);
      const status = budget.evaluateStatus(spent);
      const cat = categoryMap.get(budget.categoryId);
      return {
        budgetId: budget.budgetId,
        categoryId: budget.categoryId,
        categoryName: budget.categoryName || (cat ? cat.name : ''),
        monthlyAmount: budget.monthlyAmount.toMinorUnitsString(),
        spent: spent.toMinorUnitsString(),
        remaining: remaining.toMinorUnitsString(),
        percentUsed,
        status
      };
    });

    const budgetAlerts = budgetSummaries.filter(
      (b) => b.status === BudgetStatus.WARNING || b.status === BudgetStatus.OVERSPENT
    );

    const recentRecords = [...records]
      .sort((a, b) => {
        if (a.date !== b.date) return b.date.localeCompare(a.date);
        return b.createdAt.getTime() - a.createdAt.getTime();
      })
      .slice(0, 6)
      .map((r) => ({
        ...r.toJSON(),
        isUpcoming: r.isUpcoming(todayYmd),
        accountName: accountMap.get(r.accountId)?.name || null,
        destinationAccountName: r.destinationAccountId
          ? accountMap.get(r.destinationAccountId)?.name || null
          : null,
        categoryName: r.categoryId ? categoryMap.get(r.categoryId)?.name || null : null
      }));

    return {
      month: currentMonth,
      appDate: todayYmd,
      totalBalance: totalNetWorth.toMinorUnitsString(),
      totalNetWorth: totalNetWorth.toMinorUnitsString(),
      totalIncome: totalIncome.toMinorUnitsString(),
      totalExpenses: totalExpenses.toMinorUnitsString(),
      netAmount: netAmount.toMinorUnitsString(),
      accounts: accountSummaries,
      topExpenseCategories,
      expensesByCategory,
      recentRecords,
      budgets: budgetSummaries,
      budgetAlerts,
      upcomingCount,
      hasData: settledCurrentMonthCount > 0
    };
  }

  /**
   * Generate monthly income/expense summary, category breakdown, and daily series.
   * Excludes transfers and upcoming records (date > todayYmd).
   * @param {string} userId
   * @param {number} year
   * @param {number} month
   * @param {string[]} [accountIds=[]]
   * @returns {Promise<object>}
   */
  async getMonthlyReport(userId, year, month, accountIds = []) {
    const yearInt = Number(year);
    const monthInt = Number(month);
    if (!Number.isInteger(yearInt) || yearInt < 1900 || yearInt > 2100) {
      throw new ValidationError('Invalid report year.', {
        details: [{ field: 'year', message: 'Year must be an integer between 1900 and 2100.' }]
      });
    }
    if (!Number.isInteger(monthInt) || monthInt < 1 || monthInt > 12) {
      throw new ValidationError('Invalid report month.', {
        details: [{ field: 'month', message: 'Month must be an integer between 1 and 12.' }]
      });
    }

    const todayYmd = getCurrentAppDate(this.config.appTimezone);
    const yearStr = String(yearInt).padStart(4, '0');
    const monthStr = String(monthInt).padStart(2, '0');
    const yearMonth = `${yearStr}-${monthStr}`;
    const daysInMonth = new Date(Date.UTC(yearInt, monthInt, 0)).getUTCDate();

    const accountFilter = Array.isArray(accountIds) && accountIds.length > 0
      ? new Set(accountIds.map(String))
      : null;

    const [records, categories] = await Promise.all([
      this.recordRepository.findAllForBalance(userId),
      this.categoryRepository.findAllByUser(userId)
    ]);

    const categoryMap = new Map(categories.map((c) => [c.categoryId, c]));
    const expenseByCategoryMap = new Map();

    const dailyBuckets = new Array(daysInMonth);
    for (let d = 1; d <= daysInMonth; d += 1) {
      const dd = String(d).padStart(2, '0');
      dailyBuckets[d - 1] = {
        date: `${yearMonth}-${dd}`,
        incomeMinor: 0n,
        expenseMinor: 0n
      };
    }

    let incomeMinor = 0n;
    let expenseMinor = 0n;
    let matchedCount = 0;

    for (const record of records) {
      if (record.type === RecordType.TRANSFER) continue;
      if (record.date > todayYmd) continue;
      if (!record.date.startsWith(yearMonth)) continue;
      if (accountFilter && !accountFilter.has(record.accountId)) continue;

      matchedCount += 1;
      const dayIdx = Number(record.date.slice(8, 10)) - 1;

      if (record.type === RecordType.INCOME) {
        incomeMinor += record.amount.minorUnits;
        if (dailyBuckets[dayIdx]) {
          dailyBuckets[dayIdx].incomeMinor += record.amount.minorUnits;
        }
      } else if (record.type === RecordType.EXPENSE) {
        expenseMinor += record.amount.minorUnits;
        if (dailyBuckets[dayIdx]) {
          dailyBuckets[dayIdx].expenseMinor += record.amount.minorUnits;
        }
        const prev = expenseByCategoryMap.get(record.categoryId) || 0n;
        expenseByCategoryMap.set(record.categoryId, prev + record.amount.minorUnits);
      }
    }

    const totalIncome = Money.fromMinorUnits(incomeMinor);
    const totalExpenses = Money.fromMinorUnits(expenseMinor);
    const netAmount = totalIncome.subtract(totalExpenses);

    return {
      year: yearInt,
      month: monthInt,
      yearMonth,
      hasData: matchedCount > 0,
      totalIncome: totalIncome.toMinorUnitsString(),
      totalExpenses: totalExpenses.toMinorUnitsString(),
      netAmount: netAmount.toMinorUnitsString(),
      expensesByCategory: buildCategoryBreakdown(expenseByCategoryMap, categoryMap, expenseMinor),
      dailySeries: dailyBuckets.map((b) => ({
        date: b.date,
        income: Money.fromMinorUnits(b.incomeMinor).toMinorUnitsString(),
        expenses: Money.fromMinorUnits(b.expenseMinor).toMinorUnitsString()
      }))
    };
  }

  /**
   * Generate yearly income/expense summary, category breakdown, and 12-month series.
   * Excludes transfers and upcoming records (date > todayYmd).
   * @param {string} userId
   * @param {number} year
   * @param {string[]} [accountIds=[]]
   * @returns {Promise<object>}
   */
  async getYearlyReport(userId, year, accountIds = []) {
    const yearInt = Number(year);
    if (!Number.isInteger(yearInt) || yearInt < 1900 || yearInt > 2100) {
      throw new ValidationError('Invalid report year.', {
        details: [{ field: 'year', message: 'Year must be an integer between 1900 and 2100.' }]
      });
    }

    const todayYmd = getCurrentAppDate(this.config.appTimezone);
    const yearPrefix = `${String(yearInt).padStart(4, '0')}-`;

    const accountFilter = Array.isArray(accountIds) && accountIds.length > 0
      ? new Set(accountIds.map(String))
      : null;

    const [records, categories] = await Promise.all([
      this.recordRepository.findAllForBalance(userId),
      this.categoryRepository.findAllByUser(userId)
    ]);

    const categoryMap = new Map(categories.map((c) => [c.categoryId, c]));
    const expenseByCategoryMap = new Map();

    const monthlyBuckets = new Array(12);
    for (let m = 1; m <= 12; m += 1) {
      const mm = String(m).padStart(2, '0');
      monthlyBuckets[m - 1] = {
        month: m,
        yearMonth: `${yearPrefix}${mm}`,
        incomeMinor: 0n,
        expenseMinor: 0n
      };
    }

    let incomeMinor = 0n;
    let expenseMinor = 0n;
    let matchedCount = 0;

    for (const record of records) {
      if (record.type === RecordType.TRANSFER) continue;
      if (record.date > todayYmd) continue;
      if (!record.date.startsWith(yearPrefix)) continue;
      if (accountFilter && !accountFilter.has(record.accountId)) continue;

      matchedCount += 1;
      const monthIdx = Number(record.date.slice(5, 7)) - 1;

      if (record.type === RecordType.INCOME) {
        incomeMinor += record.amount.minorUnits;
        if (monthlyBuckets[monthIdx]) {
          monthlyBuckets[monthIdx].incomeMinor += record.amount.minorUnits;
        }
      } else if (record.type === RecordType.EXPENSE) {
        expenseMinor += record.amount.minorUnits;
        if (monthlyBuckets[monthIdx]) {
          monthlyBuckets[monthIdx].expenseMinor += record.amount.minorUnits;
        }
        const prev = expenseByCategoryMap.get(record.categoryId) || 0n;
        expenseByCategoryMap.set(record.categoryId, prev + record.amount.minorUnits);
      }
    }

    const totalIncome = Money.fromMinorUnits(incomeMinor);
    const totalExpenses = Money.fromMinorUnits(expenseMinor);
    const netAmount = totalIncome.subtract(totalExpenses);

    return {
      year: yearInt,
      hasData: matchedCount > 0,
      totalIncome: totalIncome.toMinorUnitsString(),
      totalExpenses: totalExpenses.toMinorUnitsString(),
      netAmount: netAmount.toMinorUnitsString(),
      expensesByCategory: buildCategoryBreakdown(expenseByCategoryMap, categoryMap, expenseMinor),
      monthlySeries: monthlyBuckets.map((b) => ({
        month: b.month,
        yearMonth: b.yearMonth,
        income: Money.fromMinorUnits(b.incomeMinor).toMinorUnitsString(),
        expenses: Money.fromMinorUnits(b.expenseMinor).toMinorUnitsString()
      }))
    };
  }
}

export default ReportService;
