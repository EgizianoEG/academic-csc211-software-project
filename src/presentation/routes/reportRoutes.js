/** Defines dashboard and period-report endpoints. */

import express from 'express';

/**
 * Create router for Dashboard and Reports endpoints (/api/v1/reports).
 * @param {import('../controllers/ReportController.js').ReportController} reportController
 * @param {{ sessionAuth: Function }} middlewares
 * @returns {import('express').Router}
 */
export function createReportRouter(reportController, { sessionAuth }) {
  const router = express.Router();

  router.use(sessionAuth);

  router.get('/dashboard', (req, res) => reportController.dashboard(req, res));
  router.get('/monthly', (req, res) => reportController.monthly(req, res));
  router.get('/yearly', (req, res) => reportController.yearly(req, res));

  return router;
}
