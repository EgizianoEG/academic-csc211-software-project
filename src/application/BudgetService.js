/** Manages monthly expense budgets and calculates usage, status and threshold-crossing alerts. */

import crypto from 'node:crypto';
import { Budget } from '../domain/Budget.js';
import { Money } from '../domain/Money.js';
import { CategoryType, BudgetStatus } from '../domain/enums.js';
import { ValidationError, NotFoundError } from '../domain/errors.js';
import { getCurrentAppDate, getCurrentYearMonth } from '../config/env.js';

function toBudgetSummary(budget, records, yearMonth, todayYmd, categoryNameOverride = null) {
  const spent = budget.calculateSpent(records, yearMonth, todayYmd);
  const remaining = budget.calculateRemaining(spent);
  const percentUsed = budget.calculatePercentUsed(spent);
  const status = budget.evaluateStatus(spent);

  return {
    budgetId: budget.budgetId,
    categoryId: budget.categoryId,
    categoryName: categoryNameOverride || budget.categoryName || '',
    monthlyAmount: budget.monthlyAmount.toMinorUnitsString(),
    spent: spent.toMinorUnitsString(),
    remaining: remaining.toMinorUnitsString(),
    percentUsed,
    status
  };
}

export class BudgetService {
  /**
   * @param {{ budgetRepository: object, categoryRepository: object, recordRepository: object, config?: object }} deps
   */
  constructor({ budgetRepository, categoryRepository, recordRepository, config = {} }) {
    this.budgetRepository = budgetRepository;
    this.categoryRepository = categoryRepository;
    this.recordRepository = recordRepository;
    this.config = config || { appTimezone: 'UTC' };
  }

  /**
   * List all budgets for the user with current-month spending, remaining, percentUsed, and status.
   * Excludes upcoming records (date > todayYmd).
   * @param {string} userId
   * @returns {Promise<Array<object>>}
   */
  async listWithStatus(userId) {
    const todayYmd = getCurrentAppDate(this.config.appTimezone);
    const yearMonth = getCurrentYearMonth(this.config.appTimezone);

    const budgets = await this.budgetRepository.findAllByUser(userId);
    if (budgets.length === 0) {
      return [];
    }

    const categoryIds = budgets.map((b) => b.categoryId);
    const records = await this.recordRepository.findByCategoryIds(userId, categoryIds);

    return budgets.map((budget) => toBudgetSummary(budget, records, yearMonth, todayYmd));
  }

  /**
   * Create or update the single monthly budget for an EXPENSE category.
   * @param {string} userId
   * @param {string|{ categoryId: string, monthlyAmount: string|Money }} input
   * @param {string|Money} [maybeAmount]
   * @returns {Promise<object>}
   */
  async setBudget(userId, input, maybeAmount) {
    const categoryId = typeof input === 'string' ? input : input && input.categoryId;
    const rawAmount = typeof input === 'string' ? maybeAmount : input && input.monthlyAmount;

    if (!categoryId || typeof categoryId !== 'string') {
      throw new ValidationError('Expense category is required.', {
        details: [{ field: 'categoryId', message: 'Expense category is required.' }]
      });
    }

    const amountMoney =
      rawAmount instanceof Money
        ? rawAmount
        : Money.fromMinorUnitsString(String(rawAmount ?? ''));

    if (!amountMoney.isPositive()) {
      throw new ValidationError('Monthly budget amount must be greater than 0.', {
        details: [{ field: 'monthlyAmount', message: 'Monthly budget amount must be greater than 0.' }]
      });
    }

    const category = await this.categoryRepository.findById(userId, categoryId);
    if (!category) {
      throw new NotFoundError('Category not found.');
    }
    if (category.type !== CategoryType.EXPENSE) {
      throw new ValidationError('Budgets can only be set for expense categories.', {
        details: [{ field: 'categoryId', message: 'Budgets can only be set for expense categories.' }]
      });
    }

    const existing = await this.budgetRepository.findByCategoryId(userId, categoryId);
    const budget = new Budget({
      budgetId: existing ? existing.budgetId : crypto.randomUUID(),
      userId,
      categoryId,
      monthlyAmount: amountMoney
    });

    const saved = await this.budgetRepository.upsert(budget);
    const todayYmd = getCurrentAppDate(this.config.appTimezone);
    const yearMonth = getCurrentYearMonth(this.config.appTimezone);
    const records = await this.recordRepository.findByCategoryIds(userId, [categoryId]);

    return toBudgetSummary(saved, records, yearMonth, todayYmd, category.name);
  }

  /**
   * Delete a monthly budget owned by the user.
   * @param {string} userId
   * @param {string} budgetId
   * @returns {Promise<void>}
   */
  async deleteBudget(userId, budgetId) {
    const existing = await this.budgetRepository.findById(userId, budgetId);
    if (!existing) {
      throw new NotFoundError('Budget not found.');
    }
    const deleted = await this.budgetRepository.delete(userId, budgetId);
    if (!deleted) {
      throw new NotFoundError('Budget not found.');
    }
  }

  /**
   * Compute current-month budget status for a single category, or null if no budget is set.
   * @param {string} userId
   * @param {string} categoryId
   * @param {object|null} [tx=null]
   * @returns {Promise<object|null>}
   */
  async getCategoryStatus(userId, categoryId, tx = null) {
    if (!categoryId) {
      return null;
    }

    const budget = await this.budgetRepository.findByCategoryId(userId, categoryId, tx);
    if (!budget) {
      return null;
    }

    const todayYmd = getCurrentAppDate(this.config.appTimezone);
    const yearMonth = getCurrentYearMonth(this.config.appTimezone);
    const records = await this.recordRepository.findByCategoryIds(userId, [categoryId], tx);

    return toBudgetSummary(budget, records, yearMonth, todayYmd);
  }

  /**
   * Evaluate whether a category's budget transitioned into WARNING or OVERSPENT from a different status.
   * Returns alert payload on transition, or null otherwise.
   * @param {string} userId
   * @param {string} categoryId
   * @param {string|{ status?: string }|null} [previousStatus=null]
   * @param {object|null} [tx=null]
   * @returns {Promise<object|null>}
   */
  async checkStatusChange(userId, categoryId, previousStatus = null, tx = null) {
    const current = await this.getCategoryStatus(userId, categoryId, tx);
    if (!current) {
      return null;
    }

    const prevStatus =
      previousStatus && typeof previousStatus === 'object'
        ? previousStatus.status
        : previousStatus;

    const isAlertStatus =
      current.status === BudgetStatus.WARNING || current.status === BudgetStatus.OVERSPENT;

    if (!isAlertStatus || current.status === prevStatus) {
      return null;
    }

    return current;
  }
}

export default BudgetService;
