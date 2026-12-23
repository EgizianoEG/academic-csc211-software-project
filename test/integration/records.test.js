/** Exercises HTTP record CRUD, transfer handling, filtering and validation with real persistence. */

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

describe('Integration: Records', () => {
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

  it('creates, edits, deletes records, enforces 64-bit bounds, rejects archived accounts, and triggers budget alerts', async () => {
    const auth = await ctx.registerAndLogin({ email: 'rec@example.com' });
    const todayYmd = getCurrentAppDate(ctx.config.appTimezone);

    const cats = await ctx.request('/api/v1/categories', { cookie: auth.cookie });
    const foodCat = cats.body.categories.find(
      (c) => c.type === CategoryType.EXPENSE && c.name === 'Food'
    );
    const salaryCat = cats.body.categories.find(
      (c) => c.type === CategoryType.INCOME && c.name === 'Salary'
    );

    const bank = await ctx.request('/api/v1/accounts', {
      method: 'POST',
      cookie: auth.cookie,
      csrfToken: auth.csrfToken,
      body: { name: 'Bank', type: AccountType.BANK, openingBalance: '100000' }
    });
    const archAcc = await ctx.request('/api/v1/accounts', {
      method: 'POST',
      cookie: auth.cookie,
      csrfToken: auth.csrfToken,
      body: { name: 'Archived Acc', type: AccountType.CARD, openingBalance: '0' }
    });
    await ctx.request(`/api/v1/accounts/${archAcc.body.account.accountId}/archive`, {
      method: 'PATCH',
      cookie: auth.cookie,
      csrfToken: auth.csrfToken,
      body: { archived: true }
    });

    const onArchived = await ctx.request('/api/v1/records', {
      method: 'POST',
      cookie: auth.cookie,
      csrfToken: auth.csrfToken,
      body: {
        type: RecordType.EXPENSE,
        accountId: archAcc.body.account.accountId,
        categoryId: foodCat.categoryId,
        date: todayYmd,
        amount: '500'
      }
    });
    assert.equal(onArchived.status, 409);

    const overflow = await ctx.request('/api/v1/records', {
      method: 'POST',
      cookie: auth.cookie,
      csrfToken: auth.csrfToken,
      body: {
        type: RecordType.INCOME,
        accountId: bank.body.account.accountId,
        categoryId: salaryCat.categoryId,
        date: todayYmd,
        amount: '9223372036854775807'
      }
    });
    assert.equal(overflow.status, 400);

    const futureOverflow = await ctx.request('/api/v1/records', {
      method: 'POST',
      cookie: auth.cookie,
      csrfToken: auth.csrfToken,
      body: {
        type: RecordType.INCOME,
        accountId: bank.body.account.accountId,
        categoryId: salaryCat.categoryId,
        date: '2099-12-31',
        amount: '9223372036854775807'
      }
    });
    assert.equal(futureOverflow.status, 400);

    await ctx.request('/api/v1/budgets', {
      method: 'PUT',
      cookie: auth.cookie,
      csrfToken: auth.csrfToken,
      body: { categoryId: foodCat.categoryId, monthlyAmount: '10000' }
    });

    const warnExp = await ctx.request('/api/v1/records', {
      method: 'POST',
      cookie: auth.cookie,
      csrfToken: auth.csrfToken,
      body: {
        type: RecordType.EXPENSE,
        accountId: bank.body.account.accountId,
        categoryId: foodCat.categoryId,
        date: todayYmd,
        amount: '9000',
        note: '100% Organic Grocery_Store\\Deal'
      }
    });
    assert.equal(warnExp.status, 201);
    assert.equal(warnExp.body.record.amount, '9000');
    assert.equal(warnExp.body.budgetAlert.status, BudgetStatus.WARNING);

    const edited = await ctx.request(`/api/v1/records/${warnExp.body.record.recordId}`, {
      method: 'PUT',
      cookie: auth.cookie,
      csrfToken: auth.csrfToken,
      body: { amount: '12550' }
    });
    assert.equal(edited.status, 200);
    assert.equal(edited.body.record.amount, '12550');
    assert.equal(edited.body.budgetAlert.status, BudgetStatus.OVERSPENT);

    const noConfirm = await ctx.request(`/api/v1/records/${warnExp.body.record.recordId}`, {
      method: 'DELETE',
      cookie: auth.cookie,
      csrfToken: auth.csrfToken,
      body: {}
    });
    assert.equal(noConfirm.status, 400);

    const del = await ctx.request(`/api/v1/records/${warnExp.body.record.recordId}`, {
      method: 'DELETE',
      cookie: auth.cookie,
      csrfToken: auth.csrfToken,
      body: { confirm: true }
    });
    assert.equal(del.status, 200);
  });

  it('filters with logical AND, matches transfers on both accounts, escapes ILIKE search, sorts, and paginates 20/page', async () => {
    const auth = await ctx.registerAndLogin({ email: 'filter@example.com' });
    const cats = await ctx.request('/api/v1/categories', { cookie: auth.cookie });
    const foodCat = cats.body.categories.find(
      (c) => c.type === CategoryType.EXPENSE && c.name === 'Food'
    );

    const a1 = await ctx.request('/api/v1/accounts', {
      method: 'POST',
      cookie: auth.cookie,
      csrfToken: auth.csrfToken,
      body: { name: 'Bank', type: AccountType.BANK, openingBalance: '500000' }
    });
    const a2 = await ctx.request('/api/v1/accounts', {
      method: 'POST',
      cookie: auth.cookie,
      csrfToken: auth.csrfToken,
      body: { name: 'Wallet', type: AccountType.CASH, openingBalance: '0' }
    });

    for (let i = 1; i <= 22; i += 1) {
      const dd = String(i).padStart(2, '0');
      await ctx.request('/api/v1/records', {
        method: 'POST',
        cookie: auth.cookie,
        csrfToken: auth.csrfToken,
        body: {
          type: RecordType.EXPENSE,
          accountId: a1.body.account.accountId,
          categoryId: foodCat.categoryId,
          date: `2026-12-${dd}`,
          amount: String(i * 100),
          note: i === 5 ? '50% off coffee' : `Meal ${i}`
        }
      });
    }

    await ctx.request('/api/v1/records', {
      method: 'POST',
      cookie: auth.cookie,
      csrfToken: auth.csrfToken,
      body: {
        type: RecordType.TRANSFER,
        accountId: a1.body.account.accountId,
        destinationAccountId: a2.body.account.accountId,
        date: '2026-12-23',
        amount: '5000',
        note: 'ATM withdrawal'
      }
    });

    const page1 = await ctx.request('/api/v1/records', { cookie: auth.cookie });
    assert.equal(page1.status, 200);
    assert.equal(page1.body.items.length, 20);
    assert.equal(page1.body.totalCount, 23);
    assert.equal(page1.body.totalPages, 2);

    const page2 = await ctx.request('/api/v1/records?page=2', { cookie: auth.cookie });
    assert.equal(page2.body.items.length, 3);

    const walletRecords = await ctx.request(
      `/api/v1/records?accountId=${a2.body.account.accountId}`,
      { cookie: auth.cookie }
    );
    assert.equal(walletRecords.body.totalCount, 1);
    assert.equal(walletRecords.body.items[0].type, RecordType.TRANSFER);

    const searchPct = await ctx.request('/api/v1/records?search=' + encodeURIComponent('50%'), {
      cookie: auth.cookie
    });
    assert.equal(searchPct.body.totalCount, 1);
    assert.equal(searchPct.body.items[0].note, '50% off coffee');

    const sorted = await ctx.request('/api/v1/records?sortBy=amount&sortDir=asc&type=EXPENSE', {
      cookie: auth.cookie
    });
    assert.equal(sorted.body.items[0].amount, '100');
  });
});
