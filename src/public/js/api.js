/** Central browser API client for authenticated requests, CSRF headers, error handling, validation feedback and file downloads. */

import { state, clearAuthSession } from './state.js';

let unauthorizedHandler = null;

export class ApiError extends Error {
  /**
   * @param {string} message
   * @param {{ status?: number, code?: string, details?: Array<{ field?: string, message: string }> }} [meta]
   */
  constructor(message, meta = {}) {
    super(message);
    this.name = 'ApiError';
    this.status = meta.status ?? 0;
    this.code = meta.code ?? 'API_ERROR';
    this.details = Array.isArray(meta.details) ? meta.details : [];
  }
}

/**
 * Register a callback invoked when an authenticated API call returns 401.
 * @param {(message: string) => void} handler
 */
export function setUnauthorizedHandler(handler) {
  unauthorizedHandler = handler;
}

/**
 * Execute an API request against /api/v1 with automatic CSRF header injection and uniform error parsing.
 * @param {string} path
 * @param {{ method?: string, body?: unknown, skipAuthRedirect?: boolean }} [options]
 * @returns {Promise<any>}
 */
export async function apiRequest(path, options = {}) {
  const method = (options.method || 'GET').toUpperCase();
  const headers = {
    Accept: 'application/json'
  };

  if (options.body !== undefined) {
    headers['Content-Type'] = 'application/json';
  }

  // Attach anti-CSRF token on authenticated state-changing requests.
  if (['POST', 'PUT', 'PATCH', 'DELETE'].includes(method) && state.csrfToken) {
    headers['X-CSRF-Token'] = state.csrfToken;
  }

  let response;
  try {
    response = await fetch(`/api/v1${path}`, {
      method,
      credentials: 'same-origin',
      headers,
      body: options.body !== undefined ? JSON.stringify(options.body) : undefined
    });
  } catch {
    throw new ApiError('Unable to reach the server. Check your connection and try again.', {
      status: 0,
      code: 'NETWORK_ERROR'
    });
  }

  let payload = null;
  const contentType = response.headers.get('content-type') || '';
  if (contentType.includes('application/json')) {
    try {
      payload = await response.json();
    } catch {
      payload = null;
    }
  }

  if (!response.ok) {
    const errObj = payload?.error || {};
    const message = errObj.message || `Request failed with status ${response.status}.`;
    const code = errObj.code || 'HTTP_ERROR';
    const details = Array.isArray(errObj.details) ? errObj.details : [];

    if (response.status === 401 && !options.skipAuthRedirect) {
      clearAuthSession();
      if (typeof unauthorizedHandler === 'function') {
        unauthorizedHandler('Your session expired. Sign in again to continue.');
      }
    }

    throw new ApiError(message, { status: response.status, code, details });
  }

  return payload;
}

/**
 * Download a binary/text export file from an authenticated GET endpoint.
 * @param {string} path
 * @param {string} fallbackFilename
 * @returns {Promise<string>}
 */
export async function downloadExportFile(path, fallbackFilename) {
  let response;
  try {
    response = await fetch(`/api/v1${path}`, {
      method: 'GET',
      credentials: 'same-origin'
    });
  } catch {
    throw new ApiError('Unable to reach the server for export. Check your connection and try again.', {
      status: 0,
      code: 'NETWORK_ERROR'
    });
  }

  if (!response.ok) {
    let payload = null;
    try {
      payload = await response.json();
    } catch {
      payload = null;
    }
    if (response.status === 401) {
      clearAuthSession();
      if (typeof unauthorizedHandler === 'function') {
        unauthorizedHandler('Your session expired. Sign in again to export data.');
      }
    }
    const errObj = payload?.error || {};
    throw new ApiError(errObj.message || `Export failed with status ${response.status}.`, {
      status: response.status,
      code: errObj.code || 'EXPORT_ERROR',
      details: errObj.details
    });
  }

  const blob = await response.blob();
  const disposition = response.headers.get('content-disposition') || '';
  const match = /filename="([^"]+)"/i.exec(disposition);
  const filename = match?.[1] || fallbackFilename;

  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  // Give the browser time to begin the download before releasing the object URL.
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  return filename;
}

const clientFlaggedFields = new WeakSet();
const installedValidationRoots = new WeakSet();

/**
 * Add or remove the field's error message id from aria-describedby while preserving hint ids.
 * @param {HTMLElement} el
 * @param {boolean} shown
 */
