/** Renders budget usage and status, with forms for managing category spending limits. */

import { apiRequest, applyFormErrors } from '../api.js';
import {
  formatCurrency,
  minorStringToMajorInput,
  parseMajorToMinorString,
  addMinorStrings,
  parseMinorUnits
} from '../money.js';
import { escapeHtml, getUserCurrency, setBudgetAlertCount, state } from '../state.js';

/**
 * Render the Monthly Budgets view.
 * @param {HTMLElement} container
 * @param {{ showToast: Function, openConfirmModal: Function, openFormModal: Function, closeModal: Function }} ctx
 */
export async function renderBudgetsView(container, ctx) {
  const ac = new AbortController();
  ctx.registerCleanup?.(() => ac.abort());

  let budgets = [];
  let expenseCategories = [];
  let unbudgetedCategories = [];

  async function loadAndRender() {
    container.innerHTML = `
      <div class="nl-loading-shell" role="status">
        <span class="nl-spinner" aria-hidden="true"></span>
        <span>Loading monthly budgets...</span>
      </div>
    `;

    let budgetData;
    let categoryData;
    try {
      [budgetData, categoryData] = await Promise.all([
        apiRequest('/budgets'),
        apiRequest('/categories')
      ]);
    } catch (err) {
      budgets = [];
      expenseCategories = [];
      unbudgetedCategories = [];
      container.innerHTML = `
        <section class="nl-card space-y-3" role="alert">
          <h1 class="text-xl font-bold">Unable to load budgets</h1>
          <p class="text-sm" style="color: var(--nl-text-muted);">${escapeHtml(err.message)}</p>
          <button type="button" id="bgt-retry-btn" class="nl-btn nl-btn-primary">Try again</button>
        </section>
      `;
      return;
    }

    budgets = budgetData.budgets || [];
    expenseCategories = (categoryData.categories || []).filter((c) => c.type === 'EXPENSE');
    state.categories = categoryData.categories || [];
    const currency = getUserCurrency();

    const alertCount = budgets.filter((b) => b.status === 'WARNING' || b.status === 'OVERSPENT').length;
    setBudgetAlertCount(alertCount);

    let totalLimit = '0';
    let totalSpent = '0';
    for (const b of budgets) {
      totalLimit = addMinorStrings(totalLimit, b.monthlyAmount);
      totalSpent = addMinorStrings(totalSpent, b.spent);
    }
    const totalRemaining = (parseMinorUnits(totalLimit) - parseMinorUnits(totalSpent)).toString(10);

    const budgetedCatIds = new Set(budgets.map((b) => b.categoryId));
    unbudgetedCategories = expenseCategories.filter((c) => !budgetedCatIds.has(c.categoryId));

    container.innerHTML = `
      <div class="space-y-6">
        <div class="flex flex-wrap items-start justify-between gap-4">
          <div class="space-y-1">
            <h1 class="text-2xl font-bold tracking-tight">Monthly Budgets</h1>
            <p class="text-sm" style="color: var(--nl-text-muted);">
              One monthly spending limit per expense category. Spending resets at the start of each calendar month and excludes transfers and future-dated records.
            </p>
          </div>
          <button type="button" id="bgt-new-btn" class="nl-btn nl-btn-primary" ${unbudgetedCategories.length === 0 ? 'disabled' : ''}>
            Set category budget
          </button>
        </div>

        <section class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4" aria-label="Budget summary totals">
          <div class="nl-card space-y-1">
            <p class="text-xs font-semibold" style="color: var(--nl-text-muted);">Total Monthly Limit</p>
            <p class="text-2xl font-bold tabular-nums">${escapeHtml(formatCurrency(totalLimit, currency))}</p>
          </div>
          <div class="nl-card space-y-1">
            <p class="text-xs font-semibold" style="color: var(--nl-text-muted);">Spent This Month</p>
            <p class="text-2xl font-bold tabular-nums">${escapeHtml(formatCurrency(totalSpent, currency))}</p>
          </div>
          <div class="nl-card space-y-1">
            <p class="text-xs font-semibold" style="color: var(--nl-text-muted);">Total Remaining</p>
            <p class="text-2xl font-bold tabular-nums ${parseMinorUnits(totalRemaining) < 0n ? 'nl-negative' : 'nl-positive'}">
              ${escapeHtml(formatCurrency(totalRemaining, currency))}
            </p>
          </div>
          <div class="nl-card space-y-1">
            <p class="text-xs font-semibold" style="color: var(--nl-text-muted);">Active Alerts</p>
            <p class="text-2xl font-bold tabular-nums">${alertCount}</p>
            <p class="text-xs" style="color: var(--nl-text-muted);">Warning (90%+) or Overspent</p>
          </div>
        </section>

        ${
          budgets.length === 0
            ? `
              <div class="nl-empty-state">
                <p class="font-semibold">No monthly budgets configured</p>
                <p class="text-sm" style="color: var(--nl-text-muted);">Choose an expense category and set a monthly spending cap to track OK, Warning, and Overspent status.</p>
                <button type="button" id="bgt-empty-new-btn" class="nl-btn nl-btn-primary">Create first budget</button>
              </div>
            `
            : `
              <div class="grid grid-cols-1 md:grid-cols-2 gap-4">
                ${budgets
                  .map((b) => {
                    const pctNum = Number(b.percentUsed) || 0;
                    const barPct = Math.min(100, Math.max(0, pctNum));
                    const badgeCls =
                      b.status === 'OVERSPENT'
                        ? 'nl-badge-overspent'
                        : b.status === 'WARNING'
                          ? 'nl-badge-warning'
                          : 'nl-badge-ok';
                    const fillCls =
                      b.status === 'OVERSPENT'
                        ? 'is-overspent'
                        : b.status === 'WARNING'
                          ? 'is-warning'
                          : '';
                    const remainingMinor = parseMinorUnits(b.remaining);
                    return `
                      <article class="nl-card space-y-3">
                        <div class="flex items-start justify-between gap-3">
                          <div>
                            <h2 class="text-lg font-bold">${escapeHtml(b.categoryName)}</h2>
                            <p class="text-xs tabular-nums" style="color: var(--nl-text-muted);">
                              Limit: ${escapeHtml(formatCurrency(b.monthlyAmount, currency))}
                            </p>
                          </div>
                          <span class="nl-badge ${badgeCls}">${escapeHtml(b.status)}</span>
                        </div>

                        <div class="space-y-1.5">
                          <div class="nl-progress-track" role="progressbar" aria-label="${escapeHtml(b.categoryName)} spending progress" aria-valuenow="${escapeHtml(String(Math.round(barPct)))}" aria-valuemin="0" aria-valuemax="100">
                            <div class="nl-progress-fill ${fillCls}" style="width: ${barPct}%;"></div>
                          </div>
                          <div class="flex items-center justify-between text-sm tabular-nums">
                            <span>Spent: <strong>${escapeHtml(formatCurrency(b.spent, currency))}</strong> (${escapeHtml(String(b.percentUsed))}%)</span>
                            <span class="${remainingMinor < 0n ? 'nl-negative font-bold' : ''}">
                              Remaining: ${escapeHtml(formatCurrency(b.remaining, currency))}
                            </span>
                          </div>
                        </div>

                        <div class="flex flex-wrap justify-end gap-2 pt-2 border-t" style="border-color: var(--nl-border);">
                          <button type="button" class="nl-btn nl-btn-secondary nl-btn-sm" data-action="edit" data-id="${escapeHtml(b.budgetId)}">Update limit</button>
                          <button type="button" class="nl-btn nl-btn-danger nl-btn-sm" data-action="delete" data-id="${escapeHtml(b.budgetId)}">Delete</button>
                        </div>
                      </article>
                    `;
                  })
                  .join('')}
              </div>
            `
        }
      </div>
    `;
  }

  container.addEventListener(
    'click',
    async (event) => {
      if (event.target.closest('#bgt-retry-btn')) {
        await loadAndRender();
        return;
      }

      if (event.target.closest('#bgt-new-btn') || event.target.closest('#bgt-empty-new-btn')) {
        openBudgetModal(null, unbudgetedCategories, ctx, loadAndRender);
        return;
      }

      const btn = event.target.closest('button[data-action]');
      if (!btn) return;
      const action = btn.dataset.action;
      const budgetId = btn.dataset.id;
      const budget = budgets.find((b) => b.budgetId === budgetId);
      if (!budget) return;

      if (action === 'edit') {
        openBudgetModal(budget, expenseCategories, ctx, loadAndRender);
        return;
      }

      if (action === 'delete') {
        ctx.openConfirmModal({
          title: `Delete "${budget.categoryName}" budget?`,
          message: 'Deleting this budget stops monthly alert tracking for this category. Your expense records remain untouched.',
          confirmLabel: 'Delete budget',
          confirmVariant: 'danger',
          onConfirm: async () => {
            await apiRequest(`/budgets/${encodeURIComponent(budget.budgetId)}`, {
              method: 'DELETE',
              body: { confirm: true }
            });
            ctx.showToast(`Deleted budget for "${budget.categoryName}".`, 'success');
            await loadAndRender();
          }
        });
      }
    },
    { signal: ac.signal }
  );

  await loadAndRender();
}

