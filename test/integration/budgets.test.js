/** Exercises budget API operations and usage/status calculations against persisted records. */

import { describe, it, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { startTestContext } from './_helpers.js';
import { getCurrentAppDate } from '../../src/config/env.js';
import {
  AccountType,
  CategoryType,
  RecordType,
  BudgetStatus
} from '../../src/domain/index.js';

describe('Integration: Budgets', () => {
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

  it('creates, updates, evaluates exact thresholds (OK/WARNING/OVERSPENT), rejects income category, and deletes budget', async () => {
    const auth = await ctx.registerAndLogin({ email: 'bgt@example.com' });
    const todayYmd = getCurrentAppDate(ctx.config.appTimezone);

    const cats = await ctx.request('/api/v1/categories', { cookie: auth.cookie });
    const foodCat = cats.body.categories.find(
      (c) => c.type === CategoryType.EXPENSE && c.name === 'Food'
    );
    const salaryCat = cats.body.categories.find(
      (c) => c.type === CategoryType.INCOME && c.name === 'Salary'
    );

    const acc = await ctx.request('/api/v1/accounts', {
      method: 'POST',
      cookie: auth.cookie,
      csrfToken: auth.csrfToken,
      body: { name: 'Bank', type: AccountType.BANK, openingBalance: '100000' }
    });

    const incBudget = await ctx.request('/api/v1/budgets', {
      method: 'PUT',
      cookie: auth.cookie,
      csrfToken: auth.csrfToken,
      body: { categoryId: salaryCat.categoryId, monthlyAmount: '10000' }
    });
    assert.equal(incBudget.status, 400);

    await ctx.request('/api/v1/records', {
      method: 'POST',
      cookie: auth.cookie,
      csrfToken: auth.csrfToken,
      body: {
        type: RecordType.EXPENSE,
        accountId: acc.body.account.accountId,
        categoryId: foodCat.categoryId,
        date: todayYmd,
        amount: '8999'
      }
    });
    await ctx.request('/api/v1/records', {
      method: 'POST',
      cookie: auth.cookie,
      csrfToken: auth.csrfToken,
      body: {
        type: RecordType.EXPENSE,
        accountId: acc.body.account.accountId,
        categoryId: foodCat.categoryId,
        date: '2999-12-31',
        amount: '5000'
      }
    });

    const b1 = await ctx.request('/api/v1/budgets', {
      method: 'PUT',
      cookie: auth.cookie,
      csrfToken: auth.csrfToken,
      body: { categoryId: foodCat.categoryId, monthlyAmount: '10000' }
    });
    assert.equal(b1.status, 200);
    assert.equal(b1.body.budget.status, BudgetStatus.OK);
    assert.equal(b1.body.budget.spent, '8999');

    await ctx.request('/api/v1/records', {
      method: 'POST',
      cookie: auth.cookie,
      csrfToken: auth.csrfToken,
      body: {
        type: RecordType.EXPENSE,
        accountId: acc.body.account.accountId,
        categoryId: foodCat.categoryId,
        date: todayYmd,
        amount: '1'
      }
    });

    let list = await ctx.request('/api/v1/budgets', { cookie: auth.cookie });
    assert.equal(list.body.budgets[0].status, BudgetStatus.WARNING);
    assert.equal(list.body.alertCount, 1);

    const b2 = await ctx.request('/api/v1/budgets', {
      method: 'PUT',
      cookie: auth.cookie,
      csrfToken: auth.csrfToken,
      body: { categoryId: foodCat.categoryId, monthlyAmount: '8000' }
    });
    assert.equal(b2.body.budget.budgetId, b1.body.budget.budgetId);
    assert.equal(b2.body.budget.status, BudgetStatus.OVERSPENT);
    assert.equal(b2.body.budget.remaining, '-1000');

    const del = await ctx.request(`/api/v1/budgets/${b2.body.budget.budgetId}`, {
      method: 'DELETE',
      cookie: auth.cookie,
      csrfToken: auth.csrfToken,
      body: { confirm: true }
    });
    assert.equal(del.status, 200);

    list = await ctx.request('/api/v1/budgets', { cookie: auth.cookie });
    assert.equal(list.body.budgets.length, 0);
  });
});
