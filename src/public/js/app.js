/** Bootstraps the browser application, coordinates navigation, authentication state, dialogs and feature view lifecycles. */

import {
  apiRequest,
  initFormValidationAria,
  installValidationAriaSync,
  setUnauthorizedHandler
} from './api.js';
import {
  clearAuthSession,
  escapeHtml,
  initPreferences,
  onStateChange,
  onThemeChange,
  setAuthSession,
  setBudgetAlertCount,
  setSidebarCollapsed,
  state,
  toggleThemeQuick
} from './state.js';
import { renderAuthView } from './views/authView.js';
import { renderDashboardView } from './views/dashboardView.js';
import { renderAccountsView } from './views/accountsView.js';
import { renderRecordsView } from './views/recordsView.js';
import { renderCategoriesView } from './views/categoriesView.js';
import { renderBudgetsView } from './views/budgetsView.js';
import { renderReportsView } from './views/reportsView.js';
import {
  FAQ_ITEMS,
  LEGAL_TEXT,
  USER_GUIDE_SECTIONS,
  renderSettingsView
} from './views/settingsView.js';

const PUBLIC_ROUTES = new Set(['landing', 'login', 'register', 'forgot']);
const PRIVATE_ROUTES = new Set([
  'dashboard',
  'accounts',
  'records',
  'categories',
  'budgets',
  'reports',
  'settings'
]);

const NAV_GROUPS = [
  {
    label: 'Overview',
    items: [
      {
        id: 'dashboard',
        label: 'Dashboard',
        icon: '<rect x="3" y="3" width="7" height="7" rx="1"></rect><rect x="14" y="3" width="7" height="7" rx="1"></rect><rect x="3" y="14" width="7" height="7" rx="1"></rect><rect x="14" y="14" width="7" height="7" rx="1"></rect>'
      }
    ]
  },
  {
    label: 'Ledger',
    items: [
      {
        id: 'accounts',
        label: 'Accounts',
        icon: '<rect x="2" y="5" width="20" height="14" rx="2"></rect><line x1="2" y1="10" x2="22" y2="10"></line>'
      },
      {
        id: 'records',
        label: 'Records',
        icon: '<line x1="8" y1="6" x2="21" y2="6"></line><line x1="8" y1="12" x2="21" y2="12"></line><line x1="8" y1="18" x2="21" y2="18"></line><line x1="3" y1="6" x2="3.01" y2="6"></line><line x1="3" y1="12" x2="3.01" y2="12"></line><line x1="3" y1="18" x2="3.01" y2="18"></line>'
      },
      {
        id: 'categories',
        label: 'Categories',
        icon: '<path d="M20.59 13.41l-7.17 7.17a2 2 0 0 1-2.83 0L2 12V2h10l8.59 8.59a2 2 0 0 1 0 2.82z"></path><line x1="7" y1="7" x2="7.01" y2="7"></line>'
      },
      {
        id: 'budgets',
        label: 'Budgets',
        icon: '<circle cx="12" cy="12" r="9"></circle><path d="M12 7v5l3 3"></path>'
      }
    ]
  },
  {
    label: 'Insights',
    items: [
      {
        id: 'reports',
        label: 'Reports',
        icon: '<line x1="18" y1="20" x2="18" y2="10"></line><line x1="12" y1="20" x2="12" y2="4"></line><line x1="6" y1="20" x2="6" y2="14"></line>'
      },
      {
        id: 'settings',
        label: 'Settings',
        icon: '<circle cx="12" cy="12" r="3"></circle><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"></path>'
      }
    ]
  }
];

const SUN_SVG =
  '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="5"></circle><line x1="12" y1="1" x2="12" y2="3"></line><line x1="12" y1="21" x2="12" y2="23"></line><line x1="4.22" y1="4.22" x2="5.64" y2="5.64"></line><line x1="18.36" y1="18.36" x2="19.78" y2="19.78"></line><line x1="1" y1="12" x2="3" y2="12"></line><line x1="21" y1="12" x2="23" y2="12"></line><line x1="4.22" y1="19.78" x2="5.64" y2="18.36"></line><line x1="18.36" y1="5.64" x2="19.78" y2="4.22"></line></svg>';

