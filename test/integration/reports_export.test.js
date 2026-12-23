/** Verifies report summaries and downloadable CSV/PDF exports through real HTTP endpoints. */

import { describe, it, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { startTestContext } from './_helpers.js';
import { getCurrentAppDate } from '../../src/config/env.js';
import { AccountType, CategoryType, RecordType } from '../../src/domain/index.js';

describe('Integration: Reports & Export', () => {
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

  it('produces dashboard, monthly/yearly reports with account filters & empty states, plus filtered CSV and PDF exports', async () => {
    const auth = await ctx.registerAndLogin({ email: 'rep@example.com' });
    const todayYmd = getCurrentAppDate(ctx.config.appTimezone);
    const [yearStr, monthStr] = todayYmd.split('-');
    const year = Number(yearStr);
    const month = Number(monthStr);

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
      body: { name: 'Bank', type: AccountType.BANK, openingBalance: '10000' }
    });
    const cash = await ctx.request('/api/v1/accounts', {
      method: 'POST',
      cookie: auth.cookie,
      csrfToken: auth.csrfToken,
      body: { name: 'Cash', type: AccountType.CASH, openingBalance: '5000' }
    });

    await ctx.request('/api/v1/records', {
      method: 'POST',
      cookie: auth.cookie,
      csrfToken: auth.csrfToken,
      body: {
        type: RecordType.INCOME,
        accountId: bank.body.account.accountId,
        categoryId: salaryCat.categoryId,
        date: todayYmd,
        amount: '200000',
        note: 'Paycheck'
      }
    });
    await ctx.request('/api/v1/records', {
      method: 'POST',
      cookie: auth.cookie,
      csrfToken: auth.csrfToken,
      body: {
        type: RecordType.EXPENSE,
        accountId: cash.body.account.accountId,
        categoryId: foodCat.categoryId,
        date: todayYmd,
        amount: '3550',
        note: '=1+1 lunch'
      }
    });
    await ctx.request('/api/v1/records', {
      method: 'POST',
      cookie: auth.cookie,
      csrfToken: auth.csrfToken,
      body: {
        type: RecordType.TRANSFER,
        accountId: bank.body.account.accountId,
        destinationAccountId: cash.body.account.accountId,
        date: todayYmd,
        amount: '5000',
        note: 'Cash topup'
      }
    });

    const dash = await ctx.request('/api/v1/reports/dashboard', { cookie: auth.cookie });
    assert.equal(dash.status, 200);
    assert.equal(dash.body.totalIncome, '200000');
    assert.equal(dash.body.totalExpenses, '3550');
    assert.equal(dash.body.netAmount, '196450');
    assert.equal(dash.body.topExpenseCategories[0].categoryName, 'Food');

    const monthly = await ctx.request(
      `/api/v1/reports/monthly?year=${year}&month=${month}&accountIds=${cash.body.account.accountId}`,
      { cookie: auth.cookie }
    );
    assert.equal(monthly.status, 200);
    assert.equal(monthly.body.hasData, true);
    assert.equal(monthly.body.totalIncome, '0');
    assert.equal(monthly.body.totalExpenses, '3550');

    const monthlyYm = await ctx.request(
      `/api/v1/reports/monthly?month=${yearStr}-${monthStr}&accountId=${cash.body.account.accountId}`,
      { cookie: auth.cookie }
    );
    assert.equal(monthlyYm.status, 200);
    assert.equal(monthlyYm.body.totalExpenses, '3550');

    const badReportUuid = await ctx.request('/api/v1/reports/monthly?year=2026&month=12&accountId=bad', {
      cookie: auth.cookie
    });
    assert.equal(badReportUuid.status, 400);

    const yearly = await ctx.request(`/api/v1/reports/yearly?year=${year}`, {
      cookie: auth.cookie
    });
    assert.equal(yearly.status, 200);
    assert.equal(yearly.body.hasData, true);
    assert.equal(yearly.body.monthlySeries.length, 12);

    const emptyReport = await ctx.request('/api/v1/reports/yearly?year=1999', {
      cookie: auth.cookie
    });
    assert.equal(emptyReport.status, 200);
    assert.equal(emptyReport.body.hasData, false);

    const csvRes = await ctx.request(
      `/api/v1/export/csv?startDate=${yearStr}-01-01&endDate=${yearStr}-12-31&accountId=${bank.body.account.accountId}&sortBy=amount&sortDir=asc`,
      { cookie: auth.cookie }
    );
    assert.equal(csvRes.status, 200);
    assert.ok(csvRes.headers.get('content-type').includes('text/csv'));
    assert.ok(csvRes.body.includes('date,type,account,category,amount,note'));
    assert.ok(csvRes.body.includes(`"Bank -> Cash","","50.00"`));

    const csvAll = await ctx.request('/api/v1/export/csv', { cookie: auth.cookie });
    assert.ok(csvAll.body.includes(`"'=1+1 lunch"`));

    const pdfRes = await ctx.request(
      `/api/v1/export/pdf?period=monthly&month=${yearStr}-${monthStr}&accountIds=${cash.body.account.accountId}`,
      { cookie: auth.cookie }
    );
    assert.equal(pdfRes.status, 200);
    assert.ok(pdfRes.headers.get('content-type').includes('application/pdf'));
    assert.equal(pdfRes.body.subarray(0, 5).toString('ascii'), '%PDF-');
    assert.ok(pdfRes.body.length > 500);

    const pdfYearly = await ctx.request(`/api/v1/export/pdf?period=yearly&year=${year}`, {
      cookie: auth.cookie
    });
    assert.equal(pdfYearly.status, 200);
    assert.equal(pdfYearly.body.subarray(0, 5).toString('ascii'), '%PDF-');

    const unknownRoute = await ctx.request('/api/v1/does-not-exist', { cookie: auth.cookie });
    assert.equal(unknownRoute.status, 404);
  });
});
