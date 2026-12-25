/** Renders the searchable, filterable transaction history and record creation, editing and deletion dialogs. */

import { apiRequest, applyFormErrors, downloadExportFile } from '../api.js';
import {
  formatCurrency,
  minorStringToMajorInput,
  parseMajorToMinorString
} from '../money.js';
import {
  escapeHtml,
  formatDisplayDate,
  getTodayYmd,
  getUserCurrency,
  state
} from '../state.js';

/**
 * Render the Record Management view (create, edit, delete, filter, sort, paginate, CSV export).
 * @param {HTMLElement} container
 * @param {{ openNew?: boolean, showToast: Function, openConfirmModal: Function, openFormModal: Function, closeModal: Function, refreshShellBadges: Function }} ctx
 */
export async function renderRecordsView(container, ctx) {
  const filterState = {
    startDate: '',
    endDate: '',
    accountId: '',
    categoryId: '',
    type: '',
    search: '',
    sortBy: 'date',
    sortDir: 'desc',
    page: 1,
    pageSize: 20
  };

  let accounts = [];
  let categories = [];
  let currentItems = [];
  let currentTotalPages = 1;
  let latestAlert = null;

  container.innerHTML = `
    <div class="nl-loading-shell" role="status">
      <span class="nl-spinner" aria-hidden="true"></span>
      <span>Loading records workspace...</span>
    </div>
  `;

  try {
    const [accData, catData] = await Promise.all([
      apiRequest('/accounts?includeArchived=true'),
      apiRequest('/categories')
    ]);
    accounts = accData.accounts || [];
    categories = catData.categories || [];
    state.accounts = accounts;
    state.categories = categories;
  } catch (err) {
    container.innerHTML = `
      <section class="nl-card space-y-3" role="alert">
        <h1 class="text-xl font-bold">Unable to load records</h1>
        <p class="text-sm" style="color: var(--nl-text-muted);">${escapeHtml(err.message)}</p>
        <button type="button" id="rec-init-retry" class="nl-btn nl-btn-primary">Try again</button>
      </section>
    `;
    container.querySelector('#rec-init-retry').addEventListener('click', () => renderRecordsView(container, ctx));
    return;
  }

  // Archived accounts remain available in history filters but cannot receive new records.
  const activeAccounts = accounts.filter((a) => !a.archived);

  container.innerHTML = `
    <div class="space-y-6">
      <div class="flex flex-wrap items-start justify-between gap-4">
        <div class="space-y-1">
          <h1 class="text-2xl font-bold tracking-tight">Records</h1>
          <p class="text-sm" style="color: var(--nl-text-muted);">
            Record income, expenses, and transfers. Future-dated entries are flagged as Upcoming and excluded from settled balances until their date arrives.
          </p>
        </div>
        <div class="flex flex-wrap gap-2">
          <button type="button" id="rec-export-csv-btn" class="nl-btn nl-btn-secondary">Export CSV</button>
          <button type="button" id="rec-add-btn" class="nl-btn nl-btn-primary" ${activeAccounts.length === 0 ? 'disabled' : ''}>
            Add record
          </button>
        </div>
      </div>

      ${
        activeAccounts.length === 0
          ? `<div class="nl-banner nl-banner-warning text-sm" role="status">Create at least one active account before adding transactions.</div>`
          : ''
      }

      <div id="rec-budget-alert-slot" hidden></div>

      <section class="nl-card space-y-4" aria-labelledby="rec-filter-heading">
        <h2 id="rec-filter-heading" class="text-base font-bold">Filter and search</h2>
        <search>
          <form id="rec-filter-form" class="space-y-4" novalidate>
            <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              <div class="nl-field">
                <label for="flt-start" class="nl-label">From date</label>
                <input id="flt-start" name="startDate" type="date" class="nl-input tabular-nums">
              </div>
              <div class="nl-field">
                <label for="flt-end" class="nl-label">To date</label>
                <input id="flt-end" name="endDate" type="date" class="nl-input tabular-nums">
              </div>
              <div class="nl-field">
                <label for="flt-type" class="nl-label">Record type</label>
                <select id="flt-type" name="type" class="nl-select">
                  <option value="">All types</option>
                  <option value="EXPENSE">Expense</option>
                  <option value="INCOME">Income</option>
                  <option value="TRANSFER">Transfer</option>
                </select>
              </div>
              <div class="nl-field">
                <label for="flt-account" class="nl-label">Account</label>
                <select id="flt-account" name="accountId" class="nl-select">
                  <option value="">All accounts</option>
                  ${accounts
                    .map(
                      (a) =>
                        `<option value="${escapeHtml(a.accountId)}">${escapeHtml(a.name)}${a.archived ? ' (Archived)' : ''}</option>`
                    )
                    .join('')}
                </select>
              </div>
              <div class="nl-field">
                <label for="flt-category" class="nl-label">Category</label>
                <select id="flt-category" name="categoryId" class="nl-select">
                  <option value="">All categories</option>
                  ${categories
                    .map(
                      (c) =>
                        `<option value="${escapeHtml(c.categoryId)}">${escapeHtml(c.name)} (${escapeHtml(c.type)})</option>`
                    )
                    .join('')}
                </select>
              </div>
              <div class="nl-field">
                <label for="flt-search" class="nl-label">Note search</label>
                <input id="flt-search" name="search" type="search" enterkeyhint="search" class="nl-input" placeholder="Search note text">
              </div>
              <div class="nl-field">
                <label for="flt-sort-by" class="nl-label">Sort by</label>
                <select id="flt-sort-by" name="sortBy" class="nl-select">
                  <option value="date">Date</option>
                  <option value="amount">Amount</option>
                </select>
              </div>
              <div class="nl-field">
                <label for="flt-sort-dir" class="nl-label">Direction</label>
                <select id="flt-sort-dir" name="sortDir" class="nl-select">
                  <option value="desc">Descending</option>
                  <option value="asc">Ascending</option>
                </select>
              </div>
            </div>
            <div class="flex flex-wrap items-center justify-end gap-2">
              <button type="button" id="flt-reset-btn" class="nl-btn nl-btn-secondary nl-btn-sm">Reset filters</button>
              <button type="submit" class="nl-btn nl-btn-primary nl-btn-sm">Apply filters</button>
            </div>
          </form>
        </search>
      </section>

      <section id="rec-list-region" aria-live="polite"></section>
    </div>
  `;

  const filterForm = container.querySelector('#rec-filter-form');
  const listRegion = container.querySelector('#rec-list-region');
  const alertSlot = container.querySelector('#rec-budget-alert-slot');
  const exportBtn = container.querySelector('#rec-export-csv-btn');

  function showBudgetAlertBanner(alert) {
    latestAlert = alert;
    if (!alert) {
      alertSlot.hidden = true;
      alertSlot.innerHTML = '';
      return;
    }
    const currency = getUserCurrency();
    const isOverspent = alert.status === 'OVERSPENT';
    alertSlot.className = `nl-banner ${isOverspent ? 'nl-banner-danger' : 'nl-banner-warning'} text-sm`;
    alertSlot.setAttribute('role', 'status');
    alertSlot.innerHTML = `
      <div>
        <strong>Budget ${escapeHtml(alert.status)}:</strong>
        ${escapeHtml(alert.categoryName)} is at ${escapeHtml(String(alert.percentUsed))}%
        (${escapeHtml(formatCurrency(alert.spent, currency))} of ${escapeHtml(formatCurrency(alert.monthlyAmount, currency))}).
      </div>
      <button type="button" id="rec-dismiss-alert-btn" class="nl-btn nl-btn-secondary nl-btn-sm">Dismiss</button>
    `;
    alertSlot.hidden = false;
    alertSlot.querySelector('#rec-dismiss-alert-btn').addEventListener('click', () => showBudgetAlertBanner(null));
  }

  function buildFilterQueryString({ includePagination }) {
    const params = new URLSearchParams();
    if (filterState.startDate) params.set('startDate', filterState.startDate);
    if (filterState.endDate) params.set('endDate', filterState.endDate);
    if (filterState.accountId) params.set('accountId', filterState.accountId);
    if (filterState.categoryId) params.set('categoryId', filterState.categoryId);
    if (filterState.type) params.set('type', filterState.type);
    if (filterState.search) params.set('search', filterState.search);
    params.set('sortBy', filterState.sortBy);
    params.set('sortDir', filterState.sortDir);
    if (includePagination) {
      params.set('page', String(filterState.page));
      params.set('pageSize', String(filterState.pageSize));
    }
    return params.toString();
  }

  async function loadRecordsList() {
    listRegion.innerHTML = `
      <div class="nl-loading-shell" role="status">
        <span class="nl-spinner" aria-hidden="true"></span>
        <span>Loading records...</span>
      </div>
    `;

    let data;
    try {
      data = await apiRequest(`/records?${buildFilterQueryString({ includePagination: true })}`);
    } catch (err) {
      currentItems = [];
      listRegion.innerHTML = `
        <div class="nl-card space-y-3" role="alert">
          <h2 class="text-lg font-bold">Unable to load records</h2>
          <p class="text-sm" style="color: var(--nl-text-muted);">${escapeHtml(err.message)}</p>
          <button type="button" id="rec-list-retry" class="nl-btn nl-btn-primary">Try again</button>
        </div>
      `;
      listRegion.querySelector('#rec-list-retry').addEventListener('click', loadRecordsList);
      return;
    }

    const items = data.items || [];
    currentItems = items;
    const totalCount = Number(data.totalCount || 0);
    const page = Number(data.page || 1);
    const totalPages = Math.max(1, Number(data.totalPages || 1));
    currentTotalPages = totalPages;
    const currency = getUserCurrency();

    if (items.length === 0) {
      const hasActiveFilters = Boolean(
        filterState.startDate ||
          filterState.endDate ||
          filterState.accountId ||
          filterState.categoryId ||
          filterState.type ||
          filterState.search
      );
      listRegion.innerHTML = `
        <div class="nl-empty-state">
          <p class="font-semibold">${hasActiveFilters ? 'No records match your filters' : 'No records yet'}</p>
          <p class="text-sm" style="color: var(--nl-text-muted);">
            ${
              hasActiveFilters
                ? 'Clear or adjust your date, account, category, type, or search filters.'
                : 'Add your first income, expense, or transfer record to track balances.'
            }
          </p>
          ${
            hasActiveFilters
              ? `<button type="button" id="rec-empty-reset" class="nl-btn nl-btn-secondary">Reset filters</button>`
              : `<button type="button" id="rec-empty-add" class="nl-btn nl-btn-primary" ${activeAccounts.length === 0 ? 'disabled' : ''}>Add first record</button>`
          }
        </div>
      `;
      listRegion.querySelector('#rec-empty-reset')?.addEventListener('click', () => {
        resetFilters();
      });
      listRegion.querySelector('#rec-empty-add')?.addEventListener('click', () => {
        openRecordModal(null);
      });
      return;
    }

    listRegion.innerHTML = `
      <div class="space-y-4">
        <div class="flex flex-wrap items-center justify-between gap-2 text-sm" style="color: var(--nl-text-muted);">
          <span class="tabular-nums">Showing ${items.length} of ${totalCount} matching ${totalCount === 1 ? 'record' : 'records'}</span>
          <span class="tabular-nums">Page ${page} of ${totalPages}</span>
        </div>

        <div class="nl-table-wrap" tabindex="0" role="region" aria-label="Filtered records table">
          <table class="nl-table nl-table-responsive">
            <thead>
              <tr>
                <th>Date</th>
                <th>Type</th>
                <th>Account</th>
                <th>Category</th>
                <th>Note</th>
                <th class="text-right">Amount</th>
                <th class="text-right">Actions</th>
              </tr>
            </thead>
            <tbody>
              ${items
                .map((r) => {
                  const accountText =
                    r.type === 'TRANSFER'
                      ? `${r.accountName || 'Account'} -> ${r.destinationAccountName || 'Account'}`
                      : r.accountName || 'Account';
                  const categoryText = r.type === 'TRANSFER' ? 'Transfer' : r.categoryName || 'Uncategorized';
                  const amountCls =
                    r.type === 'INCOME' ? 'nl-positive' : r.type === 'EXPENSE' ? 'nl-negative' : '';
                  const signPrefix = r.type === 'EXPENSE' ? '-' : r.type === 'INCOME' ? '+' : '';
                  const upcomingTag = r.isUpcoming
                    ? `<span class="nl-badge nl-badge-warning ml-1">Upcoming</span>`
                    : '';

                  return `
                    <tr>
                      <td data-label="Date" class="tabular-nums whitespace-nowrap">
                        ${escapeHtml(formatDisplayDate(r.date))}${upcomingTag}
                      </td>
                      <td data-label="Type"><span class="nl-badge nl-badge-neutral">${escapeHtml(r.type)}</span></td>
                      <td data-label="Account">${escapeHtml(accountText)}</td>
                      <td data-label="Category">${escapeHtml(categoryText)}</td>
                      <td data-label="Note" class="max-w-xs truncate">${escapeHtml(r.note || '-')}</td>
                      <td data-label="Amount" class="text-right font-bold tabular-nums ${amountCls}">
                        ${signPrefix}${escapeHtml(formatCurrency(r.amount, currency))}
                      </td>
                      <td data-label="Actions" class="text-right">
                        <div class="inline-flex flex-wrap justify-end gap-2">
                          <button type="button" class="nl-btn nl-btn-secondary nl-btn-sm" data-action="edit" data-id="${escapeHtml(r.recordId)}">Edit</button>
                          <button type="button" class="nl-btn nl-btn-danger nl-btn-sm" data-action="delete" data-id="${escapeHtml(r.recordId)}">Delete</button>
                        </div>
                      </td>
                    </tr>
                  `;
                })
                .join('')}
            </tbody>
          </table>
        </div>

        <div class="flex flex-wrap items-center justify-between gap-3">
          <button type="button" id="rec-prev-page" class="nl-btn nl-btn-secondary nl-btn-sm" ${page <= 1 ? 'disabled' : ''}>
            Previous page
          </button>
          <span class="text-sm font-medium tabular-nums">Page ${page} of ${totalPages}</span>
          <button type="button" id="rec-next-page" class="nl-btn nl-btn-secondary nl-btn-sm" ${page >= totalPages ? 'disabled' : ''}>
            Next page
          </button>
        </div>
      </div>
    `;

    listRegion.querySelector('#rec-prev-page')?.addEventListener('click', () => {
      if (filterState.page > 1) {
        filterState.page -= 1;
        loadRecordsList();
      }
    });
    listRegion.querySelector('#rec-next-page')?.addEventListener('click', () => {
      if (filterState.page < currentTotalPages) {
        filterState.page += 1;
        loadRecordsList();
      }
    });
  }

  const listAc = new AbortController();
  ctx.registerCleanup?.(() => listAc.abort());

  // Attach delegated row-action listener once so filter/page reloads never stack listeners.
  listRegion.addEventListener(
    'click',
    (event) => {
      const btn = event.target.closest('button[data-action]');
      if (!btn) return;
      const action = btn.dataset.action;
      const record = currentItems.find((item) => item.recordId === btn.dataset.id);
      if (!record) return;

      if (action === 'edit') {
        openRecordModal(record);
      } else if (action === 'delete') {
        const currency = getUserCurrency();
        ctx.openConfirmModal({
          title: 'Delete this record?',
          message: `Delete ${record.type.toLowerCase()} of ${formatCurrency(record.amount, currency)} on ${record.date}? Account balances and monthly budgets will recalculate immediately.`,
          confirmLabel: 'Delete record',
          confirmVariant: 'danger',
          onConfirm: async () => {
            await apiRequest(`/records/${encodeURIComponent(record.recordId)}`, {
              method: 'DELETE',
              body: { confirm: true }
            });
            ctx.showToast('Record deleted.', 'success');
            await ctx.refreshShellBadges();
            await loadRecordsList();
          }
        });
      }
    },
    { signal: listAc.signal }
  );

  function resetFilters() {
    filterForm.reset();
    filterState.startDate = '';
    filterState.endDate = '';
    filterState.accountId = '';
    filterState.categoryId = '';
    filterState.type = '';
    filterState.search = '';
    filterState.sortBy = 'date';
    filterState.sortDir = 'desc';
    filterState.page = 1;
    loadRecordsList();
  }

  filterForm.addEventListener('submit', (event) => {
    event.preventDefault();
    filterState.startDate = filterForm.startDate.value;
    filterState.endDate = filterForm.endDate.value;
    filterState.accountId = filterForm.accountId.value;
    filterState.categoryId = filterForm.categoryId.value;
    filterState.type = filterForm.type.value;
    filterState.search = filterForm.search.value.trim();
    filterState.sortBy = filterForm.sortBy.value;
    filterState.sortDir = filterForm.sortDir.value;
    filterState.page = 1;
    loadRecordsList();
  });

  container.querySelector('#flt-reset-btn').addEventListener('click', resetFilters);
  container.querySelector('#rec-add-btn').addEventListener('click', () => openRecordModal(null));

  exportBtn.addEventListener('click', async () => {
    exportBtn.disabled = true;
    exportBtn.textContent = 'Exporting...';
    try {
      const qs = buildFilterQueryString({ includePagination: false });
      const file = await downloadExportFile(`/export/csv?${qs}`, 'netleft-records.csv');
      ctx.showToast(`Downloaded ${file}.`, 'success');
    } catch (err) {
      ctx.showToast(err.message, 'error');
    } finally {
      exportBtn.disabled = false;
      exportBtn.textContent = 'Export CSV';
    }
  });

  function openRecordModal(existingRecord) {
    const isEdit = Boolean(existingRecord);
    const currency = getUserCurrency();
    const today = getTodayYmd();
    let activeType = existingRecord?.type || 'EXPENSE';

    const selectableAccounts = accounts.filter(
      (a) => !a.archived || a.accountId === existingRecord?.accountId || a.accountId === existingRecord?.destinationAccountId
    );

    const bodyHtml = `
      <form id="record-modal-form" class="space-y-4" novalidate>
        <div id="rec-modal-alert" class="nl-banner nl-banner-danger text-sm" role="alert" hidden></div>

        <div class="space-y-1.5">
          <span class="nl-label block">Record type</span>
          <div class="nl-tabs w-full" role="tablist" aria-label="Record type">
            <button type="button" role="tab" class="nl-tab flex-1" data-rec-type="EXPENSE" aria-selected="${activeType === 'EXPENSE'}">Expense</button>
            <button type="button" role="tab" class="nl-tab flex-1" data-rec-type="INCOME" aria-selected="${activeType === 'INCOME'}">Income</button>
            <button type="button" role="tab" class="nl-tab flex-1" data-rec-type="TRANSFER" aria-selected="${activeType === 'TRANSFER'}">Transfer</button>
          </div>
        </div>

        <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div class="nl-field">
            <label for="rec-date" class="nl-label">Date</label>
            <input id="rec-date" name="date" type="date" class="nl-input tabular-nums" value="${escapeHtml(existingRecord?.date || today)}" data-error="rec-date-error" required>
            <span id="rec-upcoming-hint" class="nl-help-text" hidden>Future date: marked as Upcoming and excluded from settled balances until ${escapeHtml(today)}.</span>
            <span id="rec-date-error" class="nl-field-error" data-error-for="date" hidden></span>
          </div>

          <div class="nl-field">
            <label for="rec-amount" class="nl-label">Amount (${escapeHtml(currency)})</label>
            <input id="rec-amount" name="amount" type="text" inputmode="decimal" class="nl-input tabular-nums" value="${existingRecord ? escapeHtml(minorStringToMajorInput(existingRecord.amount)) : ''}" placeholder="25.50" enterkeyhint="next" data-error="rec-amount-error" required autofocus>
            <span id="rec-amount-error" class="nl-field-error" data-error-for="amount" hidden></span>
          </div>
        </div>

        <div class="nl-field">
          <label for="rec-account" id="rec-account-label" class="nl-label">Account</label>
          <select id="rec-account" name="accountId" class="nl-select" data-error="rec-account-error" required>
            ${selectableAccounts
              .map(
                (a) =>
                  `<option value="${escapeHtml(a.accountId)}" ${existingRecord?.accountId === a.accountId ? 'selected' : ''}>${escapeHtml(a.name)}${a.archived ? ' (Archived)' : ''}</option>`
              )
              .join('')}
          </select>
          <span id="rec-account-error" class="nl-field-error" data-error-for="accountId" hidden></span>
        </div>

        <div id="rec-dest-field" class="nl-field" hidden>
          <label for="rec-dest-account" class="nl-label">Destination account</label>
          <select id="rec-dest-account" name="destinationAccountId" class="nl-select" data-error="rec-dest-account-error">
            <option value="">Select destination account</option>
            ${selectableAccounts
              .map(
                (a) =>
                  `<option value="${escapeHtml(a.accountId)}" ${existingRecord?.destinationAccountId === a.accountId ? 'selected' : ''}>${escapeHtml(a.name)}${a.archived ? ' (Archived)' : ''}</option>`
              )
              .join('')}
          </select>
          <span id="rec-dest-account-error" class="nl-field-error" data-error-for="destinationAccountId" hidden></span>
        </div>

        <div id="rec-category-field" class="nl-field">
          <label for="rec-category" class="nl-label">Category</label>
          <select id="rec-category" name="categoryId" class="nl-select" data-error="rec-category-error"></select>
          <span id="rec-category-error" class="nl-field-error" data-error-for="categoryId" hidden></span>
        </div>

        <div class="nl-field">
          <label for="rec-note" class="nl-label">Note (optional)</label>
          <input id="rec-note" name="note" type="text" maxlength="255" class="nl-input" value="${escapeHtml(existingRecord?.note || '')}" placeholder="Up to 255 characters" enterkeyhint="done" data-error="rec-note-error">
          <span id="rec-note-error" class="nl-field-error" data-error-for="note" hidden></span>
        </div>

        <div class="flex flex-wrap justify-end gap-2 pt-2">
          <button type="button" id="rec-modal-cancel" class="nl-btn nl-btn-secondary">Cancel</button>
          <button type="submit" id="rec-modal-submit" class="nl-btn nl-btn-primary">${isEdit ? 'Save changes' : 'Save record'}</button>
        </div>
      </form>
    `;

    const modalBody = ctx.openFormModal(isEdit ? 'Edit record' : 'Add record', bodyHtml);
    const form = modalBody.querySelector('#record-modal-form');
    const alertBox = modalBody.querySelector('#rec-modal-alert');
    const submitBtn = modalBody.querySelector('#rec-modal-submit');
    const dateInput = modalBody.querySelector('#rec-date');
    const upcomingHint = modalBody.querySelector('#rec-upcoming-hint');
    const accountLabel = modalBody.querySelector('#rec-account-label');
    const destField = modalBody.querySelector('#rec-dest-field');
    const destSelect = modalBody.querySelector('#rec-dest-account');
    const catField = modalBody.querySelector('#rec-category-field');
    const catSelect = modalBody.querySelector('#rec-category');
    const typeTabs = Array.from(modalBody.querySelectorAll('[data-rec-type]'));

    function syncUpcomingHint() {
      upcomingHint.hidden = !(dateInput.value && dateInput.value > today);
    }

    function syncTypeFields() {
      for (const tab of typeTabs) {
        tab.setAttribute('aria-selected', String(tab.dataset.recType === activeType));
      }
      if (activeType === 'TRANSFER') {
        accountLabel.textContent = 'Source account';
        destField.hidden = false;
        destSelect.required = true;
        catField.hidden = true;
        catSelect.required = false;
      } else {
        accountLabel.textContent = 'Account';
        destField.hidden = true;
        destSelect.required = false;
        catField.hidden = false;
        catSelect.required = true;

        const filteredCats = categories.filter((c) => c.type === activeType);
        const currentSelected = catSelect.value || existingRecord?.categoryId || '';
        catSelect.innerHTML = filteredCats
          .map(
            (c) =>
              `<option value="${escapeHtml(c.categoryId)}" ${c.categoryId === currentSelected ? 'selected' : ''}>${escapeHtml(c.name)}</option>`
          )
          .join('');
      }
    }

    dateInput.addEventListener('change', syncUpcomingHint);
    for (const tab of typeTabs) {
      tab.addEventListener('click', () => {
        activeType = tab.dataset.recType;
        syncTypeFields();
      });
    }

    syncUpcomingHint();
    syncTypeFields();
    modalBody.querySelector('#rec-modal-cancel').addEventListener('click', () => ctx.closeModal());

    form.addEventListener('submit', async (event) => {
      event.preventDefault();
      alertBox.hidden = true;

      let amountMinor;
      try {
        amountMinor = parseMajorToMinorString(form.amount.value, {
          allowNegative: false,
          allowZero: false,
          label: 'Amount'
        });
      } catch (err) {
        alertBox.textContent = err.message;
        alertBox.hidden = false;
        form.amount.focus();
        return;
      }

      const date = form.date.value;
      const accountId = form.accountId.value;
      const destinationAccountId = activeType === 'TRANSFER' ? form.destinationAccountId.value : null;
      const categoryId = activeType === 'TRANSFER' ? null : form.categoryId.value;
      const note = form.note.value.trim();

      if (activeType === 'TRANSFER') {
        if (!destinationAccountId) {
          alertBox.textContent = 'Select a destination account for this transfer.';
          alertBox.hidden = false;
          destSelect.focus();
          return;
        }
        if (destinationAccountId === accountId) {
          alertBox.textContent = 'Source and destination accounts must be different.';
          alertBox.hidden = false;
          destSelect.focus();
          return;
        }
      }

      submitBtn.disabled = true;
      submitBtn.textContent = 'Saving...';
      try {
        const body = {
          type: activeType,
          date,
          amount: amountMinor,
          accountId,
          destinationAccountId,
          categoryId,
          note
        };
        const res = isEdit
          ? await apiRequest(`/records/${encodeURIComponent(existingRecord.recordId)}`, {
              method: 'PUT',
              body
            })
          : await apiRequest('/records', {
              method: 'POST',
              body
            });

        ctx.closeModal();
        ctx.showToast(isEdit ? 'Record updated.' : 'Record saved.', 'success');

        if (res?.budgetAlert) {
          showBudgetAlertBanner(res.budgetAlert);
          ctx.showToast(
            `Budget ${res.budgetAlert.status}: ${res.budgetAlert.categoryName} is at ${res.budgetAlert.percentUsed}%.`,
            res.budgetAlert.status === 'OVERSPENT' ? 'error' : 'warning'
          );
        } else if (latestAlert) {
          showBudgetAlertBanner(null);
        }

        await ctx.refreshShellBadges();
        await loadRecordsList();
      } catch (err) {
        const msg = applyFormErrors(form, err);
        alertBox.textContent = msg;
        alertBox.hidden = false;
      } finally {
        submitBtn.disabled = false;
        submitBtn.textContent = isEdit ? 'Save changes' : 'Save record';
      }
    });
  }

  await loadRecordsList();
  if (ctx.openNew && activeAccounts.length > 0) {
    openRecordModal(null);
  }
}
