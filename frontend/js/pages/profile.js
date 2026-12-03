import { api } from '../api/client.js';
import { state, navigate } from '../app.js';
import { t, getLocale, setLocale } from '../utils/i18n.js';
import { renderNavbar } from '../components/navbar.js';
import { confirmDialog } from '../components/dialogs.js';
import { createPasskey, passkeyCredentialHere, forgetPasskeyHere } from '../utils/passkey.js';

export async function renderProfile() {
  const content = document.getElementById('app-content');
  const currentLocale = getLocale();

  content.innerHTML = `
    <div class="page-container">
      <div class="page-header">
        <h2>${t('nav.accountSettings')}</h2>
      </div>

      <div class="filter-tabs mb-3" id="profile-tabs">
        <button class="filter-tab active" data-tab="account"><i class="bi bi-person-circle me-1"></i>${t('settings.account')}</button>
        <button class="filter-tab" data-tab="security"><i class="bi bi-shield-check me-1"></i>${t('settings.security')}</button>
        <button class="filter-tab" data-tab="sessions"><i class="bi bi-laptop me-1"></i>${t('settings.activeSessions')}</button>
      </div>

      <!-- Account tab -->
      <div id="tab-account">
      <div class="settings-section glass-card">
        <h4><i class="bi bi-person-circle"></i> ${t('settings.account')}</h4>
        <div id="profile-view">
          <div class="settings-row">
            <span class="settings-label">${t('settings.name')}</span>
            <span>${state.user?.first_name} ${state.user?.last_name}</span>
          </div>
          <div class="settings-row">
            <span class="settings-label">${t('settings.email')}</span>
            <span>${state.user?.email}</span>
          </div>
          <div class="settings-row">
            <span class="settings-label">${t('settings.language')}</span>
            <select class="form-select form-select-sm" id="language-select" style="width:auto">
              <option value="en" ${currentLocale === 'en' ? 'selected' : ''}>English</option>
              <option value="nb" ${currentLocale === 'nb' ? 'selected' : ''}>Norsk bokmål</option>
            </select>
          </div>
          <div class="mt-3 d-flex gap-2">
            <button class="btn btn-outline-primary btn-sm" id="btn-edit-profile">
              <i class="bi bi-pencil me-1"></i>${t('settings.editProfile')}
            </button>
            <button class="btn btn-outline-secondary btn-sm" id="btn-change-password">
              <i class="bi bi-key me-1"></i>${t('settings.changePassword')}
            </button>
          </div>
        </div>

        <!-- Edit profile form (hidden) -->
        <form id="profile-edit-form" class="d-none">
          <div class="row g-2 mb-2">
            <div class="col">
              <div class="form-floating">
                <input type="text" class="form-control" id="edit-first-name" value="${escapeAttr(state.user?.first_name || '')}" required>
                <label>${t('auth.firstName')}</label>
              </div>
            </div>
            <div class="col">
              <div class="form-floating">
                <input type="text" class="form-control" id="edit-last-name" value="${escapeAttr(state.user?.last_name || '')}" required>
                <label>${t('auth.lastName')}</label>
              </div>
            </div>
          </div>
          <div class="form-floating mb-2">
            <input type="email" class="form-control" id="edit-email" value="${escapeAttr(state.user?.email || '')}" required>
            <label>${t('auth.email')}</label>
          </div>
          <div id="profile-edit-error" class="alert alert-danger d-none"></div>
          <div class="d-flex gap-2">
            <button type="submit" class="btn btn-primary btn-sm">${t('common.save')}</button>
            <button type="button" class="btn btn-outline-secondary btn-sm" id="btn-cancel-edit">${t('common.cancel')}</button>
          </div>
        </form>

        <!-- Change password form (hidden) -->
        <form id="password-form" class="d-none">
          <div class="form-floating mb-2">
            <input type="password" class="form-control" id="current-password" required>
            <label>${t('settings.currentPassword')}</label>
          </div>
          <div class="form-floating mb-2">
            <input type="password" class="form-control" id="new-password" minlength="8" required>
            <label>${t('settings.newPassword')}</label>
          </div>
          <div id="password-error" class="alert alert-danger d-none"></div>
          <div class="d-flex gap-2">
            <button type="submit" class="btn btn-primary btn-sm">${t('settings.changePassword')}</button>
            <button type="button" class="btn btn-outline-secondary btn-sm" id="btn-cancel-password">${t('common.cancel')}</button>
          </div>
        </form>
      </div>

      <!-- Sensitive content mode -->
      <div class="settings-section glass-card">
        <h4><i class="bi bi-eye-slash"></i> ${t('sensitive.title')}</h4>
        <p class="text-muted small">${t('sensitive.desc')}</p>
        <div class="d-flex align-items-center gap-3 flex-wrap">
          <div class="form-check form-switch m-0">
            <input class="form-check-input" type="checkbox" id="sensitive-toggle"
              ${state.user?.show_sensitive ? 'checked' : ''}>
            <label class="form-check-label" for="sensitive-toggle">${t('sensitive.show')}</label>
          </div>
          <select class="form-select form-select-sm" id="sensitive-duration" style="width:auto"
            ${state.user?.show_sensitive ? 'disabled' : ''}>
            <option value="240">${t('sensitive.duration_4h')}</option>
            <option value="midnight">${t('sensitive.duration_midnight')}</option>
            <option value="10080">${t('sensitive.duration_1w')}</option>
            <option value="forever">${t('sensitive.duration_forever')}</option>
          </select>
          <span class="text-muted small" id="sensitive-status"></span>
        </div>
      </div>

      <!-- Households -->
      <div class="settings-section glass-card">
        <h4><i class="bi bi-house-door"></i> ${t('settings.households')}</h4>
        <div id="tenant-list"><div class="loading small">${t('app.loading')}</div></div>
      </div>

      </div>

      <!-- Security tab (2FA + passkeys) -->
      <div id="tab-security" class="d-none">
      <div class="settings-section glass-card">
        <h4><i class="bi bi-shield-check"></i> ${t('settings.twoFactor')}</h4>
        <p class="text-muted small">${t('settings.twoFactorDesc')}</p>
        <div id="totp-status" class="mt-2">
          <div class="loading small">${t('app.loading')}</div>
        </div>
      </div>
      <div class="settings-section glass-card">
        <h4><i class="bi bi-fingerprint"></i> ${t('settings.passkeys')}</h4>
        <p class="text-muted small">${t('settings.passkeysDesc')}</p>
        <div id="passkeys-list" class="mt-2">
          <div class="loading small">${t('app.loading')}</div>
        </div>
      </div>
      </div>

      <!-- Sessions tab -->
      <div id="tab-sessions" class="d-none">
      <div class="settings-section glass-card">
        <h4><i class="bi bi-laptop"></i> ${t('settings.activeSessions')}</h4>
        <p class="text-muted small">${t('settings.sessionsDesc')}</p>
        <div id="sessions-list" class="mt-2">
          <div class="loading small">${t('app.loading')}</div>
        </div>
        <button class="btn btn-outline-danger btn-sm mt-2 d-none" id="btn-revoke-all">
          <i class="bi bi-box-arrow-right me-1"></i>${t('settings.revokeAllSessions')}
        </button>
      </div>
      </div>

    </div>
  `;

  // ── Sessions (must be before tab handler) ──
  async function loadSessions() {
    try {
      const { sessions } = await api.get('/auth/sessions');
      const list = document.getElementById('sessions-list');
      if (!list) return;

      if (!sessions.length) {
        list.innerHTML = `<p class="text-muted small">${t('settings.noSessions')}</p>`;
        return;
      }

      list.innerHTML = sessions.map(s => {
        const icon = s.device_label?.toLowerCase().includes('mobile') ? 'phone' :
                     s.device_label?.toLowerCase().includes('tablet') ? 'tablet' : 'laptop';
        const timeAgo = formatTimeAgo(s.last_activity_at);
        const countryFlag = s.country_code && s.country_code !== 'LOCAL'
          ? `<img src="/img/flags/${s.country_code.toLowerCase()}.svg" alt="${s.country_code}" style="width:16px;height:12px;margin-right:4px;vertical-align:middle">`
          : '';
        return `
          <div class="session-item ${s.is_current ? 'session-current' : ''}">
            <div class="session-icon"><i class="bi bi-${icon}"></i></div>
            <div class="session-info">
              <div class="session-device">${s.device_label || t('settings.unknownDevice')}</div>
              <div class="session-meta">${countryFlag}${s.ip_address || ''} · ${timeAgo}</div>
            </div>
            ${s.is_current
              ? `<span class="badge bg-primary">${t('settings.thisDevice')}</span>`
              : `<button class="btn btn-outline-danger btn-sm btn-revoke-session" data-uuid="${s.uuid}">${t('settings.revoke')}</button>`
            }
          </div>
        `;
      }).join('');

      if (sessions.length > 1) {
        document.getElementById('btn-revoke-all')?.classList.remove('d-none');
      }

      list.querySelectorAll('.btn-revoke-session').forEach(btn => {
        btn.addEventListener('click', async () => {
          await api.delete(`/auth/sessions/${btn.dataset.uuid}`);
          loadSessions();
        });
      });
    } catch {
      const el = document.getElementById('sessions-list');
      if (el) el.innerHTML = '';
    }
  }

  document.getElementById('btn-revoke-all')?.addEventListener('click', async () => {
    if (await confirmDialog(t('settings.revokeAllConfirm'), { title: t('settings.security'), confirmText: t('settings.revokeAllSessions') })) {
      await api.delete('/auth/sessions');
      loadSessions();
    }
  });

  // Tab switching
  document.getElementById('profile-tabs').addEventListener('click', (e) => {
    const tab = e.target.closest('.filter-tab');
    if (!tab) return;
    document.querySelectorAll('#profile-tabs .filter-tab').forEach(t => t.classList.remove('active'));
    tab.classList.add('active');
    ['account', 'security', 'sessions'].forEach(id => {
      document.getElementById(`tab-${id}`)?.classList.toggle('d-none', id !== tab.dataset.tab);
    });
    if (tab.dataset.tab === 'sessions' && !document.getElementById('sessions-list').dataset.loaded) {
      document.getElementById('sessions-list').dataset.loaded = 'true';
      loadSessions();
    }
  });

  // Sensitive content toggle
  const sensitiveToggle = document.getElementById('sensitive-toggle');
  const sensitiveDuration = document.getElementById('sensitive-duration');
  const sensitiveStatus = document.getElementById('sensitive-status');
  const renderSensitiveStatus = () => {
    if (state.user?.show_sensitive && state.user?.sensitive_until) {
      const until = new Date(state.user.sensitive_until);
      // "Forever" is sentinel: > 5 years out
      const fiveYearsFromNow = Date.now() + 5 * 365 * 24 * 60 * 60 * 1000;
      if (until.getTime() > fiveYearsFromNow) {
        sensitiveStatus.textContent = t('sensitive.activeForever');
      } else {
        sensitiveStatus.textContent = t('sensitive.activeUntil', {
          time: until.toLocaleString(getLocale() === 'nb' ? 'nb-NO' : 'en-GB', { dateStyle: 'short', timeStyle: 'short' }),
        });
      }
    } else {
      sensitiveStatus.textContent = '';
    }
  };
  renderSensitiveStatus();
  sensitiveToggle.addEventListener('change', async (e) => {
    const enabled = e.target.checked;
    let durationMinutes = 240;
    if (enabled) {
      const v = sensitiveDuration.value;
      if (v === 'midnight') {
        const now = new Date();
        const midnight = new Date(now);
        midnight.setHours(24, 0, 0, 0);
        durationMinutes = Math.max(1, Math.round((midnight - now) / 60000));
      } else if (v === 'forever') {
        durationMinutes = 60 * 24 * 365 * 50; // 50 years
      } else {
        durationMinutes = parseInt(v, 10) || 240;
      }
    }
    try {
      const res = await api.post('/auth/sensitive-mode', { enabled, durationMinutes });
      if (state.user) {
        state.user.show_sensitive = res.show_sensitive;
        state.user.sensitive_until = res.sensitive_until;
      }
      sensitiveDuration.disabled = enabled;
      renderSensitiveStatus();
      renderNavbar();
    } catch (err) {
      sensitiveToggle.checked = !enabled;
      alert(err.message || 'Failed to toggle');
    }
  });

  // Language switcher
  document.getElementById('language-select').addEventListener('change', async (e) => {
    const locale = e.target.value;
    localStorage.setItem('locale', locale);
    try {
      await api.patch('/auth/language', { language: locale });
      if (state.user) state.user.language = locale;
    } catch {}
    await setLocale(locale);
    renderNavbar();
    renderProfile();
  });

  // Edit profile
  document.getElementById('btn-edit-profile').addEventListener('click', () => {
    document.getElementById('profile-view').classList.add('d-none');
    document.getElementById('profile-edit-form').classList.remove('d-none');
    document.getElementById('edit-first-name').focus();
  });

  document.getElementById('btn-cancel-edit').addEventListener('click', () => {
    document.getElementById('profile-view').classList.remove('d-none');
    document.getElementById('profile-edit-form').classList.add('d-none');
  });

  document.getElementById('profile-edit-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const errorEl = document.getElementById('profile-edit-error');
    errorEl.classList.add('d-none');
    try {
      const { user } = await api.put('/auth/profile', {
        first_name: document.getElementById('edit-first-name').value,
        last_name: document.getElementById('edit-last-name').value,
        email: document.getElementById('edit-email').value,
      });
      state.user = { ...state.user, ...user };
      renderNavbar();
      renderProfile();
    } catch (err) {
      errorEl.textContent = err.message;
      errorEl.classList.remove('d-none');
    }
  });

  // Change password
  document.getElementById('btn-change-password').addEventListener('click', () => {
    document.getElementById('profile-view').classList.add('d-none');
    document.getElementById('password-form').classList.remove('d-none');
    document.getElementById('current-password').focus();
  });

  // Auto-open password form if redirected from login
  if (new URLSearchParams(window.location.search).get('change_password')) {
    document.getElementById('profile-view').classList.add('d-none');
    document.getElementById('password-form').classList.remove('d-none');
    document.getElementById('password-form').insertAdjacentHTML('afterbegin',
      `<div class="alert alert-warning small mb-3">${t('auth.mustChangePassword')}</div>`);
    document.getElementById('current-password').focus();
    window.history.replaceState({}, '', '/profile');
  }

  document.getElementById('btn-cancel-password').addEventListener('click', () => {
    document.getElementById('profile-view').classList.remove('d-none');
    document.getElementById('password-form').classList.add('d-none');
  });

  document.getElementById('password-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const errorEl = document.getElementById('password-error');
    errorEl.classList.add('d-none');
    try {
      await api.post('/auth/change-password', {
        current_password: document.getElementById('current-password').value,
        new_password: document.getElementById('new-password').value,
      });
      await confirmDialog(t('settings.passwordChanged'), {
        title: t('settings.changePassword'),
        confirmText: t('common.ok'),
        confirmClass: 'btn-primary',
      });
      renderProfile();
    } catch (err) {
      errorEl.textContent = err.message;
      errorEl.classList.remove('d-none');
    }
  });

  // ── Households ──
  loadTenants();

  async function loadTenants() {
    const el = document.getElementById('tenant-list');
    try {
      const { tenants, current_uuid } = await api.get('/auth/my-tenants');
      if (tenants.length <= 1) {
        el.innerHTML = `<p class="text-muted small">${t('settings.singleHousehold')}</p>`;
        return;
      }
      el.innerHTML = tenants.map(tn => `
        <div class="d-flex align-items-center gap-2 py-2 px-2 rounded ${tn.uuid === current_uuid ? 'tenant-active' : ''}">
          <i class="bi bi-house-door${tn.uuid === current_uuid ? '-fill text-primary' : ''}"></i>
          <span class="flex-fill">${tn.name}</span>
          <span class="badge bg-light text-muted badge-sm">${tn.role}</span>
          ${tn.uuid !== current_uuid
            ? `<button class="btn btn-outline-primary btn-sm btn-switch-tenant" data-uuid="${tn.uuid}" data-name="${tn.name}">${t('settings.switchTo')}</button>`
            : ''}
        </div>
      `).join('');

      el.querySelectorAll('.btn-switch-tenant').forEach(btn => {
        btn.addEventListener('click', async () => {
          try {
            const { token } = await api.post('/auth/switch-tenant', { tenant_uuid: btn.dataset.uuid });
            localStorage.setItem('token', token);
            window.location.href = '/';
          } catch (err) {
            confirmDialog(err.message, { title: t('common.error'), confirmText: t('common.ok'), confirmClass: 'btn-primary' });
          }
        });
      });
    } catch { el.innerHTML = ''; }
  }

  // ── 2FA ──
  load2faStatus();

  async function load2faStatus() {
    const el = document.getElementById('totp-status');
    try {
      const { enabled } = await api.get('/auth/2fa/status');

      if (enabled) {
        el.innerHTML = `
          <div class="d-flex align-items-center gap-2 mb-2">
            <span class="badge bg-success"><i class="bi bi-check-circle me-1"></i>${t('settings.twoFactorEnabled')}</span>
          </div>
          <button class="btn btn-outline-danger btn-sm" id="btn-disable-2fa">
            <i class="bi bi-x-circle me-1"></i>${t('settings.disable2fa')}
          </button>
        `;

        document.getElementById('btn-disable-2fa').addEventListener('click', async () => {
          const password = await promptPassword();
          if (!password) return;
          try {
            await api.post('/auth/2fa/disable', { password });
            load2faStatus();
          } catch (err) {
            confirmDialog(err.message, { title: t('common.error'), confirmText: t('common.ok'), confirmClass: 'btn-primary' });
          }
        });
      } else {
        el.innerHTML = `
          <div class="d-flex align-items-center gap-2 mb-2">
            <span class="badge bg-secondary">${t('settings.twoFactorDisabled')}</span>
          </div>
          <button class="btn btn-outline-primary btn-sm" id="btn-enable-2fa">
            <i class="bi bi-key me-1"></i>${t('settings.enable2fa')}
          </button>
          <div id="totp-setup" class="d-none mt-3"></div>
        `;

        document.getElementById('btn-enable-2fa').addEventListener('click', async () => {
          try {
            const { qrCode, secret } = await api.post('/auth/2fa/setup', {});
            const setupEl = document.getElementById('totp-setup');
            setupEl.classList.remove('d-none');
            setupEl.innerHTML = `
              <p class="small">${t('settings.scanQrCode')}</p>
              <img src="${qrCode}" alt="QR Code" class="mb-2" style="border-radius:var(--radius-sm)">
              <p class="small">${t('settings.manualKey')} <code>${secret}</code></p>
              <div class="d-flex gap-2 align-items-center">
                <input type="text" class="form-control form-control-sm" id="totp-verify-code"
                  placeholder="${t('settings.enterCode')}" maxlength="8" style="max-width:180px" autofocus>
                <button class="btn btn-primary btn-sm" id="btn-verify-totp">${t('settings.verify')}</button>
              </div>
              <div id="totp-setup-error" class="text-danger small mt-1 d-none"></div>
            `;

            document.getElementById('btn-verify-totp').addEventListener('click', async () => {
              const code = document.getElementById('totp-verify-code').value.trim();
              const errEl = document.getElementById('totp-setup-error');
              errEl.classList.add('d-none');
              if (!code) return;
              try {
                const { backupCodes } = await api.post('/auth/2fa/enable', { code });
                setupEl.innerHTML = `
                  <div class="alert alert-warning">
                    <strong><i class="bi bi-exclamation-triangle me-1"></i>${t('settings.backupCodes')}</strong>
                    <p class="small mb-2">${t('settings.backupCodesDesc')}</p>
                    <div class="backup-codes">${backupCodes.map(c => `<code>${c}</code>`).join(' ')}</div>
                  </div>
                  <button class="btn btn-primary btn-sm" id="btn-backup-done">${t('settings.backupCodesSaved')}</button>
                `;
                document.getElementById('btn-backup-done').addEventListener('click', () => load2faStatus());
              } catch (err) {
                errEl.textContent = err.message;
                errEl.classList.remove('d-none');
              }
            });

            document.getElementById('totp-verify-code').addEventListener('keydown', (e) => {
              if (e.key === 'Enter') document.getElementById('btn-verify-totp').click();
            });
          } catch (err) {
            confirmDialog(err.message, { title: t('common.error'), confirmText: t('common.ok'), confirmClass: 'btn-primary' });
          }
        });
      }
    } catch {
      el.innerHTML = '';
    }
  }

  async function promptPassword() {
    return new Promise((resolve) => {
      const id = 'pwd-' + Date.now();
      const html = `
        <div class="modal fade" id="${id}" tabindex="-1">
          <div class="modal-dialog modal-sm modal-dialog-centered">
            <div class="modal-content glass-card">
              <div class="modal-header"><h5 class="modal-title">${t('settings.disable2faConfirm')}</h5></div>
              <div class="modal-body">
                <input type="password" class="form-control" id="${id}-pw" placeholder="${t('auth.password')}" autofocus>
              </div>
              <div class="modal-footer">
                <button type="button" class="btn btn-outline-secondary btn-sm" data-bs-dismiss="modal">${t('common.cancel')}</button>
                <button type="button" class="btn btn-danger btn-sm" id="${id}-ok">${t('settings.disable2fa')}</button>
              </div>
            </div>
          </div>
        </div>
      `;
      document.body.insertAdjacentHTML('beforeend', html);
      const modalEl = document.getElementById(id);
      const modal = new bootstrap.Modal(modalEl);
      document.getElementById(`${id}-ok`).addEventListener('click', () => {
        const pw = document.getElementById(`${id}-pw`).value;
        modal.hide();
        resolve(pw || null);
      });
      modalEl.addEventListener('hidden.bs.modal', () => { modalEl.remove(); resolve(null); }, { once: true });
      modalEl.addEventListener('shown.bs.modal', () => document.getElementById(`${id}-pw`).focus());
      modal.show();
    });
  }

  // ── Passkeys ──
  loadPasskeys();

  async function loadPasskeys() {
    const el = document.getElementById('passkeys-list');
    const isHttps = location.protocol === 'https:' || location.hostname === 'localhost';

    if (!window.PublicKeyCredential) {
      el.innerHTML = `<p class="text-muted small">${t('settings.passkeyNotSupported')}</p>`;
      return;
    }

    if (!isHttps) {
      el.innerHTML = `<p class="text-muted small">${t('settings.passkeyRequiresHttps')}</p>`;
      return;
    }

    try {
      const { passkeys } = await api.get('/auth/passkeys');
      const here = passkeyCredentialHere(state.user);

      let html = '';
      if (passkeys.length) {
        html += passkeys.map(pk => `
          <div class="session-item">
            <div class="session-icon"><i class="bi bi-fingerprint"></i></div>
            <div class="session-info">
              <div class="session-device">${escapeAttr(pk.device_name || 'Passkey')}
                ${here && pk.credential_id === here ? `<span class="badge bg-primary ms-1">${t('settings.thisDevice')}</span>` : ''}
              </div>
              <div class="session-meta">${pk.last_used_at ? formatTimeAgo(pk.last_used_at) : t('settings.never')}</div>
            </div>
            <button class="btn btn-outline-danger btn-sm btn-delete-passkey" data-id="${pk.id}" data-credential="${escapeAttr(pk.credential_id || '')}">${t('common.delete')}</button>
          </div>
        `).join('');
      } else {
        html += `<p class="text-muted small mb-2">${t('settings.noPasskeys')}</p>`;
      }

      html += `
        <button class="btn btn-outline-primary btn-sm mt-2" id="btn-add-passkey">
          <i class="bi bi-fingerprint me-1"></i>${t('settings.addPasskey')}
        </button>
      `;

      el.innerHTML = html;

      // Delete passkey
      el.querySelectorAll('.btn-delete-passkey').forEach(btn => {
        btn.addEventListener('click', async () => {
          if (await confirmDialog(t('settings.deletePasskeyConfirm'), { title: t('settings.deletePasskey') })) {
            await api.delete(`/auth/passkeys/${btn.dataset.id}`);
            if (btn.dataset.credential && btn.dataset.credential === passkeyCredentialHere(state.user)) {
              forgetPasskeyHere(state.user);
            }
            loadPasskeys();
          }
        });
      });

      // Register new passkey (named after the device automatically)
      document.getElementById('btn-add-passkey').addEventListener('click', async () => {
        try {
          const result = await createPasskey(state.user);
          if (result === 'cancelled') return;
          await confirmDialog(t(result === 'exists' ? 'settings.passkeyExistsHere' : 'settings.passkeyRegistered'), {
            title: t('settings.passkeys'),
            confirmText: t('common.ok'),
            confirmClass: 'btn-primary',
          });
          loadPasskeys();
        } catch (err) {
          confirmDialog(err.message, { title: t('common.error'), confirmText: t('common.ok'), confirmClass: 'btn-primary' });
        }
      });
    } catch {
      el.innerHTML = '';
    }
  }
}

function formatTimeAgo(dateStr) {
  const diff = Date.now() - new Date(dateStr).getTime();
  const mins = Math.floor(diff / 60000);
  if (mins < 1) return 'just now';
  if (mins < 60) return `${mins}m ago`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.floor(hours / 24);
  return `${days}d ago`;
}

function escapeAttr(str) {
  return (str || '').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}
