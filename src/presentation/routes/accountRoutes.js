/** Defines account API endpoints and their validation and protection middleware. */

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
 * Create router for Account Management endpoints (/api/v1/accounts).
 * @param {import('../controllers/AccountController.js').AccountController} accountController
 * @param {{ sessionAuth: Function, csrfProtection: Function }} middlewares
 * @returns {import('express').Router}
 */
export function createAccountRouter(accountController, { sessionAuth, csrfProtection }) {
  const router = express.Router();

  router.use(sessionAuth);

  router.get('/', (req, res) => accountController.list(req, res));
  router.post(
    '/',
    csrfProtection,
    validateBody(requireObjectBody),
    (req, res) => accountController.create(req, res)
  );
  router.patch(
    '/:accountId',
    csrfProtection,
    validateBody(requireObjectBody),
    (req, res) => accountController.update(req, res)
  );
  router.patch(
    '/:accountId/archive',
    csrfProtection,
    validateBody(requireObjectBody),
    (req, res) => accountController.archive(req, res)
  );
  router.delete(
    '/:accountId',
    csrfProtection,
    validateBody(requireObjectBody),
    (req, res) => accountController.delete(req, res)
  );

  return router;
}
