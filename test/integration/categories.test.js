/** Exercises category creation, validation, reassignment and deletion through the HTTP API. */

import { describe, it, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { startTestContext } from './_helpers.js';
import { AccountType, CategoryType, RecordType } from '../../src/domain/index.js';

describe('Integration: Categories', () => {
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

  it('supports custom category CRUD, protects Other, blocks budgeted category deletion, and reassigns records atomically', async () => {
    const auth = await ctx.registerAndLogin({ email: 'cat@example.com' });

    const catsRes = await ctx.request('/api/v1/categories', { cookie: auth.cookie });
    const otherExp = catsRes.body.categories.find(
      (c) => c.type === CategoryType.EXPENSE && c.name === 'Other' && c.predefined
    );
    const otherInc = catsRes.body.categories.find(
      (c) => c.type === CategoryType.INCOME && c.name === 'Other' && c.predefined
    );

    const renameOther = await ctx.request(`/api/v1/categories/${otherExp.categoryId}`, {
      method: 'PATCH',
      cookie: auth.cookie,
      csrfToken: auth.csrfToken,
      body: { name: 'Misc' }
    });
    assert.equal(renameOther.status, 409);

    const delOther = await ctx.request(`/api/v1/categories/${otherExp.categoryId}`, {
      method: 'DELETE',
      cookie: auth.cookie,
      csrfToken: auth.csrfToken,
      body: { confirm: true }
    });
    assert.equal(delOther.status, 409);

    const created = await ctx.request('/api/v1/categories', {
      method: 'POST',
      cookie: auth.cookie,
      csrfToken: auth.csrfToken,
      body: { name: 'Hobbies', type: CategoryType.EXPENSE }
    });
    assert.equal(created.status, 201);

    const renamed = await ctx.request(`/api/v1/categories/${created.body.category.categoryId}`, {
      method: 'PATCH',
      cookie: auth.cookie,
      csrfToken: auth.csrfToken,
      body: { name: 'Gaming' }
    });
    assert.equal(renamed.status, 200);
    assert.equal(renamed.body.category.name, 'Gaming');

    const budget = await ctx.request('/api/v1/budgets', {
      method: 'PUT',
      cookie: auth.cookie,
      csrfToken: auth.csrfToken,
      body: { categoryId: created.body.category.categoryId, monthlyAmount: '5000' }
    });
    const delWithBudget = await ctx.request(
      `/api/v1/categories/${created.body.category.categoryId}`,
      {
        method: 'DELETE',
        cookie: auth.cookie,
        csrfToken: auth.csrfToken,
        body: { confirm: true, targetCategoryId: otherExp.categoryId }
      }
    );
    assert.equal(delWithBudget.status, 409);

    await ctx.request(`/api/v1/budgets/${budget.body.budget.budgetId}`, {
      method: 'DELETE',
      cookie: auth.cookie,
      csrfToken: auth.csrfToken,
      body: { confirm: true }
    });

    const acc = await ctx.request('/api/v1/accounts', {
      method: 'POST',
      cookie: auth.cookie,
      csrfToken: auth.csrfToken,
      body: { name: 'Cash', type: AccountType.CASH, openingBalance: '10000' }
    });

    const rec = await ctx.request('/api/v1/records', {
      method: 'POST',
      cookie: auth.cookie,
      csrfToken: auth.csrfToken,
      body: {
        type: RecordType.EXPENSE,
        accountId: acc.body.account.accountId,
        categoryId: created.body.category.categoryId,
        date: '2026-12-10',
        amount: '1500'
      }
    });

    const delNoTarget = await ctx.request(
      `/api/v1/categories/${created.body.category.categoryId}`,
      {
        method: 'DELETE',
        cookie: auth.cookie,
        csrfToken: auth.csrfToken,
        body: { confirm: true }
      }
    );
    assert.equal(delNoTarget.status, 400);

    const delWrongType = await ctx.request(
      `/api/v1/categories/${created.body.category.categoryId}`,
      {
        method: 'DELETE',
        cookie: auth.cookie,
        csrfToken: auth.csrfToken,
        body: { confirm: true, targetCategoryId: otherInc.categoryId }
      }
    );
    assert.equal(delWrongType.status, 400);

    const delOk = await ctx.request(`/api/v1/categories/${created.body.category.categoryId}`, {
      method: 'DELETE',
      cookie: auth.cookie,
      csrfToken: auth.csrfToken,
      body: { confirm: true, targetCategoryId: otherExp.categoryId }
    });
    assert.equal(delOk.status, 200);
    assert.equal(delOk.body.reassignedCount, 1);

    const recAfter = await ctx.request(`/api/v1/records/${rec.body.record.recordId}`, {
      cookie: auth.cookie
    });
    assert.equal(recAfter.body.record.categoryId, otherExp.categoryId);

    const badPathDel = await ctx.request('/api/v1/categories/not-a-uuid', {
      method: 'DELETE',
      cookie: auth.cookie,
      csrfToken: auth.csrfToken,
      body: { confirm: true }
    });
    assert.equal(badPathDel.status, 404);
    assert.equal(badPathDel.body.error.code, 'NOT_FOUND');

    const tempCat = await ctx.request('/api/v1/categories', {
      method: 'POST',
      cookie: auth.cookie,
      csrfToken: auth.csrfToken,
      body: { name: 'TempCat', type: CategoryType.EXPENSE }
    });
    const badTargetDel = await ctx.request(
      `/api/v1/categories/${tempCat.body.category.categoryId}`,
      {
        method: 'DELETE',
        cookie: auth.cookie,
        csrfToken: auth.csrfToken,
        body: { confirm: true, targetCategoryId: 'not-a-uuid' }
      }
    );
    assert.equal(badTargetDel.status, 400);
    assert.equal(badTargetDel.body.error.code, 'VALIDATION_ERROR');

    const [delRace, recRace] = await Promise.all([
      ctx.request(`/api/v1/categories/${tempCat.body.category.categoryId}`, {
        method: 'DELETE',
        cookie: auth.cookie,
        csrfToken: auth.csrfToken,
        body: { confirm: true, targetCategoryId: otherExp.categoryId }
      }),
      ctx.request('/api/v1/records', {
        method: 'POST',
        cookie: auth.cookie,
        csrfToken: auth.csrfToken,
        body: {
          type: RecordType.EXPENSE,
          accountId: acc.body.account.accountId,
          categoryId: tempCat.body.category.categoryId,
          date: '2026-12-11',
          amount: '500'
        }
      })
    ]);
    assert.ok(delRace.status < 500, `Unexpected 500 on category delete race: ${delRace.status}`);
    assert.ok(recRace.status < 500, `Unexpected 500 on record create race: ${recRace.status}`);
    assert.ok([200, 400].includes(delRace.status));
    assert.ok([201, 404].includes(recRace.status));
  });
});
