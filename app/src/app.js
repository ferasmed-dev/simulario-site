// Shared shell helpers: navigation, breadcrumbs, the AI status chip.
import { esc, icon, LOGO } from './util.js';
import * as ai from './ai.js';

export const go = (path) => { if (location.hash !== '#' + path) location.hash = path; };

export function setCrumbs(list = []) {
  const el = document.getElementById('crumbs');
  el.innerHTML = list.map((c, i) => (i === list.length - 1 ? `<b>${esc(c.label)}</b>` : `<a href="#${esc(c.href)}">${esc(c.label)}</a><span aria-hidden="true">/</span>`)).join('');
}

export function initShell() {
  document.getElementById('brand').innerHTML = `${LOGO}<span>Simulario</span>`;
  document.getElementById('gear').innerHTML = icon('gear', 20);
  refreshAiChip();
}

export function refreshAiChip() {
  const chip = document.getElementById('aiChip');
  const p = ai.provider();
  chip.classList.toggle('on', !!p);
  chip.querySelector('span').textContent = p ? ai.providerLabel(p) : 'Sin IA · conectar';
}

export const COLORS = ['#4B3FE0', '#3DDCB0', '#E8618C', '#F2A33A', '#2F9BD6', '#8E5BD9', '#12142B', '#5C9E3E'];
export const KIND = {
  web: { label: 'Web', long: 'tema2web', icon: 'web' },
  exam: { label: 'Examen', long: 'tema2exam', icon: 'exam' },
  sim: { label: 'Simulación', long: 'tema2simulation', icon: 'sim' },
  radar: { label: 'Radar', long: 'exam2radar', icon: 'radar' },
};
