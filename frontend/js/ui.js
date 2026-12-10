export const $ = (s, root = document) => root.querySelector(s);

export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

export function hueOf(id = '') {
  let h = 0;
  for (const ch of String(id)) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return h % 6;
}

const AVATAR_OK = /^data:image\/(jpeg|png|webp);base64,/;

export function initials(name = '?') {
  const parts = String(name).trim().split(/\s+/).filter(Boolean);
  return ((parts[0]?.[0] || '?') + (parts[1]?.[0] || '')).toUpperCase();
}

export function avatarHTML(user, size = 'md') {
  if (user?.avatar && AVATAR_OK.test(user.avatar)) return `<img class="avatar avatar-${size}" src="${user.avatar}" alt="">`;
  return `<span class="avatar avatar-${size} av-c${hueOf(user?.id)}" aria-hidden="true">${esc(initials(user?.displayName))}</span>`;
}

export const ICONS = {
  pending: '<svg viewBox="0 0 16 16" width="14" height="14"><circle cx="8" cy="8" r="6" fill="none" stroke="currentColor" stroke-width="1.5"/><path d="M8 4.8V8l2.2 1.4" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/></svg>',
  sent: '<svg viewBox="0 0 16 12" width="16" height="12"><path d="M2 6.5l3.5 3.5L13.5 2" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  delivered: '<svg viewBox="0 0 20 12" width="19" height="12"><path d="M1.5 6.5L5 10l8-8M8.5 9l1 1 8-8" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  failed: '<svg viewBox="0 0 16 16" width="14" height="14"><circle cx="8" cy="8" r="6.3" fill="none" stroke="currentColor" stroke-width="1.5"/><path d="M8 4.6v4.2" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/><circle cx="8" cy="11.2" r=".9" fill="currentColor"/></svg>',
  reply: '<svg viewBox="0 0 24 24" width="17" height="17"><path d="M10 6L4 12l6 6M4.5 12H14a6 6 0 0 1 6 6" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  trash: '<svg viewBox="0 0 24 24" width="17" height="17"><path d="M5 7h14M10 7V5h4v2M7 7l1 12h8l1-12" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  ban: '<svg viewBox="0 0 16 16" width="13" height="13"><circle cx="8" cy="8" r="6" fill="none" stroke="currentColor" stroke-width="1.4"/><path d="M3.8 12.2l8.4-8.4" stroke="currentColor" stroke-width="1.4"/></svg>',
  retry: '<svg viewBox="0 0 24 24" width="17" height="17"><path d="M19 12a7 7 0 1 1-2.1-5M19 4v4h-4" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  group: '<svg viewBox="0 0 24 24" width="55%" height="55%"><circle cx="9" cy="9" r="3.2" fill="currentColor"/><circle cx="16.5" cy="10" r="2.5" fill="currentColor" opacity=".7"/><path d="M3 19c.6-3.2 3-5 6-5s5.4 1.8 6 5zM14.5 14.4c2.8-.5 5.6.9 6.3 4.6H16" fill="currentColor"/></svg>',
};

const pad = (n) => String(n).padStart(2, '0');
const sameDay = (a, b) => a.toDateString() === b.toDateString();
const yesterday = () => { const d = new Date(); d.setDate(d.getDate() - 1); return d; };

export const formatTime = (d) => { const x = new Date(d); return `${pad(x.getHours())}:${pad(x.getMinutes())}`; };

export function formatListDate(d) {
  const x = new Date(d);
  const now = new Date();
  if (sameDay(x, now)) return formatTime(x);
  if (sameDay(x, yesterday())) return 'Ayer';
  if (now - x < 6 * 864e5) return x.toLocaleDateString('es', { weekday: 'long' });
  return x.toLocaleDateString('es', { day: '2-digit', month: '2-digit', year: '2-digit' });
}

export function formatDayLabel(d) {
  const x = new Date(d);
  const now = new Date();
  if (sameDay(x, now)) return 'Hoy';
  if (sameDay(x, yesterday())) return 'Ayer';
  const opts = { weekday: 'long', day: 'numeric', month: 'long' };
  if (x.getFullYear() !== now.getFullYear()) opts.year = 'numeric';
  return x.toLocaleDateString('es', opts);
}

export function formatLastSeen(d) {
  if (!d) return '';
  const x = new Date(d);
  if (sameDay(x, new Date())) return `últ. vez hoy a las ${formatTime(x)}`;
  if (sameDay(x, yesterday())) return `últ. vez ayer a las ${formatTime(x)}`;
  return `últ. vez el ${x.toLocaleDateString('es', { day: 'numeric', month: 'short', year: 'numeric' })}`;
}

export function linkify(escaped) {
  return escaped.replace(/\bhttps?:\/\/[^\s<]+[^\s<.,;:!?)'"&]/g, (url) => `<a href="${url}" target="_blank" rel="noopener noreferrer">${url}</a>`);
}

export function debounce(fn, ms) {
  let t;
  return (...args) => { clearTimeout(t); t = setTimeout(() => fn(...args), ms); };
}

export function uid() {
  if (crypto.randomUUID) return crypto.randomUUID();
  return `c${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`;
}

export function toast(message, type = 'info') {
  const el = document.createElement('div');
  el.className = `toast toast-${type}`;
  el.textContent = message;
  $('#toasts').appendChild(el);
  setTimeout(() => el.classList.add('out'), 3600);
  setTimeout(() => el.remove(), 4000);
}

export function confirmDialog(message, { confirmText = 'Aceptar', danger = false } = {}) {
  return new Promise((resolve) => {
    const wrap = document.createElement('div');
    wrap.className = 'modal-backdrop';
    wrap.innerHTML = `<div class="modal" role="dialog" aria-modal="true"><p>${esc(message)}</p><div class="modal-actions"><button class="btn-ghost" data-v="0">Cancelar</button><button class="${danger ? 'btn-danger' : 'btn-primary'}" data-v="1">${esc(confirmText)}</button></div></div>`;
    const close = (v) => { wrap.remove(); document.removeEventListener('keydown', onKey); resolve(v); };
    const onKey = (e) => { if (e.key === 'Escape') close(false); };
    wrap.addEventListener('click', (e) => {
      if (e.target === wrap) return close(false);
      const b = e.target.closest('[data-v]');
      if (b) close(b.dataset.v === '1');
    });
    document.addEventListener('keydown', onKey);
    document.body.appendChild(wrap);
    wrap.querySelector('[data-v="1"]').focus();
  });
}
