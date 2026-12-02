// Mi mochila: the home. Not an account page — a bag of subjects with everything the student has made.
// Layout follows the «Mi mochila · vista general» storyboard.
import { h, icon, relTime, bus, toast, debounce } from '../util.js';
import { setCrumbs, go, profile } from '../app.js';
import { createSubject, daysTo } from './common.js';
import { snapshot, activity, resume, subjectStats, temaLabel, fmtScore } from '../activity.js';
import { loadDemo } from '../demo.js';

const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;
const when = (iso) => {
  if (!iso) return '';
  const d = new Date(iso), today = new Date();
  if (d.toDateString() === today.toDateString()) return `Hoy, ${d.toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' })}`;
  return relTime(iso);
};

export async function render(el) {
  setCrumbs([]);
  const page = h('div.home');
  el.append(page);
  let showAll = false;

  const draw = async () => {
    const [snap, me] = await Promise.all([snapshot(), profile()]);
    page.innerHTML = '';
    if (!snap.subjects.length) return page.append(emptyState(me));

    const feed = activity(snap);
    const r = resume(snap);
    const created = snap.items.filter((i) => i.source !== 'offline' && i.status === 'ready' && i.data).length;

    // Greeting
    page.append(h('section.hello',
      h('div',
        h('div.lbl', me.course ? `Tu mochila · ${me.course}` : 'Tu mochila'),
        h('h1', me.first ? `Hola, ${me.first}. Todo lo que has creado está aquí.` : 'Hola. Todo lo que has creado está aquí.'),
        h('p.lede', `${plural(snap.subjects.length, 'asignatura', 'asignaturas')} · ${plural(snap.temas.length, 'tema', 'temas')} · ${plural(created, 'cosa creada', 'cosas creadas')} · `, h('span.mono', String(r.cards.n)), ` ${r.cards.n === 1 ? 'flashcard' : 'flashcards'} para hoy`)),
      h('div.row',
        h('a.btn', { href: '#/nuevo', html: `${icon('up')}Subir un tema` }),
        h('a.btn.primary', { href: '#/nuevo?pegar=1', html: `${icon('plus')}Nuevo tema` }))));

    // Sigue donde lo dejaste
    const cards = [];
    if (r.exam) {
      const e = r.exam;
      const meta = [e.s?.name, e.settings?.style === 'exam' ? 'estilo examen' : e.settings?.style === 'study' ? 'estilo estudio' : null, e.settings?.options ? `${e.settings.options} opciones` : null, { easy: 'fácil', medium: 'media', hard: 'difícil', mixed: 'mixta' }[e.settings?.difficulty]].filter(Boolean).join(' · ');
      cards.push(h('div.rcard' + (e.inProgress ? '.hot' : ''),
        h('div.top-row', h('span.pill', 'Examen'), h('span', when(e.when))),
        h('div', h('div.t', temaLabel(e.t)), h('div.d', meta)),
        e.inProgress
          ? h('div.row', { style: { gap: '10px', flexWrap: 'nowrap' } }, h('div.bar', { style: { flex: 1 } }, h('i', { style: { width: `${Math.round((e.answered / e.n) * 100)}%` } })), h('span.mono', { style: { fontSize: '14px' } }, `${e.answered}/${e.n}`))
          : h('div.d', 'Último resultado: ', h('b.mono', { style: { color: 'var(--ink)' } }, `${fmtScore(e.ok)}/${e.total}`)),
        h('a.btn' + (e.inProgress ? '.primary' : ''), { href: e.href }, e.inProgress ? 'Continuar examen' : 'Hacer otro examen')));
    }
    cards.push(h('div.rcard',
      h('div.top-row', h('span.pill.mint', 'Flashcards'), h('span', r.cards.n ? 'Para hoy' : r.cards.next ? `Próximas ${relTime(r.cards.next)}` : '')),
      h('div', h('div.t', r.cards.n ? [h('span.mono', String(r.cards.n)), ` ${r.cards.n === 1 ? 'tarjeta te espera' : 'tarjetas te esperan'}`] : 'Nada pendiente hoy'),
        h('div.d', r.cards.n ? r.cards.parts.join(' · ') : 'Las preguntas que respondes en tema2exam vuelven aquí justo antes de que las olvides.')),
      r.cards.n ? h('div.d', `Unos ${r.cards.minutes} minutos`) : null,
      h('a.btn', { href: r.cards.n ? '#/repasar' : '#/sesion' }, r.cards.n ? 'Repasar ahora' : 'Abrir sesión de trabajo')));
    if (r.web) cards.push(h('div.rcard',
      h('div.top-row', h('span.pill', 'Web'), h('span', when(r.web.when))),
      h('div', h('div.t', temaLabel(r.web.t)), h('div.d', `${r.web.s?.name || ''}${r.web.section ? ` · te quedaste en «${r.web.section}»` : ''}`)),
      h('div.row', { style: { gap: '10px', flexWrap: 'nowrap' } }, h('div.bar', { style: { flex: 1 } }, h('i', { style: { width: `${r.web.pct}%` } })), h('span.mono', { style: { fontSize: '14px' } }, `${r.web.pct}%`)),
      h('a.btn', { href: r.web.href }, 'Abrir web')));
    if (r.sim) cards.push(h('div.rcard',
      h('div.top-row', h('span.pill', 'Simulación'), h('span', when(r.sim.when))),
      h('div', h('div.t', temaLabel(r.sim.t)), h('div.d', `${r.sim.s?.name || ''}${r.sim.preset ? ` · caso ${r.sim.preset}` : ''}`)),
      r.sim.summary ? h('div.mono', { style: { fontSize: '14px', color: 'var(--muted)' } }, r.sim.summary) : null,
      h('a.btn', { href: r.sim.href }, 'Abrir simulación')));
    if (cards.length < 4) {
      const lastTema = [...snap.temas].sort((a, b) => String(b.updatedAt).localeCompare(String(a.updatedAt)))[0];
      if (lastTema) cards.push(h('div.rcard.empty-card',
        h('div.top-row', h('span.pill.plain', 'Sesión de trabajo')),
        h('div', h('div.t', temaLabel(lastTema)), h('div.d', 'Ábrelo con la web, el examen y la simulación a la vez.')),
        h('a.btn', { href: `#/t/${lastTema.id}` }, 'Abrir tema')));
    }
    page.append(h('section', h('h2', { style: { marginBottom: '16px' } }, 'Sigue donde lo dejaste'), h('div.resume4', cards.slice(0, 4))));

    // Subjects + activity
    const lastBySubject = {};
    for (const a of feed) if (a.subjectId && !lastBySubject[a.subjectId]) lastBySubject[a.subjectId] = a;
    const key = (s) => String(lastBySubject[s.id]?.when || s.updatedAt || '');
    const subjects = [...snap.subjects].sort((a, b) => key(b).localeCompare(key(a)));
    const grid = h('div.subj-grid');
    for (const s of subjects) {
      const st = subjectStats(snap, s);
      const d = daysTo(s.examDate);
      const last = lastBySubject[s.id];
      const lastLine = h('span', last ? `${when(last.when)} · ${last.type} · ${last.what}` : `Creada ${relTime(s.createdAt)}`);
      grid.append(h('a.scard', { href: `#/s/${s.id}` },
        h('div.row.between', { style: { alignItems: 'flex-start', flexWrap: 'nowrap' } },
          h('div', h('div.lbl', d != null && d >= 0 ? (d === 0 ? 'Examen hoy' : `Examen en ${d} días`) : 'Asignatura'), h('div.nm', s.name)),
          h('span.pct', `${st.mastery}%`)),
        h('div', { style: { fontSize: '14px', color: 'var(--muted)' } }, `${plural(st.temas.length, 'tema', 'temas')} · ${plural(st.created, 'cosa creada', 'cosas creadas')}`),
        st.cells.length ? h('div',
          h('div.cells', st.cells.map((c) => h('span', { class: c.m == null ? 'c0' : c.m < 50 ? 'c1' : c.m < 70 ? 'c2' : 'c3', title: `${temaLabel(c.t)}: ${c.m == null ? 'sin repasar' : c.m + ' % dominado'}` }))),
          h('div', { style: { fontSize: '12px', color: 'var(--muted)', marginTop: '6px' } }, 'Un bloque por tema · más oscuro = más dominado')) : null,
        st.badges.length ? h('div.row', { style: { gap: '6px' } }, st.badges.map((b) => h('span.pill.plain', b))) : null,
        h('div.last', { html: icon('repeat', 16) }, lastLine)));
    }
    const subjSec = h('section.subjects',
      h('div.row.between', { style: { marginBottom: '16px' } }, h('h2', 'Tus asignaturas'), h('span.muted', { style: { fontSize: '14px' } }, 'Ordenadas por actividad reciente')),
      grid,
      h('button.add-subj', { onclick: async () => { const s = await createSubject(); if (s) go(`/s/${s.id}`); }, html: `${icon('plus')}Añadir asignatura` }));
    const shown = showAll ? feed.slice(0, 60) : feed.slice(0, 6);
    const feedSec = h('aside.feed', { 'aria-labelledby': 'act' },
      h('h2#act', 'Actividad reciente'),
      h('p', { style: { margin: '4px 0 12px', fontSize: '14px', color: 'var(--muted)' } }, 'Lo último que has creado o estudiado.'),
      shown.length ? h('ul', shown.map((a) => h('li', h('a', { href: a.href }, h('span.pill', a.type), h('div', { style: { minWidth: 0 } }, h('div.w', a.what), h('div.s', `${when(a.when)} · ${a.detail}`)))))) : h('p.muted', 'Aún no hay actividad.'),
      feed.length > 6 ? h('button.btn.ghost.sm', { style: { marginTop: '8px', paddingLeft: 0, color: 'var(--indigo-s)' }, onclick: () => { showAll = !showAll; draw(); } }, showAll ? 'Ver menos' : 'Ver todo el historial') : null);
    page.append(h('div.split', subjSec, feedSec));
  };

  function emptyState(me) {
    return h('div.card.empty',
      h('div', { html: `<svg viewBox="0 0 24 24" width="54" height="54" class="ic" style="color:var(--indigo)"><path d="M5 8h14l-1 12H6z"/><path d="M9 8V6a3 3 0 016 0v2"/></svg>` }),
      h('h2', me.first ? `Hola, ${me.first}. Tu mochila está vacía` : 'Tu mochila está vacía'),
      h('p', 'Sube el PDF de un tema y Simulario lo convierte en una web para entenderlo, un examen para practicarlo y una simulación para verlo funcionar. Todo se queda aquí para volver cuando quieras.'),
      h('div.row', { style: { justifyContent: 'center' } },
        h('a.btn.primary', { href: '#/nuevo', html: `${icon('up')}Subir mi primer tema` }),
        h('button.btn', { onclick: async (e) => { const btn = e.currentTarget; btn.disabled = true; try { const s = await loadDemo(); toast('Ejemplo cargado: Nefrología con 2 temas'); go(`/s/${s.id}`); } catch (err) { toast(/plan_limit/.test(err.message) ? 'Tu plan gratuito no tiene sitio para otra asignatura.' : err.message, 'bad'); btn.disabled = false; } } }, 'Ver un ejemplo (Nefrología)')));
  }

  await draw();
  const off = bus.on('change', debounce(draw, 250));
  return () => off();
}
