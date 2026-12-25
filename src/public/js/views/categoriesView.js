/** Renders income and expense category management, including reassignment and deletion dialogs. */

import { apiRequest, applyFormErrors } from '../api.js';
import { escapeHtml, state } from '../state.js';

/**
 * Render the Category Management view.
 * @param {HTMLElement} container
 * @param {{ showToast: Function, openFormModal: Function, closeModal: Function }} ctx
 */
export async function renderCategoriesView(container, ctx) {
  const ac = new AbortController();
  ctx.registerCleanup?.(() => ac.abort());

  let categories = [];
  let budgetedCategoryIds = new Set();

  async function loadAndRender() {
    container.innerHTML = `
      <div class="nl-loading-shell" role="status">
        <span class="nl-spinner" aria-hidden="true"></span>
        <span>Loading categories...</span>
      </div>
    `;

    let catData;
    let budgetData;
    try {
      [catData, budgetData] = await Promise.all([
        apiRequest('/categories'),
        apiRequest('/budgets')
      ]);
    } catch (err) {
      categories = [];
      budgetedCategoryIds = new Set();
      container.innerHTML = `
        <section class="nl-card space-y-3" role="alert">
          <h1 class="text-xl font-bold">Unable to load categories</h1>
          <p class="text-sm" style="color: var(--nl-text-muted);">${escapeHtml(err.message)}</p>
          <button type="button" id="cat-retry-btn" class="nl-btn nl-btn-primary">Try again</button>
        </section>
      `;
      return;
    }

    categories = catData.categories || [];
    state.categories = categories;
    budgetedCategoryIds = new Set((budgetData?.budgets || []).map((b) => b.categoryId));

    const expenseCategories = categories.filter((c) => c.type === 'EXPENSE');
    const incomeCategories = categories.filter((c) => c.type === 'INCOME');

    container.innerHTML = `
      <div class="space-y-6">
        <div class="flex flex-wrap items-start justify-between gap-4">
          <div class="space-y-1">
            <h1 class="text-2xl font-bold tracking-tight">Categories</h1>
            <p class="text-sm" style="color: var(--nl-text-muted);">
              Organize expense and income records. Predefined "Other" categories are protected and cannot be renamed or deleted.
            </p>
          </div>
          <button type="button" id="cat-new-btn" class="nl-btn nl-btn-primary">New category</button>
        </div>

        <div class="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <section class="nl-card space-y-3" aria-labelledby="cat-expense-heading">
            <h2 id="cat-expense-heading" class="text-lg font-bold">Expense categories (${expenseCategories.length})</h2>
            ${renderCategoryList(expenseCategories, budgetedCategoryIds)}
          </section>

          <section class="nl-card space-y-3" aria-labelledby="cat-income-heading">
            <h2 id="cat-income-heading" class="text-lg font-bold">Income categories (${incomeCategories.length})</h2>
            ${renderCategoryList(incomeCategories, budgetedCategoryIds)}
          </section>
        </div>
      </div>
    `;
  }

  container.addEventListener(
    'click',
    async (event) => {
      if (event.target.closest('#cat-retry-btn')) {
        await loadAndRender();
        return;
      }

      if (event.target.closest('#cat-new-btn')) {
        openCategoryFormModal(null, ctx, loadAndRender);
        return;
      }

      const btn = event.target.closest('button[data-action]');
      if (!btn) return;
      const action = btn.dataset.action;
      const categoryId = btn.dataset.id;
      const category = categories.find((c) => c.categoryId === categoryId);
      if (!category) return;

      if (action === 'rename') {
        openCategoryFormModal(category, ctx, loadAndRender);
        return;
      }

      if (action === 'delete') {
        await openDeleteCategoryModal(category, categories, budgetedCategoryIds, ctx, loadAndRender);
      }
    },
    { signal: ac.signal }
  );

  await loadAndRender();
}

