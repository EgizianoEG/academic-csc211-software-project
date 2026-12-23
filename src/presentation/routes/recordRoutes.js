/** Defines record CRUD and filtering endpoints and payload validation. */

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
 * Create router for Record Management endpoints (/api/v1/records).
 * @param {import('../controllers/RecordController.js').RecordController} recordController
 * @param {{ sessionAuth: Function, csrfProtection: Function }} middlewares
 * @returns {import('express').Router}
 */
export function createRecordRouter(recordController, { sessionAuth, csrfProtection }) {
  const router = express.Router();

  router.use(sessionAuth);

  router.get('/', (req, res) => recordController.list(req, res));
  router.get('/:recordId', (req, res) => recordController.getById(req, res));
  router.post(
    '/',
    csrfProtection,
    validateBody(requireObjectBody),
    (req, res) => recordController.create(req, res)
  );
  router.put(
    '/:recordId',
    csrfProtection,
    validateBody(requireObjectBody),
    (req, res) => recordController.update(req, res)
  );
  router.delete(
    '/:recordId',
    csrfProtection,
    validateBody(requireObjectBody),
    (req, res) => recordController.remove(req, res)
  );

  return router;
}
