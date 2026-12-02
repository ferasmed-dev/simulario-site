import { h } from '../util.js';
import { store } from '../store/index.js';
import { setCrumbs } from '../app.js';
import { radarUI } from '../tools/radar-ui.js';

export async function render(el, { subjectId }) {
  const subject = await store.get('subjects', subjectId);
  if (!subject) { el.append(h('div.page.empty', h('h2', 'Asignatura no encontrada'), h('a.btn.primary', { href: '#/' }, 'Volver'))); return; }
  setCrumbs([{ label: 'Mi mochila', href: '/' }, { label: subject.name, href: `/s/${subject.id}` }, { label: 'exam2radar' }]);
  const page = h('div.page');
  el.append(page);
  const ui = await radarUI(page, subject);
  return () => ui.destroy?.();
}
