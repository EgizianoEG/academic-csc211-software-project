/** Renders sign-in, registration and password reset screens and coordinates authentication form submissions. */

import { apiRequest, applyFormErrors } from '../api.js';
import { CURRENCY_OPTIONS } from '../money.js';
import { escapeHtml, setAuthSession } from '../state.js';

/**
 * Render the public Landing, Login, Register, or Password Reset view.
 * @param {HTMLElement} container
 * @param {{ mode: string, initialNotice?: string, navigate: Function, showToast: Function, openLegalModal: Function, onAuthenticated: Function }} ctx
 */
export function renderAuthView(container, ctx) {
  const mode = ctx.mode || 'landing';

  if (mode === 'landing') {
    renderLanding(container, ctx);
    return;
  }
  if (mode === 'register') {
    renderRegister(container, ctx);
    return;
  }
  if (mode === 'forgot') {
    renderForgotPassword(container, ctx);
    return;
  }
  renderLogin(container, ctx);
}

function renderLanding(container, ctx) {
  container.innerHTML = `
    <section class="py-4 md:py-10 space-y-10">
      <div class="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        <div class="lg:col-span-7 space-y-5">
          <h1 class="text-3xl sm:text-4xl font-bold tracking-tight" style="color: var(--nl-text);">
            Track accounts, daily records, and monthly budgets in one ledger.
          </h1>
          <p class="text-base sm:text-lg max-w-2xl" style="color: var(--nl-text-muted);">
            Netleft records income, expenses, and transfers in exact minor units, tracks up to 8 accounts in your chosen currency, warns before a category budget overspends, and exports filtered CSV and PDF reports.
          </p>
          <div class="flex flex-wrap gap-3 pt-1">
            <button type="button" id="landing-create-btn" class="nl-btn nl-btn-primary">Create account</button>
            <button type="button" id="landing-signin-btn" class="nl-btn nl-btn-secondary">Sign in</button>
            <button type="button" id="landing-guide-btn" class="nl-btn nl-btn-ghost">Read user guide</button>
          </div>
        </div>

        <aside class="lg:col-span-5 nl-card space-y-4" aria-label="Included capabilities">
          <h2 class="text-lg font-bold">Release 1.0 capabilities</h2>
          <ul class="space-y-3 text-sm" style="color: var(--nl-text-muted);">
            <li class="flex items-start gap-2.5">
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" class="shrink-0 mt-0.5" style="color: var(--nl-primary);" aria-hidden="true"><polyline points="20 6 9 17 4 12"></polyline></svg>
              <span>Up to 8 Cash, Bank, Card, and Savings accounts with derived balances and archiving.</span>
            </li>
            <li class="flex items-start gap-2.5">
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" class="shrink-0 mt-0.5" style="color: var(--nl-primary);" aria-hidden="true"><polyline points="20 6 9 17 4 12"></polyline></svg>
              <span>Income, expense, and account-to-account transfer records with future-dated upcoming flags.</span>
            </li>
            <li class="flex items-start gap-2.5">
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" class="shrink-0 mt-0.5" style="color: var(--nl-primary);" aria-hidden="true"><polyline points="20 6 9 17 4 12"></polyline></svg>
              <span>Monthly category budgets showing OK, Warning (90%+), and Overspent (100%+) status.</span>
            </li>
            <li class="flex items-start gap-2.5">
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" class="shrink-0 mt-0.5" style="color: var(--nl-primary);" aria-hidden="true"><polyline points="20 6 9 17 4 12"></polyline></svg>
              <span>Monthly and yearly Chart.js summaries with UTF-8 CSV and PDF report downloads.</span>
            </li>
          </ul>
        </aside>
      </div>

      <section class="grid grid-cols-1 md:grid-cols-2 gap-6" aria-label="Core workflow">
        <div class="nl-card space-y-2">
          <h2 class="text-base font-bold">Exact integer accounting</h2>
          <p class="text-sm" style="color: var(--nl-text-muted);">
            Monetary amounts are converted to signed 64-bit integer minor units so balances and monthly totals never suffer floating-point rounding drift.
          </p>
        </div>
        <div class="nl-card space-y-2">
          <h2 class="text-base font-bold">Private by design</h2>
          <p class="text-sm" style="color: var(--nl-text-muted);">
            Every account, record, category, and budget is isolated to your user session with CSRF protection, 30-minute inactivity timeout, and full account erasure on request.
          </p>
        </div>
      </section>
    </section>
  `;

  container.querySelector('#landing-create-btn').addEventListener('click', () => ctx.navigate('register'));
  container.querySelector('#landing-signin-btn').addEventListener('click', () => ctx.navigate('login'));
  container.querySelector('#landing-guide-btn').addEventListener('click', () => ctx.openGuideModal());
}

