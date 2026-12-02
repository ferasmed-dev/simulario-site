// The workspace: one tema, split into tema2web · tema2exam · tema2simulation (+ exam2radar), with draggable dividers.
// Each pane can be closed and reopened; the layout is saved per student. On phones the panes become tabs.
import { h, icon, clamp, toast } from '../util.js';
import { store } from '../store/index.js';
import { setCrumbs, go, KIND } from '../app.js';
import * as jobs from '../jobs.js';
import * as ai from '../ai.js';

const ORDER = ['web', 'exam', 'sim', 'radar'];
const DEFAULT = { open: { web: true, exam: true, sim: true, radar: false }, size: { web: 1, exam: 1, sim: 1, radar: 1 } };
const PRESETS = {
  igual: { label: 'Igual', size: { web: 1, exam: 1, sim: 1, radar: 1 } },
  estudiar: { label: 'Estudiar', size: { web: 2.4, exam: 1, sim: 0.8, radar: 0.8 } },
  examen: { label: 'Examen', size: { web: 0.9, exam: 2.4, sim: 0.8, radar: 0.8 } },
  simular: { label: 'Simular', size: { web: 0.9, exam: 0.8, sim: 2.4, radar: 0.8 } },
};
const RAIL = 0.14; // below 14 % of the width a pane folds into a rail
const TOOLS = { web: () => import('../tools/web.js'), exam: () => import('../tools/exam.js'), sim: () => import('../tools/sim.js'), radar: () => import('../tools/radar.js') };

