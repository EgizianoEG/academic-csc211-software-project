/** Maps application errors to consistent JSON HTTP responses and handles missing routes and unexpected failures. */

import { DomainError, NotFoundError } from '../../domain/errors.js';

export function notFoundHandler(req, res, next) {
  return next(new NotFoundError('Resource not found.'));
}

export function errorHandler(err, req, res, next) {
  if (res.headersSent) {
    return next(err);
  }

  if (err instanceof DomainError) {
    const body = {
      error: {
        code: err.code,
        message: err.message
      }
    };
    if (err.details !== undefined) {
      body.error.details = err.details;
    }
    return res.status(err.status).json(body);
  }

  if (err && (err.type === 'entity.parse.failed' || (err instanceof SyntaxError && err.status === 400))) {
    return res.status(400).json({
      error: {
        code: 'INVALID_JSON',
        message: 'Malformed JSON request body.'
      }
    });
  }

  if (process.env.NODE_ENV !== 'test') {
    console.error('[UnhandledError]', err);
  }

  return res.status(500).json({
    error: {
      code: 'INTERNAL_ERROR',
      message: 'An unexpected error occurred.'
    }
  });
}
