import { api } from '../api/client.js';
import { navigate } from '../app.js';
import { t } from '../utils/i18n.js';
import { confirmDialog } from '../components/dialogs.js';
import { authUrl } from '../utils/auth-url.js';

/**
 * Relationship consistency report. Each issue is one stored relationship row
 * (contact1 → contact2, type) which reads "contact2 is contact1's <type>".
 * Issues with suggest_swap come from the direction check (birth years and
 * the rest of the family say the row is reversed) and offer «Snu», which
 * flips the row in place (PUT /relationships/:id { swap: true }).
 */
export async function renderConsistencyReport() {
  const content = document.getElementById('app-content');
  content.innerHTML = `
    <div class="page-container">
      <div class="page-header">
        <button class="btn btn-link btn-back" id="btn-back"><i class="bi bi-arrow-left"></i></button>
        <h2><i class="bi bi-exclamation-triangle"></i> ${t('consistency.title')}</h2>
        <div></div>
      </div>
      <p class="text-muted small mb-3">${t('consistency.desc')}</p>
      <div id="consistency-list"><div class="loading">${t('app.loading')}</div></div>
    </div>
  `;

  document.getElementById('btn-back').addEventListener('click', () => navigate('/settings'));
  const el = document.getElementById('consistency-list');

  try {
    const { issues } = await api.get('/relationships/consistency');

    if (!issues.length) {
      el.innerHTML = emptyHtml();
      return;
    }

    el.innerHTML = `
      <p class="text-muted small mb-2" id="consistency-count">${t('consistency.found', { count: issues.length })}</p>
      ${issues.map(issueHtml).join('')}
    `;

    const updateCount = () => {
      const left = el.querySelectorAll('.consistency-issue').length;
      if (!left) { el.innerHTML = emptyHtml(); return; }
      el.querySelector('#consistency-count').textContent = t('consistency.found', { count: left });
    };

    el.querySelectorAll('.btn-swap').forEach(btn => {
      btn.addEventListener('click', async () => {
        btn.disabled = true;
        try {
          await api.put(`/relationships/${btn.dataset.relId}`, { swap: true });
          btn.closest('.consistency-issue').remove();
          updateCount();
        } catch (err) {
          btn.disabled = false;
          confirmDialog(err.message, { title: t('common.error'), confirmText: t('common.ok'), confirmClass: 'btn-primary' });
        }
      });
    });

    el.querySelectorAll('.btn-delete-rel').forEach(btn => {
      btn.addEventListener('click', async () => {
        if (!await confirmDialog(t('relationships.deleteConfirm'))) return;
        try {
          await api.delete(`/relationships/${btn.dataset.relId}`);
          btn.closest('.consistency-issue').remove();
          updateCount();
        } catch (err) {
          confirmDialog(err.message, { title: t('common.error'), confirmText: t('common.ok'), confirmClass: 'btn-primary' });
        }
      });
    });
  } catch (err) {
    el.innerHTML = `<div class="alert alert-danger">${escapeHtml(err.message)}</div>`;
  }
}

function emptyHtml() {
  return `<div class="empty-state"><i class="bi bi-check-circle"></i><p>${t('consistency.noIssues')}</p></div>`;
}

function chip(c) {
  const initials = `${c.first_name?.[0] || ''}${c.last_name?.[0] || ''}`;
  return `<a href="/contacts/${c.uuid}" data-link class="contact-chip">
    <span class="contact-chip-avatar">${c.avatar ? `<img src="${authUrl(c.avatar)}" alt="">` : `<span>${escapeHtml(initials)}</span>`}</span>
    ${escapeHtml(`${c.first_name} ${c.last_name || ''}`.trim())}
  </a>`;
}

function typeLabel(type) {
  const label = t(`relationships.types.${type}`);
  return (label && label !== `relationships.types.${type}` ? label : type).toLowerCase();
}

function reasonText(issue) {
  if (issue.reason) return t(`consistency.reasons.${issue.reason}`);
  if (issue.type === 'self') return t('consistency.reasons.self');
  if (issue.type === 'duplicate') return t('consistency.reasons.duplicate');
  return escapeHtml(issue.message || '');
}

function issueHtml(issue) {
  const sevClass = issue.severity === 'high' ? 'bg-danger' : issue.severity === 'medium' ? 'bg-warning text-dark' : 'bg-secondary';
  const type = typeLabel(issue.rel_type);
  return `
    <div class="settings-section glass-card mb-2 consistency-issue" data-rel-id="${issue.rel_id}">
      <div class="d-flex align-items-start gap-2">
        <span class="badge ${sevClass} badge-sm mt-1">${t(`consistency.severity.${issue.severity}`)}</span>
        <div class="flex-fill min-w-0">
          <div class="d-flex align-items-center flex-wrap gap-1">
            ${chip(issue.contact2)}
            <span class="small">${t('consistency.isTypeOf', { type: escapeHtml(type) })}</span>
            ${chip(issue.contact1)}
          </div>
          <div class="text-muted small mt-1">${reasonText(issue)}</div>
          ${issue.suggest_swap ? `
          <div class="small mt-1"><i class="bi bi-arrow-left-right"></i> ${t('consistency.afterSwap', {
            a: escapeHtml(`${issue.contact1.first_name} ${issue.contact1.last_name || ''}`.trim()),
            type: escapeHtml(type),
            b: escapeHtml(`${issue.contact2.first_name} ${issue.contact2.last_name || ''}`.trim()),
          })}</div>` : ''}
        </div>
        <div class="d-flex gap-1 flex-shrink-0">
          <button type="button" class="btn ${issue.suggest_swap ? 'btn-warning' : 'btn-outline-warning'} btn-sm btn-swap" data-rel-id="${issue.rel_id}" title="${t('relationships.swap')}">
            <i class="bi bi-arrow-left-right"></i>${issue.suggest_swap ? ` ${t('consistency.swap')}` : ''}
          </button>
          <button type="button" class="btn btn-outline-danger btn-sm btn-delete-rel" data-rel-id="${issue.rel_id}" title="${t('common.delete')}">
            <i class="bi bi-trash"></i>
          </button>
        </div>
      </div>
    </div>
  `;
}

function escapeHtml(str) {
  const div = document.createElement('div');
  div.textContent = str ?? '';
  return div.innerHTML.replace(/"/g, '&quot;');
}