function linkError(el, shown) {
  const errorId = el?.dataset?.error;
  if (!errorId) return;
  const ids = (el.getAttribute('aria-describedby') || '')
    .split(/\s+/)
    .filter((id) => id && id !== errorId);
  if (shown) {
    ids.push(errorId);
  }
  if (ids.length > 0) {
    el.setAttribute('aria-describedby', ids.join(' '));
  } else {
    el.removeAttribute('aria-describedby');
  }
}

/**
 * Sync aria-invalid and aria-describedby with :user-invalid without overwriting server errors.
 * @param {EventTarget|null} el
 */
export function syncFieldAria(el) {
  if (!el || typeof el.matches !== 'function' || !el.matches('input, select, textarea')) return;
  let invalid = false;
  try {
    invalid = el.matches(':user-invalid');
  } catch {
    return;
  }

  if (invalid) {
    el.setAttribute('aria-invalid', 'true');
    linkError(el, true);
    clientFlaggedFields.add(el);
  } else if (clientFlaggedFields.has(el) || el.getAttribute('aria-invalid') !== 'true') {
    el.setAttribute('aria-invalid', 'false');
    linkError(el, false);
    clientFlaggedFields.delete(el);
  }
}

/**
 * Initialize aria-invalid="false" on form controls inside a freshly mounted view or modal.
 * @param {ParentNode} [root=document]
 */
export function initFormValidationAria(root = document) {
  if (!root || typeof root.querySelectorAll !== 'function') return;
  for (const el of root.querySelectorAll('input, select, textarea')) {
    syncFieldAria(el);
  }
}

/**
 * Install delegated blur/input/change/invalid/reset listeners to keep ARIA validation state synced.
 * @param {Document|HTMLElement} [root=document]
 */
export function installValidationAriaSync(root = document) {
  if (!root || installedValidationRoots.has(root)) return;
  installedValidationRoots.add(root);

  initFormValidationAria(root);

  root.addEventListener('blur', (event) => syncFieldAria(event.target), true);
  root.addEventListener('input', (event) => {
    const target = event.target;
    if (
      target &&
      typeof target.hasAttribute === 'function' &&
      (target.hasAttribute('aria-invalid') || clientFlaggedFields.has(target))
    ) {
      syncFieldAria(target);
    }
  });
  root.addEventListener('change', (event) => syncFieldAria(event.target), true);
  root.addEventListener('invalid', (event) => syncFieldAria(event.target), true);
  root.addEventListener(
    'reset',
    (event) => {
      const form = event.target;
      setTimeout(() => {
        for (const el of form?.elements || []) {
          syncFieldAria(el);
        }
      });
    },
    true
  );
}

/**
 * Map API validation error details onto form field error slots.
 * @param {HTMLElement} formEl
 * @param {ApiError|Error} err
 * @returns {string}
 */
export function applyFormErrors(formEl, err) {
  for (const el of formEl.querySelectorAll('[data-error-for]')) {
    el.textContent = '';
    el.hidden = true;
  }
  for (const input of formEl.querySelectorAll('[aria-invalid="true"]')) {
    let isClientInvalid = false;
    try {
      isClientInvalid = input.matches(':user-invalid');
    } catch {
      isClientInvalid = false;
    }
    if (!isClientInvalid) {
      input.setAttribute('aria-invalid', 'false');
      linkError(input, false);
      clientFlaggedFields.delete(input);
    }
  }

  if (err instanceof ApiError && err.details.length > 0) {
    let firstInvalid = null;
    for (const item of err.details) {
      if (!item.field) continue;
      const slot = formEl.querySelector(`[data-error-for="${CSS.escape(item.field)}"]`);
      const fieldEl = formEl.querySelector(`[name="${CSS.escape(item.field)}"]`);
      if (slot) {
        slot.textContent = item.message;
        slot.hidden = false;
      }
      if (fieldEl) {
        fieldEl.setAttribute('aria-invalid', 'true');
        clientFlaggedFields.delete(fieldEl);
        if (slot?.id) {
          fieldEl.dataset.error = slot.id;
        }
        linkError(fieldEl, true);
        if (!firstInvalid) firstInvalid = fieldEl;
      }
    }
    if (firstInvalid) {
      firstInvalid.focus();
    }
  }

  return err?.message || 'An unexpected error occurred.';
}
