// Sesión de trabajo: «¿Qué estudias ahora?» — repasar lo que ya tienes o crear algo nuevo.
// Both paths end in the workspace (or the review screen). Follows the «Repasar o crear» storyboard.
import { h, icon } from '../util.js';
import { store } from '../store/index.js';
import { setCrumbs, go } from '../app.js';
import { isDue } from '../lib/srs.js';
import { temaShort } from '../activity.js';
import * as ai from '../ai.js';

// Native append() would print «null» for skipped parts.
const put = (el, ...kids) => el.append(...kids.flat().filter((k) => k != null && k !== false));

export async function render(el, { crear }) {
  setCrumbs([]);
  const page = h('div.sess');
  el.append(page);
  const [subjects, temas, cards, items, lastPref] = await Promise.all([store.subjects(), store.list('temas'), store.list('cards'), store.list('items'), store.pref('lastTema', null)]);
  page.append(h('section', h('div.lbl', 'Desde tu mochila'), h('h1', '¿Qué estudias ahora?'),
    h('p', { style: { margin: 0, color: 'var(--muted)' } }, 'Repasa lo que ya tienes o crea algo nuevo. Los dos caminos abren tu sesión de trabajo.')));

  if (!subjects.length) {
    page.append(h('div.card.empty', h('h2', 'Primero, un tema'), h('p', 'Sube el PDF de un tema para empezar a estudiar con Simulario.'), h('a.btn.primary', { href: '#/nuevo' }, 'Subir un tema')));
    return;
  }

  // ---------- Repasar ----------
  const lastTema = temas.find((t) => t.id === lastPref?.temaId);
  let sid = lastTema?.subjectId || subjects[0].id;
  let mode = 'fall';
  let sel = new Set();
  const rep = h('section.box', { 'aria-labelledby': 'rep', style: { flex: '3 1 540px' } });
  const failed = (c) => (c.lapses || 0) > 0 || c.lastGrade === 0;
  function drawRep() {
    const st = temas.filter((t) => t.subjectId === sid).sort((a, b) => (a.number ?? 1e9) - (b.number ?? 1e9));
    const sc = cards.filter((c) => c.subjectId === sid);
    const hasBank = new Set(items.filter((i) => i.kind === 'exam' && i.data && i.subjectId === sid).map((i) => i.temaId));
    const count = (t) => (mode === 'fall' ? sc.filter((c) => c.temaId === t.id && failed(c)).length : mode === 'due' ? sc.filter((c) => c.temaId === t.id && isDue(c)).length : hasBank.has(t.id) ? 10 : 0);
    if (!sel.size) sel = new Set(st.filter((t) => count(t) > 0).map((t) => t.id));
    const on = st.filter((t) => sel.has(t.id));
    const total = on.reduce((a, t) => a + count(t), 0);
    rep.innerHTML = '';
    put(rep,
      h('div', h('span.pill', 'Repasar'), h('h2#rep', 'Mezcla tus falladas en un solo repaso')),
      h('label.field', { style: { maxWidth: '320px' } }, 'Asignatura', h('select', { onchange: (e) => { sid = e.target.value; sel = new Set(); drawRep(); } }, subjects.map((s) => h('option', { value: s.id, selected: s.id === sid }, s.name)))),
      h('div', h('div.lbl', { style: { marginBottom: '8px' } }, mode === 'fall' ? 'Temas · falladas en cada uno' : mode === 'due' ? 'Temas · tarjetas para hoy' : 'Temas con banco de examen'),
        st.length ? h('div.row', { style: { gap: '8px' } }, st.map((t) => h('button.chipbtn', { type: 'button', 'aria-pressed': String(sel.has(t.id)), onclick: () => { sel.has(t.id) ? sel.delete(t.id) : sel.add(t.id); drawRep(); } }, temaShort(t), ' ', h('span.mono', { style: { fontSize: '13px' } }, String(count(t))))))
          : h('p.muted', { style: { margin: 0 } }, 'Esta asignatura aún no tiene temas.')),
      h('div', h('div.lbl', { style: { marginBottom: '8px' } }, 'Qué repasar'),
        h('div.choices3', [['fall', 'Preguntas falladas', 'Solo las que fallaste'], ['due', 'Flashcards para hoy', 'Las que tocan hoy'], ['new', 'Examen nuevo', 'Preguntas nuevas del tema']].map(([id, t, d]) =>
          h('button.choice', { type: 'button', 'aria-pressed': String(mode === id), onclick: () => { mode = id; sel = new Set(); drawRep(); } }, h('b', t), h('span', d))))),
      h('div.foot',
        h('p', { style: { margin: 0, fontSize: '14px' } }, mode === 'new' ? `${on.length} ${on.length === 1 ? 'tema' : 'temas'} · examen en tema2exam con pistas y tutor` : [h('span.mono', { style: { fontSize: '16px' } }, String(total)), ` ${mode === 'due' ? 'tarjetas' : 'preguntas'} de `, h('span.mono', String(on.length)), ' temas · mezcladas · con respuesta y explicación']),
        h('button.btn.primary', { disabled: !on.length || (mode !== 'new' && !total), onclick: () => {
          if (mode === 'new') { const t = on.find((x) => hasBank.has(x.id)) || on[0]; go(`/t/${t.id}?focus=exam`); return; }
          go(`/repasar/${sid}?temas=${on.map((t) => t.id).join(',')}&modo=${mode}`);
        } }, mode === 'new' ? 'Abrir examen' : 'Empezar repaso')));
  }

  // ---------- Crear algo nuevo ----------
  let temaId = lastTema?.id || temas[0]?.id || null;
  let what = 'exam';
  const cre = h('section.box', { 'aria-labelledby': 'new', style: { flex: '2 1 400px' } });
  function drawCre() {
    const recent = [...temas].sort((a, b) => String(b.updatedAt).localeCompare(String(a.updatedAt))).slice(0, 5);
    if (temaId && !recent.some((t) => t.id === temaId)) { const t = temas.find((x) => x.id === temaId); if (t) recent.unshift(t); }
    const have = (k) => items.some((i) => i.temaId === temaId && i.kind === k && i.source !== 'offline' && i.status === 'ready' && i.data);
    const tema = temas.find((t) => t.id === temaId);
    cre.innerHTML = '';
    put(cre,
      h('div', h('span.pill', 'Crear algo nuevo'), h('h2#new', 'Dos preguntas y empiezas')),
      h('div', h('div.lbl', { style: { marginBottom: '8px' } }, '1 · ¿De qué tema?'),
        h('div.row', { style: { gap: '8px' } },
          recent.map((t) => h('button.chipbtn', { type: 'button', 'aria-pressed': String(t.id === temaId), onclick: () => { temaId = t.id; drawCre(); } }, temaShort(t))),
          h('a.chipbtn', { href: '#/nuevo', style: { borderStyle: 'dashed', textDecoration: 'none' }, html: `${icon('up', 16)}Subir un PDF nuevo` }))),
      h('div', h('div.lbl', { style: { marginBottom: '8px' } }, '2 · ¿Qué quieres crear?'),
        h('div.choices2', [['web', 'Tema → Web', have('web') ? 'Ya tienes una · abrir o rehacer' : 'Resumen, tablas y glosario'], ['exam', 'Tema → Examen', have('exam') ? 'Ya tienes banco · practicar' : 'Dificultad, opciones, estilo'], ['sim', 'Tema → Simulación', have('sim') ? 'Ya tienes una · abrir' : 'Mueve parámetros'], ['radar', 'exam2radar', 'Sube exámenes de otros años']].map(([id, t, d]) =>
          h('button.choice', { type: 'button', 'aria-pressed': String(what === id), onclick: () => { what = id; drawCre(); } }, h('b', t), h('span', d))))),
      !ai.available() && what !== 'radar' && !have(what) ? h('p.muted', { style: { margin: 0, fontSize: '13px' } }, 'Para crearlo hace falta la IA: ', h('a', { href: '#/ajustes' }, 'conéctala en Ajustes'), '.') : null,
      h('button.btn.primary', { style: { marginTop: 'auto' }, disabled: !tema, onclick: () => {
        if (what === 'radar') go(`/s/${tema.subjectId}/radar`);
        else go(`/t/${tema.id}?focus=${what}${have(what) ? '' : '&gen=1'}`);
      } }, 'Abrir sesión de trabajo'));
  }

  drawRep(); drawCre();
  page.append(h('div.two', crear ? [cre, rep] : [rep, cre]));
  page.append(h('p', { style: { margin: 0, fontSize: '14px', color: 'var(--muted)', maxWidth: '860px' } }, 'En la sesión de trabajo arrastras las divisiones para dar más sitio a un panel y cierras con × lo que no necesitas. Lo que haces vuelve solo a su tema en la mochila: notas del examen, tarjetas para repasar y el punto donde lo dejaste.'));
}
