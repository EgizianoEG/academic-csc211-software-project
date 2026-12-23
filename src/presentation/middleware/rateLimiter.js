/** Creates request rate-limiting middleware to bound API request volume. */

import { rateLimit } from 'express-rate-limit';

/**
 * Create API rate limiting middleware (100 req/min default, health endpoint exempted).
 * @param {{ rateLimitMax?: number }} [config={}]
 */
export function createRateLimiter(config = {}) {
  const max = Number(config.rateLimitMax || 100);

  return rateLimit({
    windowMs: 60 * 1000,
    limit: max,
    standardHeaders: true,
    legacyHeaders: false,
    skip: (req) =>
      req.path === '/health' ||
      req.path === '/api/v1/health' ||
      req.originalUrl === '/api/v1/health' ||
      req.originalUrl === '/health',
    handler: (req, res) => {
      res.status(429).json({
        error: {
          code: 'RATE_LIMIT_EXCEEDED',
          message: 'Too many requests. Please try again later.'
        }
      });
    }
  });
}
