// Generation jobs: tema → web / exam / sim with Claude, saved as items in the mochila.
// Runs in the browser; progress (streamed text) goes out on the bus as 'job' events.

import * as ai from './ai.js';
import { store } from './store/index.js';
import { bus } from './util.js';
import { webPrompt, simPrompt, examPrompt } from './prompts.js';
import { validateWeb, offlineWeb } from './lib/web.js';
import { validateSim } from './lib/sim.js';
import { validateBank } from './lib/engine.js';

const running = new Map();
export const itemId = (temaId, kind) => `${temaId}-${kind}`;
export const isRunning = (temaId, kind) => running.has(itemId(temaId, kind));
export const progress = (temaId, kind) => running.get(itemId(temaId, kind))?.text || '';

export const slugify = (s) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40) || 'tema';

const TASKS = {
  web: { maxTokens: 32000, tier: 'default', build: (t, s) => ({ prompt: webPrompt(t, s.name), validate: validateWeb }) },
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

export async function generate(kind, tema, subject, opts = {}) {
  const id = itemId(tema.id, kind);
  if (running.has(id)) return running.get(id).promise;
  const ctl = new AbortController();
  const job = { text: '', ctl };
  running.set(id, job);
  const prev = await store.get('items', id);
  await store.put('items', { ...(prev || {}), id, kind, temaId: tema.id, subjectId: tema.subjectId, title: tema.title, status: 'generating', error: null, data: prev?.data || null });
  bus.emit('job', { id, kind, temaId: tema.id, state: 'start' });
  job.promise = (async () => {
    try {
      const t = TASKS[kind];
      const built = await t.build(tema, subject, opts);
      const data = await ai.json({
        ...built, maxTokens: t.maxTokens, tier: t.tier, task: kind, signal: ctl.signal,
        onText: (txt) => { job.text = txt; bus.emit('job', { id, kind, temaId: tema.id, state: 'progress', chars: txt.length }); },
      });
      if (kind === 'exam') { data.subject = subject.name; data.tema = { ...data.tema, id: tema.slug, number: tema.number ?? null, title: data.tema?.title || tema.title }; }
      const item = await store.put('items', { id, kind, temaId: tema.id, subjectId: tema.subjectId, title: tema.title, status: 'ready', source: 'ai', provider: ai.provider(), data, opts, error: null });
      bus.emit('job', { id, kind, temaId: tema.id, state: 'done' });
      return item;
    } catch (e) {
      const aborted = e.name === 'AbortError';
      await store.put('items', { ...(prev || {}), id, kind, temaId: tema.id, subjectId: tema.subjectId, title: tema.title, status: prev?.data ? 'ready' : aborted ? 'idle' : 'error', error: aborted ? null : e.message, data: prev?.data || null });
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
