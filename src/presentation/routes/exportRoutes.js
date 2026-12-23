/** Defines authenticated CSV and PDF export endpoints. */

import express from 'express';

/**
 * Create router for Data Export endpoints (/api/v1/export).
 * @param {import('../controllers/ExportController.js').ExportController} exportController
 * @param {{ sessionAuth: Function }} middlewares
 * @returns {import('express').Router}
 */
export function createExportRouter(exportController, { sessionAuth }) {
  const router = express.Router();

  router.use(sessionAuth);

  router.get('/csv', (req, res) => exportController.exportCsv(req, res));
  router.get('/pdf', (req, res) => exportController.exportPdf(req, res));

  return router;
}