function renderCategoryList(list, budgetedCategoryIds) {
  if (list.length === 0) {
    return `
      <div class="nl-empty-state">
        <p class="font-semibold">No categories in this group</p>
        <p class="text-sm" style="color: var(--nl-text-muted);">Create a custom category using the New category button.</p>
      </div>
    `;
  }

  return `
    <ul class="divide-y" style="border-color: var(--nl-border);">
      ${list
        .map((cat) => {
          const isProtectedOther = Boolean(cat.predefined && cat.name === 'Other');
          const hasBudget = budgetedCategoryIds.has(cat.categoryId);
          const badges = [];
          if (cat.predefined) {
            badges.push(`<span class="nl-badge nl-badge-neutral">Default</span>`);
          }
          if (isProtectedOther) {
            badges.push(`<span class="nl-badge nl-badge-warning">Protected</span>`);
          }
          if (hasBudget) {
            badges.push(`<span class="nl-badge nl-badge-ok">Has budget</span>`);
          }

          return `
            <li class="py-3 flex flex-wrap items-center justify-between gap-3">
              <div class="flex items-center gap-2 flex-wrap min-w-0">
                <span class="font-semibold">${escapeHtml(cat.name)}</span>
                ${badges.join('')}
              </div>
              <div class="flex items-center gap-2">
                <button
                  type="button"
                  class="nl-btn nl-btn-secondary nl-btn-sm"
                  data-action="rename"
                  data-id="${escapeHtml(cat.categoryId)}"
                  ${isProtectedOther ? 'disabled aria-label="Other cannot be renamed"' : ''}
                >
                  Rename
                </button>
                <button
                  type="button"
                  class="nl-btn nl-btn-danger nl-btn-sm"
                  data-action="delete"
                  data-id="${escapeHtml(cat.categoryId)}"
                  ${isProtectedOther ? 'disabled aria-label="Other cannot be deleted"' : ''}
                >
                  Delete
                </button>
              </div>
            </li>
          `;
        })
        .join('')}
    </ul>
  `;
}

function openCategoryFormModal(category, ctx, onSaved) {
  const isEdit = Boolean(category);
  const typeSection = isEdit
    ? `<p class="text-sm" style="color: var(--nl-text-muted);">Category type: <strong>${escapeHtml(category.type)}</strong></p>`
    : `
      <div class="nl-field">
        <label for="cat-type" class="nl-label">Category type</label>
        <select id="cat-type" name="type" class="nl-select" data-error="cat-type-error" required>
          <option value="EXPENSE">Expense</option>
          <option value="INCOME">Income</option>
        </select>
        <span id="cat-type-error" class="nl-field-error" data-error-for="type" hidden></span>
      </div>
    `;

  const bodyHtml = `
    <form id="category-modal-form" class="space-y-4" novalidate>
      <div id="cat-modal-alert" class="nl-banner nl-banner-danger text-sm" role="alert" hidden></div>

      <div class="nl-field">
        <label for="cat-name" class="nl-label">Category name</label>
        <span id="cat-name-help" class="nl-help-text">1 to 50 characters, unique per type.</span>
        <input id="cat-name" name="name" type="text" maxlength="50" class="nl-input" value="${escapeHtml(category?.name || '')}" placeholder="For example, Subscriptions" enterkeyhint="done" aria-describedby="cat-name-help" data-error="cat-name-error" required autofocus>
        <span id="cat-name-error" class="nl-field-error" data-error-for="name" hidden></span>
      </div>

      ${typeSection}

      <div class="flex flex-wrap justify-end gap-2 pt-2">
        <button type="button" id="cat-modal-cancel" class="nl-btn nl-btn-secondary">Cancel</button>
        <button type="submit" id="cat-modal-submit" class="nl-btn nl-btn-primary">${isEdit ? 'Save name' : 'Create category'}</button>
      </div>
    </form>
  `;

  const modalBody = ctx.openFormModal(isEdit ? `Rename "${category.name}"` : 'Create category', bodyHtml);
  const form = modalBody.querySelector('#category-modal-form');
  const alertBox = modalBody.querySelector('#cat-modal-alert');
  const submitBtn = modalBody.querySelector('#cat-modal-submit');

  modalBody.querySelector('#cat-modal-cancel').addEventListener('click', () => ctx.closeModal());

  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    alertBox.hidden = true;

    const name = form.name.value.trim();
    if (!name || name.length > 50) {
      alertBox.textContent = 'Category name must be between 1 and 50 characters.';
      alertBox.hidden = false;
      form.name.focus();
      return;
    }

    submitBtn.disabled = true;
    submitBtn.textContent = 'Saving...';
    try {
      if (isEdit) {
        await apiRequest(`/categories/${encodeURIComponent(category.categoryId)}`, {
          method: 'PATCH',
          body: { name }
        });
        ctx.showToast(`Renamed category to "${name}".`, 'success');
      } else {
        await apiRequest('/categories', {
          method: 'POST',
          body: { name, type: form.type.value }
        });
        ctx.showToast(`Created ${form.type.value.toLowerCase()} category "${name}".`, 'success');
      }
      ctx.closeModal();
      await onSaved();
    } catch (err) {
      const msg = applyFormErrors(form, err);
      alertBox.textContent = msg;
      alertBox.hidden = false;
    } finally {
      submitBtn.disabled = false;
      submitBtn.textContent = isEdit ? 'Save name' : 'Create category';
    }
  });
}

