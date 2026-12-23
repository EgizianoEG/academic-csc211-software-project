/** Renders the overview of net worth, monthly cash flow, recent records, spending and budget alerts. */

import { apiRequest } from '../api.js';
import { formatCurrency } from '../money.js';
import { renderCategoryDoughnutChart, destroyChart } from '../charts.js';
import {
  escapeHtml,
  getUserCurrency,
  formatDisplayDate,
  setBudgetAlertCount,
  onThemeChange,
  state
} from '../state.js';

/**
 * Render the main Dashboard summary view.
 * @param {HTMLElement} container
 * @param {{ navigate: Function, showToast: Function, registerCleanup: Function }} ctx
 */
export async function renderDashboardView(container, ctx) {
  container.innerHTML = `
    <div class="nl-loading-shell" role="status">
      <span class="nl-spinner" aria-hidden="true"></span>
      <span>Loading dashboard summary...</span>
    </div>
  `;

  let dashboardData;
  let recentRecords;
  let budgetsData;
  try {
    [dashboardData, recentRecords, budgetsData] = await Promise.all([
      apiRequest('/reports/dashboard'),
      apiRequest('/records?page=1&pageSize=6&sortBy=date&sortDir=desc'),
      apiRequest('/budgets')
    ]);
  } catch (err) {
    container.innerHTML = `
      <section class="nl-card space-y-3" role="alert">
        <h1 class="text-xl font-bold">Unable to load dashboard</h1>
        <p class="text-sm" style="color: var(--nl-text-muted);">${escapeHtml(err.message)}</p>
        <button type="button" id="dash-retry-btn" class="nl-btn nl-btn-primary">Try again</button>
      </section>
    `;
    container.querySelector('#dash-retry-btn').addEventListener('click', () => renderDashboardView(container, ctx));
    return;
  }

  if (dashboardData.appDate) {
    state.appDate = dashboardData.appDate;
  }
  const currency = getUserCurrency();
  const budgets = budgetsData?.budgets || [];
  const alertCount = budgets.filter((b) => b.status === 'WARNING' || b.status === 'OVERSPENT').length;
  setBudgetAlertCount(alertCount);

  const accounts = dashboardData.accounts || [];
  const topCategories = dashboardData.topExpenseCategories || [];
  const records = recentRecords?.items || [];
  const alerts = (dashboardData.budgetAlerts || []).filter(
    (a) => a.status === 'WARNING' || a.status === 'OVERSPENT'
  );

  const alertBannerHtml = alerts.length > 0
    ? `
      <div class="nl-banner nl-banner-warning" role="status">
        <div class="space-y-1">
          <p class="font-bold text-sm">Budget attention needed (${alerts.length} ${alerts.length === 1 ? 'category' : 'categories'})</p>
          <p class="text-sm">
            ${alerts
              .map(
                (a) =>
                  `${escapeHtml(a.categoryName)} (${escapeHtml(a.status)} at ${escapeHtml(String(a.percentUsed))}%)`
              )
              .join(', ')}
          </p>
        </div>
        <button type="button" id="dash-open-budgets-btn" class="nl-btn nl-btn-secondary nl-btn-sm">Review budgets</button>
      </div>
    `
    : '';

  const accountsListHtml = accounts.length === 0
    ? `
      <div class="nl-empty-state">
        <p class="font-semibold">No accounts yet</p>
        <p class="text-sm" style="color: var(--nl-text-muted);">Create a Cash, Bank, Card, or Savings account before recording transactions.</p>
        <button type="button" id="dash-empty-account-btn" class="nl-btn nl-btn-primary">Add first account</button>
      </div>
    `
    : `
      <ul class="divide-y" style="border-color: var(--nl-border);">
        ${accounts
          .map((acc) => {
            const bal = formatCurrency(acc.currentBalance, currency);
            const archivedTag = acc.archived
              ? `<span class="nl-badge nl-badge-neutral">Archived</span>`
              : '';
            return `
              <li class="py-2.5 flex items-center justify-between gap-3">
                <div class="min-w-0">
                  <div class="flex items-center gap-2 flex-wrap">
                    <span class="font-semibold truncate">${escapeHtml(acc.name)}</span>
                    <span class="text-xs" style="color: var(--nl-text-muted);">${escapeHtml(acc.type)}</span>
                    ${archivedTag}
                  </div>
                </div>
                <span class="font-bold tabular-nums shrink-0">${escapeHtml(bal)}</span>
              </li>
            `;
          })
          .join('')}
      </ul>
    `;

  const budgetsHtml = budgets.length === 0
    ? `
      <div class="nl-empty-state">
        <p class="font-semibold">No monthly budgets set</p>
        <p class="text-sm" style="color: var(--nl-text-muted);">Set a monthly limit on any expense category to see OK, Warning, and Overspent progress here.</p>
        <button type="button" id="dash-empty-budget-btn" class="nl-btn nl-btn-secondary">Set a budget</button>
      </div>
    `
    : `
      <ul class="space-y-3.5">
        ${budgets
          .slice(0, 6)
          .map((b) => {
            const pct = Math.min(100, Math.max(0, Number(b.percentUsed) || 0));
            const statusClass =
              b.status === 'OVERSPENT'
                ? 'nl-badge-overspent'
                : b.status === 'WARNING'
                  ? 'nl-badge-warning'
                  : 'nl-badge-ok';
            const fillClass =
              b.status === 'OVERSPENT'
                ? 'is-overspent'
                : b.status === 'WARNING'
                  ? 'is-warning'
                  : '';
            return `
              <li class="space-y-1.5">
                <div class="flex items-center justify-between gap-2 flex-wrap">
                  <span class="font-semibold text-sm">${escapeHtml(b.categoryName)}</span>
                  <div class="flex items-center gap-2">
                    <span class="text-xs tabular-nums" style="color: var(--nl-text-muted);">
                      ${escapeHtml(formatCurrency(b.spent, currency))} / ${escapeHtml(formatCurrency(b.monthlyAmount, currency))}
                    </span>
                    <span class="nl-badge ${statusClass}">${escapeHtml(b.status)} (${escapeHtml(String(b.percentUsed))}%)</span>
                  </div>
                </div>
                <div class="nl-progress-track" role="progressbar" aria-label="${escapeHtml(b.categoryName)} budget usage" aria-valuenow="${escapeHtml(String(Math.round(pct)))}" aria-valuemin="0" aria-valuemax="100">
                  <div class="nl-progress-fill ${fillClass}" style="width: ${pct}%;"></div>
                </div>
              </li>
            `;
          })
          .join('')}
      </ul>
    `;

  const recordsHtml = records.length === 0
    ? `
      <div class="nl-empty-state">
        <p class="font-semibold">No transactions recorded yet</p>
        <p class="text-sm" style="color: var(--nl-text-muted);">Add your first income, expense, or transfer record to populate your ledger.</p>
        <button type="button" id="dash-empty-record-btn" class="nl-btn nl-btn-primary">Add record</button>
      </div>
    `
    : `
      <div class="nl-table-wrap" tabindex="0" role="region" aria-label="Recent transactions">
        <table class="nl-table nl-table-responsive">
          <thead>
            <tr>
              <th>Date</th>
              <th>Type</th>
              <th>Account</th>
              <th>Category</th>
              <th>Note</th>
              <th class="text-right">Amount</th>
            </tr>
          </thead>
          <tbody>
            ${records
              .map((r) => {
                const accountLabel =
                  r.type === 'TRANSFER'
                    ? `${r.accountName || 'Account'} -> ${r.destinationAccountName || 'Account'}`
                    : r.accountName || 'Account';
                const catLabel = r.type === 'TRANSFER' ? 'Transfer' : r.categoryName || 'Uncategorized';
                const amountCls = r.type === 'INCOME' ? 'nl-positive' : r.type === 'EXPENSE' ? 'nl-negative' : '';
                const signed = r.type === 'INCOME' ? { signed: true } : {};
                const upcomingBadge = r.isUpcoming
                  ? `<span class="nl-badge nl-badge-warning ml-1">Upcoming</span>`
                  : '';
                return `
                  <tr>
                    <td data-label="Date" class="tabular-nums whitespace-nowrap">
                      ${escapeHtml(formatDisplayDate(r.date))}${upcomingBadge}
                    </td>
                    <td data-label="Type">${escapeHtml(r.type)}</td>
                    <td data-label="Account">${escapeHtml(accountLabel)}</td>
                    <td data-label="Category">${escapeHtml(catLabel)}</td>
                    <td data-label="Note">${escapeHtml(r.note || '-')}</td>
                    <td data-label="Amount" class="text-right font-bold tabular-nums ${amountCls}">
                      ${r.type === 'EXPENSE' ? '-' : ''}${escapeHtml(formatCurrency(r.amount, currency, signed))}
                    </td>
                  </tr>
                `;
              })
              .join('')}
          </tbody>
        </table>
      </div>
    `;

  const hasChartData = topCategories.some((c) => c.totalAmount && c.totalAmount !== '0');

  container.innerHTML = `
    <div class="space-y-6">
      <div class="flex flex-wrap items-start justify-between gap-4">
        <div class="space-y-1">
          <h1 class="text-2xl font-bold tracking-tight">Dashboard (${escapeHtml(dashboardData.month || '')})</h1>
          <p class="text-sm" style="color: var(--nl-text-muted);">
            Settled balances and monthly totals through <span class="tabular-nums font-semibold">${escapeHtml(dashboardData.appDate || '')}</span>. Upcoming future records are excluded until their date arrives.
          </p>
        </div>
        <div class="flex flex-wrap gap-2">
          <button type="button" id="dash-add-record-btn" class="nl-btn nl-btn-primary">Add record</button>
          <button type="button" id="dash-view-reports-btn" class="nl-btn nl-btn-secondary">Open reports</button>
        </div>
      </div>

      ${alertBannerHtml}

      <section class="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4" aria-label="Current month totals">
        <div class="nl-card space-y-1">
          <p class="text-xs font-semibold" style="color: var(--nl-text-muted);">Total Net Worth</p>
          <p class="text-2xl font-bold tabular-nums">${escapeHtml(formatCurrency(dashboardData.totalNetWorth, currency))}</p>
          <p class="text-xs" style="color: var(--nl-text-muted);">Across ${accounts.length} ${accounts.length === 1 ? 'account' : 'accounts'}</p>
        </div>
        <div class="nl-card space-y-1">
          <p class="text-xs font-semibold" style="color: var(--nl-text-muted);">Month Income</p>
          <p class="text-2xl font-bold tabular-nums nl-positive">${escapeHtml(formatCurrency(dashboardData.totalIncome, currency))}</p>
          <p class="text-xs" style="color: var(--nl-text-muted);">Settled this month</p>
        </div>
        <div class="nl-card space-y-1">
          <p class="text-xs font-semibold" style="color: var(--nl-text-muted);">Month Expenses</p>
          <p class="text-2xl font-bold tabular-nums nl-negative">${escapeHtml(formatCurrency(dashboardData.totalExpenses, currency))}</p>
          <p class="text-xs" style="color: var(--nl-text-muted);">Settled this month</p>
        </div>
        <div class="nl-card space-y-1">
          <p class="text-xs font-semibold" style="color: var(--nl-text-muted);">Net Savings</p>
          <p class="text-2xl font-bold tabular-nums">${escapeHtml(formatCurrency(dashboardData.netAmount, currency, { signed: true }))}</p>
          <p class="text-xs" style="color: var(--nl-text-muted);">Income minus expenses</p>
        </div>
      </section>

      <div class="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <section class="lg:col-span-6 nl-card space-y-4">
          <div class="flex items-center justify-between gap-2">
            <h2 class="text-lg font-bold">Where did expenses go this month?</h2>
            <button type="button" id="dash-goto-reports-link" class="nl-link-btn text-sm">Full breakdown</button>
          </div>
          ${
            hasChartData
              ? `
                <div class="nl-chart-box">
                  <canvas id="dash-top-categories-chart" aria-label="Top 5 expense categories chart"></canvas>
                </div>
                <ul class="space-y-1.5 text-sm pt-1 border-t" style="border-color: var(--nl-border);">
                  ${topCategories
                    .map(
                      (c) => `
                        <li class="flex items-center justify-between gap-2">
                          <span>${escapeHtml(c.categoryName)}</span>
                          <span class="font-semibold tabular-nums">${escapeHtml(formatCurrency(c.totalAmount, currency))}</span>
                        </li>
                      `
                    )
                    .join('')}
                </ul>
              `
              : `
                <div class="nl-empty-state">
                  <p class="font-semibold">No settled expenses this month</p>
                  <p class="text-sm" style="color: var(--nl-text-muted);">Top 5 spending categories appear here once you record settled expenses in ${escapeHtml(dashboardData.month || 'this month')}.</p>
                </div>
              `
          }
        </section>

        <section class="lg:col-span-6 nl-card space-y-4">
          <div class="flex items-center justify-between gap-2">
            <h2 class="text-lg font-bold">Account balances</h2>
            <button type="button" id="dash-goto-accounts-link" class="nl-link-btn text-sm">Manage accounts</button>
          </div>
          ${accountsListHtml}
        </section>
      </div>

      <div class="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <section class="lg:col-span-5 nl-card space-y-4">
          <div class="flex items-center justify-between gap-2">
            <h2 class="text-lg font-bold">Monthly budgets</h2>
            <button type="button" id="dash-goto-budgets-link" class="nl-link-btn text-sm">Edit budgets</button>
          </div>
          ${budgetsHtml}
        </section>

        <section class="lg:col-span-7 nl-card space-y-4">
          <div class="flex items-center justify-between gap-2">
            <h2 class="text-lg font-bold">Recent transactions</h2>
            <button type="button" id="dash-goto-records-link" class="nl-link-btn text-sm">View all records</button>
          </div>
          ${recordsHtml}
        </section>
      </div>
    </div>
  `;

  container.querySelector('#dash-add-record-btn')?.addEventListener('click', () => ctx.navigate('records', { openNew: true }));
  container.querySelector('#dash-view-reports-btn')?.addEventListener('click', () => ctx.navigate('reports'));
  container.querySelector('#dash-open-budgets-btn')?.addEventListener('click', () => ctx.navigate('budgets'));
  container.querySelector('#dash-goto-reports-link')?.addEventListener('click', () => ctx.navigate('reports'));
  container.querySelector('#dash-goto-accounts-link')?.addEventListener('click', () => ctx.navigate('accounts'));
  container.querySelector('#dash-goto-budgets-link')?.addEventListener('click', () => ctx.navigate('budgets'));
  container.querySelector('#dash-goto-records-link')?.addEventListener('click', () => ctx.navigate('records'));
  container.querySelector('#dash-empty-account-btn')?.addEventListener('click', () => ctx.navigate('accounts'));
  container.querySelector('#dash-empty-budget-btn')?.addEventListener('click', () => ctx.navigate('budgets'));
  container.querySelector('#dash-empty-record-btn')?.addEventListener('click', () => ctx.navigate('records', { openNew: true }));

  const chartCanvas = container.querySelector('#dash-top-categories-chart');
  if (chartCanvas && hasChartData) {
    renderCategoryDoughnutChart(chartCanvas, topCategories);
    const unsubTheme = onThemeChange(() => {
      if (document.body.contains(chartCanvas)) {
        renderCategoryDoughnutChart(chartCanvas, topCategories);
      }
    });
    ctx.registerCleanup(() => {
      unsubTheme();
      destroyChart(chartCanvas);
    });
  }
}