const MOON_SVG =
  '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"></path></svg>';

const appRoot = document.getElementById('app-root');
const visitorHeader = document.getElementById('visitor-header');
const workspaceChrome = document.getElementById('workspace-chrome');
const desktopNavList = document.getElementById('desktop-nav-list');
const mobileNavList = document.getElementById('mobile-nav-list');
const mainContent = document.getElementById('main-content');
const appModal = document.getElementById('app-modal');
const appModalTitle = document.getElementById('app-modal-title');
const appModalBody = document.getElementById('app-modal-body');
const appModalClose = document.getElementById('app-modal-close');
const mobileDrawer = document.getElementById('mobile-nav-drawer');
const mobileOpenBtn = document.getElementById('mobile-menu-open');
const mobileCloseBtn = document.getElementById('mobile-menu-close');
const sidebarCollapseBtn = document.getElementById('sidebar-collapse-btn');
const toastRegion = document.getElementById('toast-region');

let currentRoute = 'landing';
let cleanups = [];

function registerCleanup(fn) {
  if (typeof fn === 'function') {
    cleanups.push(fn);
  }
}

function runCleanups() {
  while (cleanups.length > 0) {
    const fn = cleanups.pop();
    try {
      fn();
    } catch {
      // Ignore cleanup failures during view transitions.
    }
  }
}

function showToast(message, variant = 'success') {
  const toast = document.createElement('div');
  const cls =
    variant === 'error'
      ? 'nl-toast-error'
      : variant === 'warning'
        ? 'nl-toast-warning'
        : 'nl-toast-success';
  toast.className = `nl-toast ${cls}`;
  toast.setAttribute('role', variant === 'error' ? 'alert' : 'status');
  toast.innerHTML = `
    <span class="leading-snug">${escapeHtml(message)}</span>
    <button type="button" class="nl-btn nl-btn-ghost nl-icon-btn nl-tap-target shrink-0" aria-label="Dismiss notification">
      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true">
        <line x1="18" y1="6" x2="6" y2="18"></line>
        <line x1="6" y1="6" x2="18" y2="18"></line>
      </svg>
    </button>
  `;
  const closeBtn = toast.querySelector('button');
  const dismiss = () => toast.remove();
  closeBtn.addEventListener('click', dismiss);
  toastRegion.appendChild(toast);
  setTimeout(dismiss, 5500);
}

function closeModal() {
  if (appModal.open) {
    appModal.returnValue = '';
    appModal.close();
  }
}

function openFormModal(title, bodyHtml) {
  appModalTitle.textContent = title;
  appModalBody.innerHTML = bodyHtml;
  initFormValidationAria(appModalBody);
  appModal.returnValue = '';
  if (!appModal.open) {
    appModal.showModal();
  }
  return appModalBody;
}

function openConfirmModal({ title, message, confirmLabel = 'Confirm', confirmVariant = 'danger', onConfirm }) {
  const btnCls = confirmVariant === 'danger' ? 'nl-btn-danger' : 'nl-btn-primary';
  const body = openFormModal(
    title,
    `
      <div class="space-y-4">
        <div id="confirm-modal-alert" class="nl-banner nl-banner-danger text-sm" role="alert" hidden></div>
        <p class="text-sm" style="color: var(--nl-text-muted);">${escapeHtml(message)}</p>
        <div class="flex flex-wrap justify-end gap-2 pt-2">
          <button type="button" id="confirm-cancel-btn" class="nl-btn nl-btn-secondary" autofocus>Cancel</button>
          <button type="button" id="confirm-ok-btn" class="nl-btn ${btnCls}">${escapeHtml(confirmLabel)}</button>
        </div>
      </div>
    `
  );

  const alertBox = body.querySelector('#confirm-modal-alert');
  const cancelBtn = body.querySelector('#confirm-cancel-btn');
  const okBtn = body.querySelector('#confirm-ok-btn');

  cancelBtn.addEventListener('click', closeModal);
  okBtn.addEventListener('click', async () => {
    alertBox.hidden = true;
    okBtn.disabled = true;
    okBtn.textContent = 'Processing...';
    try {
      await onConfirm();
      closeModal();
    } catch (err) {
      alertBox.textContent = err.message;
      alertBox.hidden = false;
      okBtn.disabled = false;
      okBtn.textContent = confirmLabel;
    }
  });
}

