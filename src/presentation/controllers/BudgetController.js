/** Adapts budget HTTP requests to BudgetService and serializes budget responses. */

import { BudgetStatus } from '../../domain/enums.js';
import { ValidationError, NotFoundError } from '../../domain/errors.js';
import { getCurrentYearMonth } from '../../config/env.js';

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export class BudgetController {
  /**
   * @param {{ budgetService: object, config?: object }} deps
   */
  constructor({ budgetService, config = {} }) {
    this.budgetService = budgetService;
    this.config = config || { appTimezone: 'UTC' };
  }

  /**
   * GET /api/v1/budgets
   */
  async list(req, res) {
    const budgets = await this.budgetService.listWithStatus(req.user.userId);
    const alertCount = budgets.filter(
      (b) => b.status === BudgetStatus.WARNING || b.status === BudgetStatus.OVERSPENT
    ).length;

    return res.status(200).json({
      budgets,
      month: getCurrentYearMonth(this.config.appTimezone),
      alertCount
    });
  }

  /**
   * PUT /api/v1/budgets
   */
  async upsert(req, res) {
    const body = req.validatedBody || req.body || {};
    const categoryId = body.categoryId;
    if (typeof categoryId !== 'string' || !UUID_REGEX.test(categoryId)) {
      throw new ValidationError('Valid categoryId is required.', {
        details: [{ field: 'categoryId', message: 'Valid categoryId is required.' }]
      });
    }

    const budget = await this.budgetService.setBudget(req.user.userId, {
      categoryId,
      monthlyAmount: body.monthlyAmount
    });

    return res.status(200).json({ budget });
  }

  /**
   * DELETE /api/v1/budgets/:budgetId
   */
  async remove(req, res) {
    const { budgetId } = req.params;
    if (typeof budgetId !== 'string' || !UUID_REGEX.test(budgetId)) {
      throw new NotFoundError('Budget not found.');
    }

    const body = req.validatedBody || req.body || {};
    if (body.confirm !== true) {
      throw new ValidationError('Budget deletion requires explicit confirmation.', {
        details: [{ field: 'confirm', message: 'Please confirm deletion.' }]
      });
    }

    await this.budgetService.deleteBudget(req.user.userId, budgetId);
    return res.status(200).json({ message: 'Budget deleted.' });
  }
}

export default BudgetController;
