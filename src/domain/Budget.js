/** Defines a monthly expense limit and derives spent, remaining and budget warning status using exact money arithmetic. */

import { ValidationError } from './errors.js';
import { RecordType, BudgetStatus } from './enums.js';
import { Money } from './Money.js';

export class Budget {
  /**
   * @param {{ budgetId: string, userId: string, categoryId: string, monthlyAmount: Money, createdAt?: Date, updatedAt?: Date }} props
   */
  constructor({
    budgetId,
    userId,
    categoryId,
    monthlyAmount,
    createdAt = new Date(),
    updatedAt = new Date()
  }) {
    if (!budgetId || typeof budgetId !== 'string') {
      throw new ValidationError('Valid budgetId is required.');
    }
    if (!userId || typeof userId !== 'string') {
      throw new ValidationError('Valid userId is required.');
    }
    if (!categoryId || typeof categoryId !== 'string') {
      throw new ValidationError('Valid categoryId is required.');
    }
    if (!(monthlyAmount instanceof Money) || !monthlyAmount.isPositive()) {
      throw new ValidationError('Monthly budget amount must be greater than 0.', {
        details: [{ field: 'monthlyAmount', message: 'Monthly budget amount must be greater than 0.' }]
      });
    }

    this.budgetId = budgetId;
    this.userId = userId;
    this.categoryId = categoryId;
    this.monthlyAmount = monthlyAmount;
    this.createdAt = createdAt instanceof Date ? createdAt : new Date(createdAt);
    this.updatedAt = updatedAt instanceof Date ? updatedAt : new Date(updatedAt);
  }

  /**
   * @param {Money} amount
   */
  updateAmount(amount) {
    if (!(amount instanceof Money) || !amount.isPositive()) {
      throw new ValidationError('Monthly budget amount must be greater than 0.', {
        details: [{ field: 'monthlyAmount', message: 'Monthly budget amount must be greater than 0.' }]
      });
    }
    this.monthlyAmount = amount;
    this.updatedAt = new Date();
  }

  /**
   * Sum actual expense records for this category in the given YYYY-MM month,
   * excluding upcoming records whenever todayYmd is provided.
   * @param {Array<import('./Record.js').Record>} records
   * @param {string} yearMonth
   * @param {string|null} [todayYmd=null]
   * @returns {Money}
   */
  calculateSpent(records, yearMonth, todayYmd = null) {
    if (typeof yearMonth !== 'string' || !/^\d{4}-\d{2}$/.test(yearMonth)) {
      throw new ValidationError('Valid yearMonth (YYYY-MM) is required.');
    }

    let sum = 0n;
    for (const record of records) {
      if (
        record.type === RecordType.EXPENSE &&
        record.categoryId === this.categoryId &&
        record.date.startsWith(yearMonth)
      ) {
        if (todayYmd !== null && todayYmd !== undefined && record.date > todayYmd) {
          continue;
        }
        sum += record.amount.minorUnits;
      }
    }

    return Money.fromMinorUnits(sum);
  }

  /**
   * @param {Money} spent
   * @returns {Money}
   */
  calculateRemaining(spent) {
    if (!(spent instanceof Money)) {
      throw new ValidationError('Spent amount must be a Money instance.');
    }
    return this.monthlyAmount.subtract(spent);
  }

  /**
   * Compute display percentage to 1 decimal place using BigInt arithmetic.
   * @param {Money} spent
   * @returns {number}
   */
  calculatePercentUsed(spent) {
    if (!(spent instanceof Money)) {
      throw new ValidationError('Spent amount must be a Money instance.');
    }
    const tenths = (spent.minorUnits * 1000n) / this.monthlyAmount.minorUnits;
    return Number(tenths) / 10;
  }

  /**
   * Evaluate status using exact BigInt cross-multiplication:
   * OVERSPENT when spent >= limit; WARNING when 10 * spent >= 9 * limit; else OK.
   * @param {Money} spent
   * @returns {string}
   */
  evaluateStatus(spent) {
    if (!(spent instanceof Money)) {
      throw new ValidationError('Spent amount must be a Money instance.');
    }
    if (spent.minorUnits >= this.monthlyAmount.minorUnits) {
      return BudgetStatus.OVERSPENT;
    }
    if (10n * spent.minorUnits >= 9n * this.monthlyAmount.minorUnits) {
      return BudgetStatus.WARNING;
    }
    return BudgetStatus.OK;
  }

  /**
   * @returns {{ budgetId: string, categoryId: string, monthlyAmount: string }}
   */
  toJSON() {
    return {
      budgetId: this.budgetId,
      categoryId: this.categoryId,
      monthlyAmount: this.monthlyAmount.toMinorUnitsString()
    };
  }
}

export default Budget;