function openGuideModal() {
  openFormModal(
    'Netleft User Guide and FAQ',
    `
      <div class="space-y-5">
        <div class="space-y-3">
          ${USER_GUIDE_SECTIONS.map(
            (s) => `
              <div class="space-y-1">
                <h3 class="text-sm font-bold">${escapeHtml(s.title)}</h3>
                <p class="text-sm" style="color: var(--nl-text-muted);">${escapeHtml(s.body)}</p>
              </div>
            `
          ).join('')}
        </div>
        <div class="space-y-2 pt-2 border-t" style="border-color: var(--nl-border);">
          <h3 class="text-sm font-bold">Frequently Asked Questions</h3>
          ${FAQ_ITEMS.map(
            (f) => `
              <details class="py-1.5">
                <summary class="text-sm font-semibold">${escapeHtml(f.q)}</summary>
                <p class="mt-1 text-sm" style="color: var(--nl-text-muted);">${escapeHtml(f.a)}</p>
              </details>
            `
          ).join('')}
        </div>
        <div class="flex justify-end pt-2">
          <button type="button" id="guide-modal-close" class="nl-btn nl-btn-primary">Close</button>
        </div>
      </div>
    `
  );
  appModalBody.querySelector('#guide-modal-close').addEventListener('click', closeModal);
}

function openLegalModal() {
  openFormModal(
    'Privacy Notice and Terms of Use',
    `
      <div class="space-y-4 text-sm" style="color: var(--nl-text-muted);">
        <div class="space-y-1">
          <h3 class="font-bold" style="color: var(--nl-text);">Privacy Notice</h3>
          <p>${escapeHtml(LEGAL_TEXT.privacy)}</p>
        </div>
        <div class="space-y-1">
          <h3 class="font-bold" style="color: var(--nl-text);">Terms of Use</h3>
          <p>${escapeHtml(LEGAL_TEXT.terms)}</p>
        </div>
        <div class="flex justify-end pt-2">
          <button type="button" id="legal-modal-close" class="nl-btn nl-btn-primary">Close</button>
        </div>
      </div>
    `
  );
  appModalBody.querySelector('#legal-modal-close').addEventListener('click', closeModal);
}

function renderNavLists() {
  const buildNavHtml = (isMobile) =>
    NAV_GROUPS.map((group) => {
      const itemsHtml = group.items
        .map((item) => {
          const isActive = currentRoute === item.id;
          const badge =
            item.id === 'budgets' && state.budgetAlertCount > 0
              ? `<span class="nl-nav-badge tabular-nums" aria-label="${state.budgetAlertCount} budget alerts">${state.budgetAlertCount}</span>`
              : '';
          const textCls = isMobile ? '' : 'nl-sidebar-text';
          return `
            <button
              type="button"
              class="nl-nav-btn"
              data-route="${item.id}"
              ${isActive ? 'aria-current="page"' : ''}
              aria-label="${escapeHtml(item.label)}"
            >
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="shrink-0" aria-hidden="true">
                ${item.icon}
              </svg>
              <span class="${textCls}">${escapeHtml(item.label)}</span>
              ${badge}
            </button>
          `;
        })
        .join('');
      return `
        <div>
          <div class="nl-nav-group-label">${escapeHtml(group.label)}</div>
          ${itemsHtml}
        </div>
      `;
    }).join('');

  desktopNavList.innerHTML = buildNavHtml(false);
  mobileNavList.innerHTML = buildNavHtml(true);
}

