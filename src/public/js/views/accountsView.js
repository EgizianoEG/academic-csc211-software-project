/** Renders account balances and account management forms and connects them to the account API. */

import { apiRequest, applyFormErrors } from '../api.js';
import { formatCurrency, parseMajorToMinorString } from '../money.js';
import { escapeHtml, getUserCurrency, state } from '../state.js';

const ACCOUNT_TYPES = [
  { value: 'CASH', label: 'Cash' },
  { value: 'BANK', label: 'Bank' },
  { value: 'CARD', label: 'Card' },
  { value: 'SAVINGS', label: 'Savings' }
];

/**
 * Render the Account Management view.
 * @param {HTMLElement} container
 * @param {{ showToast: Function, openConfirmModal: Function, openFormModal: Function, closeModal: Function }} ctx
 */
export async function renderAccountsView(container, ctx) {
  const ac = new AbortController();
  ctx.registerCleanup?.(() => ac.abort());

  let accounts = [];

  async function loadAndRender() {
    container.innerHTML = `
      <div class="nl-loading-shell" role="status">
        <span class="nl-spinner" aria-hidden="true"></span>
        <span>Loading accounts...</span>
      </div>
    `;

    let data;
    try {
      data = await apiRequest('/accounts?includeArchived=true');
    } catch (err) {
      accounts = [];
      container.innerHTML = `
        <section class="nl-card space-y-3" role="alert">
          <h1 class="text-xl font-bold">Unable to load accounts</h1>
          <p class="text-sm" style="color: var(--nl-text-muted);">${escapeHtml(err.message)}</p>
          <button type="button" id="acc-retry-btn" class="nl-btn nl-btn-primary">Try again</button>
        </section>
      `;
      return;
    }

    accounts = data.accounts || [];
    state.accounts = accounts;
    const currency = getUserCurrency();
    const activeAccounts = accounts.filter((a) => !a.archived);
    const archivedAccounts = accounts.filter((a) => a.archived);
    const atLimit = accounts.length >= 8;

    container.innerHTML = `
      <div class="space-y-6">
        <div class="flex flex-wrap items-start justify-between gap-4">
          <div class="space-y-1">
            <div class="flex items-center gap-3 flex-wrap">
              <h1 class="text-2xl font-bold tracking-tight">Accounts</h1>
              <span class="nl-badge ${atLimit ? 'nl-badge-warning' : 'nl-badge-neutral'} tabular-nums">
                ${accounts.length} / 8 accounts
              </span>
            </div>
            <p class="text-sm" style="color: var(--nl-text-muted);">
              Total net worth across all accounts: <strong class="tabular-nums">${escapeHtml(formatCurrency(data.totalNetWorth, currency))}</strong>. Current balances update automatically from settled records.
            </p>
          </div>
          <button type="button" id="acc-new-btn" class="nl-btn nl-btn-primary" ${atLimit ? 'disabled' : ''}>
            New account
          </button>
        </div>

        ${
          atLimit
            ? `<div class="nl-banner nl-banner-warning text-sm" role="status">You have reached the 8-account limit. Archive or delete an existing account before adding another.</div>`
            : ''
        }

        <section class="space-y-3" aria-labelledby="active-accounts-heading">
          <h2 id="active-accounts-heading" class="text-lg font-bold">Active accounts (${activeAccounts.length})</h2>
          ${
            activeAccounts.length === 0
              ? `
                <div class="nl-empty-state">
                  <p class="font-semibold">No active accounts</p>
                  <p class="text-sm" style="color: var(--nl-text-muted);">Create a Cash, Bank, Card, or Savings account to begin tracking balances.</p>
                  <button type="button" id="acc-empty-create-btn" class="nl-btn nl-btn-primary" ${atLimit ? 'disabled' : ''}>Create first account</button>
                </div>
              `
              : renderAccountsTable(activeAccounts, currency, false)
          }
        </section>

        ${
          archivedAccounts.length > 0
            ? `
              <section class="space-y-3" aria-labelledby="archived-accounts-heading">
                <div class="space-y-0.5">
                  <h2 id="archived-accounts-heading" class="text-lg font-bold">Archived accounts (${archivedAccounts.length})</h2>
                  <p class="text-xs" style="color: var(--nl-text-muted);">Hidden from new record entry while keeping historical records and net worth accurate.</p>
                </div>
                ${renderAccountsTable(archivedAccounts, currency, true)}
              </section>
            `
            : ''
        }
      </div>
    `;
  }

  container.addEventListener(
    'click',
    async (event) => {
      if (event.target.closest('#acc-retry-btn')) {
        await loadAndRender();
        return;
      }

      if (event.target.closest('#acc-new-btn') || event.target.closest('#acc-empty-create-btn')) {
        openAccountFormModal(null, ctx, loadAndRender);
        return;
      }

      const btn = event.target.closest('button[data-action]');
      if (!btn) return;
      const action = btn.dataset.action;
      const accountId = btn.dataset.id;
      const account = accounts.find((a) => a.accountId === accountId);
      if (!account) return;

      if (action === 'edit') {
        openAccountFormModal(account, ctx, loadAndRender);
        return;
      }

      if (action === 'toggle-archive') {
        btn.disabled = true;
        try {
          await apiRequest(`/accounts/${encodeURIComponent(account.accountId)}/archive`, {
            method: 'PATCH',
            body: { archived: !account.archived }
          });
          ctx.showToast(
            account.archived ? `Unarchived "${account.name}".` : `Archived "${account.name}".`,
            'success'
          );
          await loadAndRender();
        } catch (err) {
          ctx.showToast(err.message, 'error');
          btn.disabled = false;
        }
        return;
      }

      if (action === 'delete') {
        ctx.openConfirmModal({
          title: `Delete "${account.name}"?`,
          message: 'Deleting this account permanently deletes all non-transfer records inside it. Accounts with linked transfers cannot be deleted and should be archived instead.',
          confirmLabel: 'Delete account',
          confirmVariant: 'danger',
          onConfirm: async () => {
            await apiRequest(`/accounts/${encodeURIComponent(account.accountId)}`, {
              method: 'DELETE',
              body: { confirm: true }
            });
            ctx.showToast(`Deleted "${account.name}".`, 'success');
            await ctx.refreshShellBadges();
            await loadAndRender();
          }
        });
      }
    },
    { signal: ac.signal }
  );

  await loadAndRender();
}

