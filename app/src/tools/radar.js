// exam2radar as the workspace's fourth pane: the subject's radar, with this tema highlighted.
import { h, icon } from '../util.js';
import { radarUI } from './radar-ui.js';

export async function mount(body, { tema, subject, actions }) {
  actions.append(h('a.btn.ghost.sm', { href: `#/s/${subject.id}/radar`, html: `${icon('ext', 15)}<span>Pantalla completa</span>` }));
  const wrap = h('div', { style: { padding: '14px' } });
  body.append(wrap);
  return radarUI(wrap, subject, { compact: true, currentTemaId: tema.id });
}
