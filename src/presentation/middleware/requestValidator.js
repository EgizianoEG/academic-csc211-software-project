/** Provides reusable HTTP body and query validation middleware with field-level errors. */

import { ValidationError } from '../../domain/errors.js';

/**
 * Validate request body using a pure validator returning { value, errors }.
 * @param {(body: object) => { value?: object, errors?: Array<{ field: string, message: string }> }} validatorFn
 */
export function validateBody(validatorFn) {
  return function bodyValidatorMiddleware(req, res, next) {
    try {
      const result = validatorFn(req.body || {});
      if (result && Array.isArray(result.errors) && result.errors.length > 0) {
        return next(
          new ValidationError('Please correct the highlighted fields.', {
            details: result.errors
          })
        );
      }
      req.validatedBody =
        result && result.value !== undefined ? result.value : req.body || {};
      return next();
    } catch (err) {
      return next(err);
    }
  };
}

/**
 * Validate request query using a pure validator returning { value, errors } without mutating req.query.
 * @param {(query: object) => { value?: object, errors?: Array<{ field: string, message: string }> }} validatorFn
 */
export function validateQuery(validatorFn) {
  return function queryValidatorMiddleware(req, res, next) {
    try {
      const result = validatorFn(req.query || {});
      if (result && Array.isArray(result.errors) && result.errors.length > 0) {
        return next(
          new ValidationError('Please correct the query parameters.', {
            details: result.errors
          })
        );
      }
      req.validatedQuery =
        result && result.value !== undefined ? result.value : req.query || {};
      return next();
    } catch (err) {
      return next(err);
    }
  };
}
