// Generation jobs: tema → web / exam / sim with Claude, saved as items in the mochila.
// Runs in the browser; progress goes out on the bus as 'job' events:
//   start · progress (streamed text; for the web also { sid }) · part (a web piece landed: { sid }) · done · error
// tema2web (simulario/web@2) is written in pieces: one outline call, then its sections (3 at a time) and a closing
// call, each well under the Edge Function's time limit. Finished pieces are saved as they land, so a closed tab
// resumes where it stopped (generate(..., { resume: true })).

import * as ai from './ai.js';
import { store } from './store/index.js';
import { bus } from './util.js';
import { simPrompt, examPrompt, webOutlinePrompt, webSectionPrompt, webClosePrompt } from './prompts.js';
import { offlineWeb } from './lib/web.js';
import { WEB2, validateOutline, validateSection, validateClose, sliceByAnchors, placeMissing, fallbackSection } from './lib/web2.js';
import { withMarkers } from './lib/figures.js';
import { validateSim } from './lib/sim.js';
import { validateBank } from './lib/engine.js';

const running = new Map();
export const itemId = (temaId, kind) => `${temaId}-${kind}`;
export const isRunning = (temaId, kind) => running.has(itemId(temaId, kind));
export const progress = (temaId, kind) => running.get(itemId(temaId, kind))?.text || '';
/** Characters streamed so far for one web section (for its «Escribiendo…» line). */
export const partProgress = (temaId, sid) => running.get(itemId(temaId, 'web'))?.parts?.[sid] || 0;

export const slugify = (s) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40) || 'tema';

const TASKS = {
  sim: { maxTokens: 16000, tier: 'complex', build: (t, s) => ({ prompt: simPrompt(t, s.name), validate: validateSim }) },
  exam: {
    maxTokens: 32000, tier: 'default',
    build: async (t, s, o) => ({
      prompt: await examPrompt(t, s.name, o),
      validate: (b) => {
        const e = validateBank(b);
        if (b?.tema?.id !== t.slug) e.push(`tema.id debe ser "${t.slug}"`);
        if ((b?.questions || []).length < Math.min(10, o.n || 30)) e.push('hay muy pocas preguntas');
        return e;
      },
    }),
  },
};

/** Offline web item, written right after a tema is added so the web pane always has content. */
export async function ensureOfflineWeb(tema) {
  const id = itemId(tema.id, 'web');
  if (await store.get('items', id)) return;
  await store.put('items', { id, kind: 'web', temaId: tema.id, subjectId: tema.subjectId, title: tema.title, status: 'ready', source: 'offline', data: offlineWeb(tema) });
}

/** Errors after which there is no point in writing the other pieces. */
const fatal = (e) => e?.name === 'AbortError' || ['quota', 'ai_closed', 'no_ai', 'web_expired', 'ai_unavailable'].includes(e?.code) || e?.status === 401;

/** Run async tasks with at most n at a time; stops starting new ones once stop() is true. */
async function pool(tasks, n, stop) {
  let i = 0;
  const worker = async () => { while (i < tasks.length && !stop()) { const t = tasks[i++]; await t(); } };
  await Promise.all(Array.from({ length: Math.min(n, tasks.length) }, worker));
}

