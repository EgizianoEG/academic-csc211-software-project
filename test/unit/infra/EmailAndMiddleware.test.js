/** Unit tests the email fallback, HTTP error/validation middleware and connection-pool error handling. */

import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { EmailService } from '../../../src/infra/services/EmailService.js';
import { createPool } from '../../../src/infra/db/pool.js';
import {
  errorHandler,
  notFoundHandler
} from '../../../src/presentation/middleware/errorHandler.js';
import {
  validateBody,
  validateQuery
} from '../../../src/presentation/middleware/requestValidator.js';
import { ValidationError, NotFoundError } from '../../../src/domain/index.js';

function mockRes() {
  return {
    headersSent: false,
    statusCode: 200,
    payload: null,
    status(code) {
      this.statusCode = code;
      return this;
    },
    json(body) {
      this.payload = body;
      return this;
    }
  };
}

describe('EmailService and middleware unit tests', () => {
  it('stores OTP in fallback outbox and clears it cleanly', async () => {
    const emailService = new EmailService({
      config: { nodeEnv: 'test', otpTestFallback: true, smtp: { host: '' } }
    });

    const result = await emailService.sendOtp('  Alice@Example.com ', '123456');
    assert.deepEqual(result, { mode: 'fallback' });
    assert.equal(emailService.getLastOtpForTest('alice@example.com'), '123456');
    assert.equal(emailService.getLastOtpForTest('other@example.com'), null);

    emailService.clearTestOutbox();
    assert.equal(emailService.getLastOtpForTest('alice@example.com'), null);
  });

  it('maps DomainError, malformed JSON, unexpected errors, and 404 in errorHandler', () => {
    let forwarded;
    notFoundHandler({}, {}, (err) => {
      forwarded = err;
    });
    assert.equal(forwarded instanceof NotFoundError, true);

    const resDomain = mockRes();
    errorHandler(
      new ValidationError('Bad input', { details: [{ field: 'x', message: 'bad' }] }),
      {},
      resDomain,
      () => {}
    );
    assert.equal(resDomain.statusCode, 400);
    assert.equal(resDomain.payload.error.code, 'VALIDATION_ERROR');

    const resJsonErr = mockRes();
    const syntaxErr = new SyntaxError('Unexpected token');
    syntaxErr.status = 400;
    errorHandler(syntaxErr, {}, resJsonErr, () => {});
    assert.equal(resJsonErr.statusCode, 400);
    assert.equal(resJsonErr.payload.error.code, 'INVALID_JSON');

    const res500 = mockRes();
    errorHandler(new Error('DB secret leak'), {}, res500, () => {});
    assert.equal(res500.statusCode, 500);
    assert.equal(res500.payload.error.code, 'INTERNAL_ERROR');
    assert.equal(res500.payload.error.message.includes('secret'), false);

    let sentNext;
    errorHandler(new Error('after headers'), {}, { headersSent: true }, (e) => {
      sentNext = e;
    });
    assert.equal(sentNext.message, 'after headers');
  });

  it('validates body and query via requestValidator without mutating req.query', () => {
    const bodyMw = validateBody((b) =>
      b.ok ? { value: { ok: true } } : { errors: [{ field: 'ok', message: 'required' }] }
    );
    const reqOk = { body: { ok: 1 } };
    let nextOk = null;
    bodyMw(reqOk, {}, (e) => {
      nextOk = e || 'called';
    });
    assert.equal(nextOk, 'called');
    assert.deepEqual(reqOk.validatedBody, { ok: true });

    let bodyErr;
    bodyMw({ body: {} }, {}, (e) => {
      bodyErr = e;
    });
    assert.equal(bodyErr instanceof ValidationError, true);

    const queryMw = validateQuery((q) =>
      q.page === 'bad'
        ? { errors: [{ field: 'page', message: 'bad' }] }
        : { value: { page: 2 } }
    );
    const reqQ = { query: { page: '2' } };
    queryMw(reqQ, {}, () => {});
    assert.deepEqual(reqQ.validatedQuery, { page: 2 });

    let qErr;
    queryMw({ query: { page: 'bad' } }, {}, (e) => {
      qErr = e;
    });
    assert.equal(qErr instanceof ValidationError, true);
  });

  it('attaches an idle error listener on pg Pool so pool error events do not crash the process', async () => {
    const pool = createPool({
      databaseUrl: 'postgresql://netleft:netleft@127.0.0.1:5432/netleft_test'
    });
    assert.ok(pool.listenerCount('error') >= 1);
    assert.doesNotThrow(() => {
      pool.emit('error', new Error('simulated idle client disconnect'));
    });
    await pool.end();
  });
});
