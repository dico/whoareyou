import { api } from '../api/client.js';
import { state, navigate } from '../app.js';
import { t } from '../utils/i18n.js';
import {
  passkeysSupported, anyPasskeyHere, rememberPasskeyHere, shouldOfferPasskey,
  snoozePasskeyOffer, stopPasskeyOffer, fetchPasskeyOptions, createPasskey,
} from '../utils/passkey.js';

export function renderLogin() {
  const app = document.getElementById('app');

  // A browser that has used a passkey before gets the passkey button first.
  const passkeyOk = passkeysSupported();
  const preferPasskey = passkeyOk && anyPasskeyHere();
  const passkeyButton = passkeyOk ? `
    <button type="button" class="btn ${preferPasskey ? 'btn-primary' : 'btn-outline-secondary'} w-100" id="btn-passkey-login">
      <i class="bi bi-fingerprint me-2"></i>${t('settings.signInWithPasskey')}
    </button>` : '';

  app.innerHTML = `
    <div class="auth-container">
      <div class="auth-card glass-card">
        <div class="auth-header">
          <img src="/img/logo-v3-people-circle.svg" alt="WhoareYou" class="auth-logo">
          <h1>${t('app.name')}</h1>
          <p>${t('app.tagline')}</p>
        </div>

        <div class="auth-tabs" id="auth-tabs">
          <button class="auth-tab active" data-tab="login">${t('auth.login')}</button>
          <button class="auth-tab" data-tab="register" id="register-tab">${t('auth.register')}</button>
        </div>

        <!-- Login form -->
        <form id="login-form" class="auth-form">
          ${preferPasskey ? `${passkeyButton}<div class="auth-divider"><span>${t('auth.orWithPassword')}</span></div>` : ''}
          <div class="form-floating mb-3">
            <input type="email" class="form-control" id="login-email" placeholder="${t('auth.email')}" required>
            <label for="login-email">${t('auth.email')}</label>
          </div>
          <div class="form-floating mb-3">
            <input type="password" class="form-control" id="login-password" placeholder="${t('auth.password')}" required>
            <label for="login-password">${t('auth.password')}</label>
          </div>
          <div id="login-error" class="alert alert-danger d-none"></div>
          <button type="submit" class="btn ${preferPasskey ? 'btn-outline-primary' : 'btn-primary'} w-100">${t('auth.login')}</button>
          <a href="#" class="d-none subtle-link small text-center d-block mt-2" id="forgot-password-link">${t('auth.forgotPassword')}</a>
          ${passkeyOk && !preferPasskey ? `<div class="auth-divider"><span>${t('auth.or')}</span></div>${passkeyButton}` : ''}
        </form>

        <!-- Register form -->
        <form id="register-form" class="auth-form d-none">
          <div class="row g-2 mb-3">
            <div class="col">
              <div class="form-floating">
                <input type="text" class="form-control" id="reg-first-name" placeholder="${t('auth.firstName')}" required>
                <label for="reg-first-name">${t('auth.firstName')}</label>
              </div>
            </div>
            <div class="col">
              <div class="form-floating">
                <input type="text" class="form-control" id="reg-last-name" placeholder="${t('auth.lastName')}" required>
                <label for="reg-last-name">${t('auth.lastName')}</label>
              </div>
            </div>
          </div>
          <div class="form-floating mb-3">
            <input type="email" class="form-control" id="reg-email" placeholder="${t('auth.email')}" required>
            <label for="reg-email">${t('auth.email')}</label>
          </div>
          <div class="form-floating mb-3">
            <input type="password" class="form-control" id="reg-password" placeholder="${t('auth.password')}" minlength="8" required>
            <label for="reg-password">${t('auth.passwordHint')}</label>
          </div>
          <div class="form-floating mb-3">
            <input type="text" class="form-control" id="reg-tenant" placeholder="${t('auth.tenantName')}">
            <label for="reg-tenant">${t('auth.tenantName')}</label>
          </div>
          <div id="register-error" class="alert alert-danger d-none"></div>
          <button type="submit" class="btn btn-primary w-100">${t('auth.createAccount')}</button>
        </form>

        <!-- Forgot password form -->
        <form id="forgot-form" class="auth-form d-none">
          <p class="text-muted small">${t('auth.forgotDesc')}</p>
          <div class="form-floating mb-3">
            <input type="email" class="form-control" id="forgot-email" placeholder="${t('auth.email')}" required>
            <label>${t('auth.email')}</label>
          </div>
          <div id="forgot-message" class="d-none mb-3"></div>
          <button type="submit" class="btn btn-primary w-100">${t('auth.sendResetLink')}</button>
          <a href="#" class="subtle-link small text-center d-block mt-2" id="forgot-back">${t('auth.backToLogin')}</a>
        </form>

        <!-- Reset password form (via URL token) -->
        <form id="reset-form" class="auth-form d-none">
          <p class="text-muted small">${t('auth.resetDesc')}</p>
          <div class="form-floating mb-3">
            <input type="password" class="form-control" id="reset-password" placeholder="${t('auth.passwordHint')}" required>
            <label>${t('auth.passwordHint')}</label>
          </div>
          <div id="reset-message" class="d-none mb-3"></div>
          <button type="submit" class="btn btn-primary w-100">${t('auth.resetPassword')}</button>
        </form>
      </div>
    </div>
  `;

  // Check for reset token in URL
  const urlParams = new URLSearchParams(window.location.search);
  const resetToken = urlParams.get('token');
  if (resetToken && window.location.pathname === '/reset-password') {
    document.getElementById('auth-tabs')?.classList.add('d-none');
    document.getElementById('login-form')?.classList.add('d-none');
    document.getElementById('reset-form')?.classList.remove('d-none');
  }

  // Check registration + password reset status
  fetch('/api/system/registration-status').then(r => r.json()).then(({ enabled, password_reset }) => {
    if (password_reset) {
      document.getElementById('forgot-password-link')?.classList.remove('d-none');
    }
    if (!enabled) {
      document.getElementById('register-tab')?.remove();
      document.getElementById('register-form')?.remove();
      document.getElementById('auth-tabs')?.classList.add('d-none');
    }
  }).catch(() => {});

  // Tab switching
  app.querySelectorAll('.auth-tab').forEach((tab) => {
    tab.addEventListener('click', () => {
      const target = tab.dataset.tab;
      app.querySelectorAll('.auth-tab').forEach((t) => t.classList.remove('active'));
      tab.classList.add('active');
      document.getElementById('login-form').classList.toggle('d-none', target !== 'login');
      document.getElementById('register-form').classList.toggle('d-none', target !== 'register');
    });
  });

  // Forgot password link
  document.getElementById('forgot-password-link')?.addEventListener('click', (e) => {
    e.preventDefault();
    document.getElementById('auth-tabs')?.classList.add('d-none');
    document.getElementById('login-form')?.classList.add('d-none');
    document.getElementById('forgot-form')?.classList.remove('d-none');
  });

  // Back to login from forgot
  document.getElementById('forgot-back')?.addEventListener('click', (e) => {
    e.preventDefault();
    document.getElementById('auth-tabs')?.classList.remove('d-none');
    document.getElementById('forgot-form')?.classList.add('d-none');
    document.getElementById('login-form')?.classList.remove('d-none');
    document.querySelectorAll('.auth-tab').forEach(t => t.classList.remove('active'));
    document.querySelector('[data-tab="login"]')?.classList.add('active');
  });

  // Forgot password submit
  document.getElementById('forgot-form')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const msgEl = document.getElementById('forgot-message');
    try {
      const result = await api.post('/auth/forgot-password', { email: document.getElementById('forgot-email').value.trim() });
      msgEl.className = 'alert alert-success small mb-3';
      msgEl.textContent = result.message;
    } catch (err) {
      msgEl.className = 'alert alert-danger small mb-3';
      msgEl.textContent = err.message;
    }
  });

  // Reset password submit (token from URL)
  document.getElementById('reset-form')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const msgEl = document.getElementById('reset-message');
    try {
      const result = await api.post('/auth/reset-password', {
        token: resetToken,
        password: document.getElementById('reset-password').value,
      });
      msgEl.className = 'alert alert-success small mb-3';
      msgEl.textContent = result.message;
      setTimeout(() => { window.location.href = '/login'; }, 2000);
    } catch (err) {
      msgEl.className = 'alert alert-danger small mb-3';
      msgEl.textContent = err.message;
    }
  });

  // Login
  document.getElementById('login-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const errorEl = document.getElementById('login-error');
    errorEl.classList.add('d-none');

    try {
      const data = await api.post('/auth/login', {
        email: document.getElementById('login-email').value,
        password: document.getElementById('login-password').value,
      });

      if (data.requires_2fa) {
        showCodePrompt({ mode: 'totp', challengeToken: data.challengeToken });
        return;
      }

      if (data.requires_email_code) {
        showCodePrompt({ mode: 'email', challengeToken: data.challengeToken, emailHint: data.email_hint });
        return;
      }

      if (data.requires_2fa_setup) {
        errorEl.textContent = t('settings.twoFactorSetupRequired');
        errorEl.classList.remove('d-none');
        return;
      }

      await finishLogin(data);
    } catch (err) {
      errorEl.textContent = err.message;
      errorEl.classList.remove('d-none');
    }
  });

  /**
   * Second login step: a code from the authenticator app (mode 'totp') or a
   * one-time code sent by email (mode 'email', used outside the home network
   * when no authenticator app is set up).
   */
  function showCodePrompt({ mode, challengeToken, emailHint = '' }) {
    const isEmail = mode === 'email';
    const form = replaceLoginStep('form');
    form.innerHTML = `
      <p class="text-center mb-3"><i class="bi ${isEmail ? 'bi-envelope-check' : 'bi-shield-lock'} auth-step-icon"></i></p>
      <p class="small text-center mb-3">${isEmail ? t('auth.emailCodeSent', { email: escapeHtml(emailHint) }) : t('settings.twoFactorRequired')}</p>
      <input type="text" class="form-control mb-3 text-center" id="totp-code"
        placeholder="${isEmail ? t('auth.emailCodePlaceholder') : t('settings.enterCode')}"
        maxlength="${isEmail ? 7 : 8}" inputmode="${isEmail ? 'numeric' : 'text'}" autocomplete="one-time-code">
      <div id="login-error" class="alert alert-danger d-none"></div>
      <div id="login-info" class="alert alert-success small d-none"></div>
      <button type="submit" class="btn btn-primary w-100">${t('settings.verify')}</button>
      ${isEmail ? `
        <div class="d-flex justify-content-between mt-2">
          <a href="#" class="subtle-link small" id="email-code-resend">${t('auth.emailCodeResend')}</a>
          <a href="/login" class="subtle-link small">${t('auth.backToLogin')}</a>
        </div>` : ''}
    `;

    const errorEl = document.getElementById('login-error');
    const infoEl = document.getElementById('login-info');
    setTimeout(() => document.getElementById('totp-code')?.focus(), 100);

    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      errorEl.classList.add('d-none');
      infoEl.classList.add('d-none');
      const code = document.getElementById('totp-code').value.replace(/\s+/g, '');
      if (!code) return;

      try {
        const data = await api.post(isEmail ? '/auth/2fa/email/verify' : '/auth/2fa/verify', { challengeToken, code });
        await finishLogin(data);
      } catch (err) {
        errorEl.textContent = err.message;
        errorEl.classList.remove('d-none');
      }
    });

    document.getElementById('email-code-resend')?.addEventListener('click', async (e) => {
      e.preventDefault();
      errorEl.classList.add('d-none');
      try {
        const data = await api.post('/auth/2fa/email/resend', { challengeToken });
        infoEl.textContent = t('auth.emailCodeResent', { email: data.email_hint });
        infoEl.classList.remove('d-none');
      } catch (err) {
        errorEl.textContent = err.message;
        errorEl.classList.remove('d-none');
      }
    });
  }

  /** Swap the login form for a new step (a fresh element drops the password step's handlers). */
  function replaceLoginStep(tag) {
    const step = document.createElement(tag);
    step.id = 'login-form';
    step.className = 'auth-form';
    document.getElementById('login-form').replaceWith(step);
    document.getElementById('auth-tabs')?.classList.add('d-none');
    return step;
  }

  async function finishLogin(data) {
    localStorage.setItem('token', data.token);
    if (data.refreshToken) localStorage.setItem('refreshToken', data.refreshToken);
    state.token = data.token;
    state.user = data.user;
    if (data.must_change_password) return navigate('/profile?change_password=1');
    if (await shouldOfferPasskey(data.user)) return showPasskeyOffer(data.user);
    navigate('/');
  }

  /**
   * After a password login on a device with Face ID / fingerprint / PIN
   * unlock: offer a passkey, plainly skippable. "Not now" waits 30 days,
   * "Don't ask again" stops it on this device; Profile → Security works any time.
   */
  function showPasskeyOffer(user) {
    const step = replaceLoginStep('div');
    step.classList.add('text-center');
    step.innerHTML = `
      <p class="mb-2"><i class="bi bi-fingerprint auth-step-icon"></i></p>
      <h2 class="auth-step-title">${t('auth.passkeyOfferTitle')}</h2>
      <p class="small mb-2">${t('auth.passkeyOfferText')}</p>
      <p class="text-muted small mb-3">${t('auth.passkeyOfferReassure')}</p>
      <div id="passkey-offer-msg" class="d-none"></div>
      <div id="passkey-offer-actions">
        <button type="button" class="btn btn-primary w-100" id="passkey-offer-yes">
          <i class="bi bi-fingerprint me-2"></i>${t('auth.passkeyOfferYes')}
        </button>
        <button type="button" class="btn btn-outline-secondary w-100 mt-2" id="passkey-offer-later">${t('auth.passkeyOfferLater')}</button>
        <a href="#" class="subtle-link small d-block mt-3" id="passkey-offer-never">${t('auth.passkeyOfferNever')}</a>
      </div>
    `;

    const msg = step.querySelector('#passkey-offer-msg');
    const actions = step.querySelector('#passkey-offer-actions');
    const yes = step.querySelector('#passkey-offer-yes');
    const say = (kind, text) => {
      msg.className = `alert alert-${kind} small text-start`;
      msg.textContent = text;
    };
    const finished = (text) => {
      say('success', text);
      actions.innerHTML = `<button type="button" class="btn btn-primary w-100">${t('auth.passkeyOfferContinue')}</button>`;
      const btn = actions.querySelector('button');
      btn.addEventListener('click', () => navigate('/'));
      btn.focus();
    };

    // Fetch the options now, so the tap opens the system dialog straight away.
    const prepare = () => fetchPasskeyOptions().then(o => ({ o, at: Date.now() })).catch(() => null);
    let prepared = prepare();

    yes.addEventListener('click', async () => {
      yes.disabled = true;
      msg.classList.add('d-none');
      try {
        const p = await prepared;
        const fresh = p && Date.now() - p.at < 4 * 60 * 1000; // server keeps the challenge 5 min
        const result = await createPasskey(user, fresh ? p.o : null);
        const button = t('settings.signInWithPasskey');
        if (result === 'created') return finished(t('auth.passkeyOfferDone', { button }));
        if (result === 'exists') return finished(t('auth.passkeyOfferExists', { button }));
        say('secondary', t('auth.passkeyOfferCancelled'));
      } catch (err) {
        say('warning', t('auth.passkeyOfferFailed', { error: err.message }));
        prepared = prepare();
      } finally {
        yes.disabled = false;
      }
    });

    step.querySelector('#passkey-offer-later').addEventListener('click', () => {
      snoozePasskeyOffer(user);
      navigate('/');
    });
    step.querySelector('#passkey-offer-never').addEventListener('click', (e) => {
      e.preventDefault();
      stopPasskeyOffer(user);
      navigate('/');
    });
  }

  // Register
  document.getElementById('register-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const errorEl = document.getElementById('register-error');
    errorEl.classList.add('d-none');

    try {
      const data = await api.post('/auth/register', {
        first_name: document.getElementById('reg-first-name').value,
        last_name: document.getElementById('reg-last-name').value,
        email: document.getElementById('reg-email').value,
        password: document.getElementById('reg-password').value,
        tenant_name: document.getElementById('reg-tenant').value || undefined,
      });

      localStorage.setItem('token', data.token);
      if (data.refreshToken) localStorage.setItem('refreshToken', data.refreshToken);
      state.token = data.token;
      state.user = data.user;
      navigate('/');
    } catch (err) {
      errorEl.textContent = err.message;
      errorEl.classList.remove('d-none');
    }
  });

  // Passkey login
  document.getElementById('btn-passkey-login')?.addEventListener('click', async () => {
    const errorEl = document.getElementById('login-error');
    errorEl.classList.add('d-none');
    try {
      const options = await api.post('/auth/passkey/login-options', {});
      const { startAuthentication } = SimpleWebAuthnBrowser;
      const credential = await startAuthentication({ optionsJSON: options });

      const data = await api.post('/auth/passkey/login', { credential, challenge: options.challenge });
      rememberPasskeyHere(data.user, credential.id);
      await finishLogin(data);
    } catch (err) {
      if (err.name !== 'NotAllowedError') {
        errorEl.textContent = err.message;
        errorEl.classList.remove('d-none');
      }
    }
  });
}

function escapeHtml(str) {
  return String(str ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}