function renderAccountsTable(list, currency, isArchived) {
  return `
    <div class="nl-table-wrap" tabindex="0" role="region" aria-label="${isArchived ? 'Archived' : 'Active'} accounts">
      <table class="nl-table nl-table-responsive">
        <thead>
          <tr>
            <th>Account name</th>
            <th>Type</th>
            <th class="text-right">Opening balance</th>
            <th class="text-right">Current balance</th>
            <th class="text-right">Actions</th>
          </tr>
        </thead>
        <tbody>
          ${list
            .map(
              (acc) => `
                <tr>
                  <td data-label="Account name" class="font-semibold">${escapeHtml(acc.name)}</td>
                  <td data-label="Type"><span class="nl-badge nl-badge-neutral">${escapeHtml(acc.type)}</span></td>
                  <td data-label="Opening balance" class="text-right tabular-nums">${escapeHtml(formatCurrency(acc.openingBalance, currency))}</td>
                  <td data-label="Current balance" class="text-right font-bold tabular-nums">${escapeHtml(formatCurrency(acc.currentBalance, currency))}</td>
                  <td data-label="Actions" class="text-right">
                    <div class="inline-flex flex-wrap justify-end gap-2">
                      <button type="button" class="nl-btn nl-btn-secondary nl-btn-sm" data-action="edit" data-id="${escapeHtml(acc.accountId)}">Edit</button>
                      <button type="button" class="nl-btn nl-btn-secondary nl-btn-sm" data-action="toggle-archive" data-id="${escapeHtml(acc.accountId)}">
                        ${acc.archived ? 'Unarchive' : 'Archive'}
                      </button>
                      <button type="button" class="nl-btn nl-btn-danger nl-btn-sm" data-action="delete" data-id="${escapeHtml(acc.accountId)}">Delete</button>
                    </div>
                  </td>
                </tr>
              `
            )
            .join('')}
        </tbody>
      </table>
    </div>
  `;
}

