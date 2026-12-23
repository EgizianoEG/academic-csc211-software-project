/** Unit tests user, session, OTP, login attempt and category domain invariants. */

import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  User,
  Session,
  ResetOtp,
  LoginAttempt,
  Category,
  DomainError,
  ValidationError,
  AuthError,
  ForbiddenError,
  NotFoundError,
  ConflictError,
  RateLimitError,
  AccountType,
  RecordType,
  CategoryType,
  BudgetStatus,
  DEFAULT_EXPENSE_CATEGORIES,
  DEFAULT_INCOME_CATEGORIES,
  SUPPORTED_CURRENCIES,
  isValidCurrency
} from '../../../src/domain/index.js';
import {
  loadConfig,
  getCurrentAppDate,
  getCurrentYearMonth
} from '../../../src/config/env.js';

describe('User entity', () => {
  it('normalizes email and currency and omits passwordHash in toJSON', () => {
    const user = new User({
      userId: 'user-1',
      email: '  Alice@Example.COM  ',
      passwordHash: '$2b$10$hash',
      currency: ' usd '
    });

    assert.equal(user.email, 'alice@example.com');
    assert.equal(user.currency, 'USD');
    assert.deepEqual(user.toJSON(), {
      userId: 'user-1',
      email: 'alice@example.com',
      currency: 'USD'
    });
    assert.equal('passwordHash' in user.toJSON(), false);

    user.changePasswordHash('$2b$10$newhash');
    assert.equal(user.passwordHash, '$2b$10$newhash');
    assert.throws(() => user.changePasswordHash(''), ValidationError);
  });

  it('validates user fields and password strength rules', () => {
    assert.throws(
      () => new User({ userId: '', email: 'a@b.com', passwordHash: 'h', currency: 'USD' }),
      ValidationError
    );
    assert.throws(
      () => new User({ userId: 'u1', email: 'not-an-email', passwordHash: 'h', currency: 'USD' }),
      ValidationError
    );
    assert.throws(
      () => new User({ userId: 'u1', email: 'a@b.com', passwordHash: '', currency: 'USD' }),
      ValidationError
    );
    assert.throws(
      () => new User({ userId: 'u1', email: 'a@b.com', passwordHash: 'h', currency: 'US' }),
      ValidationError
    );

    assert.doesNotThrow(() => User.validatePasswordStrength('Secret12'));
    for (const weak of ['short1', 'onlyletters', '12345678', '', null]) {
      assert.throws(() => User.validatePasswordStrength(weak), ValidationError);
    }
  });
});

describe('Session entity', () => {
  it('enforces 30-minute sliding inactivity expiration and refresh', () => {
    assert.equal(Session.INACTIVITY_MS, 30 * 60 * 1000);

    const t0 = new Date('2026-12-23T10:00:00.000Z');
    const session = new Session({
      sessionId: 'sid-1',
      userId: 'user-1',
      csrfToken: 'csrf-1',
      lastAccessedAt: t0
    });

    assert.equal(session.isExpired(new Date(t0.getTime() + 29 * 60 * 1000)), false);
    assert.equal(session.isExpired(new Date(t0.getTime() + 30 * 60 * 1000)), true);

    const t1 = new Date(t0.getTime() + 15 * 60 * 1000);
    session.refresh(t1);
    assert.equal(session.isExpired(new Date(t0.getTime() + 30 * 60 * 1000)), false);
    assert.equal(session.isExpired(new Date(t1.getTime() + 30 * 60 * 1000)), true);

    assert.throws(() => new Session({ sessionId: '', userId: 'u', csrfToken: 'c' }), ValidationError);
  });
});

describe('ResetOtp entity', () => {
  it('enforces 20-minute TTL, single use, and 5-attempt cap', () => {
    assert.equal(ResetOtp.TTL_MS, 20 * 60 * 1000);
    assert.equal(ResetOtp.MAX_ATTEMPTS, 5);

    const issuedAt = new Date('2026-12-23T10:00:00.000Z');
    const otp = new ResetOtp({
      otpId: 'otp-1',
      userId: 'user-1',
      codeHash: 'hash',
      issuedAt
    });

    assert.equal(otp.canBeUsed(new Date(issuedAt.getTime() + 19 * 60 * 1000)), true);
    assert.equal(otp.canBeUsed(new Date(issuedAt.getTime() + 20 * 60 * 1000)), false);

    for (let i = 0; i < 4; i += 1) {
      otp.recordWrongAttempt();
      assert.equal(otp.canBeUsed(issuedAt), true);
    }
    otp.recordWrongAttempt();
    assert.equal(otp.wrongAttempts, 5);
    assert.equal(otp.canBeUsed(issuedAt), false);

    const freshOtp = new ResetOtp({
      otpId: 'otp-2',
      userId: 'user-1',
      codeHash: 'hash',
      issuedAt
    });
    freshOtp.markUsed();
    assert.equal(freshOtp.used, true);
    assert.equal(freshOtp.canBeUsed(issuedAt), false);

    assert.throws(() => new ResetOtp({ otpId: '', userId: 'u', codeHash: 'h' }), ValidationError);
  });
});