async function openDeleteCategoryModal(category, allCategories, budgetedCategoryIds, ctx, onDeleted) {
  let recordCount = 0;
  try {
    const res = await apiRequest(`/records?categoryId=${encodeURIComponent(category.categoryId)}&page=1&pageSize=1`);
    recordCount = Number(res.totalCount || 0);
  } catch {
    recordCount = 0;
  }

  const sameTypeTargets = allCategories.filter(
    (c) => c.type === category.type && c.categoryId !== category.categoryId
  );
  const hasBudget = budgetedCategoryIds.has(category.categoryId);

  const budgetWarning = hasBudget
    ? `<div class="nl-banner nl-banner-warning text-sm" role="status">This category currently has a monthly budget. Delete its budget on the Budgets page before deleting the category.</div>`
    : '';

  const reassignHtml =
    sameTypeTargets.length > 0
      ? `
        <div class="nl-field">
          <label for="cat-reassign-target" class="nl-label">
            ${recordCount > 0 ? `Reassign ${recordCount} existing ${recordCount === 1 ? 'record' : 'records'} to (required)` : 'Reassign any records to (optional)'}
          </label>
          <select id="cat-reassign-target" name="targetCategoryId" class="nl-select" ${recordCount > 0 ? 'required' : ''}>
            ${recordCount === 0 ? '<option value="">None (no records)</option>' : '<option value="">Select target category</option>'}
            ${sameTypeTargets
              .map((t) => `<option value="${escapeHtml(t.categoryId)}">${escapeHtml(t.name)}</option>`)
              .join('')}
          </select>
        </div>
      `
      : '';

  const bodyHtml = `
    <form id="cat-delete-form" class="space-y-4" novalidate>
      <div id="cat-del-alert" class="nl-banner nl-banner-danger text-sm" role="alert" hidden></div>
      ${budgetWarning}
      <p class="text-sm" style="color: var(--nl-text-muted);">
        You are about to delete the ${escapeHtml(category.type.toLowerCase())} category <strong>${escapeHtml(category.name)}</strong>.
        ${recordCount > 0 ? `It currently has ${recordCount} ${recordCount === 1 ? 'record' : 'records'} that must be moved to another ${escapeHtml(category.type.toLowerCase())} category.` : ''}
      </p>
      ${reassignHtml}
      <div class="flex flex-wrap justify-end gap-2 pt-2">
        <button type="button" id="cat-del-cancel" class="nl-btn nl-btn-secondary" autofocus>Cancel</button>
        <button type="submit" id="cat-del-confirm" class="nl-btn nl-btn-danger" ${hasBudget ? 'disabled' : ''}>Delete category</button>
      </div>
    </form>
  `;

  const modalBody = ctx.openFormModal(`Delete "${category.name}"`, bodyHtml);
  const form = modalBody.querySelector('#cat-delete-form');
  const alertBox = modalBody.querySelector('#cat-del-alert');
  const confirmBtn = modalBody.querySelector('#cat-del-confirm');

  modalBody.querySelector('#cat-del-cancel').addEventListener('click', () => ctx.closeModal());

  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    alertBox.hidden = true;

    const targetSelect = form.querySelector('#cat-reassign-target');
    const targetCategoryId = targetSelect ? targetSelect.value : '';
    if (recordCount > 0 && !targetCategoryId) {
      alertBox.textContent = 'Select a replacement category for the existing records.';
      alertBox.hidden = false;
      targetSelect?.focus();
      return;
    }

    confirmBtn.disabled = true;
    confirmBtn.textContent = 'Deleting...';
    try {
      const payload = { confirm: true };
      if (targetCategoryId) {
        payload.targetCategoryId = targetCategoryId;
      }
      const res = await apiRequest(`/categories/${encodeURIComponent(category.categoryId)}`, {
        method: 'DELETE',
        body: payload
      });
      const movedText =
        res.reassignedCount > 0
          ? ` Reassigned ${res.reassignedCount} ${res.reassignedCount === 1 ? 'record' : 'records'}.`
          : '';
      ctx.showToast(`Deleted "${category.name}".${movedText}`, 'success');
      ctx.closeModal();
      await onDeleted();
    } catch (err) {
      alertBox.textContent = err.message;
      alertBox.hidden = false;
      confirmBtn.disabled = false;
      confirmBtn.textContent = 'Delete category';
    }
  });
}
