/** Defines category API endpoints and their input validation. */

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
 * Create router for Category Management endpoints (/api/v1/categories).
 * @param {import('../controllers/CategoryController.js').CategoryController} categoryController
 * @param {{ sessionAuth: Function, csrfProtection: Function }} middlewares
 * @returns {import('express').Router}
 */
export function createCategoryRouter(categoryController, { sessionAuth, csrfProtection }) {
  const router = express.Router();

  router.use(sessionAuth);

  router.get('/', (req, res) => categoryController.list(req, res));
  router.post(
    '/',
    csrfProtection,
    validateBody(requireObjectBody),
    (req, res) => categoryController.create(req, res)
  );
  router.patch(
    '/:categoryId',
    csrfProtection,
    validateBody(requireObjectBody),
    (req, res) => categoryController.rename(req, res)
  );
  router.delete(
    '/:categoryId',
    csrfProtection,
    validateBody(requireObjectBody),
    (req, res) => categoryController.delete(req, res)
  );

  return router;
}
