/** Stores shared client session, UI preferences and application state and provides safe HTML escaping helpers. */

const THEME_STORAGE_KEY = 'netleft_theme';
const SIDEBAR_STORAGE_KEY = 'netleft_sidebar_collapsed';

const themeListeners = new Set();
const stateListeners = new Set();

export const state = {
  user: null,
  csrfToken: null,
  appDate: null,
  accounts: [],
  categories: [],
  budgetAlertCount: 0,
  themePreference: 'system',
  resolvedTheme: 'light',
  sidebarCollapsed: false
};

/**
 * Escape untrusted strings before inserting into HTML templates.
 * @param {unknown} value
 * @returns {string}
 */
export function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/**
 * Return the active user's currency code.
 * @returns {string}
 */
export function getUserCurrency() {
  return state.user?.currency || 'USD';
}

/**
 * Return current app date (YYYY-MM-DD) from server or local clock fallback.
 * @returns {string}
 */
export function getTodayYmd() {
  if (state.appDate && /^\d{4}-\d{2}-\d{2}$/.test(state.appDate)) {
    return state.appDate;
  }
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

/**
 * Format a YYYY-MM-DD date into a readable locale date while keeping tabular consistency.
 * @param {string} ymd
 * @returns {string}
 */
export function formatDisplayDate(ymd) {
  if (!ymd || !/^\d{4}-\d{2}-\d{2}$/.test(ymd)) {
    return String(ymd || '');
  }
  const [y, m, d] = ymd.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return new Intl.DateTimeFormat('en-US', {
    timeZone: 'UTC',
    year: 'numeric',
    month: 'short',
    day: '2-digit'
  }).format(dt);
}

export function setAuthSession({ user, csrfToken, appDate }) {
  state.user = user || null;
  state.csrfToken = csrfToken || null;
  if (appDate) {
    state.appDate = appDate;
  }
  notifyStateChange();
}

export function clearAuthSession() {
  state.user = null;
  state.csrfToken = null;
  state.accounts = [];
  state.categories = [];
  state.budgetAlertCount = 0;
  notifyStateChange();
}

export function setBudgetAlertCount(count) {
  const next = Number(count) || 0;
  if (state.budgetAlertCount !== next) {
    state.budgetAlertCount = next;
    notifyStateChange();
  }
}

export function onStateChange(fn) {
  stateListeners.add(fn);
  return () => stateListeners.delete(fn);
}

function notifyStateChange() {
  for (const fn of stateListeners) {
    fn(state);
  }
}

function getSystemTheme() {
  if (typeof window !== 'undefined' && window.matchMedia) {
    return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
  }
  return 'light';
}

function applyThemeToDocument() {
  const pref = state.themePreference;
  const resolved = pref === 'light' || pref === 'dark' ? pref : getSystemTheme();
  state.resolvedTheme = resolved;

  const html = document.documentElement;
  html.setAttribute('data-theme', pref);
  html.setAttribute('data-resolved-theme', resolved);
  html.classList.toggle('dark', resolved === 'dark');

  const meta = document.querySelector('meta[name="color-scheme"]');
  if (meta) {
    meta.setAttribute('content', pref === 'light' || pref === 'dark' ? pref : 'light dark');
  }

  for (const fn of themeListeners) {
    fn(resolved, pref);
  }
}

export function initPreferences() {
  try {
    const savedTheme = localStorage.getItem(THEME_STORAGE_KEY);
    if (savedTheme === 'light' || savedTheme === 'dark') {
      state.themePreference = savedTheme;
    } else {
      state.themePreference = 'system';
    }
    state.sidebarCollapsed = localStorage.getItem(SIDEBAR_STORAGE_KEY) === 'true';
  } catch {
    state.themePreference = 'system';
  }

  applyThemeToDocument();

  if (typeof window !== 'undefined' && window.matchMedia) {
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    mq.addEventListener('change', () => {
      if (state.themePreference === 'system') {
        applyThemeToDocument();
      }
    });
  }

  window.addEventListener('storage', (event) => {
    if (event.key === THEME_STORAGE_KEY) {
      const next = event.newValue;
      state.themePreference = next === 'light' || next === 'dark' ? next : 'system';
      applyThemeToDocument();
    }
  });
}

export function setThemePreference(pref) {
  const next = pref === 'light' || pref === 'dark' ? pref : 'system';
  state.themePreference = next;
  try {
    if (next === 'system') {
      localStorage.removeItem(THEME_STORAGE_KEY);
    } else {
      localStorage.setItem(THEME_STORAGE_KEY, next);
    }
  } catch {
    // Ignore storage quota or private-mode restrictions; theme still updates in-memory.
  }
  applyThemeToDocument();
}

/**
 * Toggle between light and dark relative to the currently rendered theme,
 * reverting to system default when the target matches the OS preference.
 */
export function toggleThemeQuick() {
  const target = state.resolvedTheme === 'dark' ? 'light' : 'dark';
  const systemTheme = getSystemTheme();
  if (target === systemTheme) {
    setThemePreference('system');
  } else {
    setThemePreference(target);
  }
}

export function setSidebarCollapsed(collapsed) {
  state.sidebarCollapsed = Boolean(collapsed);
  try {
    localStorage.setItem(SIDEBAR_STORAGE_KEY, String(state.sidebarCollapsed));
  } catch {
    // Ignore storage errors.
  }
}

export function onThemeChange(fn) {
  themeListeners.add(fn);
  return () => themeListeners.delete(fn);
}
