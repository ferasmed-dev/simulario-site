// «Repasar»: spaced repetition over every question the student has answered in tema2exam.
import { h, rich, esc } from '../util.js';
import { store } from '../store/index.js';
import { setCrumbs } from '../app.js';
import { isDue, review } from '../lib/srs.js';
import { optText } from '../lib/engine.js';

export async function render(el, { subjectId, temas: temaFilter, modo }) {
  const subject = subjectId ? await store.get('subjects', subjectId) : null;
  setCrumbs([{ label: 'Mi mochila', href: '/' }, ...(subject ? [{ label: subject.name, href: `/s/${subject.id}` }] : []), { label: 'Repasar' }]);
  const page = h('div.page', { style: { maxWidth: '760px' } });
  el.append(page);
  const only = temaFilter ? new Set(temaFilter.split(',')) : null;
  const pick = modo === 'fall' ? (c) => (c.lapses || 0) > 0 || c.lastGrade === 0 : (c) => isDue(c);
  const cards = (await store.list('cards', subjectId ? { subjectId } : undefined)).filter((c) => (!only || only.has(c.temaId)) && pick(c)).sort((a, b) => a.due.localeCompare(b.due));
  const items = (await store.list('items')).filter((i) => i.kind === 'exam' && i.data);
  const temas = await store.list('temas');
  let i = 0, done = 0, flipped = false;

  const find = (c) => {
    const it = items.find((x) => x.temaId === c.temaId);
    const q = it?.data.questions.find((x) => x.id === c.qid);
    const cs = q?.case ? (it.data.cases || []).find((x) => x.id === q.case) : null;
    return q ? { q, cs } : null;
  };

  function draw() {
    page.innerHTML = '';
    page.append(h('div.page-h', h('div', h('h1', modo === 'fall' ? 'Repaso de falladas' : 'Repasar'), h('p', `${cards.length - i} pendientes · ${done} repasadas hoy`))));
    while (i < cards.length && !find(cards[i])) i++;
    if (i >= cards.length) {
      page.append(h('div.card.empty', h('h2', done ? 'Repaso terminado' : 'No tienes nada pendiente'), h('p', done ? 'Las preguntas volverán cuando toque, más espaciadas cuanto mejor las sepas.' : 'Haz un examen en tema2exam: las preguntas que respondas entran aquí y vuelven justo antes de que las olvides.'), h('a.btn.primary', { href: subject ? `#/s/${subject.id}` : '#/' }, 'Volver')));
      return;
    }
    const c = cards[i];
    const { q, cs } = find(c);
    const t = temas.find((x) => x.id === c.temaId);
    const front = h('div.stack',
      h('div.row.between', h('span.chip', t ? `${t.number != null ? `T${t.number} · ` : ''}${t.title}` : ''), c.lapses ? h('span.chip.warn', `fallada ${c.lapses} ${c.lapses === 1 ? 'vez' : 'veces'}`) : null),
      cs ? h('div.callout.tip', h('b.k', cs.title || 'Caso'), h('span', cs.vignette)) : null,
      h('h2', { style: { fontSize: '20px', lineHeight: 1.35 } }, q.stem));
    const back = h('div.stack', { style: { borderTop: '1px solid var(--line)', paddingTop: '14px' } });
    if (q.type === 'match') back.append(h('ul', q.pairs.map((p) => h('li', `${p.left} → ${p.right}`))), q.why ? h('p.muted', q.why) : null);
    else if (q.type === 'order') back.append(h('ol', q.items.map((x) => h('li', x))), q.why ? h('p.muted', q.why) : null);
    else if (q.type === 'open') back.append(h('p', { html: rich(q.modelAnswer) }), h('ul', (q.keyPoints || []).map((k) => h('li', k))));
    else back.append(h('p', h('b', 'Respuesta: '), q.answer.special ? optText(q.answer) : q.answer.text), q.answer.why ? h('p.muted', q.answer.why) : null);
    const grades = h('div.row', { style: { justifyContent: 'center' } }, [['Otra vez', 0], ['Difícil', 1], ['Bien', 2], ['Fácil', 3]].map(([l, g]) => h('button.btn' + (g === 2 ? '.primary' : ''), { onclick: () => grade(g) }, l)));
    const card = h('div.card.pad.stack', front, flipped ? back : null, flipped ? grades : h('button.btn.primary', { onclick: () => { flipped = true; draw(); } }, 'Ver respuesta (espacio)'));
    page.append(card);
  }
  async function grade(g) {
    const c = cards[i];
    await store.put('cards', review(c, g));
    if (g === 0) cards.push({ ...c, due: new Date(Date.now() + 600000).toISOString() });
    i++; done++; flipped = false; draw();
  }
  const onKey = (e) => {
    if (e.target.closest('input,textarea,select')) return;
    if (e.key === ' ' && !flipped && i < cards.length) { e.preventDefault(); flipped = true; draw(); }
    else if (flipped && ['1', '2', '3', '4'].includes(e.key)) grade(Number(e.key) - 1);
  };
  document.addEventListener('keydown', onKey);
  draw();
  return () => document.removeEventListener('keydown', onKey);
}
