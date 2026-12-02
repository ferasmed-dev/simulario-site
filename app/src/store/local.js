// Local backend: IndexedDB in the browser (memory when IndexedDB isn't available, e.g. tests or private mode).
// Same contract as the Supabase backend: list / get / put / del / dump / restore / wipe.

export const KINDS = ['subjects', 'temas', 'items', 'attempts', 'cards', 'prefs'];
const DB = 'simulario';
const VERSION = 1;

function match(rec, where) {
  for (const [k, v] of Object.entries(where || {})) if (v !== undefined && rec[k] !== v) return false;
  return true;
}
const byUpdated = (a, b) => String(b.updatedAt || '').localeCompare(String(a.updatedAt || ''));

export function memoryStore() {
  const data = Object.fromEntries(KINDS.map((k) => [k, new Map()]));
  const clone = (x) => (x == null ? x : JSON.parse(JSON.stringify(x)));
  return {
    name: 'memory',
    async list(kind, where) { return [...data[kind].values()].filter((r) => match(r, where)).sort(byUpdated).map(clone); },
    async get(kind, id) { return clone(data[kind].get(id)) || null; },
    async put(kind, rec) { data[kind].set(rec.id, clone(rec)); return clone(rec); },
    async del(kind, id) { data[kind].delete(id); },
    async wipe() { for (const k of KINDS) data[k].clear(); },
  };
}

function req(r) { return new Promise((res, rej) => { r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); }); }

export async function indexedStore() {
  if (typeof indexedDB === 'undefined') return memoryStore();
  let db;
  try {
    db = await new Promise((res, rej) => {
      const open = indexedDB.open(DB, VERSION);
      open.onupgradeneeded = () => {
        const d = open.result;
        for (const k of KINDS) {
          if (d.objectStoreNames.contains(k)) continue;
          const s = d.createObjectStore(k, { keyPath: 'id' });
          if (k !== 'subjects' && k !== 'prefs') s.createIndex('subjectId', 'subjectId');
        }
      };
      open.onsuccess = () => res(open.result);
      open.onerror = () => rej(open.error);
      open.onblocked = () => rej(new Error('blocked'));
    });
  } catch (e) {
    console.warn('IndexedDB unavailable, using memory', e);
    return memoryStore();
  }
  const tx = (kind, mode = 'readonly') => db.transaction(kind, mode).objectStore(kind);
  return {
    name: 'local',
    async list(kind, where) {
      const s = tx(kind);
      const rows = where?.subjectId && s.indexNames.contains('subjectId')
        ? await req(s.index('subjectId').getAll(where.subjectId))
        : await req(s.getAll());
      return rows.filter((r) => match(r, where)).sort(byUpdated);
    },
    async get(kind, id) { return (await req(tx(kind).get(id))) || null; },
    async put(kind, rec) { await req(tx(kind, 'readwrite').put(rec)); return rec; },
    async del(kind, id) { await req(tx(kind, 'readwrite').delete(id)); },
    async wipe() { for (const k of KINDS) await req(tx(k, 'readwrite').clear()); },
  };
}
