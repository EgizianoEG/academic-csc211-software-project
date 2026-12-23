/** Unit tests account authentication and password-reset workflows with injected in-memory dependencies. */

import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { AuthService } from '../../../src/application/AuthService.js';
import {
  ResetOtp,
  ValidationError,
  AuthError,
  ConflictError,
  RateLimitError
} from '../../../src/domain/index.js';

function createHarness(configOverrides = {}) {
  const users = new Map();
  const sessions = new Map();
  const otps = new Map();
  const attempts = new Map();
  const sentEmails = [];
  const seededUsers = [];

  const userRepository = {
    async findByEmail(email) {
      return [...users.values()].find((u) => u.email === email) || null;
    },
    async findById(userId) {
      return users.get(userId) || null;
    },
    async create(user) {
      users.set(user.userId, user);
      return user;
    },
    async updatePasswordHash(userId, hash) {
      const u = users.get(userId);
      if (u) u.changePasswordHash(hash);
    },
    async delete(userId) {
      users.delete(userId);
    }
  };

  const sessionStore = {
    async create(session) {
      sessions.set(session.sessionId, session);
      return session;
    },
    async delete(sessionId) {
      sessions.delete(sessionId);
    },
    async deleteByUserId(userId) {
      for (const [id, s] of sessions.entries()) {
        if (s.userId === userId) sessions.delete(id);
      }
    }
  };

  const resetOtpRepository = {
    async invalidateAllForUser(userId) {
      for (const otp of otps.values()) {
        if (otp.userId === userId) otp.markUsed();
      }
    },
    async create(otp) {
      otps.set(otp.otpId, otp);
      return otp;
    },
    async findLatestActiveByUserId(userId) {
      const list = [...otps.values()].filter((o) => o.userId === userId && !o.used);
      return list[list.length - 1] || null;
    },
    async save(otp) {
      otps.set(otp.otpId, otp);
      return otp;
    }
  };

  const loginAttemptRepository = {
    async findByIp(ip) {
      return attempts.get(ip) || null;
    },
    async save(attempt) {
      attempts.set(attempt.ipAddress, attempt);
      return attempt;
    }
  };

  const passwordHasher = {
    async hash(plain) {
      return `hashed:${plain}`;
    },
    async verify(plain, hash) {
      return hash === `hashed:${plain}`;
    }
  };

  const emailService = {
    async sendOtp(email, code) {
      sentEmails.push({ email, code });
    }
  };

  const categoryService = {
    async seedDefaults(userId) {
      seededUsers.push(userId);
      return [];
    }
  };

  const transactionManager = {
    async withTransaction(fn) {
      return fn({});
    }
  };

  const service = new AuthService({
    userRepository,
    resetOtpRepository,
    loginAttemptRepository,
    sessionStore,
    passwordHasher,
    emailService,
    categoryService,
    transactionManager,
    config: { appTimezone: 'UTC', otpTestFallback: true, smtp: { host: '' }, ...configOverrides }
  });

  return { service, users, sessions, otps, attempts, sentEmails, seededUsers };
}

