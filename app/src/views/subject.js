// One subject: its temas with what has been generated for each, the radar summary and review entry point.
import { h, icon, relTime, bus, toast, debounce, confirmBox } from '../util.js';
import { store } from '../store/index.js';
import { setCrumbs, go } from '../app.js';
import { subjectForm, daysTo, masteryOf, statusDots } from './common.js';
import { isDue } from '../lib/srs.js';
import * as jobs from '../jobs.js';
import * as ai from '../ai.js';

export async function render(el, { subjectId }) {
  const page = h('div.page');
  el.append(page);
  const draw = async () => {
    const s = await store.get('subjects', subjectId);
    if (!s) { page.innerHTML = ''; page.append(h('div.empty', h('h2', 'Esta asignatura ya no existe'), h('a.btn.primary', { href: '#/' }, 'Volver a mi mochila'))); return; }
    setCrumbs([{ label: 'Mi mochila', href: '/' }, { label: s.name }]);
    const [temas, items, cards] = await Promise.all([store.temas(subjectId), store.items({ subjectId }), store.list('cards', { subjectId })]);
    const radar = items.find((i) => i.kind === 'radar');
    const d = daysTo(s.examDate);
    const due = cards.filter((c) => isDue(c)).length;
    page.innerHTML = '';
    page.append(h('div.page-h',
      h('div', h('span.lbl', { style: { color: s.color } }, 'Asignatura'), h('h1', s.name),
        h('p', `${temas.length} temas · dominio ${masteryOf(cards)} %${d != null && d >= 0 ? ` · examen en ${d} días` : ''}`)),
      h('div.row',
        due ? h('a.btn', { href: `#/repasar/${s.id}`, html: `${icon('repeat')}Repasar (${due})` }) : null,
        h('button.btn.ghost', { onclick: async () => { const r = await subjectForm(s); if (r) await store.put('subjects', r); } }, 'Editar'),
        h('button.btn.ghost', { 'aria-label': 'Borrar asignatura', html: icon('trash'), onclick: async () => {
          if (await confirmBox(`¿Borrar ${s.name}?`, 'Se borran sus temas, exámenes, simulaciones y repasos. No se puede deshacer.', 'Borrar', true)) { await store.deleteSubject(s.id); go('/'); }
        } }),
        h('a.btn.primary', { href: `#/nuevo/${s.id}`, html: `${icon('up')}Añadir temas` }))));

    if (!temas.length) {
      page.append(h('div.card.empty', h('h2', 'Añade el primer tema'), h('p', 'Sube uno o varios PDF (o pega el texto). Cada archivo se convierte en un tema de esta asignatura.'), h('a.btn.primary', { href: `#/nuevo/${s.id}` }, 'Subir temas')));
    } else {
      const missing = temas.filter((t) => ['web', 'exam', 'sim'].some((k) => !items.some((i) => i.temaId === t.id && i.kind === k && i.source !== 'offline' && i.status === 'ready')));
      page.append(h('div.row.between', { style: { margin: '6px 0 10px' } }, h('h2.sec-t', { style: { margin: 0 } }, 'Temas'),
        missing.length && ai.available() ? h('button.btn.sm', { html: `${icon('spark')}Generar lo que falta (${missing.length} temas)`, onclick: (e) => generateAll(s, missing, items, e.currentTarget) }) : null));
      page.append(h('div.card', temas.map((t) => {
        const tc = cards.filter((c) => c.temaId === t.id);
        return h('a.tema-row', { href: `#/t/${t.id}` },
          h('span.num', t.number != null ? String(t.number) : '·'),
          h('span', h('span.t', t.title), h('br'), h('span.muted', { style: { fontSize: '13px' } }, `${t.pages || 1} pág. · ${relTime(t.updatedAt)}${tc.length ? ` · dominio ${masteryOf(tc)} %` : ''}`)),
          statusDots(items, t.id),
          h('span.btn.sm', 'Abrir'));
      })));
    }

    page.append(h('h2.sec-t', { html: `${icon('radar', 20)}exam2radar` }));
    if (radar?.data?.exams?.length) {
      const temaName = (id) => temas.find((t) => t.id === id)?.title || 'Sin tema asignado';
      const top = (radar.data.summary?.rows || []).filter((r) => r.temaId).slice(0, 3);
      page.append(h('a.card.pad', { href: `#/s/${s.id}/radar`, style: { display: 'grid', gap: '10px', textDecoration: 'none', color: 'var(--ink)' } },
        h('div.row.between', h('b', `${radar.data.exams.length} exámenes · ${radar.data.summary?.totalQuestions || 0} preguntas analizadas`), h('span.btn.sm', 'Ver radar')),
        top.length ? h('div.muted', 'Lo que más cae: ', top.map((r, i) => h('b', { style: { color: 'var(--ink)' } }, `${i ? ' · ' : ''}${temaName(r.temaId)}`))) : null));
    } else {
      page.append(h('div.card.pad.row.between', h('span.muted', 'Sube exámenes de otros años y descubre qué temas caen más y qué preguntas se repiten.'), h('a.btn', { href: `#/s/${s.id}/radar` }, 'Abrir radar')));
    }
  };
  async function generateAll(s, temas, items, btn) {
    btn.disabled = true;
    let n = 0;
    for (const t of temas) {
      for (const k of ['web', 'exam', 'sim']) {
        if (items.some((i) => i.temaId === t.id && i.kind === k && i.source !== 'offline' && i.status === 'ready')) continue;
        try { await jobs.generate(k, t, s, k === 'exam' ? { style: 'exam', n: 30, cards: 15 } : {}); n++; }
        catch (e) { toast(`${t.title}: ${e.message}`, 'bad'); if (e.code === 'quota' || e.code === 'no_ai') return; }
      }
    }
    toast(`Listo: ${n} materiales generados`);
  }
  await draw();
  const off = bus.on('change', debounce(draw, 250));
  return () => off();
}