async function runWeb(tema, subject, job, opts) {
  const id = itemId(tema.id, 'web');
  const prev = await store.get('items', id);
  const emit = (state, extra = {}) => bus.emit('job', { id, kind: 'web', temaId: tema.id, state, ...extra });
  const base = { id, kind: 'web', temaId: tema.id, subjectId: tema.subjectId, title: tema.title, source: 'ai', provider: ai.provider(), error: null };
  let chain = Promise.resolve();
  const save = (status = 'generating') => {
    const snap = JSON.parse(JSON.stringify(data));
    job.partial = snap;
    chain = chain.then(() => store.put('items', { ...base, status, data: snap })).catch((e) => console.error(e));
    return chain;
  };
  const images = tema.images || [];
  const pageOf = (im) => images.find((x) => x.id === im)?.page || null;

  let data;
  const resume = opts.resume && prev?.data?.schema === WEB2 && prev.data.plan?.length;
  if (resume) {
    data = JSON.parse(JSON.stringify(prev.data));
    data.stage = 'sections';
    for (const s of data.sections) if (s.state !== 'done') s.state = 'queued';
    await save();
  } else {
    data = { schema: WEB2, stage: 'outline', title: tema.title, number: tema.number ?? null, images, sections: [], close: null };
    await save();
    emit('part', { sid: 'outline' });
    const meta = {};
    const outline = await ai.json({
      prompt: webOutlinePrompt(tema, subject.name), validate: validateOutline, maxTokens: 7000, tier: 'default', task: 'web', signal: job.ctl.signal, meta,
      onText: (t) => { job.text = t; emit('progress', { sid: 'outline', chars: t.length }); },
    });
    data = {
      ...data, stage: 'sections', _parent: meta.usageId || null,
      title: outline.title || tema.title, number: outline.number ?? tema.number ?? null, subtitle: outline.subtitle || '',
      university: typeof outline.university === 'string' && outline.university.trim() ? outline.university.trim() : null,
      s30: outline.s30, mapa: outline.mapa, tablas: outline.tablas,
      plan: outline.plan.map((p) => ({ id: p.id, title: p.title, start: p.start })),
      sections: outline.plan.map((p) => ({ id: p.id, title: p.title, state: 'queued' })),
      close: null, generatedAt: new Date().toISOString(),
    };
    await save();
    emit('part', { sid: 'outline' });
  }

  const chunks = sliceByAnchors(withMarkers(tema.text || '', images), data.plan);
  const pages = Object.fromEntries(images.map((im) => [im.id, im.page]));
  const parent = data._parent;
  let stopped = null;
  job.parts = {};

  const sectionTask = (i) => async () => {
    const s = data.sections[i], chunk = chunks[i];
    s.state = 'writing'; save(); emit('part', { sid: s.id });
    try {
      const out = await ai.json({
        prompt: webSectionPrompt({ tema, subject: subject.name, plan: data.plan, index: i, chunk, pages }),
        validate: (x) => validateSection(x, { id: s.id, imgs: chunk.imgs }), maxTokens: 9000, tier: 'default', task: 'web_part', parent, signal: job.ctl.signal,
        onText: (t) => { job.parts[s.id] = t.length; emit('progress', { sid: s.id, chars: t.length }); },
      });
      Object.assign(s, { state: 'done', error: null, blocks: placeMissing(out, chunk.imgs, pageOf).blocks });
    } catch (e) {
      if (fatal(e)) { stopped ||= e; s.state = 'queued'; } else Object.assign(s, { state: 'error', error: e.message, blocks: placeMissing(fallbackSection(chunk), chunk.imgs, pageOf).blocks });
    }
    await save(); emit('part', { sid: s.id });
  };
  const closeTask = async () => {
    data.closeState = 'writing'; save(); emit('part', { sid: 'close' });
    try {
      data.close = await ai.json({
        prompt: webClosePrompt(tema, subject.name, data.plan), validate: validateClose, maxTokens: 7000, tier: 'default', task: 'web_part', parent, signal: job.ctl.signal,
        onText: (t) => { job.parts.close = t.length; emit('progress', { sid: 'close', chars: t.length }); },
      });
      data.closeState = 'done';
    } catch (e) { if (fatal(e)) stopped ||= e; data.closeState = fatal(e) ? 'queued' : 'error'; data.closeError = e.message; }
    await save(); emit('part', { sid: 'close' });
  };

  const tasks = data.sections.map((s, i) => (s.state === 'done' ? null : sectionTask(i))).filter(Boolean);
  if (data.closeState !== 'done') tasks.splice(Math.min(2, tasks.length), 0, closeTask); // the close needs only the text: start it early
  const n = ai.provider() === 'artifact' ? 2 : 3;
  await pool(tasks, n, () => !!stopped);
  if (stopped) throw Object.assign(stopped, { partial: data });
  data.stage = 'done';
  return data;
}

export async function generate(kind, tema, subject, opts = {}) {
  const id = itemId(tema.id, kind);
  if (running.has(id)) return running.get(id).promise;
  const ctl = new AbortController();
  const job = { text: '', ctl };
  running.set(id, job);
  const prev = await store.get('items', id);
  if (kind !== 'web') await store.put('items', { ...(prev || {}), id, kind, temaId: tema.id, subjectId: tema.subjectId, title: tema.title, status: 'generating', error: null, data: prev?.data || null });
  bus.emit('job', { id, kind, temaId: tema.id, state: 'start' });
  job.promise = (async () => {
    try {
      let data;
      if (kind === 'web') data = await runWeb(tema, subject, job, opts);
      else {
        const t = TASKS[kind];
        const built = await t.build(tema, subject, opts);
        data = await ai.json({
          ...built, maxTokens: t.maxTokens, tier: t.tier, task: kind, signal: ctl.signal,
          onText: (txt) => { job.text = txt; bus.emit('job', { id, kind, temaId: tema.id, state: 'progress', chars: txt.length }); },
        });
        if (kind === 'exam') { data.subject = subject.name; data.tema = { ...data.tema, id: tema.slug, number: tema.number ?? null, title: data.tema?.title || tema.title }; }
      }
      const item = await store.put('items', { id, kind, temaId: tema.id, subjectId: tema.subjectId, title: tema.title, status: 'ready', source: 'ai', provider: ai.provider(), data, opts: kind === 'web' ? {} : opts, error: null });
      bus.emit('job', { id, kind, temaId: tema.id, state: 'done' });
      return item;
    } catch (e) {
      const aborted = e.name === 'AbortError';
      // a web keeps every piece that was already written; the pane offers to continue from there
      const partial = kind === 'web' && (e.partial || job.partial)?.plan ? (e.partial || job.partial) : null;
      const keep = partial || prev?.data || null;
      await store.put('items', { ...(prev || {}), id, kind, temaId: tema.id, subjectId: tema.subjectId, title: tema.title, status: keep ? 'ready' : aborted ? 'idle' : 'error', source: partial ? 'ai' : prev?.source, error: aborted ? null : e.message, data: keep });
      bus.emit('job', { id, kind, temaId: tema.id, state: 'error', error: e.message });
      if (!aborted) throw e;
      return null;
    } finally {
      running.delete(id);
    }
  })();
  return job.promise;
}

export function cancel(temaId, kind) { running.get(itemId(temaId, kind))?.ctl.abort(); }

/** A web@2 that still has pieces to write (closed tab, quota, a failed section). */
export const webUnfinished = (d) => d?.schema === WEB2 && !!d.plan?.length && (d.sections.some((s) => s.state !== 'done') || d.closeState !== 'done');