function syncShellChrome() {
  const isAuth = Boolean(state.user);
  appRoot.classList.toggle('is-authenticated', isAuth);
  appRoot.classList.toggle('is-sidebar-collapsed', isAuth && state.sidebarCollapsed);

  visitorHeader.hidden = isAuth;
  workspaceChrome.hidden = !isAuth;

  sidebarCollapseBtn.setAttribute('aria-expanded', String(!state.sidebarCollapsed));
  sidebarCollapseBtn.setAttribute(
    'aria-label',
    state.sidebarCollapsed ? 'Expand navigation sidebar' : 'Collapse navigation sidebar'
  );

  const emailEl = document.getElementById('sidebar-user-email');
  const currencyEl = document.getElementById('sidebar-user-currency');
  const mobileEmailEl = document.getElementById('mobile-user-email');

  if (state.user) {
    emailEl.textContent = state.user.email;
    currencyEl.textContent = `Currency: ${state.user.currency}`;
    mobileEmailEl.textContent = `${state.user.email} (${state.user.currency})`;
    renderNavLists();
  }
}

function syncThemeToggleButtons(resolvedTheme) {
  const isDark = resolvedTheme === 'dark';
  const buttons = [
    document.getElementById('visitor-theme-toggle'),
    document.getElementById('mobile-theme-toggle'),
    document.getElementById('desktop-theme-toggle')
  ];
  for (const btn of buttons) {
    if (!btn) continue;
    btn.setAttribute('aria-pressed', String(isDark));
    btn.setAttribute('aria-label', isDark ? 'Switch to light theme' : 'Switch to dark theme');
    const iconSlot = btn.querySelector('.theme-icon-slot');
    if (iconSlot) {
      iconSlot.innerHTML = isDark ? SUN_SVG : MOON_SVG;
    }
    const labelEl = btn.querySelector('.nl-theme-label');
    if (labelEl) {
      labelEl.textContent = isDark ? 'Light mode' : 'Dark mode';
    }
  }
}

async function refreshShellBadges() {
  if (!state.user) return;
  try {
    const data = await apiRequest('/budgets');
    const budgets = data?.budgets || [];
    const alerts = budgets.filter((b) => b.status === 'WARNING' || b.status === 'OVERSPENT').length;
    setBudgetAlertCount(alerts);
  } catch {
    // Badge refresh failure should not interrupt primary flows.
  }
}

async function navigate(route, options = {}) {
  const isAuth = Boolean(state.user);
  let target = route;

  if (!isAuth && !PUBLIC_ROUTES.has(target)) {
    target = 'landing';
  }
  if (isAuth && !PRIVATE_ROUTES.has(target)) {
    target = 'dashboard';
  }

  currentRoute = target;
  if (window.location.hash !== `#${target}`) {
    window.history.replaceState(null, '', `#${target}`);
  }

  if (mobileDrawer.open) {
    mobileDrawer.close();
    mobileOpenBtn.setAttribute('aria-expanded', 'false');
  }

  // Release view-owned listeners and charts before mounting the next route.
  runCleanups();
  syncShellChrome();

  const ctx = {
    mode: target,
    initialNotice: options.initialNotice,
    openNew: Boolean(options.openNew),
    navigate,
    showToast,
    openConfirmModal,
    openFormModal,
    closeModal,
    openGuideModal,
    openLegalModal,
    refreshShellBadges,
    registerCleanup,
    onAuthenticated: async () => {
      await refreshShellBadges();
      await navigate('dashboard');
    },
    onLoggedOut: async (notice) => {
      await navigate('login', { initialNotice: notice });
    }
  };

  if (!isAuth) {
    renderAuthView(mainContent, ctx);
    initFormValidationAria(mainContent);
    return;
  }

  switch (target) {
    case 'accounts':
      await renderAccountsView(mainContent, ctx);
      break;
    case 'records':
      await renderRecordsView(mainContent, ctx);
      break;
    case 'categories':
      await renderCategoriesView(mainContent, ctx);
      break;
    case 'budgets':
      await renderBudgetsView(mainContent, ctx);
      break;
    case 'reports':
      await renderReportsView(mainContent, ctx);
      break;
    case 'settings':
      renderSettingsView(mainContent, ctx);
      break;
    default:
      await renderDashboardView(mainContent, ctx);
      break;
  }
  initFormValidationAria(mainContent);
}

async function handleLogout() {
  try {
    await apiRequest('/auth/logout', { method: 'POST', skipAuthRedirect: true });
  } catch {
    // Clear local session regardless so user is safely signed out.
  }
  clearAuthSession();
  showToast('Signed out.', 'success');
  await navigate('login');
}