function openAccountFormModal(account, ctx, onSaved) {
  const isEdit = Boolean(account);
  const typeOptions = ACCOUNT_TYPES.map(
    (t) => `<option value="${t.value}" ${account?.type === t.value ? 'selected' : ''}>${t.label}</option>`
  ).join('');

  const openingFieldHtml = isEdit
    ? `<p class="text-xs" style="color: var(--nl-text-muted);">Opening balance is fixed after creation. Current balance updates automatically as records change.</p>`
    : `
      <div class="nl-field">
        <label for="acc-opening-balance" class="nl-label">Opening balance (${escapeHtml(getUserCurrency())})</label>
        <span id="acc-opening-balance-help" class="nl-help-text">May be positive, zero, or negative (for example, -250.00 for a card balance).</span>
        <input id="acc-opening-balance" name="openingBalance" type="text" inputmode="decimal" class="nl-input tabular-nums" value="0.00" placeholder="0.00" enterkeyhint="done" aria-describedby="acc-opening-balance-help" data-error="acc-opening-balance-error" required>
        <span id="acc-opening-balance-error" class="nl-field-error" data-error-for="openingBalance" hidden></span>
      </div>
    `;

  const bodyHtml = `
    <form id="account-modal-form" class="space-y-4" novalidate>
      <div id="acc-modal-alert" class="nl-banner nl-banner-danger text-sm" role="alert" hidden></div>

      <div class="nl-field">
        <label for="acc-name" class="nl-label">Account name</label>
        <span id="acc-name-help" class="nl-help-text">1 to 50 characters, unique across your accounts.</span>
        <input id="acc-name" name="name" type="text" maxlength="50" class="nl-input" value="${escapeHtml(account?.name || '')}" placeholder="For example, Main Checking" enterkeyhint="next" aria-describedby="acc-name-help" data-error="acc-name-error" required autofocus>
        <span id="acc-name-error" class="nl-field-error" data-error-for="name" hidden></span>
      </div>

      <div class="nl-field">
        <label for="acc-type" class="nl-label">Account type</label>
        <select id="acc-type" name="type" class="nl-select" data-error="acc-type-error" required>
          ${typeOptions}
        </select>
        <span id="acc-type-error" class="nl-field-error" data-error-for="type" hidden></span>
      </div>

      ${openingFieldHtml}

      <div class="flex flex-wrap justify-end gap-2 pt-2">
        <button type="button" id="acc-modal-cancel" class="nl-btn nl-btn-secondary">Cancel</button>
        <button type="submit" id="acc-modal-submit" class="nl-btn nl-btn-primary">${isEdit ? 'Save changes' : 'Create account'}</button>
      </div>
    </form>
  `;

  const modalBody = ctx.openFormModal(isEdit ? `Edit "${account.name}"` : 'Create account', bodyHtml);
  const form = modalBody.querySelector('#account-modal-form');
  const alertBox = modalBody.querySelector('#acc-modal-alert');
  const submitBtn = modalBody.querySelector('#acc-modal-submit');

  modalBody.querySelector('#acc-modal-cancel').addEventListener('click', () => ctx.closeModal());

  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    alertBox.hidden = true;

    const name = form.name.value.trim();
    const type = form.type.value;
    if (!name || name.length > 50) {
      alertBox.textContent = 'Account name must be between 1 and 50 characters.';
      alertBox.hidden = false;
      form.name.focus();
      return;
    }

    let openingMinor = null;
    if (!isEdit) {
      try {
        openingMinor = parseMajorToMinorString(form.openingBalance.value, {
          allowNegative: true,
          allowZero: true,
          label: 'Opening balance'
        });
      } catch (err) {
        alertBox.textContent = err.message;
        alertBox.hidden = false;
        form.openingBalance.focus();
        return;
      }
    }

    submitBtn.disabled = true;
    submitBtn.textContent = 'Saving...';
    try {
      if (isEdit) {
        await apiRequest(`/accounts/${encodeURIComponent(account.accountId)}`, {
          method: 'PATCH',
          body: { name, type }
        });
        ctx.showToast(`Updated "${name}".`, 'success');
      } else {
        await apiRequest('/accounts', {
          method: 'POST',
          body: { name, type, openingBalance: openingMinor }
        });
        ctx.showToast(`Created account "${name}".`, 'success');
      }
      ctx.closeModal();
      await onSaved();
    } catch (err) {
      const msg = applyFormErrors(form, err);
      alertBox.textContent = msg;
      alertBox.hidden = false;
    } finally {
      submitBtn.disabled = false;
      submitBtn.textContent = isEdit ? 'Save changes' : 'Create account';
    }
  });
}
