// Small DOM and data helpers shared by every view. No dependencies.

export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

/** Tiny inline formatting for AI text: **bold**, *italic*, `code`. Escapes first, so it never produces markup from input. */
export function rich(s) {
  return esc(s)
    .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
    .replace(/(^|[^*])\*([^*\n]+)\*/g, '$1<em>$2</em>')
    .replace(/`([^`]+)`/g, '<code>$1</code>');
}

/** Hyperscript: h('div.card#id', {onclick}, child, ...). Strings become text nodes. */
export function h(tag, attrs, ...kids) {
  const m = /^([a-z0-9-]+)?((?:[.#][\w-]+)*)$/i.exec(tag) || [];
  const el = document.createElement(m[1] || 'div');
  for (const part of (m[2] || '').match(/[.#][\w-]+/g) || []) {
    if (part[0] === '.') el.classList.add(part.slice(1)); else el.id = part.slice(1);
  }
  if (attrs && (typeof attrs !== 'object' || attrs instanceof Node || Array.isArray(attrs))) { kids.unshift(attrs); attrs = null; }
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v == null || v === false) continue;
    if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2), v);
    else if (k === 'html') el.innerHTML = v;
    else if (k === 'style' && typeof v === 'object') Object.assign(el.style, v);
    else if (k === 'dataset') Object.assign(el.dataset, v);
    else el.setAttribute(k, v === true ? '' : v);
  }
  append(el, kids);
  return el;
}
function append(el, kids) {
  for (const k of kids.flat(Infinity)) {
    if (k == null || k === false) continue;
    el.append(k instanceof Node ? k : document.createTextNode(String(k)));
  }
}

export const uid = () => (globalThis.crypto?.randomUUID ? crypto.randomUUID() : 'id-' + Math.random().toString(36).slice(2) + Date.now().toString(36));
export const now = () => new Date().toISOString();
export const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
export const debounce = (fn, ms = 300) => { let t; return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); }; };
export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** Strip accents and lower-case, for search and matching. */
export const fold = (s) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

export function relTime(iso, lang = 'es') {
  if (!iso) return '';
  const d = (Date.now() - new Date(iso).getTime()) / 1000;
  const rtf = new Intl.RelativeTimeFormat(lang === 'en' ? 'en-GB' : 'es-ES', { numeric: 'auto' });
  if (d < 60) return rtf.format(0, 'second');
  if (d < 3600) return rtf.format(-Math.round(d / 60), 'minute');
  if (d < 86400) return rtf.format(-Math.round(d / 3600), 'hour');
  if (d < 86400 * 30) return rtf.format(-Math.round(d / 86400), 'day');
  return new Date(iso).toLocaleDateString(lang === 'en' ? 'en-GB' : 'es-ES', { day: 'numeric', month: 'short' });
}

let toastTimer;
export function toast(msg, tone = '') {
  let t = document.getElementById('toast');
  if (!t) { t = h('div#toast', { role: 'status', 'aria-live': 'polite' }); document.body.append(t); }
  t.textContent = msg; t.className = 'show ' + tone;
  clearTimeout(toastTimer); toastTimer = setTimeout(() => { t.className = ''; }, 3600);
}

/** Simple modal; resolves with the value passed to close(). */
export function modal(build) {
  return new Promise((resolve) => {
    const back = h('div.modal-back');
    const box = h('div.modal', { role: 'dialog', 'aria-modal': 'true' });
    const close = (v) => { back.remove(); document.removeEventListener('keydown', onKey); resolve(v); };
    const onKey = (e) => { if (e.key === 'Escape') close(null); };
    back.addEventListener('click', (e) => { if (e.target === back) close(null); });
    document.addEventListener('keydown', onKey);
    box.append(build(close));
    back.append(box); document.body.append(back);
    setTimeout(() => box.querySelector('input,textarea,button')?.focus(), 30);
  });
}

export function confirmBox(title, body, okLabel = 'Aceptar', danger = false) {
  return modal((close) => h('div',
    h('h2.m-title', title), body ? h('p.m-body', body) : null,
    h('div.m-actions',
      h('button.btn.ghost', { onclick: () => close(false) }, 'Cancelar'),
      h('button.btn' + (danger ? '.danger' : '.primary'), { onclick: () => close(true) }, okLabel)),
  ));
}

/** Download text as a file: artifact "downloads" capability when present, else a blob link. */
export async function download(name, text, mime = 'application/json') {
  try {
    const dl = window.claude?.use ? await window.claude.use('downloads') : null;
    if (dl) { await dl.save({ filename: name, data: text }); return; }
  } catch (e) { if (e && e.code && e.code !== 'not_granted') throw e; }
  const a = h('a', { href: URL.createObjectURL(new Blob([text], { type: mime })), download: name });
  document.body.append(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 500);
}

/** Simple event bus for store changes. */
const listeners = new Map();
export const bus = {
  on(ev, fn) { if (!listeners.has(ev)) listeners.set(ev, new Set()); listeners.get(ev).add(fn); return () => listeners.get(ev).delete(fn); },
  emit(ev, data) { for (const fn of listeners.get(ev) || []) { try { fn(data); } catch (e) { console.error(e); } } },
};

export const ICON = {
  web: '<path d="M4 5h16v14H4z"/><path d="M4 9h16"/><path d="M8 13h5M8 16h8"/>',
  exam: '<path d="M9 4h6l1 2h3v14H5V6h3z"/><path d="M9 11l2 2 4-4"/><path d="M9 17h6"/>',
  sim: '<path d="M3 12h4l3-7 4 14 3-7h4"/>',
  radar: '<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="5"/><path d="M12 12l6-6"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  back: '<path d="M15 6l-6 6 6 6"/>',
  close: '<path d="M6 6l12 12M18 6L6 18"/>',
  bag: '<path d="M5 8h14l-1 12H6z"/><path d="M9 8V6a3 3 0 016 0v2"/>',
  gear: '<circle cx="12" cy="12" r="3"/><path d="M19 12a7 7 0 00-.1-1.2l2-1.6-2-3.4-2.4 1a7 7 0 00-2-1.2L14 3h-4l-.5 2.6a7 7 0 00-2 1.2l-2.4-1-2 3.4 2 1.6A7 7 0 005 12c0 .4 0 .8.1 1.2l-2 1.6 2 3.4 2.4-1c.6.5 1.3.9 2 1.2L10 21h4l.5-2.6c.7-.3 1.4-.7 2-1.2l2.4 1 2-3.4-2-1.6c.1-.4.1-.8.1-1.2z"/>',
  up: '<path d="M12 19V5M6 11l6-6 6 6"/>',
  repeat: '<path d="M4 12a8 8 0 0114-5l2 2"/><path d="M20 4v5h-5"/><path d="M20 12a8 8 0 01-14 5l-2-2"/><path d="M4 20v-5h5"/>',
  spark: '<path d="M12 3l2 6 6 2-6 2-2 6-2-6-6-2 6-2z"/>',
  search: '<circle cx="11" cy="11" r="6"/><path d="M20 20l-4.5-4.5"/>',
  trash: '<path d="M5 7h14M10 7V4h4v3M7 7l1 13h8l1-13"/>',
  layout: '<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M9 4v16M15 4v16"/>',
  user: '<circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0116 0"/>',
  file: '<path d="M6 3h8l4 4v14H6z"/><path d="M14 3v4h4"/>',
  chat: '<path d="M4 5h16v11H9l-5 4z"/>',
  ext: '<path d="M14 4h6v6M20 4l-9 9"/><path d="M18 14v6H4V6h6"/>',
};
export const icon = (name, size = 18) => `<svg class="ic" viewBox="0 0 24 24" width="${size}" height="${size}" aria-hidden="true">${ICON[name] || ''}</svg>`;
export const iconEl = (name, size) => { const s = document.createElement('span'); s.className = 'icw'; s.innerHTML = icon(name, size); return s; };

export const LOGO = '<svg viewBox="0 0 100 100" aria-hidden="true"><rect width="100" height="100" rx="24" fill="#4B3FE0"/><path d="M20 66 50 52 80 66 50 80Z" fill="#fff" opacity=".4"/><path d="M20 53 50 39 80 53 50 67Z" fill="#fff" opacity=".65"/><path d="M20 40 50 26 80 40 50 54Z" fill="#fff"/><path d="M31 40H41L45 33 50 47 55 33 59 40H69" fill="none" stroke="#4B3FE0" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round"/></svg>';
