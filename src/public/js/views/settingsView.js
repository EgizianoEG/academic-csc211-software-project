/** Renders user settings and account security actions such as currency changes, password changes and account deletion. */

import { apiRequest, applyFormErrors } from '../api.js';
import {
  clearAuthSession,
  escapeHtml,
  onThemeChange,
  setThemePreference,
  state
} from '../state.js';

export const USER_GUIDE_SECTIONS = [
  {
    title: '1. Accounts and balances',
    body: 'Create up to 8 accounts (Cash, Bank, Card, or Savings) with an opening balance that can be positive, zero, or negative. Netleft derives each account balance from its opening balance plus settled income and incoming transfers minus settled expenses and outgoing transfers. Archive an account instead of deleting it when you want to keep transfer history intact.'
  },
  {
    title: '2. Records and transfers',
    body: 'Add income, expense, or transfer records with a date, amount (up to 2 decimal places), account, category (for income and expenses), and an optional 255-character note. Transfers move money between two of your own accounts without changing total net worth. Future-dated records are flagged as Upcoming and stay excluded from balances, budgets, and reports until their date arrives.'
  },
  {
    title: '3. Categories and reassignment',
    body: 'Every new user starts with 10 default expense categories and 3 default income categories. You can add or rename custom categories, and delete categories after reassigning any existing records to another category of the same type. Predefined "Other" categories are protected and cannot be deleted. Remove any attached budget before deleting a category.'
  },
  {
    title: '4. Monthly budgets and alerts',
    body: 'Assign one monthly spending cap per expense category. Netleft classifies spending as OK below 90%, Warning from 90% up to 100%, and Overspent at 100% or above. Saving a current-month expense that moves a budget into Warning or Overspent displays an immediate alert.'
  },
  {
    title: '5. Reports and exports',
    body: 'Switch between Monthly (daily bars) and Yearly (monthly bars) views, restrict results to one or more accounts, and download UTF-8 CSV record tables or PDF report summaries.'
  }
];

export const FAQ_ITEMS = [
  {
    q: 'Why does a transfer not appear in my expense or budget totals?',
    a: 'Transfers move money between your own accounts. Including them as income or expenses would double-count spending and distort net worth.'
  },
  {
    q: 'Why did a future-dated expense not reduce my account balance yet?',
    a: 'Records dated after the current application date are marked Upcoming and are excluded from settled balances, budgets, and reports until that date arrives.'
  },
  {
    q: 'Why can I not delete an account that has transfers?',
    a: 'Deleting one side of a transfer would break the balance of the paired account. Use Archive to hide the account from new-record entry while preserving transfer history.'
  },
  {
    q: 'How is password reset secured?',
    a: 'Password resets issue a 6-digit single-use OTP valid for 20 minutes with a 5-attempt limit. Completing a reset invalidates all active sessions.'
  }
];

export const LEGAL_TEXT = {
  privacy:
    'Netleft collects only the information needed to operate your personal ledger: your email address, salted password hash, chosen currency, accounts, categories, financial records, budgets, and security counters (session tokens, password-reset OTP hashes, and IP failed-login counters). Data is never shared with third parties, and deleting your account permanently erases your data.',
  terms:
    'Netleft Release 1.0 is an academic personal finance tracking application provided for organizing personal accounts, records, budgets, and reports. You are responsible for safeguarding your password and verifying exported reports before relying on them for external tax or accounting filings.'
};

/**
 * Render the Settings, Appearance, Guide, FAQ, Password Reset, and Account Deletion view.
 * @param {HTMLElement} container
 * @param {{ showToast: Function, navigate: Function, onLoggedOut: Function, registerCleanup: Function }} ctx
 */
