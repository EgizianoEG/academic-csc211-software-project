/** Renders monthly and yearly financial reports, category charts, account filters and report exports. */

import { apiRequest, downloadExportFile } from '../api.js';
import { formatCurrency } from '../money.js';
import {
  renderCategoryDoughnutChart,
  renderCashflowBarChart,
  destroyChart
} from '../charts.js';
import {
  escapeHtml,
  getTodayYmd,
  getUserCurrency,
  onThemeChange,
  state
} from '../state.js';

const MONTH_NAMES = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December'
];

/**
 * Render the Reports and Export view (Monthly & Yearly summaries, Chart.js charts, CSV & PDF downloads).
 * @param {HTMLElement} container
 * @param {{ showToast: Function, navigate: Function, registerCleanup: Function }} ctx
 */
export async function renderReportsView(container, ctx) {
  const today = getTodayYmd();
  const [defaultYear, defaultMonth] = today.split('-').map(Number);

  const reportState = {
    period: 'monthly',
    year: defaultYear,
    month: defaultMonth,
    selectedAccountIds: new Set()
  };

  let accounts = [];
  let lastReportData = null;

  container.innerHTML = `
    <div class="nl-loading-shell" role="status">
      <span class="nl-spinner" aria-hidden="true"></span>
      <span>Loading reports workspace...</span>
    </div>
  `;

  try {
    const accData = await apiRequest('/accounts?includeArchived=true');
    accounts = accData.accounts || [];
    state.accounts = accounts;
  } catch (err) {
    container.innerHTML = `
      <section class="nl-card space-y-3" role="alert">
        <h1 class="text-xl font-bold">Unable to load reports</h1>
        <p class="text-sm" style="color: var(--nl-text-muted);">${escapeHtml(err.message)}</p>
        <button type="button" id="rpt-init-retry" class="nl-btn nl-btn-primary">Try again</button>
      </section>
    `;
    container.querySelector('#rpt-init-retry').addEventListener('click', () => renderReportsView(container, ctx));
    return;
  }

  const yearOptions = [];
  for (let y = defaultYear + 1; y >= defaultYear - 5; y -= 1) {
    yearOptions.push(`<option value="${y}" ${y === reportState.year ? 'selected' : ''}>${y}</option>`);
  }

  const monthOptions = MONTH_NAMES.map(
    (name, idx) =>
      `<option value="${idx + 1}" ${idx + 1 === reportState.month ? 'selected' : ''}>${name}</option>`
  ).join('');

  container.innerHTML = `
    <div class="space-y-6">
      <div class="flex flex-wrap items-start justify-between gap-4">
        <div class="space-y-1">
          <h1 class="text-2xl font-bold tracking-tight">Reports and Exports</h1>
          <p class="text-sm" style="color: var(--nl-text-muted);">
            Analyze settled income and expenses by month or year, filter across accounts, and download CSV or PDF summaries.
          </p>
        </div>
        <div class="flex flex-wrap gap-2">
          <button type="button" id="rpt-export-csv-btn" class="nl-btn nl-btn-secondary">Export CSV</button>
          <button type="button" id="rpt-export-pdf-btn" class="nl-btn nl-btn-primary">Export PDF</button>
        </div>
      </div>

      <section class="nl-card space-y-4" aria-labelledby="rpt-controls-heading">
        <h2 id="rpt-controls-heading" class="text-base font-bold">Report period and account scope</h2>
        <div class="flex flex-wrap items-end gap-4">
          <div class="space-y-1.5">
            <span class="nl-label block">Period view</span>
            <div class="nl-tabs" role="tablist" aria-label="Report period">
              <button type="button" role="tab" class="nl-tab" data-period="monthly" aria-selected="true">Monthly</button>
              <button type="button" role="tab" class="nl-tab" data-period="yearly" aria-selected="false">Yearly</button>
            </div>
          </div>

          <div class="nl-field w-32">
            <label for="rpt-year" class="nl-label">Year</label>
            <select id="rpt-year" class="nl-select tabular-nums">
              ${yearOptions.join('')}
            </select>
          </div>

          <div id="rpt-month-wrap" class="nl-field w-44">
            <label for="rpt-month" class="nl-label">Month</label>
            <select id="rpt-month" class="nl-select">
              ${monthOptions}
            </select>
          </div>

          <button type="button" id="rpt-refresh-btn" class="nl-btn nl-btn-secondary">Update report</button>
        </div>

        ${
          accounts.length > 0
            ? `
              <fieldset class="space-y-2 pt-2 border-t" style="border-color: var(--nl-border);">
                <legend class="text-sm font-semibold">Restrict to accounts (leave unchecked for all accounts)</legend>
                <div id="rpt-account-filters" class="flex flex-wrap gap-3">
                  ${accounts
                    .map(
                      (a) => `
                        <label class="inline-flex items-center gap-2 text-sm px-2.5 py-1.5 rounded border" style="border-color: var(--nl-border); min-height: 44px;">
                          <input type="checkbox" class="h-4 w-4" value="${escapeHtml(a.accountId)}">
                          <span>${escapeHtml(a.name)}${a.archived ? ' (Archived)' : ''}</span>
                        </label>
                      `
                    )
                    .join('')}
                </div>
              </fieldset>
            `
            : ''
        }
      </section>

      <section id="rpt-content-region" aria-live="polite"></section>
    </div>
  `;

  const contentRegion = container.querySelector('#rpt-content-region');
  const periodTabs = Array.from(container.querySelectorAll('[data-period]'));
  const yearSelect = container.querySelector('#rpt-year');
  const monthWrap = container.querySelector('#rpt-month-wrap');
  const monthSelect = container.querySelector('#rpt-month');
  const csvBtn = container.querySelector('#rpt-export-csv-btn');
  const pdfBtn = container.querySelector('#rpt-export-pdf-btn');

  let doughnutCanvas = null;
  let barCanvas = null;

  function clearCharts() {
    destroyChart(doughnutCanvas);
    destroyChart(barCanvas);
    doughnutCanvas = null;
    barCanvas = null;
  }

  function buildReportQueryParams() {
    const params = new URLSearchParams();
    params.set('year', String(reportState.year));
    if (reportState.period === 'monthly') {
      params.set('month', String(reportState.month));
    }
    if (reportState.selectedAccountIds.size > 0) {
      params.set('accountIds', Array.from(reportState.selectedAccountIds).join(','));
    }
    return params.toString();
  }

  function getPeriodDateRange() {
    const y = reportState.year;
    if (reportState.period === 'yearly') {
      return { startDate: `${y}-01-01`, endDate: `${y}-12-31` };
    }
    const m = reportState.month;
    const lastDay = new Date(Date.UTC(y, m, 0)).getUTCDate();
    const mm = String(m).padStart(2, '0');
    return {
      startDate: `${y}-${mm}-01`,
      endDate: `${y}-${mm}-${String(lastDay).padStart(2, '0')}`
    };
  }

  function renderReportCharts(data) {
    if (!data || !data.hasData) return;
    const pieEl = contentRegion.querySelector('#rpt-category-pie');
    const barEl = contentRegion.querySelector('#rpt-cashflow-bar');
    doughnutCanvas = pieEl;
    barCanvas = barEl;

    if (pieEl) {
      renderCategoryDoughnutChart(pieEl, data.expensesByCategory || []);
    }
    if (barEl) {
      const series =
        reportState.period === 'monthly'
          ? (data.dailySeries || []).map((d) => ({
              label: d.date.slice(8, 10),
              income: d.income,
              expenses: d.expenses
            }))
          : (data.monthlySeries || []).map((m) => ({
              label: MONTH_NAMES[Number(m.month) - 1]?.slice(0, 3) || String(m.month),
              income: m.income,
              expenses: m.expenses
            }));
      renderCashflowBarChart(barEl, series);
    }
  }

  async function loadReport() {
    clearCharts();
    contentRegion.innerHTML = `
      <div class="nl-loading-shell" role="status">
        <span class="nl-spinner" aria-hidden="true"></span>
        <span>Generating ${escapeHtml(reportState.period)} report...</span>
      </div>
    `;

    let data;
    try {
      const endpoint = reportState.period === 'monthly' ? '/reports/monthly' : '/reports/yearly';
      data = await apiRequest(`${endpoint}?${buildReportQueryParams()}`);
      lastReportData = data;
    } catch (err) {
      lastReportData = null;
      contentRegion.innerHTML = `
        <div class="nl-card space-y-3" role="alert">
          <h2 class="text-lg font-bold">Unable to load report</h2>
          <p class="text-sm" style="color: var(--nl-text-muted);">${escapeHtml(err.message)}</p>
          <button type="button" id="rpt-load-retry" class="nl-btn nl-btn-primary">Try again</button>
        </div>
      `;
      contentRegion.querySelector('#rpt-load-retry').addEventListener('click', loadReport);
      return;
    }

    const currency = getUserCurrency();
    const periodLabel =
      reportState.period === 'monthly'
        ? `${MONTH_NAMES[reportState.month - 1]} ${reportState.year}`
        : `Year ${reportState.year}`;

    if (!data.hasData) {
      contentRegion.innerHTML = `
        <div class="nl-empty-state">
          <p class="text-lg font-bold">No settled data for ${escapeHtml(periodLabel)}</p>
          <p class="text-sm max-w-md" style="color: var(--nl-text-muted);">
            There are no settled income or expense records matching this period and account filter. Future-dated records and transfers are excluded from report totals.
          </p>
          <button type="button" id="rpt-empty-add-btn" class="nl-btn nl-btn-primary">Add a record</button>
        </div>
      `;
      contentRegion.querySelector('#rpt-empty-add-btn').addEventListener('click', () => {
        ctx.navigate('records', { openNew: true });
      });
      return;
    }

    const categoriesBreakdown = data.expensesByCategory || [];
    const hasExpenses = categoriesBreakdown.length > 0;

    contentRegion.innerHTML = `
      <div class="space-y-6">
        <section class="grid grid-cols-1 sm:grid-cols-3 gap-4" aria-label="${escapeHtml(periodLabel)} summary totals">
          <div class="nl-card space-y-1">
            <p class="text-xs font-semibold" style="color: var(--nl-text-muted);">Total Income (${escapeHtml(periodLabel)})</p>
            <p class="text-2xl font-bold tabular-nums nl-positive">${escapeHtml(formatCurrency(data.totalIncome, currency))}</p>
          </div>
          <div class="nl-card space-y-1">
            <p class="text-xs font-semibold" style="color: var(--nl-text-muted);">Total Expenses (${escapeHtml(periodLabel)})</p>
            <p class="text-2xl font-bold tabular-nums nl-negative">${escapeHtml(formatCurrency(data.totalExpenses, currency))}</p>
          </div>
          <div class="nl-card space-y-1">
            <p class="text-xs font-semibold" style="color: var(--nl-text-muted);">Net Amount (${escapeHtml(periodLabel)})</p>
            <p class="text-2xl font-bold tabular-nums">${escapeHtml(formatCurrency(data.netAmount, currency, { signed: true }))}</p>
          </div>
        </section>

        <div class="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <section class="lg:col-span-5 nl-card space-y-4">
            <h2 class="text-lg font-bold">Where did expenses go in ${escapeHtml(periodLabel)}?</h2>
            ${
              hasExpenses
                ? `
                  <div class="nl-chart-box">
                    <canvas id="rpt-category-pie" aria-label="Expenses by category chart"></canvas>
                  </div>
                `
                : `
                  <div class="nl-empty-state">
                    <p class="font-semibold">No expenses in ${escapeHtml(periodLabel)}</p>
                    <p class="text-sm" style="color: var(--nl-text-muted);">Only income was recorded in this period.</p>
                  </div>
                `
            }
          </section>

          <section class="lg:col-span-7 nl-card space-y-4">
            <h2 class="text-lg font-bold">
              How did income compare with expenses ${reportState.period === 'monthly' ? 'by day' : 'by month'}?
            </h2>
            <div class="nl-chart-box">
              <canvas id="rpt-cashflow-bar" aria-label="Income versus expenses bar chart"></canvas>
            </div>
          </section>
        </div>

        ${
          hasExpenses
            ? `
              <section class="nl-card space-y-3" aria-labelledby="rpt-breakdown-table-heading">
                <h2 id="rpt-breakdown-table-heading" class="text-lg font-bold">Category breakdown</h2>
                <div class="nl-table-wrap" tabindex="0" role="region" aria-label="Expense category totals">
                  <table class="nl-table nl-table-responsive">
                    <thead>
                      <tr>
                        <th>Category</th>
                        <th class="text-right">Amount spent</th>
                        <th class="text-right">Share of expenses</th>
                      </tr>
                    </thead>
                    <tbody>
                      ${categoriesBreakdown
                        .map(
                          (row) => `
                            <tr>
                              <td data-label="Category" class="font-semibold">${escapeHtml(row.categoryName)}</td>
                              <td data-label="Amount spent" class="text-right font-bold tabular-nums">${escapeHtml(formatCurrency(row.totalAmount, currency))}</td>
                              <td data-label="Share" class="text-right tabular-nums">${escapeHtml(String(row.percentOfTotal))}%</td>
                            </tr>
                          `
                        )
                        .join('')}
                    </tbody>
                  </table>
                </div>
              </section>
            `
            : ''
        }
      </div>
    `;

    renderReportCharts(data);
  }

  for (const tab of periodTabs) {
    tab.addEventListener('click', () => {
      reportState.period = tab.dataset.period;
      for (const t of periodTabs) {
        t.setAttribute('aria-selected', String(t === tab));
      }
      monthWrap.hidden = reportState.period === 'yearly';
      loadReport();
    });
  }

  yearSelect.addEventListener('change', () => {
    reportState.year = Number(yearSelect.value);
    loadReport();
  });

  monthSelect.addEventListener('change', () => {
    reportState.month = Number(monthSelect.value);
    loadReport();
  });

  container.querySelector('#rpt-refresh-btn').addEventListener('click', loadReport);

  container.querySelector('#rpt-account-filters')?.addEventListener('change', (event) => {
    const cb = event.target.closest('input[type="checkbox"]');
    if (!cb) return;
    if (cb.checked) {
      reportState.selectedAccountIds.add(cb.value);
    } else {
      reportState.selectedAccountIds.delete(cb.value);
    }
    loadReport();
  });

  csvBtn.addEventListener('click', async () => {
    csvBtn.disabled = true;
    csvBtn.textContent = 'Exporting...';
    try {
      const { startDate, endDate } = getPeriodDateRange();
      const params = new URLSearchParams({ startDate, endDate });
      if (reportState.selectedAccountIds.size === 1) {
        params.set('accountId', Array.from(reportState.selectedAccountIds)[0]);
      } else if (reportState.selectedAccountIds.size > 1) {
        params.set('accountIds', Array.from(reportState.selectedAccountIds).join(','));
      }
      const file = await downloadExportFile(`/export/csv?${params.toString()}`, 'netleft-records.csv');
      ctx.showToast(`Downloaded ${file}.`, 'success');
    } catch (err) {
      ctx.showToast(err.message, 'error');
    } finally {
      csvBtn.disabled = false;
      csvBtn.textContent = 'Export CSV';
    }
  });

  pdfBtn.addEventListener('click', async () => {
    pdfBtn.disabled = true;
    pdfBtn.textContent = 'Exporting...';
    try {
      const params = new URLSearchParams({
        period: reportState.period,
        year: String(reportState.year)
      });
      if (reportState.period === 'monthly') {
        params.set('month', String(reportState.month));
      }
      if (reportState.selectedAccountIds.size > 0) {
        params.set('accountIds', Array.from(reportState.selectedAccountIds).join(','));
      }
      const file = await downloadExportFile(`/export/pdf?${params.toString()}`, 'netleft-report.pdf');
      ctx.showToast(`Downloaded ${file}.`, 'success');
    } catch (err) {
      ctx.showToast(err.message, 'error');
    } finally {
      pdfBtn.disabled = false;
      pdfBtn.textContent = 'Export PDF';
    }
  });

  const unsubTheme = onThemeChange(() => {
    if (lastReportData && document.body.contains(contentRegion)) {
      renderReportCharts(lastReportData);
    }
  });

  ctx.registerCleanup(() => {
    unsubTheme();
    clearCharts();
  });

  await loadReport();
}
