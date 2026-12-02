// Mi mochila: the home. Not an account page — a bag of subjects with everything the student has made.
import { h, icon, relTime, bus, toast, debounce } from '../util.js';
import { store } from '../store/index.js';
import { setCrumbs, go } from '../app.js';
import { createSubject, daysTo, masteryOf } from './common.js';
import { isDue } from '../lib/srs.js';
import { loadDemo } from '../demo.js';
import * as ai from '../ai.js';

const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;

export async function render(el) {
  setCrumbs([{ label: 'Mi mochila' }]);
  const page = h('div.page');
  el.append(page);
  const draw = async () => {
    const [subjects, temas, items, cards, last] = await Promise.all([store.subjects(), store.list('temas'), store.list('items'), store.list('cards'), store.pref('lastTema')]);
    page.innerHTML = '';
    if (!subjects.length) return page.append(emptyState());
    const due = cards.filter((c) => isDue(c));
    const lastTema = last && temas.find((t) => t.id === last.temaId);
    const generated = items.filter((i) => i.source !== 'offline' && i.status === 'ready').length;

    page.append(h('div.page-h',
      h('div', h('h1', 'Mi mochila'), h('p', `${subjects.length} ${subjects.length === 1 ? 'asignatura' : 'asignaturas'} · ${temas.length} temas · ${generated} materiales generados`)),
      h('div.row', h('a.btn', { href: '#/nuevo', html: `${icon('up')}Subir temas` }), h('button.btn.primary', { onclick: async () => { const s = await createSubject(); if (s) go(`/s/${s.id}`); }, html: `${icon('plus')}Nueva asignatura` }))));

    if (lastTema) {
      const subj = subjects.find((s) => s.id === lastTema.subjectId);
      page.append(h('a.card.resume', { href: `#/t/${lastTema.id}`, style: { textDecoration: 'none' } },
        h('div', h('span.lbl', 'Sigue donde lo dejaste'), h('h3', lastTema.title), h('span', { style: { color: '#A9ADC8', fontSize: '14px' } }, `${subj?.name || ''} · ${relTime(last.at)}`)),
        h('div.sp'), h('span.btn.mint', 'Abrir')));
    }

    page.append(h('div.tiles', { style: { marginTop: '16px' } },
      tile(due.length, 'para repasar hoy', due.length ? h('a.btn.sm.primary', { href: '#/repasar' }, 'Repasar') : h('span.muted', { style: { fontSize: '13px' } }, 'Nada pendiente')),
      tile(cards.length, 'preguntas en tu memoria', h('span.muted', { style: { fontSize: '13px' } }, `dominio medio ${masteryOf(cards)} %`)),
      tile(temas.length, 'temas subidos', h('a.btn.sm', { href: '#/nuevo' }, 'Añadir')),
      tile(ai.available() ? 'IA' : 'Off', ai.available() ? ai.providerLabel() : 'IA sin conectar', h('a.btn.sm', { href: '#/ajustes' }, ai.available() ? 'Cambiar' : 'Conectar'))));

    page.append(h('h2.sec-t', 'Asignaturas'));
    const grid = h('div.grid.g3');
    for (const s of subjects) {
      const st = temas.filter((t) => t.subjectId === s.id);
      const sc = cards.filter((c) => c.subjectId === s.id);
      const si = items.filter((i) => i.subjectId === s.id && i.source !== 'offline' && i.status === 'ready');
      const d = daysTo(s.examDate);
      const m = masteryOf(sc);
      grid.append(h('a.card.subj', { href: `#/s/${s.id}` },
        h('span.stripe', { style: { background: s.color || 'var(--indigo)' } }),
        h('div.row.between', h('h3', s.name), d != null && d >= 0 ? h('span.chip' + (d <= 14 ? '.warn' : ''), d === 0 ? 'Examen hoy' : `Examen en ${d} d`) : null),
        h('div.meta',
          h('span.chip', plural(st.length, 'tema', 'temas')),
          h('span.chip', plural(si.filter((i) => i.kind === 'exam').length, 'examen', 'exámenes')),
          h('span.chip', plural(si.filter((i) => i.kind === 'sim').length, 'simulación', 'simulaciones')),
          items.some((i) => i.subjectId === s.id && i.kind === 'radar') ? h('span.chip.on', 'Radar') : null),
        h('div', h('div.row.between', { style: { fontSize: '12.5px', color: 'var(--muted)', marginBottom: '4px' } }, h('span', 'Dominio'), h('span.mono', `${m} %`)), h('div.bar', h('i', { style: { width: m + '%' } }))),
        h('span.muted', { style: { fontSize: '12.5px' } }, `Actualizada ${relTime(s.updatedAt)}`)));
    }
    grid.append(h('button.add-card', { onclick: async () => { const s = await createSubject(); if (s) go(`/s/${s.id}`); }, html: `<span style="display:grid;place-items:center;gap:6px">${icon('plus', 26)}Nueva asignatura</span>` }));
    page.append(grid);

    const recent = items.filter((i) => i.source !== 'offline' && i.status === 'ready' && i.temaId).slice(0, 6);
    if (recent.length) {
      page.append(h('h2.sec-t', 'Lo último que has generado'));
      page.append(h('div.card', recent.map((i) => {
        const t = temas.find((x) => x.id === i.temaId);
        return h('a.tema-row', { href: `#/t/${i.temaId}?focus=${i.kind}`, style: { gridTemplateColumns: '38px 1fr auto' } },
          h('span', { html: icon(i.kind === 'web' ? 'web' : i.kind === 'exam' ? 'exam' : 'sim', 22), style: { color: 'var(--indigo)' } }),
          h('span', h('span.t', t?.title || i.title), h('br'), h('span.muted', { style: { fontSize: '13px' } }, { web: 'Web del tema', exam: 'Banco de examen', sim: 'Simulación' }[i.kind])),
          h('span.muted', { style: { fontSize: '13px' } }, relTime(i.updatedAt)));
      })));
    }
  };

  function tile(n, label, action) {
    return h('div.card.tile', h('div.n', String(n)), h('div.muted', { style: { fontSize: '13px', margin: '2px 0 8px' } }, label), action);
  }

  function emptyState() {
    return h('div.card.empty',
      h('div', { html: `<svg viewBox="0 0 24 24" width="54" height="54" class="ic" style="color:var(--indigo)">${'<path d="M5 8h14l-1 12H6z"/><path d="M9 8V6a3 3 0 016 0v2"/>'}</svg>` }),
      h('h2', 'Tu mochila está vacía'),
      h('p', 'Sube el PDF de un tema y Simulario lo convierte en una web para entenderlo, un examen para practicarlo y una simulación para verlo funcionar. Todo se queda aquí para volver cuando quieras.'),
      h('div.row', { style: { justifyContent: 'center' } },
        h('a.btn.primary', { href: '#/nuevo', html: `${icon('up')}Subir mi primer tema` }),
        h('button.btn', { onclick: async (e) => { e.currentTarget.disabled = true; const btn = e.currentTarget; try { const s = await loadDemo(); toast('Ejemplo cargado: Nefrología con 2 temas'); go(`/s/${s.id}`); } catch (err) { toast(/plan_limit/.test(err.message) ? 'Tu plan gratuito no tiene sitio para otra asignatura.' : err.message, 'bad'); btn.disabled = false; } } }, 'Ver un ejemplo (Nefrología)')));
  }

  await draw();
  const off = bus.on('change', debounce(draw, 200));
  return () => off();
}