describe('AuthService', () => {
  it('registers user, seeds default categories, creates session, and rejects duplicate emails or missing terms', async () => {
    const { service, seededUsers, sessions } = createHarness();

    await assert.rejects(
      () =>
        service.register({
          email: 'a@example.com',
          password: 'Password1',
          currency: 'USD',
          acceptTerms: false
        }),
      ValidationError
    );

    const res = await service.register({
      email: 'Alice@Example.com',
      password: 'Password1',
      currency: 'usd',
      acceptTerms: true
    });

    assert.equal(res.user.email, 'alice@example.com');
    assert.equal(res.user.currency, 'USD');
    assert.equal(seededUsers.length, 1);
    assert.equal(sessions.size, 1);

    const me = service.getMe(res.user, res.session);
    assert.equal(me.csrfToken, res.session.csrfToken);
    assert.match(me.appDate, /^\d{4}-\d{2}-\d{2}$/);

    await assert.rejects(
      () =>
        service.register({
          email: 'alice@example.com',
          password: 'Password1',
          currency: 'USD',
          acceptTerms: true
        }),
      ConflictError
    );
  });

  it('enforces IP login blocking after 5 failures and resets count on successful login', async () => {
    const { service, attempts } = createHarness();
    await service.register({
      email: 'bob@example.com',
      password: 'Password1',
      currency: 'USD',
      acceptTerms: true
    });

    await assert.rejects(
      () => service.login({ email: 'bad', password: '', ipAddress: '10.0.0.1' }),
      ValidationError
    );

    for (let i = 0; i < 5; i += 1) {
      await assert.rejects(
        () =>
          service.login({
            email: 'bob@example.com',
            password: 'WrongPassword1',
            ipAddress: '10.0.0.1'
          }),
        AuthError
      );
    }

    assert.equal(attempts.get('10.0.0.1').failedCount, 5);

    await assert.rejects(
      () =>
        service.login({
          email: 'bob@example.com',
          password: 'Password1',
          ipAddress: '10.0.0.1'
        }),
      RateLimitError
    );

    const loginRes = await service.login({
      email: 'bob@example.com',
      password: 'Password1',
      ipAddress: '10.0.0.2'
    });
    assert.equal(loginRes.user.email, 'bob@example.com');

    await service.logout(loginRes.session.sessionId);
  });

  it('handles forgot-password OTP issuance, wrong-attempt cap, password strength check before OTP consume, and session invalidation', async () => {
    const { service, sentEmails, sessions, otps } = createHarness();
    const { user } = await service.register({
      email: 'carol@example.com',
      password: 'Password1',
      currency: 'USD',
      acceptTerms: true
    });

    const anon = await service.forgotPassword({ email: 'nobody@example.com' });
    assert.equal(anon.devOtp, undefined);
    assert.equal(sentEmails.length, 0);

    const fp = await service.forgotPassword({ email: 'carol@example.com' });
    assert.match(fp.devOtp, /^\d{6}$/);
    assert.equal(sentEmails.length, 1);

    await assert.rejects(
      () =>
        service.resetPassword({
          email: 'carol@example.com',
          otp: '000000',
          newPassword: 'weak'
        }),
      ValidationError
    );
    const activeOtp = [...otps.values()].find((o) => !o.used);
    assert.equal(activeOtp.wrongAttempts, 0);

    const wrongCode = fp.devOtp === '111111' ? '222222' : '111111';
    for (let i = 0; i < ResetOtp.MAX_ATTEMPTS; i += 1) {
      await assert.rejects(
        () =>
          service.resetPassword({
            email: 'carol@example.com',
            otp: wrongCode,
            newPassword: 'NewPassword2'
          }),
        AuthError
      );
    }
    assert.equal(activeOtp.wrongAttempts, 5);

    await assert.rejects(
      () =>
        service.resetPassword({
          email: 'carol@example.com',
          otp: fp.devOtp,
          newPassword: 'NewPassword2'
        }),
      AuthError
    );

    const fp2 = await service.forgotPassword({ email: 'carol@example.com' });
    await service.resetPassword({
      email: 'carol@example.com',
      otp: fp2.devOtp,
      newPassword: 'NewPassword2'
    });

    assert.equal([...sessions.values()].filter((s) => s.userId === user.userId).length, 0);

    await service.login({
      email: 'carol@example.com',
      password: 'NewPassword2',
      ipAddress: '10.0.0.5'
    });
    await assert.rejects(
      () =>
        service.changePassword(user.userId, {
          currentPassword: 'Wrong1234',
          newPassword: 'NewPassword3'
        }),
      AuthError
    );
    await service.changePassword(user.userId, {
      currentPassword: 'NewPassword2',
      newPassword: 'NewPassword3'
    });

    await assert.rejects(
      () => service.deleteAccount(user.userId, { password: 'Wrong1234' }),
      AuthError
    );
    await service.deleteAccount(user.userId, { password: 'NewPassword3' });
  });
});