function renderLogin(container, ctx) {
  const noticeHtml = ctx.initialNotice
    ? `<div class="nl-banner nl-banner-warning text-sm" role="status">${escapeHtml(ctx.initialNotice)}</div>`
    : '';

  container.innerHTML = `
    <section class="max-w-md mx-auto py-4 md:py-8">
      <div class="nl-card space-y-5">
        <div class="space-y-1">
          <h1 class="text-2xl font-bold">Sign in to Netleft</h1>
          <p class="text-sm" style="color: var(--nl-text-muted);">Enter your email and password to open your ledger.</p>
        </div>

        ${noticeHtml}
        <div id="login-form-alert" class="nl-banner nl-banner-danger text-sm" role="alert" hidden></div>

        <form id="login-form" class="space-y-4" novalidate>
          <div class="nl-field">
            <label for="login-email" class="nl-label">Email address</label>
            <input id="login-email" name="email" type="email" class="nl-input" autocomplete="username" autocorrect="off" autocapitalize="none" spellcheck="false" enterkeyhint="next" data-error="login-email-error" required>
            <span id="login-email-error" class="nl-field-error" data-error-for="email" hidden></span>
          </div>

          <div class="nl-field">
            <div class="flex items-center justify-between gap-2">
              <label for="login-password" class="nl-label">Password</label>
              <button type="button" id="login-toggle-pw" class="nl-link-btn text-xs" aria-pressed="false" aria-controls="login-password">Show password</button>
            </div>
            <input id="login-password" name="password" type="password" class="nl-input" autocomplete="current-password" enterkeyhint="done" data-error="login-password-error" required>
            <span id="login-password-error" class="nl-field-error" data-error-for="password" hidden></span>
          </div>

          <button type="submit" id="login-submit-btn" class="nl-btn nl-btn-primary w-full">Sign in</button>
        </form>

        <div class="flex flex-wrap items-center justify-between gap-2 pt-2 border-t text-sm" style="border-color: var(--nl-border);">
          <button type="button" id="goto-forgot-btn" class="nl-link-btn">Forgot password?</button>
          <button type="button" id="goto-register-btn" class="nl-link-btn">Create account</button>
        </div>
      </div>
    </section>
  `;

  const form = container.querySelector('#login-form');
  const alertBox = container.querySelector('#login-form-alert');
  const submitBtn = container.querySelector('#login-submit-btn');
  const pwInput = container.querySelector('#login-password');
  const togglePwBtn = container.querySelector('#login-toggle-pw');

  togglePwBtn.addEventListener('click', () => {
    const showing = pwInput.type === 'text';
    pwInput.type = showing ? 'password' : 'text';
    togglePwBtn.setAttribute('aria-pressed', String(!showing));
    togglePwBtn.textContent = showing ? 'Show password' : 'Hide password';
  });

  container.querySelector('#goto-forgot-btn').addEventListener('click', () => ctx.navigate('forgot'));
  container.querySelector('#goto-register-btn').addEventListener('click', () => ctx.navigate('register'));

  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    alertBox.hidden = true;

    const email = form.email.value.trim();
    const password = form.password.value;
    if (!email || !password) {
      alertBox.textContent = 'Enter both your email address and password.';
      alertBox.hidden = false;
      return;
    }

    submitBtn.disabled = true;
    submitBtn.textContent = 'Signing in...';
    try {
      const data = await apiRequest('/auth/login', {
        method: 'POST',
        body: { email, password },
        skipAuthRedirect: true
      });
      setAuthSession({ user: data.user, csrfToken: data.csrfToken });
      ctx.showToast('Signed in to Netleft.', 'success');
      await ctx.onAuthenticated();
    } catch (err) {
      const msg = applyFormErrors(form, err);
      alertBox.textContent = msg;
      alertBox.hidden = false;
    } finally {
      submitBtn.disabled = false;
      submitBtn.textContent = 'Sign in';
    }
  });
}

