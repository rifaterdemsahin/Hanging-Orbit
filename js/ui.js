// Shared UI primitives: toasts, modal, escaping.

export const $ = (sel, root = document) => root.querySelector(sel);
export const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];

export const esc = (s = '') =>
  String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

export function toast(message, type = 'success', ms = 2600) {
  const el = document.createElement('div');
  el.className = `toast toast--${type}`;
  el.textContent = message;
  $('#toasts').appendChild(el);
  setTimeout(() => { el.classList.add('is-leaving'); setTimeout(() => el.remove(), 220); }, ms);
}

let lastFocus = null;
let onCloseCb = null;

export function openModal({ title, body, wide = false, onMount, onClose }) {
  const modal = $('#modal');
  lastFocus = document.activeElement;
  onCloseCb = onClose || null;
  $('#modalTitle').textContent = title;
  const bodyEl = $('#modalBody');
  bodyEl.innerHTML = '';
  if (typeof body === 'string') bodyEl.innerHTML = body; else bodyEl.appendChild(body);
  modal.classList.toggle('modal--wide', wide);
  modal.hidden = false;
  onMount?.(bodyEl);
  const focusable = bodyEl.querySelector('input, button, textarea, [tabindex]') || modal.querySelector('[data-close].icon-btn');
  focusable?.focus();
}

export function closeModal() {
  const modal = $('#modal');
  if (modal.hidden) return;
  modal.hidden = true;
  onCloseCb?.();
  onCloseCb = null;
  lastFocus?.focus?.();
}

export function initModal() {
  const modal = $('#modal');
  modal.addEventListener('click', (e) => { if (e.target.closest('[data-close]')) closeModal(); });
  document.addEventListener('keydown', (e) => {
    if (modal.hidden) return;
    if (e.key === 'Escape') { e.preventDefault(); closeModal(); }
    if (e.key === 'Tab') { // focus trap
      const items = $$('button, input, textarea, a[href], [tabindex]:not([tabindex="-1"])', modal).filter((x) => !x.disabled && x.offsetParent);
      if (!items.length) return;
      const first = items[0], last = items[items.length - 1];
      if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
    }
  });
}

export function timeAgo(ts) {
  const s = Math.floor((Date.now() - ts) / 1000);
  if (s < 60) return 'just now';
  if (s < 3600) return `${Math.floor(s / 60)}m ago`;
  if (s < 86400) return `${Math.floor(s / 3600)}h ago`;
  return new Date(ts).toLocaleDateString();
}
