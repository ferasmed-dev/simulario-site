// The one data API every view uses. Picks the backend (local IndexedDB or Supabase) and adds
// timestamps, change events, cascading deletes and export/import on top.

import { indexedStore, memoryStore, KINDS } from './local.js';
import { uid, now, bus } from '../util.js';

let backend = memoryStore();
export const store = {
  get backend() { return backend.name; },
  use(b) { backend = b; bus.emit('store:switch', b.name); },

  list: (kind, where) => backend.list(kind, where),
  get: (kind, id) => backend.get(kind, id),
  async put(kind, rec) {
    const r = { ...rec, id: rec.id || uid(), updatedAt: now() };
    if (!r.createdAt) r.createdAt = r.updatedAt;
    await backend.put(kind, r);
    bus.emit('change', { kind, rec: r });
    return r;
  },
  async patch(kind, id, fields) {
    const cur = await backend.get(kind, id);
    if (!cur) throw new Error(`${kind}/${id} not found`);
    return store.put(kind, { ...cur, ...fields });
  },
  async del(kind, id) { await backend.del(kind, id); bus.emit('change', { kind, id, deleted: true }); },

  /* ---------- domain helpers ---------- */
  subjects: () => backend.list('subjects'),
  temas: async (subjectId) => (await backend.list('temas', { subjectId })).sort((a, b) => (a.number ?? 1e9) - (b.number ?? 1e9) || String(a.title).localeCompare(b.title)),
  items: (where) => backend.list('items', where),
  async pref(key, fallback = null) { return (await backend.get('prefs', key))?.value ?? fallback; },
  setPref: (key, value) => store.put('prefs', { id: key, value }),

  /** Per-tema study state in one record: sections read, where the web was left, the exam in progress, the last simulation. */
  async temaState(temaId) { return (await backend.get('prefs', `tema:${temaId}`))?.value || {}; },
  async patchTemaState(temaId, patch, extra = {}) {
    const cur = await store.temaState(temaId);
    return store.put('prefs', { id: `tema:${temaId}`, temaId, ...extra, value: { ...cur, ...patch } });
  },

  async deleteSubject(id) {
    for (const t of await backend.list('temas', { subjectId: id })) await backend.del('prefs', `tema:${t.id}`).catch(() => {});
    for (const k of ['cards', 'attempts', 'items', 'temas']) for (const r of await backend.list(k, { subjectId: id })) {
      await backend.del(k, r.id);
      if (k === 'temas') bus.emit('change', { kind: 'temas', id: r.id, deleted: true }); // lets assets.js drop its pictures
    }
    await store.del('subjects', id);
  },
  async deleteTema(t) {
    for (const k of ['cards', 'attempts', 'items']) for (const r of await backend.list(k, { subjectId: t.subjectId, temaId: t.id })) await backend.del(k, r.id);
    await backend.del('prefs', `tema:${t.id}`).catch(() => {});
    await store.del('temas', t.id);
  },

  async dump() {
    const out = { schema: 'simulario/mochila@1', exportedAt: now() };
    for (const k of KINDS) out[k] = await backend.list(k);
    return out;
  },
  async restore(data, { into = backend } = {}) {
    if (!data || data.schema !== 'simulario/mochila@1') throw new Error('Archivo no válido');
    let n = 0;
    for (const k of KINDS) for (const r of data[k] || []) { await into.put(k, r); n++; }
    bus.emit('change', { kind: '*' });
    return n;
  },
  wipe: async () => { await backend.wipe(); bus.emit('change', { kind: '*' }); },
};

export async function openLocal() { return indexedStore(); }