function renderRegister(container, ctx) {
  const currencyOptionsHtml = CURRENCY_OPTIONS.map(
    (c) => `<option value="${escapeHtml(c.code)}">${escapeHtml(c.label)}</option>`
  ).join('');

  container.innerHTML = `
    <section class="max-w-md mx-auto py-4 md:py-8">
      <div class="nl-card space-y-5">
        <div class="space-y-1">
          <h1 class="text-2xl font-bold">Create a Netleft account</h1>
          <p class="text-sm" style="color: var(--nl-text-muted);">
            Your account starts with 10 expense categories and 3 income categories in one chosen currency.
          </p>
        </div>

        <div id="register-form-alert" class="nl-banner nl-banner-danger text-sm" role="alert" hidden></div>

        <form id="register-form" class="space-y-4" novalidate>
          <div class="nl-field">
            <label for="reg-email" class="nl-label">Email address</label>
            <input id="reg-email" name="email" type="email" class="nl-input" autocomplete="username" autocorrect="off" autocapitalize="none" spellcheck="false" enterkeyhint="next" data-error="reg-email-error" required>
            <span id="reg-email-error" class="nl-field-error" data-error-for="email" hidden></span>
          </div>

          <div class="nl-field">
            <label for="reg-currency" class="nl-label">Primary currency</label>
            <span id="reg-currency-help" class="nl-help-text">All accounts and reports use this currency.</span>
            <select id="reg-currency" name="currency" class="nl-select" aria-describedby="reg-currency-help" data-error="reg-currency-error" required>
              ${currencyOptionsHtml}
            </select>
            <span id="reg-currency-error" class="nl-field-error" data-error-for="currency" hidden></span>
          </div>

          <div class="nl-field">
            <div class="flex items-center justify-between gap-2">
              <label for="reg-password" class="nl-label">Password</label>
              <button type="button" id="reg-toggle-pw" class="nl-link-btn text-xs" aria-pressed="false" aria-controls="reg-password">Show password</button>
            </div>
            <span id="reg-pw-help" class="nl-help-text">At least 8 characters, including at least 1 letter and 1 digit.</span>
            <input id="reg-password" name="password" type="password" class="nl-input" autocomplete="new-password" minlength="8" pattern="(?=.*[A-Za-z])(?=.*\\d).{8,}" enterkeyhint="next" aria-describedby="reg-pw-help" data-error="reg-password-error" required>
            <span id="reg-password-error" class="nl-field-error" data-error-for="password" hidden></span>
          </div>

          <div class="nl-field">
            <label for="reg-password-confirm" class="nl-label">Confirm password</label>
            <input id="reg-password-confirm" name="passwordConfirm" type="password" class="nl-input" autocomplete="new-password" enterkeyhint="done" data-error="reg-password-confirm-error" required>
            <span id="reg-password-confirm-error" class="nl-field-error" data-error-for="passwordConfirm" hidden></span>
          </div>

          <div class="space-y-1">
            <div class="flex items-start gap-2.5">
              <input id="reg-terms" name="acceptTerms" type="checkbox" class="mt-1 h-5 w-5 shrink-0" data-error="reg-terms-error" required>
              <label for="reg-terms" class="text-sm leading-snug">
                I accept the Netleft Terms of Use and Privacy Notice.
              </label>
            </div>
            <button type="button" id="reg-view-legal" class="nl-link-btn text-xs">Read Privacy Notice and Terms</button>
            <span id="reg-terms-error" class="nl-field-error block" data-error-for="acceptTerms" hidden></span>
          </div>

          <button type="submit" id="register-submit-btn" class="nl-btn nl-btn-primary w-full">Create account</button>
        </form>

        <div class="pt-2 border-t text-sm flex items-center justify-between" style="border-color: var(--nl-border);">
          <span style="color: var(--nl-text-muted);">Already have an account?</span>
          <button type="button" id="goto-login-btn" class="nl-link-btn">Sign in</button>
        </div>
      </div>
    </section>
  `;

  const form = container.querySelector('#register-form');
  const alertBox = container.querySelector('#register-form-alert');
  const submitBtn = container.querySelector('#register-submit-btn');
  const pwInput = container.querySelector('#reg-password');
  const togglePwBtn = container.querySelector('#reg-toggle-pw');

  togglePwBtn.addEventListener('click', () => {
    const showing = pwInput.type === 'text';
    pwInput.type = showing ? 'password' : 'text';
    togglePwBtn.setAttribute('aria-pressed', String(!showing));
    togglePwBtn.textContent = showing ? 'Show password' : 'Hide password';
  });

  container.querySelector('#reg-view-legal').addEventListener('click', () => ctx.openLegalModal());
  container.querySelector('#goto-login-btn').addEventListener('click', () => ctx.navigate('login'));

  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    alertBox.hidden = true;

    const email = form.email.value.trim();
    const currency = form.currency.value;
    const password = form.password.value;
    const passwordConfirm = form.passwordConfirm.value;
    const acceptTerms = form.acceptTerms.checked;

    if (password.length < 8 || !/[A-Za-z]/.test(password) || !/\d/.test(password)) {
      alertBox.textContent = 'Password must be at least 8 characters and include at least 1 letter and 1 digit.';
      alertBox.hidden = false;
      form.password.focus();
      return;
    }
    if (password !== passwordConfirm) {
      alertBox.textContent = 'Passwords do not match.';
      alertBox.hidden = false;
      form.passwordConfirm.focus();
      return;
    }
    if (!acceptTerms) {
      alertBox.textContent = 'Accept the Terms of Use and Privacy Notice to register.';
      alertBox.hidden = false;
      form.acceptTerms.focus();
      return;
    }

    submitBtn.disabled = true;
    submitBtn.textContent = 'Creating account...';
    try {
      const data = await apiRequest('/auth/register', {
        method: 'POST',
        body: { email, password, currency, acceptTerms: true },
        skipAuthRedirect: true
      });
      setAuthSession({ user: data.user, csrfToken: data.csrfToken });
      ctx.showToast('Account created. Welcome to Netleft.', 'success');
      await ctx.onAuthenticated();
    } catch (err) {
      const msg = applyFormErrors(form, err);
      alertBox.textContent = msg;
      alertBox.hidden = false;
    } finally {
      submitBtn.disabled = false;
      submitBtn.textContent = 'Create account';
    }
  });
}