export async function render(el, { temaId, focus, resume, gen }) {
  const tema = await store.get('temas', temaId);
  if (!tema) { el.append(h('div.page.empty', h('h2', 'Este tema ya no está en tu mochila'), h('a.btn.primary', { href: '#/' }, 'Volver'))); return; }
  const subject = await store.get('subjects', tema.subjectId);
  setCrumbs([{ label: 'Mi mochila', href: '/' }, { label: subject?.name || 'Asignatura', href: `/s/${tema.subjectId}` }, { label: tema.title }]);
  store.setPref('lastTema', { temaId, at: new Date().toISOString() });

  const saved = await store.pref('layout', null);
  const layout = { open: { ...DEFAULT.open, ...(saved?.open || {}) }, size: { ...DEFAULT.size, ...(saved?.size || {}) } };
  if (focus && ORDER.includes(focus)) layout.open[focus] = true;
  if (!ORDER.some((k) => layout.open[k])) layout.open.web = true;
  let mobile = focus && ORDER.includes(focus) ? focus : ORDER.find((k) => layout.open[k]);
  const persist = () => store.setPref('layout', layout);

  const temas = await store.temas(tema.subjectId);
  const idx = temas.findIndex((t) => t.id === temaId);
  const prev = temas[idx - 1], next = temas[idx + 1];

  const toggles = h('div.toggles', { role: 'group', 'aria-label': 'Herramientas abiertas' });
  const presets = h('div.seg.presets', { role: 'group', 'aria-label': 'Proporciones' }, Object.entries(PRESETS).map(([k, p]) => h('button', { 'aria-pressed': 'false', onclick: () => { Object.assign(layout.size, p.size); persist(); apply(); } }, p.label)));
  const tabs = h('div.ws-tabs', { role: 'tablist' });
  const panesEl = h('div.panes');
  const bar = h('div.ws-bar',
    h('span.num.mono', { style: { color: 'var(--indigo-s)', fontWeight: 600 } }, tema.number != null ? `T${tema.number}` : ''),
    h('h1', tema.title),
    h('div.row', { style: { gap: '2px' } },
      prev ? h('a.btn.ghost.sm', { href: `#/t/${prev.id}`, title: prev.title, 'aria-label': 'Tema anterior', html: icon('back', 16) }) : null,
      next ? h('a.btn.ghost.sm', { href: `#/t/${next.id}`, title: next.title, 'aria-label': 'Tema siguiente', html: `<svg class="ic" viewBox="0 0 24 24" width="16" height="16"><path d="M9 6l6 6-6 6"/></svg>` }) : null),
    h('div.sp'), presets, toggles);
  el.append(h('div.ws', bar, tabs, panesEl));

  // Build panes once; mount tools lazily when first opened.
  const panes = {};
  const mounted = {};
  for (const k of ORDER) {
    const body = h('div.pane-b' + (k === 'exam' ? '.fill' : ''));
    const actions = h('div.row.pa', { style: { gap: '2px' } });
    const head = h('div.pane-h',
      h('span.pt', { html: `${icon(KIND[k].icon, 17)}<span>${KIND[k].long}</span>` }),
      h('div.sp'), actions,
      h('button.btn.ghost.icon.sm.close', { 'aria-label': `Cerrar ${KIND[k].long}`, title: 'Cerrar', html: icon('close', 16), onclick: (e) => { e.stopPropagation(); setOpen(k, false); } }));
    head.addEventListener('click', () => { if (panes[k].el.classList.contains('rail')) { layout.size[k] = Math.max(layout.size[k], avg()); persist(); apply(); } });
    const el2 = h('section.pane', { 'aria-label': KIND[k].long }, head, body);
    panes[k] = { el: el2, body, actions };
  }

  async function mountTool(k) {
    if (mounted[k]) return;
    mounted[k] = { pending: true };
    try {
      const mod = await TOOLS[k]();
      mounted[k] = (await mod.mount(panes[k].body, { tema, subject, actions: panes[k].actions, go, resume: k === 'exam' && !!resume })) || {};
    } catch (e) {
      console.error(e);
      panes[k].body.append(h('div.gen', h('h3', 'No se pudo abrir'), h('p', e.message)));
      mounted[k] = {};
    }
  }

  const avg = () => { const o = ORDER.filter((k) => layout.open[k]); return o.reduce((a, k) => a + layout.size[k], 0) / Math.max(1, o.length); };

  function setOpen(k, v) {
    if (!v && ORDER.filter((x) => layout.open[x]).length === 1) { toast('Deja al menos una herramienta abierta.'); return; }
    layout.open[k] = v;
    if (v) { layout.size[k] = Math.max(layout.size[k], avg() * 0.9); mobile = k; }
    else if (mobile === k) mobile = ORDER.find((x) => layout.open[x]);
    persist(); apply();
  }

  let structure = '';
  function apply() {
    toggles.innerHTML = ''; tabs.innerHTML = '';
    for (const k of ORDER) {
      toggles.append(h('button', { 'aria-pressed': String(!!layout.open[k]), title: layout.open[k] ? `Cerrar ${KIND[k].long}` : `Abrir ${KIND[k].long}`, onclick: () => setOpen(k, !layout.open[k]), html: `${icon(KIND[k].icon, 15)}${KIND[k].label}` }));
      tabs.append(h('button', { role: 'tab', 'aria-pressed': String(mobile === k), onclick: () => { mobile = k; if (!layout.open[k]) setOpen(k, true); else apply(); }, html: `${icon(KIND[k].icon, 15)}${KIND[k].label}` }));
    }
    const open = ORDER.filter((k) => layout.open[k]);
    if (!open.includes(mobile)) mobile = open[0];
    const key = open.join(',');
    if (key !== structure) {
      // Rebuild only when the set of open panes changes: moving a pane in the DOM would reload its iframe.
      structure = key;
      for (const k of ORDER) if (!layout.open[k] && panes[k].el.parentNode) panes[k].el.remove();
      panesEl.querySelectorAll('.divider').forEach((d) => d.remove());
      // Existing panes never move (ORDER is fixed); new ones go in front of the next pane already shown.
      open.forEach((k, i) => {
        const p = panes[k].el;
        if (p.parentNode !== panesEl) {
          const after = open.slice(i + 1).map((x) => panes[x].el).find((x) => x.parentNode === panesEl);
          panesEl.insertBefore(p, after || null);
        }
      });
      open.forEach((k, i) => { if (i) panesEl.insertBefore(divider(open[i - 1], k), panes[k].el); });
    }
    sizes();
  }

  function sizes() {
    const open = ORDER.filter((k) => layout.open[k]);
    const total = open.reduce((a, k) => a + layout.size[k], 0);
    for (const k of open) {
      const p = panes[k].el;
      const rail = open.length > 1 && layout.size[k] / total < RAIL;
      p.classList.toggle('rail', rail);
      p.classList.toggle('mob-on', mobile === k);
      p.style.flex = rail ? '0 0 44px' : `${layout.size[k]} 1 0px`;
      if (!rail || window.innerWidth <= 760) mountTool(k);
    }
    const match = Object.entries(PRESETS).find(([, p]) => open.every((k) => Math.abs(p.size[k] / open.reduce((a, x) => a + p.size[x], 0) - layout.size[k] / total) < 0.02));
    presets.querySelectorAll('button').forEach((b, i) => b.setAttribute('aria-pressed', String(!!match && Object.keys(PRESETS)[i] === match[0])));
  }

  function divider(a, b) {
    const d = h('div.divider', { role: 'separator', 'aria-orientation': 'vertical', tabindex: 0, 'aria-label': `Ajustar ${KIND[a].label} / ${KIND[b].label}` });
    let startX, wa, wb, sa, sb;
    const down = (e) => {
      e.preventDefault();
      d.setPointerCapture(e.pointerId); d.classList.add('drag'); panesEl.classList.add('dragging');
      startX = e.clientX;
      wa = panes[a].el.getBoundingClientRect().width; wb = panes[b].el.getBoundingClientRect().width;
      sa = layout.size[a]; sb = layout.size[b];
      if (panes[a].el.classList.contains('rail')) { wa = 44; }
      if (panes[b].el.classList.contains('rail')) { wb = 44; }
    };
    const move = (e) => {
      if (!d.classList.contains('drag')) return;
      const dx = e.clientX - startX;
      const sum = wa + wb, nwa = clamp(wa + dx, 0, sum);
      const ssum = sa + sb;
      layout.size[a] = Math.max(0.02, ssum * nwa / sum); layout.size[b] = Math.max(0.02, ssum - layout.size[a]);
      sizes();
    };
    const up = () => { if (!d.classList.contains('drag')) return; d.classList.remove('drag'); panesEl.classList.remove('dragging'); persist(); };
    d.addEventListener('pointerdown', down); d.addEventListener('pointermove', move);
    d.addEventListener('pointerup', up); d.addEventListener('pointercancel', up);
    d.addEventListener('dblclick', () => { const m = (layout.size[a] + layout.size[b]) / 2; layout.size[a] = m; layout.size[b] = m; persist(); sizes(); });
    d.addEventListener('keydown', (e) => {
      if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
      const step = (layout.size[a] + layout.size[b]) * 0.05 * (e.key === 'ArrowLeft' ? -1 : 1);
      layout.size[a] = Math.max(0.02, layout.size[a] + step); layout.size[b] = Math.max(0.02, layout.size[b] - step);
      persist(); sizes();
    });
    return d;
  }

  apply();
  if (gen && ['web', 'exam', 'sim'].includes(focus)) {
    const it = await store.get('items', jobs.itemId(tema.id, focus));
    if (!(it && it.status === 'ready' && it.source !== 'offline') && ai.available() && !jobs.isRunning(tema.id, focus)) jobs.generate(focus, tema, subject, focus === 'exam' ? { style: 'exam', n: 30, cards: 15 } : {}).catch((e) => toast(e.message, 'bad'));
  }
  const onResize = () => sizes();
  window.addEventListener('resize', onResize);
  return () => { window.removeEventListener('resize', onResize); for (const m of Object.values(mounted)) { try { m.destroy?.(); } catch (e) { /* */ } } };
}
