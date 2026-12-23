/** Verifies the health endpoint and request rate-limiting behavior through HTTP. */

import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { startTestContext } from './_helpers.js';

describe('Integration: Health & Rate Limiting', () => {
  let ctx;

  before(async () => {
    ctx = await startTestContext({ rateLimitMax: 3 });
  });

  after(async () => {
    await ctx.close();
  });

  it('exempts /api/v1/health from rate limit while enforcing 429 on normal /api/v1/* endpoints', async () => {
    for (let i = 0; i < 5; i += 1) {
      const health = await ctx.request('/api/v1/health');
      assert.equal(health.status, 200);
      assert.equal(health.body.status, 'ok');
      assert.equal(health.body.db, 'connected');
      assert.match(health.body.appDate, /^\d{4}-\d{2}-\d{2}$/);
    }

    for (let i = 0; i < 3; i += 1) {
      const res = await ctx.request('/api/v1/auth/me');
      assert.equal(res.status, 401);
    }

    const limited = await ctx.request('/api/v1/auth/me');
    assert.equal(limited.status, 429);
    assert.equal(limited.body.error.code, 'RATE_LIMIT_EXCEEDED');

    const healthAfter = await ctx.request('/api/v1/health');
    assert.equal(healthAfter.status, 200);
  });
});