export function renderSettingsView(container, ctx) {
  const userEmail = state.user?.email || '';
  const currency = state.user?.currency || 'USD';

  container.innerHTML = `
    <div class="space-y-6">
      <div class="space-y-1">
        <h1 class="text-2xl font-bold tracking-tight">Settings and Help</h1>
        <p class="text-sm" style="color: var(--nl-text-muted);">
          Signed in as <strong>${escapeHtml(userEmail)}</strong> (Currency: <strong>${escapeHtml(currency)}</strong>).
        </p>
      </div>

      <div class="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <section class="lg:col-span-5 space-y-6">
          <div class="nl-card space-y-4">
            <h2 class="text-lg font-bold">Appearance</h2>
            <p class="text-sm" style="color: var(--nl-text-muted);">
              Choose Light, Dark, or follow your browser preference.
            </p>
            <fieldset class="space-y-2">
              <legend class="sr-only">Color theme preference</legend>
              <label class="flex items-center gap-3 p-2.5 rounded border" style="border-color: var(--nl-border); min-height: 44px;">
                <input type="radio" name="themePref" value="system" ${state.themePreference === 'system' ? 'checked' : ''}>
                <span class="text-sm font-medium">System default (currently ${escapeHtml(state.resolvedTheme)})</span>
              </label>
              <label class="flex items-center gap-3 p-2.5 rounded border" style="border-color: var(--nl-border); min-height: 44px;">
                <input type="radio" name="themePref" value="light" ${state.themePreference === 'light' ? 'checked' : ''}>
                <span class="text-sm font-medium">Light theme</span>
              </label>
              <label class="flex items-center gap-3 p-2.5 rounded border" style="border-color: var(--nl-border); min-height: 44px;">
                <input type="radio" name="themePref" value="dark" ${state.themePreference === 'dark' ? 'checked' : ''}>
                <span class="text-sm font-medium">Dark theme</span>
              </label>
            </fieldset>
          </div>

          <div class="nl-card space-y-4">
            <div class="space-y-1">
              <h2 class="text-lg font-bold">Change password (OTP verified)</h2>
              <p class="text-sm" style="color: var(--nl-text-muted);">
                Request a 6-digit OTP to <strong>${escapeHtml(userEmail)}</strong>, then set a new password. Completing this signs out active sessions.
              </p>
            </div>

            <div id="settings-pw-alert" class="nl-banner nl-banner-danger text-sm" role="alert" hidden></div>
            <div id="settings-dev-otp" class="nl-banner nl-banner-warning text-sm" role="status" hidden></div>

            <button type="button" id="settings-send-otp-btn" class="nl-btn nl-btn-secondary w-full">Send 6-digit OTP</button>

            <form id="settings-pw-form" class="space-y-3" novalidate>
              <div class="nl-field">
                <label for="set-otp" class="nl-label">6-digit OTP</label>
                <input id="set-otp" name="otp" type="text" inputmode="numeric" autocomplete="one-time-code" pattern="\\d{6}" maxlength="6" class="nl-input tabular-nums" placeholder="6-digit code" enterkeyhint="next" data-error="set-otp-error" required>
                <span id="set-otp-error" class="nl-field-error" data-error-for="otp" hidden></span>
              </div>
              <div class="nl-field">
                <label for="set-new-pw" class="nl-label">New password</label>
                <span id="set-pw-help" class="nl-help-text">At least 8 characters, with at least 1 letter and 1 digit.</span>
                <input id="set-new-pw" name="newPassword" type="password" autocomplete="new-password" minlength="8" pattern="(?=.*[A-Za-z])(?=.*\\d).{8,}" enterkeyhint="next" aria-describedby="set-pw-help" data-error="set-new-pw-error" class="nl-input" required>
                <span id="set-new-pw-error" class="nl-field-error" data-error-for="newPassword" hidden></span>
              </div>
              <div class="nl-field">
                <label for="set-confirm-pw" class="nl-label">Confirm new password</label>
                <input id="set-confirm-pw" name="confirmPassword" type="password" autocomplete="new-password" enterkeyhint="done" class="nl-input" required>
              </div>
              <button type="submit" id="settings-pw-submit" class="nl-btn nl-btn-primary w-full">Update password</button>
            </form>
          </div>

          <div class="nl-card space-y-4" style="border-color: var(--nl-danger-border);">
            <div class="space-y-1">
              <h2 class="text-lg font-bold nl-negative">Delete user account</h2>
              <p class="text-sm" style="color: var(--nl-text-muted);">
                Permanently erase your user profile, accounts, categories, records, and budgets. This action cannot be undone.
              </p>
            </div>

            <div id="settings-del-alert" class="nl-banner nl-banner-danger text-sm" role="alert" hidden></div>

            <form id="settings-delete-form" class="space-y-3" novalidate>
              <div class="nl-field">
                <label for="del-confirm-phrase" class="nl-label">Type DELETE to confirm</label>
                <input id="del-confirm-phrase" name="confirmPhrase" type="text" autocomplete="off" enterkeyhint="next" class="nl-input" placeholder="DELETE" required>
              </div>
              <div class="nl-field">
                <label for="del-password" class="nl-label">Current password</label>
                <input id="del-password" name="password" type="password" autocomplete="current-password" enterkeyhint="done" class="nl-input" required>
              </div>
              <button type="submit" id="settings-del-submit" class="nl-btn nl-btn-danger w-full">Permanently delete my account</button>
            </form>
          </div>
        </section>

        <section class="lg:col-span-7 space-y-6">
          <div class="nl-card space-y-4">
            <h2 class="text-lg font-bold">User Guide</h2>
            <div class="space-y-4">
              ${USER_GUIDE_SECTIONS.map(
                (sec) => `
                  <div class="space-y-1">
                    <h3 class="text-sm font-bold">${escapeHtml(sec.title)}</h3>
                    <p class="text-sm" style="color: var(--nl-text-muted);">${escapeHtml(sec.body)}</p>
                  </div>
                `
              ).join('')}
            </div>
          </div>

          <div class="nl-card space-y-4">
            <h2 class="text-lg font-bold">Frequently Asked Questions</h2>
            <div class="divide-y" style="border-color: var(--nl-border);">
              ${FAQ_ITEMS.map(
                (item) => `
                  <details class="py-3">
                    <summary class="font-semibold text-sm">${escapeHtml(item.q)}</summary>
                    <p class="mt-2 text-sm" style="color: var(--nl-text-muted);">${escapeHtml(item.a)}</p>
                  </details>
                `
              ).join('')}
            </div>
          </div>

          <div class="nl-card space-y-3">
            <h2 class="text-lg font-bold">Privacy Notice and Terms of Use</h2>
            <p class="text-sm" style="color: var(--nl-text-muted);">${escapeHtml(LEGAL_TEXT.privacy)}</p>
            <p class="text-sm" style="color: var(--nl-text-muted);">${escapeHtml(LEGAL_TEXT.terms)}</p>
          </div>
        </section>
      </div>
    </div>
  `;

  // Sync radio group when header/sidebar toggle changes theme
  const themeRadios = Array.from(container.querySelectorAll('input[name="themePref"]'));
  for (const radio of themeRadios) {
    radio.addEventListener('change', () => {
      if (radio.checked) {
        setThemePreference(radio.value);
      }
    });
  }
  const unsubTheme = onThemeChange((resolved, pref) => {
    const sysSpan = container.querySelector('input[value="system"] + span');
    if (sysSpan) {
      sysSpan.textContent = `System default (currently ${resolved})`;
    }
    for (const r of themeRadios) {
      r.checked = r.value === pref;
    }
  });
  ctx.registerCleanup(unsubTheme);

  // OTP password change flow
  const sendOtpBtn = container.querySelector('#settings-send-otp-btn');
  const pwAlert = container.querySelector('#settings-pw-alert');
  const devOtpBanner = container.querySelector('#settings-dev-otp');
  const pwForm = container.querySelector('#settings-pw-form');
  const pwSubmit = container.querySelector('#settings-pw-submit');

  sendOtpBtn.addEventListener('click', async () => {
    pwAlert.hidden = true;
    devOtpBanner.hidden = true;
    sendOtpBtn.disabled = true;
    sendOtpBtn.textContent = 'Sending OTP...';
    try {
      const data = await apiRequest('/auth/forgot-password', {
        method: 'POST',
        body: { email: userEmail }
      });
      ctx.showToast(data.message || 'Reset OTP sent to your email.', 'success');
      if (data.devOtp) {
        devOtpBanner.innerHTML = `
          <div>
            <strong>Fallback OTP (SMTP disabled):</strong>
            <span class="tabular-nums font-bold ml-1">${escapeHtml(data.devOtp)}</span>
          </div>
          <button type="button" id="set-fill-otp-btn" class="nl-btn nl-btn-secondary nl-btn-sm">Fill OTP</button>
        `;
        devOtpBanner.hidden = false;
        devOtpBanner.querySelector('#set-fill-otp-btn').addEventListener('click', () => {
          pwForm.otp.value = data.devOtp;
          pwForm.newPassword.focus();
        });
      }
    } catch (err) {
      pwAlert.textContent = err.message;
      pwAlert.hidden = false;
    } finally {
      sendOtpBtn.disabled = false;
      sendOtpBtn.textContent = 'Send 6-digit OTP';
    }
  });

  pwForm.addEventListener('submit', async (event) => {
    event.preventDefault();
    pwAlert.hidden = true;

    const otp = pwForm.otp.value.trim();
    const newPassword = pwForm.newPassword.value;
    const confirmPassword = pwForm.confirmPassword.value;

    if (!/^\d{6}$/.test(otp)) {
      pwAlert.textContent = 'Enter the 6-digit OTP code.';
      pwAlert.hidden = false;
      pwForm.otp.focus();
      return;
    }
    if (newPassword !== confirmPassword) {
      pwAlert.textContent = 'New passwords do not match.';
      pwAlert.hidden = false;
      pwForm.confirmPassword.focus();
      return;
    }

    pwSubmit.disabled = true;
    pwSubmit.textContent = 'Updating...';
    try {
      await apiRequest('/auth/reset-password', {
        method: 'POST',
        body: { email: userEmail, otp, newPassword }
      });
      clearAuthSession();
      ctx.showToast('Password updated. Sign in again with your new password.', 'success');
      ctx.onLoggedOut('Password updated. Sign in with your new password.');
    } catch (err) {
      const msg = applyFormErrors(pwForm, err);
      pwAlert.textContent = msg;
      pwAlert.hidden = false;
    } finally {
      pwSubmit.disabled = false;
      pwSubmit.textContent = 'Update password';
    }
  });

  // Account deletion flow
  const delForm = container.querySelector('#settings-delete-form');
  const delAlert = container.querySelector('#settings-del-alert');
  const delSubmit = container.querySelector('#settings-del-submit');

  delForm.addEventListener('submit', async (event) => {
    event.preventDefault();
    delAlert.hidden = true;

    const phrase = delForm.confirmPhrase.value.trim();
    const password = delForm.password.value;
    if (phrase !== 'DELETE') {
      delAlert.textContent = 'Type DELETE in uppercase to confirm account erasure.';
      delAlert.hidden = false;
      delForm.confirmPhrase.focus();
      return;
    }
    if (!password) {
      delAlert.textContent = 'Enter your current password to confirm account deletion.';
      delAlert.hidden = false;
      delForm.password.focus();
      return;
    }

    delSubmit.disabled = true;
    delSubmit.textContent = 'Deleting account...';
    try {
      await apiRequest('/auth/account', {
        method: 'DELETE',
        body: { password }
      });
      clearAuthSession();
      ctx.showToast('Your account and financial data have been deleted.', 'success');
      ctx.onLoggedOut('Your account was permanently deleted.');
    } catch (err) {
      delAlert.textContent = err.message;
      delAlert.hidden = false;
      delSubmit.disabled = false;
      delSubmit.textContent = 'Permanently delete my account';
    }
  });
}