function openBudgetModal(existingBudget, selectableCategories, ctx, onSaved) {
  const isEdit = Boolean(existingBudget);
  const currency = getUserCurrency();

  const categoryField = isEdit
    ? `<p class="text-sm font-semibold">Category: ${escapeHtml(existingBudget.categoryName)}</p>`
    : `
      <div class="nl-field">
        <label for="bgt-category" class="nl-label">Expense category</label>
        <select id="bgt-category" name="categoryId" class="nl-select" data-error="bgt-category-error" required>
          ${selectableCategories
            .map((c) => `<option value="${escapeHtml(c.categoryId)}">${escapeHtml(c.name)}</option>`)
            .join('')}
        </select>
        <span id="bgt-category-error" class="nl-field-error" data-error-for="categoryId" hidden></span>
      </div>
    `;

  const initialAmount = isEdit ? minorStringToMajorInput(existingBudget.monthlyAmount) : '';

  const bodyHtml = `
    <form id="budget-modal-form" class="space-y-4" novalidate>
      <div id="bgt-modal-alert" class="nl-banner nl-banner-danger text-sm" role="alert" hidden></div>
      ${categoryField}
      <div class="nl-field">
        <label for="bgt-amount" class="nl-label">Monthly limit (${escapeHtml(currency)})</label>
        <input id="bgt-amount" name="monthlyAmount" type="text" inputmode="decimal" class="nl-input tabular-nums" value="${escapeHtml(initialAmount)}" placeholder="500.00" enterkeyhint="done" aria-describedby="bgt-amount-help" data-error="bgt-amount-error" required autofocus>
        <span id="bgt-amount-help" class="nl-help-text">Must be greater than 0.00 with up to 2 decimal places.</span>
        <span id="bgt-amount-error" class="nl-field-error" data-error-for="monthlyAmount" hidden></span>
      </div>
      <div class="flex flex-wrap justify-end gap-2 pt-2">
        <button type="button" id="bgt-modal-cancel" class="nl-btn nl-btn-secondary">Cancel</button>
        <button type="submit" id="bgt-modal-submit" class="nl-btn nl-btn-primary">${isEdit ? 'Save limit' : 'Save budget'}</button>
      </div>
    </form>
  `;

  const modalBody = ctx.openFormModal(
    isEdit ? `Update "${existingBudget.categoryName}" budget` : 'Set monthly budget',
    bodyHtml
  );
  const form = modalBody.querySelector('#budget-modal-form');
  const alertBox = modalBody.querySelector('#bgt-modal-alert');
  const submitBtn = modalBody.querySelector('#bgt-modal-submit');

  modalBody.querySelector('#bgt-modal-cancel').addEventListener('click', () => ctx.closeModal());

  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    alertBox.hidden = true;

    let monthlyAmountMinor;
    try {
      monthlyAmountMinor = parseMajorToMinorString(form.monthlyAmount.value, {
        allowNegative: false,
        allowZero: false,
        label: 'Monthly limit'
      });
    } catch (err) {
      alertBox.textContent = err.message;
      alertBox.hidden = false;
      form.monthlyAmount.focus();
      return;
    }

    const categoryId = isEdit ? existingBudget.categoryId : form.categoryId.value;
    submitBtn.disabled = true;
    submitBtn.textContent = 'Saving...';
    try {
      await apiRequest('/budgets', {
        method: 'PUT',
        body: { categoryId, monthlyAmount: monthlyAmountMinor }
      });
      ctx.showToast('Monthly budget saved.', 'success');
      ctx.closeModal();
      await onSaved();
    } catch (err) {
      const msg = applyFormErrors(form, err);
      alertBox.textContent = msg;
      alertBox.hidden = false;
    } finally {
      submitBtn.disabled = false;
      submitBtn.textContent = isEdit ? 'Save limit' : 'Save budget';
    }
  });
}