/**
 * `closedby="any"` gives light dismiss natively. Safari lacks it, so only there
 * close the dialog when both press and release land outside its box.
 */
function installLightDismissFallback(dialogs) {
  if ('closedBy' in HTMLDialogElement.prototype) return;

  const isOutside = (event, dialog) => {
    const box = dialog.getBoundingClientRect();
    return (
      event.clientX < box.left ||
      event.clientX > box.right ||
      event.clientY < box.top ||
      event.clientY > box.bottom
    );
  };

  for (const dialog of dialogs) {
    let pressedOutside = false;
    dialog.addEventListener('pointerdown', (event) => {
      pressedOutside = isOutside(event, dialog);
    });
    dialog.addEventListener('pointerup', (event) => {
      if (pressedOutside && isOutside(event, dialog)) dialog.close();
    });
  }
}

function bindChromeEvents() {
  appModalClose.addEventListener('click', closeModal);
  installLightDismissFallback([appModal, mobileDrawer]);

  document.getElementById('nav-login-btn').addEventListener('click', () => navigate('login'));
  document.getElementById('nav-register-btn').addEventListener('click', () => navigate('register'));
  document.getElementById('brand-home-link').addEventListener('click', (e) => {
    e.preventDefault();
    navigate('landing');
  });

  for (const id of ['visitor-theme-toggle', 'mobile-theme-toggle', 'desktop-theme-toggle']) {
    document.getElementById(id)?.addEventListener('click', () => toggleThemeQuick());
  }

  document.getElementById('desktop-logout-btn').addEventListener('click', handleLogout);
  document.getElementById('mobile-logout-btn').addEventListener('click', handleLogout);

  sidebarCollapseBtn.addEventListener('click', () => {
    setSidebarCollapsed(!state.sidebarCollapsed);
    syncShellChrome();
  });

  mobileOpenBtn.addEventListener('click', () => {
    if (!mobileDrawer.open) {
      mobileDrawer.showModal();
      mobileOpenBtn.setAttribute('aria-expanded', 'true');
    }
  });

  mobileCloseBtn.addEventListener('click', () => {
    if (mobileDrawer.open) {
      mobileDrawer.close();
      mobileOpenBtn.setAttribute('aria-expanded', 'false');
    }
  });

  mobileDrawer.addEventListener('close', () => {
    mobileOpenBtn.setAttribute('aria-expanded', 'false');
  });

  const handleNavClick = (event) => {
    const btn = event.target.closest('button[data-route]');
    if (!btn) return;
    navigate(btn.dataset.route);
  };
  desktopNavList.addEventListener('click', handleNavClick);
  mobileNavList.addEventListener('click', handleNavClick);

  document.getElementById('footer-guide-btn').addEventListener('click', openGuideModal);
  document.getElementById('footer-legal-btn').addEventListener('click', openLegalModal);

  window.addEventListener('hashchange', () => {
    const raw = window.location.hash.replace(/^#/, '');
    if (raw && raw !== currentRoute) {
      navigate(raw);
    }
  });
}

async function bootstrap() {
  initPreferences();
  syncThemeToggleButtons(state.resolvedTheme);
  onThemeChange((resolved) => syncThemeToggleButtons(resolved));
  onStateChange(() => syncShellChrome());

  setUnauthorizedHandler((msg) => {
    showToast(msg, 'warning');
    navigate('login', { initialNotice: msg });
  });

  bindChromeEvents();
  installValidationAriaSync(document);

  const initialHash = window.location.hash.replace(/^#/, '');
  try {
    const me = await apiRequest('/auth/me', { skipAuthRedirect: true });
    setAuthSession({ user: me.user, csrfToken: me.csrfToken, appDate: me.appDate });
    await refreshShellBadges();
    await navigate(PRIVATE_ROUTES.has(initialHash) ? initialHash : 'dashboard');
  } catch {
    clearAuthSession();
    await navigate(PUBLIC_ROUTES.has(initialHash) ? initialHash : 'landing');
  }
}

bootstrap();
