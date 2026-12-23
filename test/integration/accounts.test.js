/** Exercises account API creation, balance retrieval, updates, archival and deletion against PostgreSQL. */

import { describe, it, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { startTestContext } from './_helpers.js';
import { getCurrentAppDate } from '../../src/config/env.js';
import { AccountType, CategoryType, RecordType } from '../../src/domain/index.js';

describe('Integration: Accounts', () => {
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

  it('enforces max 8 accounts per user (including concurrent creation)', async () => {
    const auth = await ctx.registerAndLogin({ email: 'limit@example.com' });

    for (let i = 1; i <= 7; i += 1) {
      const res = await ctx.request('/api/v1/accounts', {
        method: 'POST',
        cookie: auth.cookie,
        csrfToken: auth.csrfToken,
        body: { name: `Acc ${i}`, type: AccountType.BANK, openingBalance: '0' }
      });
      assert.equal(res.status, 201);
    }

    const [r8, r9] = await Promise.all([
      ctx.request('/api/v1/accounts', {
        method: 'POST',
        cookie: auth.cookie,
        csrfToken: auth.csrfToken,
        body: { name: 'Acc 8', type: AccountType.CASH, openingBalance: '0' }
      }),
      ctx.request('/api/v1/accounts', {
        method: 'POST',
        cookie: auth.cookie,
        csrfToken: auth.csrfToken,
        body: { name: 'Acc 9', type: AccountType.SAVINGS, openingBalance: '0' }
      })
    ]);

    const statuses = [r8.status, r9.status].sort();
    assert.deepEqual(statuses, [201, 409]);
  });

  it('supports signed opening balances, derived balances excluding upcoming records, update, archive, and transfer-delete blocking', async () => {
    const auth = await ctx.registerAndLogin({ email: 'acc@example.com' });
    const todayYmd = getCurrentAppDate(ctx.config.appTimezone);

    const cats = await ctx.request('/api/v1/categories', { cookie: auth.cookie });
    const foodCat = cats.body.categories.find(
      (c) => c.type === CategoryType.EXPENSE && c.name === 'Food'
    );

    const card = await ctx.request('/api/v1/accounts', {
      method: 'POST',
      cookie: auth.cookie,
      csrfToken: auth.csrfToken,
      body: { name: 'Credit Card', type: AccountType.CARD, openingBalance: '-10000' }
    });
    assert.equal(card.status, 201);
    assert.equal(card.body.account.openingBalance, '-10000');

    const savings = await ctx.request('/api/v1/accounts', {
      method: 'POST',
      cookie: auth.cookie,
      csrfToken: auth.csrfToken,
      body: { name: 'Savings', type: AccountType.SAVINGS, openingBalance: '50000' }
    });
    assert.equal(savings.status, 201);

    await ctx.request('/api/v1/records', {
      method: 'POST',
      cookie: auth.cookie,
      csrfToken: auth.csrfToken,
      body: {
        type: RecordType.EXPENSE,
        accountId: card.body.account.accountId,
        categoryId: foodCat.categoryId,
        date: todayYmd,
        amount: '2500'
      }
    });
    await ctx.request('/api/v1/records', {
      method: 'POST',
      cookie: auth.cookie,
      csrfToken: auth.csrfToken,
      body: {
        type: RecordType.EXPENSE,
        accountId: card.body.account.accountId,
        categoryId: foodCat.categoryId,
        date: '2999-01-01',
        amount: '99999'
      }
    });
    await ctx.request('/api/v1/records', {
      method: 'POST',
      cookie: auth.cookie,
      csrfToken: auth.csrfToken,
      body: {
        type: RecordType.TRANSFER,
        accountId: savings.body.account.accountId,
        destinationAccountId: card.body.account.accountId,
        date: todayYmd,
        amount: '15000'
      }
    });

    const list = await ctx.request('/api/v1/accounts', { cookie: auth.cookie });
    assert.equal(list.status, 200);
    const listedCard = list.body.accounts.find(
      (a) => a.accountId === card.body.account.accountId
    );
    const listedSavings = list.body.accounts.find(
      (a) => a.accountId === savings.body.account.accountId
    );
    assert.equal(listedCard.currentBalance, '2500');
    assert.equal(listedSavings.currentBalance, '35000');
    assert.equal(list.body.totalNetWorth, '37500');

    const updated = await ctx.request(`/api/v1/accounts/${card.body.account.accountId}`, {
      method: 'PATCH',
      cookie: auth.cookie,
      csrfToken: auth.csrfToken,
      body: { name: 'Main Bank', type: AccountType.BANK }
    });
    assert.equal(updated.status, 200);
    assert.equal(updated.body.account.name, 'Main Bank');
    assert.equal(updated.body.account.type, AccountType.BANK);

    const delBlocked = await ctx.request(`/api/v1/accounts/${card.body.account.accountId}`, {
      method: 'DELETE',
      cookie: auth.cookie,
      csrfToken: auth.csrfToken,
      body: { confirm: true }
    });
    assert.equal(delBlocked.status, 409);

    const arch = await ctx.request(`/api/v1/accounts/${card.body.account.accountId}/archive`, {
      method: 'PATCH',
      cookie: auth.cookie,
      csrfToken: auth.csrfToken,
      body: { archived: true }
    });
    assert.equal(arch.status, 200);
    assert.equal(arch.body.account.archived, true);

    const activeOnly = await ctx.request('/api/v1/accounts?includeArchived=false', {
      cookie: auth.cookie
    });
    assert.equal(activeOnly.body.accounts.length, 1);

    const cash = await ctx.request('/api/v1/accounts', {
      method: 'POST',
      cookie: auth.cookie,
      csrfToken: auth.csrfToken,
      body: { name: 'Pocket Cash', type: AccountType.CASH, openingBalance: '1000' }
    });
    const delOk = await ctx.request(`/api/v1/accounts/${cash.body.account.accountId}`, {
      method: 'DELETE',
      cookie: auth.cookie,
      csrfToken: auth.csrfToken,
      body: { confirm: true }
    });
    assert.equal(delOk.status, 200);

    const badUuidPatch = await ctx.request('/api/v1/accounts/not-a-uuid', {
      method: 'PATCH',
      cookie: auth.cookie,
      csrfToken: auth.csrfToken,
      body: { name: 'Ignored' }
    });
    assert.equal(badUuidPatch.status, 404);
    assert.equal(badUuidPatch.body.error.code, 'NOT_FOUND');
  });
});
