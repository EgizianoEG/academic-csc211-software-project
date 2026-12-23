/** Defines budget API endpoints and input validation. */

import express from 'express';
import { validateBody } from '../middleware/requestValidator.js';

function requireObjectBody(body) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return {
      errors: [{ field: 'body', message: 'Request body must be a JSON object.' }]
    };
  }
  return { value: body };
}

/**
 * Create router for Budget endpoints (/api/v1/budgets).
 * @param {import('../controllers/BudgetController.js').BudgetController} budgetController
 * @param {{ sessionAuth: Function, csrfProtection: Function }} middlewares
 * @returns {import('express').Router}
 */
export function createBudgetRouter(budgetController, { sessionAuth, csrfProtection }) {
  const router = express.Router();

  router.use(sessionAuth);

  router.get('/', (req, res) => budgetController.list(req, res));
  router.put(
    '/',
    csrfProtection,
    validateBody(requireObjectBody),
    (req, res) => budgetController.upsert(req, res)
  );
  router.delete(
    '/:budgetId',
    csrfProtection,
    validateBody(requireObjectBody),
    (req, res) => budgetController.remove(req, res)
  );

  return router;
}
