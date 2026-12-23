/** Verifies session-bound CSRF tokens on authenticated state-changing requests using a timing-safe comparison. */

import crypto from 'node:crypto';
import { ForbiddenError } from '../../domain/errors.js';

const STATE_CHANGING_METHODS = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);

function tokensMatch(actual, expected) {
  if (
    typeof actual !== 'string' ||
    typeof expected !== 'string' ||
    actual.length === 0 ||
    expected.length === 0
  ) {
    return false;
  }
  const bufA = Buffer.from(actual, 'utf8');
  const bufB = Buffer.from(expected, 'utf8');
  // timingSafeEqual requires equal byte lengths and throws otherwise.
  if (bufA.length !== bufB.length) {
    return false;
  }
  return crypto.timingSafeEqual(bufA, bufB);
}

/**
 * Create anti-CSRF validation middleware using constant-time comparison.
 */
export function createCsrfProtection() {
  return function csrfProtection(req, res, next) {
    if (!STATE_CHANGING_METHODS.has(String(req.method || '').toUpperCase())) {
      return next();
    }

    const headerToken = typeof req.get === 'function' ? req.get('X-CSRF-Token') : undefined;
    const expectedToken = req.session && req.session.csrfToken;

    if (!tokensMatch(headerToken, expectedToken)) {
      return next(
        new ForbiddenError('Invalid or missing CSRF token.', {
          code: 'CSRF_INVALID'
        })
      );
    }

    return next();
  };
}
