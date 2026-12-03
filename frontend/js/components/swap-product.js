import { api } from '../api/client.js';
import { t, formatDate } from '../utils/i18n.js';
import { authUrl } from '../utils/auth-url.js';
import { createProductPicker } from './product-picker.js';

/**
 * «Bytt produkt» — point ONE gift at another product.
 *
 * Imported or quickly registered gifts often share a generic product
 * ("Genser", "Bok"). When you later know exactly what it was, this swaps the
 * product on that single gift; every other gift keeps the generic one.
 *
 * The new product can be:
 *   - an existing product (search),
 *   - a new product from a typed name or a pasted shop link (scraped),
 *   - a new product from a photo taken with the phone camera.
 *
 * On success it fires `gift-updated` and `product-updated` on document so
 * open pages can refresh.
 *
 * @param {object} opts
 * @param {object} opts.order - Gift: { uuid, title, event_name?, event_date?, created_at?, givers?, recipients? }
 * @param {object} [opts.current] - Current product: { uuid, name, image_url }
 * @param {number} [opts.sharedCount=0] - How many OTHER gifts use the current product
 * @returns {Promise<{uuid: string, name: string}|null>} New product, or null if cancelled
 */
export function showSwapProductModal({ order, current = null, sharedCount = 0 }) {
  return new Promise((resolve) => {
    const mid = 'swap-product-' + Date.now();
    let result = null;
    let photo = null;
    let photoUrl = null;
    let selectedHasImage = false;
    // A product created by an earlier attempt that then failed (e.g. on the
    // photo upload) — reused on retry so we don't create duplicates.
    let createdEarlier = null;

    const meta = [
      order.event_name ? esc(order.event_name) : '',
      order.event_date || order.created_at ? formatDate(order.event_date || order.created_at) : '',
      order.givers?.length ? `${t('gifts.from')} ${esc(names(order.givers))}` : '',
      order.recipients?.length ? `${t('gifts.to')} ${esc(names(order.recipients))}` : '',
    ].filter(Boolean).join(' · ');

    const sharedText = sharedCount === 1
      ? t('gifts.swapSharedOne', { name: esc(current?.name || order.title) })
      : sharedCount > 1
        ? t('gifts.swapSharedMany', { name: esc(current?.name || order.title), count: sharedCount })
        : '';

    document.body.insertAdjacentHTML('beforeend', `
      <div class="modal fade" id="${mid}" tabindex="-1">
        <div class="modal-dialog modal-dialog-centered">
          <div class="modal-content">
            <div class="modal-header">
              <h5 class="modal-title">${t('gifts.swapProduct')}</h5>
              <button type="button" class="btn-close" data-bs-dismiss="modal"></button>
            </div>
            <form id="${mid}-form" autocomplete="off">
              <div class="modal-body">
                <div class="swap-product-current">
                  <span class="swap-product-thumb">${thumbHtml(current?.image_url)}</span>
                  <div class="min-w-0">
                    <div class="fw-medium">${esc(order.title)}</div>
                    ${meta ? `<div class="text-muted small">${meta}</div>` : ''}
                  </div>
                </div>
                <p class="text-muted small mb-3">${t('gifts.swapOnlyThis')}${sharedText ? ` ${sharedText}` : ''}</p>

                <label class="form-label" for="${mid}-picker-input">${t('gifts.swapNewProduct')}</label>
                <div id="${mid}-picker"></div>
                <div class="form-text">${t('gifts.swapPickerHint')}</div>

                <div class="swap-product-photo" id="${mid}-photo-area">
                  <input type="file" accept="image/*" capture="environment" class="d-none" id="${mid}-camera">
                  <input type="file" accept="image/*" class="d-none" id="${mid}-file">
                  <div class="d-flex flex-wrap gap-2 align-items-center" id="${mid}-photo-buttons">
                    <button type="button" class="btn btn-outline-secondary btn-sm" id="${mid}-camera-btn">
                      <i class="bi bi-camera me-1"></i>${t('gifts.takePhoto')}
                    </button>
                    <button type="button" class="btn btn-link btn-sm" id="${mid}-file-btn">
                      <i class="bi bi-image me-1"></i>${t('gifts.choosePhoto')}
                    </button>
                  </div>
                  <div class="swap-product-preview d-none" id="${mid}-preview">
                    <img alt="" id="${mid}-preview-img">
                    <div class="small">
                      <div class="text-muted">${t('gifts.swapPhotoHint')}</div>
                      <button type="button" class="btn btn-link btn-sm text-danger p-0" id="${mid}-photo-remove">
                        <i class="bi bi-x-lg me-1"></i>${t('gifts.removePhoto')}
                      </button>
                    </div>
                  </div>
                </div>

                <div class="alert alert-danger small d-none mt-3 mb-0" id="${mid}-error"></div>
              </div>
              <div class="modal-footer">
                <button type="button" class="btn btn-outline-secondary btn-sm" data-bs-dismiss="modal">${t('common.cancel')}</button>
                <button type="submit" class="btn btn-primary btn-sm" id="${mid}-save">
                  <i class="bi bi-arrow-left-right me-1"></i>${t('gifts.swapProduct')}
                </button>
              </div>
            </form>
          </div>
        </div>
      </div>
    `);

    const modalEl = document.getElementById(mid);
    const modal = new bootstrap.Modal(modalEl);
    const $ = (suffix) => document.getElementById(`${mid}-${suffix}`);

    modalEl.addEventListener('hidden.bs.modal', () => {
      if (photoUrl) URL.revokeObjectURL(photoUrl);
      modalEl.remove();
      resolve(result);
    }, { once: true });

    const picker = createProductPicker($('picker'), (product) => {
      // An existing product that already has a picture keeps it — a photo
      // would overwrite the image every other gift of that product shows.
      selectedHasImage = !!(product?.uuid && product.image_url);
      if (selectedHasImage) clearPhoto();
      $('photo-area').classList.toggle('d-none', selectedHasImage);
      hideError();
    }, { deferCreate: true, placeholder: t('gifts.swapPickerPlaceholder') });
    const pickerInput = $('picker').querySelector('.product-picker-input');
    pickerInput.id = `${mid}-picker-input`;
    pickerInput.classList.remove('form-control-sm');
    // Typing after a pick drops the selection — show the photo option again.
    pickerInput.addEventListener('input', () => {
      if (selectedHasImage) {
        selectedHasImage = false;
        $('photo-area').classList.remove('d-none');
      }
    });

    $('camera-btn').addEventListener('click', () => $('camera').click());
    $('file-btn').addEventListener('click', () => $('file').click());
    for (const input of [$('camera'), $('file')]) {
      input.addEventListener('change', () => {
        const file = input.files?.[0];
        input.value = '';
        if (!file) return;
        if (!file.type.startsWith('image/')) { showError(t('gifts.swapNotImage')); return; }
        setPhoto(file);
      });
    }
    $('photo-remove').addEventListener('click', clearPhoto);

    $('form').addEventListener('submit', async (e) => {
      e.preventDefault();
      hideError();
      const saveBtn = $('save');
      const sel = picker.getSelected();

      if (sel?.uuid && sel.uuid === current?.uuid) { showError(t('gifts.swapSameProduct')); return; }
      if (!sel?.uuid && !(sel?.title || '').trim() && !photo) { showError(t('gifts.swapNeedProduct')); return; }

      saveBtn.disabled = true;
      saveBtn.innerHTML = `<span class="spinner-border spinner-border-sm me-1"></span>${t('gifts.swapSaving')}`;
      try {
        let target;
        if (sel?.uuid) {
          target = { uuid: sel.uuid, name: sel.title };
        } else {
          // New product: typed name / scraped link, or just the gift's own
          // title when only a photo was given.
          const name = (sel?.title || '').trim() || order.title;
          const draft = { name, url: sel?.url || null, image_url: sel?.image_url || null, default_price: sel?.price || null };
          const key = JSON.stringify(draft);
          if (createdEarlier?.key === key) {
            target = createdEarlier.target;
          } else {
            const { product } = await api.post('/gifts/products', draft);
            target = { uuid: product.uuid, name: product.name };
            createdEarlier = { key, target };
          }
        }

        if (photo) {
          const fd = new FormData();
          fd.append('image', photo);
          await api.upload(`/gifts/products/${target.uuid}/image`, fd);
        }

        await api.put(`/gifts/orders/${order.uuid}`, { product_uuid: target.uuid, title: target.name });

        result = target;
        document.dispatchEvent(new CustomEvent('gift-updated', { detail: { uuid: order.uuid } }));
        document.dispatchEvent(new CustomEvent('product-updated'));
        modal.hide();
      } catch (err) {
        showError(err.message || t('common.error'));
        saveBtn.disabled = false;
        saveBtn.innerHTML = `<i class="bi bi-arrow-left-right me-1"></i>${t('gifts.swapProduct')}`;
      }
    });

    modal.show();
    modalEl.addEventListener('shown.bs.modal', () => pickerInput.focus(), { once: true });

    function setPhoto(file) {
      if (photoUrl) URL.revokeObjectURL(photoUrl);
      photo = file;
      photoUrl = URL.createObjectURL(file);
      $('preview-img').src = photoUrl;
      $('preview').classList.remove('d-none');
      $('photo-buttons').classList.add('d-none');
      hideError();
    }

    function clearPhoto() {
      if (photoUrl) URL.revokeObjectURL(photoUrl);
      photo = null;
      photoUrl = null;
      $('preview-img').removeAttribute('src');
      $('preview').classList.add('d-none');
      $('photo-buttons').classList.remove('d-none');
    }

    function showError(msg) {
      const el = $('error');
      el.textContent = msg;
      el.classList.remove('d-none');
    }

    function hideError() {
      $('error')?.classList.add('d-none');
    }
  });
}

function names(participants) {
  return participants.map(p => p.first_name || p.name || '').filter(Boolean).join(', ');
}

function thumbHtml(imageUrl) {
  if (!imageUrl) return '<i class="bi bi-gift"></i>';
  const src = /^https?:\/\//i.test(imageUrl) ? imageUrl : authUrl(imageUrl);
  return `<img src="${esc(src)}" alt="">`;
}

function esc(str) {
  if (str == null) return '';
  const d = document.createElement('div');
  d.textContent = String(str);
  return d.innerHTML;
}
