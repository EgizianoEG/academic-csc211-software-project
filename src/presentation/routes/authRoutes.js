/** Defines registration, login and password/account management endpoints and their authentication requirements. */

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
 * Create router for Authentication endpoints (/api/v1/auth).
 * @param {import('../controllers/AuthController.js').AuthController} authController
 * @param {{ sessionAuth: Function, csrfProtection: Function, rateLimiter?: Function }} middlewares
 * @returns {import('express').Router}
 */
export function createAuthRouter(authController, { sessionAuth, csrfProtection }) {
  const router = express.Router();

  router.post(
    '/register',
    validateBody(requireObjectBody),
    (req, res) => authController.register(req, res)
  );
  router.post(
    '/login',
    validateBody(requireObjectBody),
    (req, res) => authController.login(req, res)
  );
  router.post(
    '/logout',
    sessionAuth,
    csrfProtection,
    (req, res) => authController.logout(req, res)
  );
  router.get('/me', sessionAuth, (req, res) => authController.me(req, res));
  router.post(
    '/forgot-password',
    validateBody(requireObjectBody),
    (req, res) => authController.forgotPassword(req, res)
  );
  router.post(
    '/reset-password',
    validateBody(requireObjectBody),
    (req, res) => authController.resetPassword(req, res)
  );
  router.post(
    '/change-password',
    sessionAuth,
    csrfProtection,
    validateBody(requireObjectBody),
    (req, res) => authController.changePassword(req, res)
  );
  router.delete(
    '/account',
    sessionAuth,
    csrfProtection,
    validateBody(requireObjectBody),
    (req, res) => authController.deleteAccount(req, res)
  );

  return router;
}
