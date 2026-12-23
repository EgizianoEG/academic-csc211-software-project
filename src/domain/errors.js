/** Defines operational domain errors with codes and details that the HTTP error handler can translate into consistent responses. */

/**
 * Base operational domain error mapped by Express errorHandler.
 */
export class DomainError extends Error {
  /**
   * @param {string} message
   * @param {{ status?: number, code?: string, details?: Array<{ field: string, message: string }> }} [options]
   */
  constructor(message, { status = 500, code = 'DOMAIN_ERROR', details = undefined } = {}) {
    super(message);
    this.name = this.constructor.name;
    this.status = status;
    this.code = code;
    if (details !== undefined) {
      this.details = details;
    }
    Error.captureStackTrace(this, this.constructor);
  }
}

export class ValidationError extends DomainError {
  /**
   * @param {string} [message='Validation failed.']
   * @param {{ code?: string, details?: Array<{ field: string, message: string }> }} [options]
   */
  constructor(message = 'Validation failed.', options = {}) {
    super(message, {
      status: 400,
      code: options.code || 'VALIDATION_ERROR',
      details: options.details
    });
  }
}

export class AuthError extends DomainError {
  /**
   * @param {string} [message='Authentication required.']
   * @param {{ code?: string, details?: Array<{ field: string, message: string }> }} [options]
   */
  constructor(message = 'Authentication required.', options = {}) {
    super(message, {
      status: 401,
      code: options.code || 'UNAUTHORIZED',
      details: options.details
    });
  }
}

export class ForbiddenError extends DomainError {
  /**
   * @param {string} [message='Access denied.']
   * @param {{ code?: string, details?: Array<{ field: string, message: string }> }} [options]
   */
  constructor(message = 'Access denied.', options = {}) {
    super(message, {
      status: 403,
      code: options.code || 'FORBIDDEN',
      details: options.details
    });
  }
}

export class NotFoundError extends DomainError {
  /**
   * @param {string} [message='Resource not found.']
   * @param {{ code?: string, details?: Array<{ field: string, message: string }> }} [options]
   */
  constructor(message = 'Resource not found.', options = {}) {
    super(message, {
      status: 404,
      code: options.code || 'NOT_FOUND',
      details: options.details
    });
  }
}

export class ConflictError extends DomainError {
  /**
   * @param {string} [message='Resource conflict.']
   * @param {{ code?: string, details?: Array<{ field: string, message: string }> }} [options]
   */
  constructor(message = 'Resource conflict.', options = {}) {
    super(message, {
      status: 409,
      code: options.code || 'CONFLICT',
      details: options.details
    });
  }
}

export class RateLimitError extends DomainError {
  /**
   * @param {string} [message='Too many requests. Please try again later.']
   * @param {{ code?: string, details?: Array<{ field: string, message: string }> }} [options]
   */
  constructor(message = 'Too many requests. Please try again later.', options = {}) {
    super(message, {
      status: 429,
      code: options.code || 'RATE_LIMIT_EXCEEDED',
      details: options.details
    });
  }
}