describe('LoginAttempt entity', () => {
  it('blocks after 5 failures for 15 minutes and resets to failedCount = 1 after expiry', () => {
    assert.equal(LoginAttempt.MAX_FAILURES, 5);
    assert.equal(LoginAttempt.BLOCK_DURATION_MS, 15 * 60 * 1000);

    const t0 = new Date('2026-12-23T10:00:00.000Z');
    const attempt = new LoginAttempt({ ipAddress: '127.0.0.1' });

    for (let i = 1; i <= 4; i += 1) {
      attempt.recordFailure(t0);
      assert.equal(attempt.failedCount, i);
      assert.equal(attempt.isBlocked(t0), false);
    }

    attempt.recordFailure(t0);
    assert.equal(attempt.failedCount, 5);
    assert.equal(attempt.isBlocked(t0), true);
    assert.equal(attempt.isBlocked(new Date(t0.getTime() + 14 * 60 * 1000)), true);

    const afterExpiry = new Date(t0.getTime() + 15 * 60 * 1000);
    assert.equal(attempt.isBlocked(afterExpiry), false);

    attempt.recordFailure(afterExpiry);
    assert.equal(attempt.failedCount, 1);
    assert.equal(attempt.blockedUntil, null);
    assert.equal(attempt.isBlocked(afterExpiry), false);

    attempt.reset(afterExpiry);
    assert.equal(attempt.failedCount, 0);
    assert.equal(attempt.blockedUntil, null);

    assert.throws(() => new LoginAttempt({ ipAddress: '' }), ValidationError);
  });
});

describe('Category entity', () => {
  it('protects predefined "Other" from rename and deletion while allowing custom categories', () => {
    const predefinedOther = new Category({
      categoryId: 'cat-other',
      userId: 'user-1',
      name: 'Other',
      type: CategoryType.EXPENSE,
      predefined: true
    });

    assert.equal(predefinedOther.canBeDeleted(), false);
    assert.throws(() => predefinedOther.rename('Misc'), ConflictError);

    const custom = new Category({
      categoryId: 'cat-custom',
      userId: 'user-1',
      name: '  Coffee  ',
      type: CategoryType.EXPENSE,
      predefined: false
    });
    assert.equal(custom.name, 'Coffee');
    assert.equal(custom.canBeDeleted(), true);
    custom.rename('  Cafes  ');
    assert.equal(custom.name, 'Cafes');
    assert.deepEqual(custom.toJSON(), {
      categoryId: 'cat-custom',
      name: 'Cafes',
      type: 'EXPENSE',
      predefined: false
    });

    const customOther = new Category({
      categoryId: 'cat-custom-other',
      userId: 'user-1',
      name: 'Other',
      type: CategoryType.INCOME,
      predefined: false
    });
    assert.equal(customOther.canBeDeleted(), true);

    assert.throws(
      () => new Category({ categoryId: 'c1', userId: 'u1', name: '', type: CategoryType.EXPENSE }),
      ValidationError
    );
    assert.throws(
      () =>
        new Category({ categoryId: 'c1', userId: 'u1', name: 'Food', type: RecordType.TRANSFER }),
      ValidationError
    );
  });
});

describe('Domain errors and enums', () => {
  it('maps operational error classes to expected HTTP statuses and codes', () => {
    const cases = [
      [DomainError, 500, 'DOMAIN_ERROR'],
      [ValidationError, 400, 'VALIDATION_ERROR'],
      [AuthError, 401, 'UNAUTHORIZED'],
      [ForbiddenError, 403, 'FORBIDDEN'],
      [NotFoundError, 404, 'NOT_FOUND'],
      [ConflictError, 409, 'CONFLICT'],
      [RateLimitError, 429, 'RATE_LIMIT_EXCEEDED']
    ];

    for (const [ErrClass, expectedStatus, expectedCode] of cases) {
      const err = new ErrClass('msg', { details: [{ field: 'x', message: 'bad' }] });
      assert.equal(err instanceof DomainError, true);
      assert.equal(err.status, expectedStatus);
      assert.equal(err.code, expectedCode);
      assert.deepEqual(err.details, [{ field: 'x', message: 'bad' }]);
    }
  });

  it('exposes frozen enums, default categories, and currency validator', () => {
    assert.equal(Object.isFrozen(AccountType), true);
    assert.equal(Object.isFrozen(RecordType), true);
    assert.equal(Object.isFrozen(CategoryType), true);
    assert.equal(Object.isFrozen(BudgetStatus), true);

    assert.ok(DEFAULT_EXPENSE_CATEGORIES.length >= 10);
    assert.ok(DEFAULT_INCOME_CATEGORIES.length >= 3);
    assert.ok(DEFAULT_EXPENSE_CATEGORIES.includes('Other'));
    assert.ok(DEFAULT_INCOME_CATEGORIES.includes('Other'));
    assert.ok(SUPPORTED_CURRENCIES.includes('USD'));

    assert.equal(isValidCurrency('USD'), true);
    assert.equal(isValidCurrency('egp'), false);
    assert.equal(isValidCurrency('US'), false);
    assert.equal(isValidCurrency('USDD'), false);

    const cfg = loadConfig({
      port: 4100,
      nodeEnv: 'production',
      dbSsl: true,
      dbSslRejectUnauthorized: false,
      cookieSecure: true,
      trustProxy: 2,
      appTimezone: 'UTC',
      rateLimitMax: 50,
      bcryptRounds: 10,
      smtp: { host: 'smtp.example.com', port: 465, secure: true, user: 'u', pass: 'p', from: 'f' },
      otpTestFallback: false
    });
    assert.equal(Object.isFrozen(cfg), true);
    assert.equal(cfg.port, 4100);
    assert.equal(cfg.dbSsl, true);
    assert.equal(cfg.smtp.secure, true);
    assert.equal(getCurrentAppDate('UTC', new Date('2026-12-23T12:00:00Z')), '2026-12-23');
    assert.equal(getCurrentYearMonth('UTC', new Date('2026-12-23T12:00:00Z')), '2026-12');
  });
});
