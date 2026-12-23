/** Assembles feature API routers and applies shared protection and health endpoint handling. */

import express from 'express';
import { createAuthRouter } from './authRoutes.js';
import { createAccountRouter } from './accountRoutes.js';
import { createCategoryRouter } from './categoryRoutes.js';
import { createRecordRouter } from './recordRoutes.js';
import { createBudgetRouter } from './budgetRoutes.js';
import { createReportRouter } from './reportRoutes.js';
import { createExportRouter } from './exportRoutes.js';

/**
 * Assemble the /api/v1 router from pre-wired controllers, middleware, and health handler.
 * @param {{
 *   controllers: {
 *     authController: object,
 *     accountController: object,
 *     categoryController: object,
 *     recordController: object,
 *     budgetController: object,
 *     reportController: object,
 *     exportController: object
 *   },
 *   middlewares: {
 *     rateLimiter: Function,
 *     sessionAuth: Function,
 *     csrfProtection: Function
 *   },
 *   healthHandler: Function
 * }} deps
 * @returns {import('express').Router}
 */
export function createApiRouter({ controllers, middlewares, healthHandler }) {
  const router = express.Router();
  const { rateLimiter, sessionAuth, csrfProtection } = middlewares;

  if (healthHandler) {
    router.get('/health', healthHandler);
  }

  if (rateLimiter) {
    router.use(rateLimiter);
  }

  router.use(
    '/auth',
    createAuthRouter(controllers.authController, { sessionAuth, csrfProtection, rateLimiter })
  );
  router.use(
    '/accounts',
    createAccountRouter(controllers.accountController, { sessionAuth, csrfProtection })
  );
  router.use(
    '/categories',
    createCategoryRouter(controllers.categoryController, { sessionAuth, csrfProtection })
  );
  router.use(
    '/records',
    createRecordRouter(controllers.recordController, { sessionAuth, csrfProtection })
  );
  router.use(
    '/budgets',
    createBudgetRouter(controllers.budgetController, { sessionAuth, csrfProtection })
  );
  router.use(
    '/reports',
    createReportRouter(controllers.reportController, { sessionAuth })
  );
  router.use(
    '/export',
    createExportRouter(controllers.exportController, { sessionAuth })
  );

  return router;
}
