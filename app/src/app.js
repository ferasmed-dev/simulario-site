// Shared shell: header (brand, Mi mochila / Sesión de trabajo, search, Crear algo nuevo, avatar),
// breadcrumbs bar, the AI status chip and the student's name.
import { esc, icon, LOGO, bus } from './util.js';
import * as ai from './ai.js';
import * as auth from './auth.js';
import { store } from './store/index.js';
import { mountSearch } from './search.js';

export const go = (path) => { if (location.hash !== '#' + path) location.hash = path; };

export function setCrumbs(list = []) {
  const el = document.getElementById('crumbs');
  const bar = document.getElementById('subbar');
  bar.hidden = list.length < 2;
  el.innerHTML = list.map((c, i) => (i === list.length - 1 ? `<b>${esc(c.label)}</b>` : `<a href="#${esc(c.href)}">${esc(c.label)}</a><span aria-hidden="true">/</span>`)).join('');
}

/** The student's name and course line: Ajustes → Perfil, else the account's name, else nothing. */
export async function profile() {
  const p = (await store.pref('profile', null)) || {};
  const meta = auth.user()?.user_metadata || {};
  const name = (p.name || meta.full_name || meta.name || '').trim();
  return { name, first: name.split(/\s+/)[0] || '', course: (p.course || '').trim(), email: auth.user()?.email || '' };
}
export const initials = (name, email) => {
  const parts = String(name || '').trim().split(/\s+/).filter(Boolean);
  if (parts.length) return (parts[0][0] + (parts[1]?.[0] || '')).toUpperCase();
  return email ? email[0].toUpperCase() : '·';
};

export async function refreshAvatar() {
  const p = await profile();
  const a = document.getElementById('avatar');
  a.textContent = initials(p.name, p.email);
  a.title = p.name || p.email || 'Cuenta';
}

export function initShell() {
  document.getElementById('brand').innerHTML = `${LOGO}<span>Simulario</span>`;
  document.getElementById('createBtn').innerHTML = `${icon('plus')}<span>Crear algo nuevo</span>`;
  mountSearch(document.getElementById('search'));
  refreshAiChip();
  refreshAvatar();
  bus.on('auth', refreshAvatar);
  bus.on('change', (e) => { if (e.kind === 'prefs' && e.rec?.id === 'profile') refreshAvatar(); });
}

export function refreshAiChip() {
  const chip = document.getElementById('aiChip');
  const p = ai.provider();
  chip.classList.toggle('on', !!p);
  chip.title = p ? `IA: ${ai.providerLabel(p)}` : 'IA sin conectar';
  chip.querySelector('span').textContent = p ? ai.providerLabel(p) : 'Sin IA · conectar';
}

export const COLORS = ['#4B3FE0', '#3DDCB0', '#E8618C', '#F2A33A', '#2F9BD6', '#8E5BD9', '#12142B', '#5C9E3E'];
export const KIND = {
  web: { label: 'Web', long: 'tema2web', icon: 'web' },
  exam: { label: 'Examen', long: 'tema2exam', icon: 'exam' },
  sim: { label: 'Simulación', long: 'tema2simulation', icon: 'sim' },
  radar: { label: 'Radar', long: 'exam2radar', icon: 'radar' },
};
