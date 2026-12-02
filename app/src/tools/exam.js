// tema2exam pane: the tema2exam app (tools/exam/) in a frame, fed with this subject's banks.
// Finished exams come back through onResult → attempts + spaced-repetition cards for «Repasar».
import { h, icon, bus, toast, debounce, now } from '../util.js';
import { store } from '../store/index.js';
import * as jobs from '../jobs.js';
import * as ai from '../ai.js';
import { genScreen, start, regenButton } from './shared.js';
import { newCard, review } from '../lib/srs.js';
import { tutorSystem } from '../prompts.js';

let seq = 0;
const configs = {};
window.__simExam = (name) => configs[name] || null;

export async function mount(body, { tema, subject, actions, resume }) {
  const name = `exam-${++seq}`;
  let offs = [];
  let opts = { style: 'exam', n: 30, cards: 15 };

  async function draw() {
    offs.forEach((f) => f()); offs = [];
    body.innerHTML = ''; actions.innerHTML = '';
    const item = await store.get('items', jobs.itemId(tema.id, 'exam'));
    if (item?.status === 'generating' && jobs.isRunning(tema.id, 'exam')) {
      const g = genScreen('exam', { tema, subject, state: 'generating' }); body.append(g); offs.push(g._off); return;
    }
    const all = (await store.items({ subjectId: subject.id })).filter((i) => i.kind === 'exam' && i.data?.questions?.length);
    const temas = await store.temas(subject.id);
    const bySlug = Object.fromEntries(temas.map((t) => [t.slug, t]));
    if (!item?.data) {
      const style = h('div.seg', [['exam', 'Como el examen'], ['study', 'Para estudiar']].map(([v, l]) => h('button', { 'aria-pressed': String(opts.style === v), onclick: (e) => { opts.style = v; style.querySelectorAll('button').forEach((b) => b.setAttribute('aria-pressed', String(b === e.currentTarget))); } }, l)));
      const count = h('div.seg', [20, 30, 40].map((n) => h('button', { 'aria-pressed': String(opts.n === n), onclick: (e) => { opts.n = n; count.querySelectorAll('button').forEach((b) => b.setAttribute('aria-pressed', String(b === e.currentTarget))); } }, `${n} preguntas`)));
      const extra = h('div.stack', { style: { justifyItems: 'center' } }, style, count,
        all.length ? h('button.btn.sm.ghost', { onclick: () => frame(all, bySlug, null) }, `Practicar con los ${all.length} temas que ya tienen banco`) : null);
      body.append(genScreen('exam', { tema, subject, state: item?.status === 'error' ? 'error' : 'empty', error: item?.error, extra, onStart: () => start('exam', tema, subject, opts) }));
      return;
    }
    const rb = regenButton('exam', tema, subject, () => item.opts || opts);
    if (rb) actions.append(rb);
    actions.append(h('span.chip', `${item.data.questions.length} preg.`));
    frame(all, bySlug, tema.slug, item.opts?.style || item.data.style);
  }

  const saveProgress = debounce(({ exam, answers, drafts, i }) => {
    if (!exam) return;
    const answered = answers.filter((a) => a != null).length;
    store.patchTemaState(tema.id, { exam: { exam, answers, drafts, i, n: exam.questions.length, answered, settings: { style: exam.settings.style, difficulty: exam.settings.difficulty, options: exam.settings.options }, at: now() } });
  }, 600);

  async function frame(items, bySlug, current, style) {
    body.innerHTML = '';
    const progress = resume ? (await store.temaState(tema.id)).exam : null;
    configs[name] = {
      resume: progress && progress.exam ? progress : null,
      onProgress: (p) => { if (p.answers.some((a) => a != null)) saveProgress(p); },
      banks: items.map((i) => i.data),
      defaults: { ...(current ? { temas: [current] } : {}), ...(style === 'exam' ? { style: 'exam', options: 5 } : style === 'study' ? { style: 'study', options: 4 } : {}) },
      tutor: ai.available() ? async (messages, system, onText) => ai.complete({ system: `${system}\n\n${tutorSystem({ subject: subject.name, tema })}`, messages, maxTokens: 1200, tier: 'quick', task: 'tutor', onText }) : undefined,
      onResult: (r) => saveResult(r, items, bySlug),
    };
    body.append(h('iframe.frame', { name, title: 'tema2exam', src: new URL('../../tools/exam/index.html', import.meta.url).href }));
  }

  async function saveResult({ exam, score, points }, items, bySlug) {
    try {
      await store.put('attempts', { subjectId: subject.id, temaId: tema.id, kind: 'exam', ok: score.ok, total: score.total, answered: score.answered, settings: exam.settings, byTema: score.byTema });
      for (const [i, q] of exam.questions.entries()) {
        const t = bySlug[q.tema]; if (!t) continue;
        const p = points[i];
        if (p == null) continue; // unanswered or open question not self-graded
        const id = `${t.id}--${q.id}`;
        const cur = (await store.get('cards', id)) || newCard({ id, subjectId: subject.id, temaId: t.id, qid: q.id, bank: q.tema, stem: q.stem.slice(0, 300) });
        await store.put('cards', review(cur, p >= 1 ? 2 : p > 0 ? 1 : 0));
      }
      await store.patchTemaState(tema.id, { exam: null });
      toast(`Guardado en tu mochila: ${String(score.ok).replace('.', ',')}/${score.total}. Las falladas vuelven en «Repasar».`);
    } catch (e) { console.error(e); toast('No se pudo guardar el resultado: ' + e.message, 'bad'); }
  }

  offs = [];
  const offJob = bus.on('job', (e) => { if (e.temaId === tema.id && e.kind === 'exam' && e.state !== 'progress') draw(); });
  await draw();
  return { destroy() { offs.forEach((f) => f()); offJob(); delete configs[name]; } };
}