function renderForgotPassword(container, ctx) {
  container.innerHTML = `
    <section class="max-w-md mx-auto py-4 md:py-8 space-y-6">
      <div class="nl-card space-y-5">
        <div class="space-y-1">
          <h1 class="text-2xl font-bold">Reset password with OTP</h1>
          <p class="text-sm" style="color: var(--nl-text-muted);">
            Request a 6-digit single-use code (valid for 20 minutes), then enter it with your new password.
          </p>
        </div>

        <div id="forgot-alert" class="nl-banner nl-banner-danger text-sm" role="alert" hidden></div>
        <div id="forgot-dev-otp" class="nl-banner nl-banner-warning text-sm" role="status" hidden></div>

        <form id="forgot-request-form" class="space-y-3" novalidate>
          <div class="nl-field">
            <label for="forgot-email" class="nl-label">Registered email address</label>
            <input id="forgot-email" name="email" type="email" class="nl-input" autocomplete="email" autocorrect="off" autocapitalize="none" spellcheck="false" enterkeyhint="done" required>
          </div>
          <button type="submit" id="send-otp-btn" class="nl-btn nl-btn-secondary w-full">Send reset OTP</button>
        </form>

        <hr style="border-color: var(--nl-border);">

        <form id="reset-password-form" class="space-y-4" novalidate>
          <div class="nl-field">
            <label for="reset-otp" class="nl-label">6-digit OTP</label>
            <input id="reset-otp" name="otp" type="text" inputmode="numeric" autocomplete="one-time-code" pattern="\\d{6}" maxlength="6" class="nl-input tabular-nums" placeholder="6-digit code" enterkeyhint="next" data-error="reset-otp-error" required>
            <span id="reset-otp-error" class="nl-field-error" data-error-for="otp" hidden></span>
          </div>

          <div class="nl-field">
            <label for="reset-new-pw" class="nl-label">New password</label>
            <span id="reset-pw-help" class="nl-help-text">At least 8 characters, with at least 1 letter and 1 digit.</span>
            <input id="reset-new-pw" name="newPassword" type="password" class="nl-input" autocomplete="new-password" minlength="8" pattern="(?=.*[A-Za-z])(?=.*\\d).{8,}" enterkeyhint="next" aria-describedby="reset-pw-help" data-error="reset-new-pw-error" required>
            <span id="reset-new-pw-error" class="nl-field-error" data-error-for="newPassword" hidden></span>
          </div>

          <div class="nl-field">
            <label for="reset-confirm-pw" class="nl-label">Confirm new password</label>
            <input id="reset-confirm-pw" name="confirmPassword" type="password" class="nl-input" autocomplete="new-password" enterkeyhint="done" required>
          </div>

          <button type="submit" id="reset-submit-btn" class="nl-btn nl-btn-primary w-full">Update password</button>
        </form>

        <div class="pt-2 border-t text-sm flex justify-end" style="border-color: var(--nl-border);">
          <button type="button" id="forgot-back-login" class="nl-link-btn">Back to sign in</button>
        </div>
      </div>
    </section>
  `;

  const reqForm = container.querySelector('#forgot-request-form');
  const resetForm = container.querySelector('#reset-password-form');
  const alertBox = container.querySelector('#forgot-alert');
  const devOtpBox = container.querySelector('#forgot-dev-otp');
  const sendBtn = container.querySelector('#send-otp-btn');
  const resetBtn = container.querySelector('#reset-submit-btn');

  container.querySelector('#forgot-back-login').addEventListener('click', () => ctx.navigate('login'));

  reqForm.addEventListener('submit', async (event) => {
    event.preventDefault();
    alertBox.hidden = true;
    devOtpBox.hidden = true;

    const email = reqForm.email.value.trim();
    if (!email) {
      alertBox.textContent = 'Enter your registered email address.';
      alertBox.hidden = false;
      return;
    }

    sendBtn.disabled = true;
    sendBtn.textContent = 'Sending OTP...';
    try {
      const data = await apiRequest('/auth/forgot-password', {
        method: 'POST',
        body: { email },
        skipAuthRedirect: true
      });
      ctx.showToast(data.message || 'If that email exists, a reset code was sent.', 'success');

      // Show devOtp banner ONLY when backend explicitly returns devOtp in non-SMTP fallback mode.
      if (data.devOtp) {
        devOtpBox.innerHTML = `
          <div>
            <strong>Fallback OTP (SMTP disabled):</strong>
            <span class="tabular-nums font-bold ml-1">${escapeHtml(data.devOtp)}</span>
          </div>
          <button type="button" id="fill-dev-otp-btn" class="nl-btn nl-btn-secondary nl-btn-sm">Fill OTP</button>
        `;
        devOtpBox.hidden = false;
        devOtpBox.querySelector('#fill-dev-otp-btn').addEventListener('click', () => {
          resetForm.otp.value = data.devOtp;
          resetForm.newPassword.focus();
        });
      }
    } catch (err) {
      alertBox.textContent = err.message;
      alertBox.hidden = false;
    } finally {
      sendBtn.disabled = false;
      sendBtn.textContent = 'Send reset OTP';
    }
  });

  resetForm.addEventListener('submit', async (event) => {
    event.preventDefault();
    alertBox.hidden = true;

    const email = reqForm.email.value.trim();
    const otp = resetForm.otp.value.trim();
    const newPassword = resetForm.newPassword.value;
    const confirmPassword = resetForm.confirmPassword.value;

    if (!email) {
      alertBox.textContent = 'Enter your email address above first.';
      alertBox.hidden = false;
      reqForm.email.focus();
      return;
    }
    if (!/^\d{6}$/.test(otp)) {
      alertBox.textContent = 'Enter the 6-digit numeric OTP code.';
      alertBox.hidden = false;
      resetForm.otp.focus();
      return;
    }
    if (newPassword !== confirmPassword) {
      alertBox.textContent = 'New passwords do not match.';
      alertBox.hidden = false;
      resetForm.confirmPassword.focus();
      return;
    }

    resetBtn.disabled = true;
    resetBtn.textContent = 'Updating...';
    try {
      const data = await apiRequest('/auth/reset-password', {
        method: 'POST',
        body: { email, otp, newPassword },
        skipAuthRedirect: true
      });
      ctx.showToast(data.message || 'Password updated. Sign in with your new password.', 'success');
      ctx.navigate('login', { initialNotice: 'Password updated. Sign in with your new password.' });
    } catch (err) {
      const msg = applyFormErrors(resetForm, err);
      alertBox.textContent = msg;
      alertBox.hidden = false;
    } finally {
      resetBtn.disabled = false;
      resetBtn.textContent = 'Update password';
    }
  });
}
