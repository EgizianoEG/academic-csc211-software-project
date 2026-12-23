/** Exercises registration, sessions, login protection, password resets and account security through HTTP. */

import { describe, it, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { startTestContext } from './_helpers.js';
import { AccountType, CategoryType, RecordType } from '../../src/domain/index.js';

describe('Integration: Authentication & Security', () => {
  let ctx;

  before(async () => {
    ctx = await startTestContext();
  });

  after(async () => {
    await ctx.close();
  });

  beforeEach(async () => {
    await ctx.resetDb();
  });

  it('registers user, seeds 13 default categories, enforces CSRF on state changes, and supports logout/login', async () => {
    const reg = await ctx.request('/api/v1/auth/register', {
      method: 'POST',
      body: {
        email: 'Alice@Example.com',
        password: 'Password1',
        currency: 'USD',
        acceptTerms: true
      }
    });
    assert.equal(reg.status, 201);
    assert.equal(reg.body.user.email, 'alice@example.com');
    assert.ok(reg.cookie);
    assert.ok(reg.body.csrfToken);

    const dup = await ctx.request('/api/v1/auth/register', {
      method: 'POST',
      body: {
        email: 'alice@example.com',
        password: 'Password1',
        currency: 'USD',
        acceptTerms: true
      }
    });
    assert.equal(dup.status, 409);

    const cats = await ctx.request('/api/v1/categories', { cookie: reg.cookie });
    assert.equal(cats.status, 200);
    assert.equal(cats.body.categories.length, 13);

    const noCsrf = await ctx.request('/api/v1/accounts', {
      method: 'POST',
      cookie: reg.cookie,
      body: { name: 'Cash', type: AccountType.CASH, openingBalance: '0' }
    });
    assert.equal(noCsrf.status, 403);
    assert.equal(noCsrf.body.error.code, 'CSRF_INVALID');

    const logout = await ctx.request('/api/v1/auth/logout', {
      method: 'POST',
      cookie: reg.cookie,
      csrfToken: reg.body.csrfToken
    });
    assert.equal(logout.status, 200);

    const meAfterLogout = await ctx.request('/api/v1/auth/me', { cookie: reg.cookie });
    assert.equal(meAfterLogout.status, 401);
  });

  it('refreshes netleft_sid cookie Max-Age=1800 on active authenticated requests', async () => {
    const auth = await ctx.registerAndLogin({ email: 'sliding@example.com' });
    const me = await ctx.request('/api/v1/auth/me', { cookie: auth.cookie });
    assert.equal(me.status, 200);

    const setCookies = me.headers.getSetCookie
      ? me.headers.getSetCookie()
      : [me.headers.get('set-cookie')].filter(Boolean);
    const sidCookie = setCookies.find((c) => c.startsWith('netleft_sid='));
    assert.ok(sidCookie, 'Expected Set-Cookie header refreshing netleft_sid');
    assert.match(sidCookie, /Max-Age=1800/i);
    assert.match(sidCookie, /HttpOnly/i);
  });

  it('enforces 30-minute sliding session inactivity expiration', async () => {
    const auth = await ctx.registerAndLogin({ email: 'timeout@example.com' });

    await ctx.pool.query(
      `UPDATE sessions
       SET last_accessed_at = NOW() - INTERVAL '31 minutes',
           expires_at = NOW() - INTERVAL '1 minute'
       WHERE user_id = $1`,
      [auth.user.userId]
    );

    const me = await ctx.request('/api/v1/auth/me', { cookie: auth.cookie });
    assert.equal(me.status, 401);
  });

  it('blocks IP after 5 failed logins for 15 minutes and resets to failedCount = 1 after block expiry', async () => {
    await ctx.registerAndLogin({ email: 'lock@example.com', password: 'Password1' });
    const ip = '203.0.113.55';

    for (let i = 1; i <= 5; i += 1) {
      const fail = await ctx.request('/api/v1/auth/login', {
        method: 'POST',
        headers: { 'X-Forwarded-For': ip },
        body: { email: 'lock@example.com', password: 'WrongPassword1' }
      });
      assert.equal(fail.status, 401);
    }

    const blocked = await ctx.request('/api/v1/auth/login', {
      method: 'POST',
      headers: { 'X-Forwarded-For': ip },
      body: { email: 'lock@example.com', password: 'Password1' }
    });
    assert.equal(blocked.status, 429);

    await ctx.pool.query(
      `UPDATE login_attempts
       SET blocked_until = NOW() - INTERVAL '1 second'
       WHERE ip_address = $1`,
      [ip]
    );

    const failAfterExpiry = await ctx.request('/api/v1/auth/login', {
      method: 'POST',
      headers: { 'X-Forwarded-For': ip },
      body: { email: 'lock@example.com', password: 'WrongPassword1' }
    });
    assert.equal(failAfterExpiry.status, 401);

    const rowRes = await ctx.pool.query(
      'SELECT failed_count, blocked_until FROM login_attempts WHERE ip_address = $1',
      [ip]
    );
    assert.equal(rowRes.rows[0].failed_count, 1);
    assert.equal(rowRes.rows[0].blocked_until, null);

    const ok = await ctx.request('/api/v1/auth/login', {
      method: 'POST',
      headers: { 'X-Forwarded-For': ip },
      body: { email: 'lock@example.com', password: 'Password1' }
    });
    assert.equal(ok.status, 200);
  });

  it('handles OTP password reset: checks password strength before OTP consume, persists wrong attempts, invalidates sessions', async () => {
    const auth = await ctx.registerAndLogin({
      email: 'otp@example.com',
      password: 'Password1'
    });

    const forgot = await ctx.request('/api/v1/auth/forgot-password', {
      method: 'POST',
      body: { email: 'otp@example.com' }
    });
    assert.equal(forgot.status, 200);
    assert.match(forgot.body.devOtp, /^\d{6}$/);

    const weakReset = await ctx.request('/api/v1/auth/reset-password', {
      method: 'POST',
      body: { email: 'otp@example.com', otp: '000000', newPassword: 'weak' }
    });
    assert.equal(weakReset.status, 400);

    let otpRow = await ctx.pool.query(
      'SELECT otp_id, wrong_attempts FROM reset_otps WHERE user_id = $1 AND is_used = FALSE',
      [auth.user.userId]
    );
    assert.equal(otpRow.rows[0].wrong_attempts, 0);

    const wrongOtp = forgot.body.devOtp === '111111' ? '222222' : '111111';
    const badAttempt = await ctx.request('/api/v1/auth/reset-password', {
      method: 'POST',
      body: { email: 'otp@example.com', otp: wrongOtp, newPassword: 'NewPassword2' }
    });
    assert.equal(badAttempt.status, 401);

    otpRow = await ctx.pool.query(
      'SELECT wrong_attempts FROM reset_otps WHERE otp_id = $1',
      [otpRow.rows[0].otp_id]
    );
    assert.equal(otpRow.rows[0].wrong_attempts, 1);

    const okReset = await ctx.request('/api/v1/auth/reset-password', {
      method: 'POST',
      body: {
        email: 'otp@example.com',
        otp: forgot.body.devOtp,
        newPassword: 'NewPassword2'
      }
    });
    assert.equal(okReset.status, 200);

    const oldSessionCheck = await ctx.request('/api/v1/auth/me', { cookie: auth.cookie });
    assert.equal(oldSessionCheck.status, 401);

    const forgot2 = await ctx.request('/api/v1/auth/forgot-password', {
      method: 'POST',
      body: { email: 'otp@example.com' }
    });
    await ctx.pool.query(
      `UPDATE reset_otps SET expires_at = NOW() - INTERVAL '1 minute' WHERE user_id = $1`,
      [auth.user.userId]
    );
    const expiredReset = await ctx.request('/api/v1/auth/reset-password', {
      method: 'POST',
      body: {
        email: 'otp@example.com',
        otp: forgot2.body.devOtp,
        newPassword: 'NewPassword3'
      }
    });
    assert.equal(expiredReset.status, 401);
  });

  it('supports change password and permanent user account deletion with active budgets, categories, and transfers', async () => {
    const auth = await ctx.registerAndLogin({
      email: 'delete-me@example.com',
      password: 'Password1'
    });

    const chg = await ctx.request('/api/v1/auth/change-password', {
      method: 'POST',
      cookie: auth.cookie,
      csrfToken: auth.csrfToken,
      body: { currentPassword: 'Password1', newPassword: 'Password2' }
    });
    assert.equal(chg.status, 200);

    const acc1 = await ctx.request('/api/v1/accounts', {
      method: 'POST',
      cookie: auth.cookie,
      csrfToken: auth.csrfToken,
      body: { name: 'Bank', type: AccountType.BANK, openingBalance: '50000' }
    });
    const acc2 = await ctx.request('/api/v1/accounts', {
      method: 'POST',
      cookie: auth.cookie,
      csrfToken: auth.csrfToken,
      body: { name: 'Savings', type: AccountType.SAVINGS, openingBalance: '0' }
    });
    const cats = await ctx.request('/api/v1/categories', { cookie: auth.cookie });
    const foodCat = cats.body.categories.find(
      (c) => c.type === CategoryType.EXPENSE && c.name === 'Food'
    );

    await ctx.request('/api/v1/budgets', {
      method: 'PUT',
      cookie: auth.cookie,
      csrfToken: auth.csrfToken,
      body: { categoryId: foodCat.categoryId, monthlyAmount: '10000' }
    });

    await ctx.request('/api/v1/records', {
      method: 'POST',
      cookie: auth.cookie,
      csrfToken: auth.csrfToken,
      body: {
        type: RecordType.TRANSFER,
        accountId: acc1.body.account.accountId,
        destinationAccountId: acc2.body.account.accountId,
        date: '2026-12-01',
        amount: '5000',
        note: 'Transfer before delete'
      }
    });

    const badDel = await ctx.request('/api/v1/auth/account', {
      method: 'DELETE',
      cookie: auth.cookie,
      csrfToken: auth.csrfToken,
      body: { password: 'WrongPassword1' }
    });
    assert.equal(badDel.status, 401);

    const del = await ctx.request('/api/v1/auth/account', {
      method: 'DELETE',
      cookie: auth.cookie,
      csrfToken: auth.csrfToken,
      body: { password: 'Password2' }
    });
    assert.equal(del.status, 200);

    const userCount = await ctx.pool.query('SELECT COUNT(*) FROM users WHERE user_id = $1', [
      auth.user.userId
    ]);
    assert.equal(Number(userCount.rows[0].count), 0);
  });
});
