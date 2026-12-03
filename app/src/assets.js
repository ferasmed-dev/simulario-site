// Pictures taken from uploaded temas (lib/pdf.js), stored apart from the records so documents stay small.
//   local / memory backend → IndexedDB database `simulario-assets` (keys `<temaId>/<imageId>`)
//   cloud backend          → Supabase Storage, private bucket `study-assets`, path `<userId>/<temaId>/<imageId>.jpg`
//                            (owner-only policies; created by the simulario-radar migration web_parts_and_study_assets)
// url() hands out object URLs, cached for the session.

import { store } from './store/index.js';
import { config } from './config.js';
import * as auth from './auth.js';
import { bus } from './util.js';

const BUCKET = 'study-assets';
const urls = new Map();
const mem = new Map();
const key = (temaId, id) => `${temaId}/${id}`;

let dbp = null;
function idb() {
  if (!dbp) dbp = new Promise((res) => {
    if (typeof indexedDB === 'undefined') return res(null);
    try {
      const o = indexedDB.open('simulario-assets', 1);
      o.onupgradeneeded = () => o.result.createObjectStore('blobs');
      o.onsuccess = () => res(o.result);
      o.onerror = () => res(null);
      o.onblocked = () => res(null);
    } catch (e) { res(null); }
  });
  return dbp;
}
const req = (r) => new Promise((res, rej) => { r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });

const local = {
  async put(k, blob) { const db = await idb(); if (!db) return void mem.set(k, blob); await req(db.transaction('blobs', 'readwrite').objectStore('blobs').put(blob, k)); },
  async get(k) { const db = await idb(); if (!db) return mem.get(k) || null; return (await req(db.transaction('blobs').objectStore('blobs').get(k))) || null; },
  async delPrefix(prefix) {
    for (const k of [...mem.keys()]) if (k.startsWith(prefix)) mem.delete(k);
    const db = await idb(); if (!db) return;
    await req(db.transaction('blobs', 'readwrite').objectStore('blobs').delete(IDBKeyRange.bound(prefix, prefix + '￿')));
  },
};

const base = () => config().supabaseUrl.replace(/\/$/, '') + '/storage/v1';
const uid = () => auth.current()?.user?.id;
async function hdr(extra = {}) { return { apikey: config().supabaseAnonKey, Authorization: `Bearer ${await auth.token()}`, ...extra }; }
const objPath = (k) => `${uid()}/${k}.jpg`;

const cloud = {
  async put(k, blob) {
    const r = await fetch(`${base()}/object/${BUCKET}/${objPath(k)}`, { method: 'POST', headers: await hdr({ 'content-type': blob.type || 'image/jpeg', 'x-upsert': 'true' }), body: blob });
    if (!r.ok) throw new Error(`No se pudo guardar la imagen (HTTP ${r.status})`);
  },
  async get(k) {
    const r = await fetch(`${base()}/object/authenticated/${BUCKET}/${objPath(k)}`, { headers: await hdr() });
    return r.ok ? r.blob() : null;
  },
  async delPrefix(prefix) {
    const r = await fetch(`${base()}/object/list/${BUCKET}`, { method: 'POST', headers: await hdr({ 'content-type': 'application/json' }), body: JSON.stringify({ prefix: `${uid()}/${prefix}`, limit: 1000 }) });
    if (!r.ok) return;
    const names = (await r.json()).map((o) => `${uid()}/${prefix}${o.name}`);
    if (names.length) await fetch(`${base()}/object/${BUCKET}`, { method: 'DELETE', headers: await hdr({ 'content-type': 'application/json' }), body: JSON.stringify({ prefixes: names }) });
  },
};

const backend = () => (store.backend === 'cloud' && uid() ? cloud : local);

export async function put(temaId, id, blob) {
  await backend().put(key(temaId, id), blob);
  const old = urls.get(key(temaId, id)); if (old) URL.revokeObjectURL(old);
  urls.delete(key(temaId, id));
}

/** Object URL for a picture, or null when it is missing. */
export async function url(temaId, id) {
  const k = key(temaId, id);
  if (urls.has(k)) return urls.get(k);
  let blob = null;
  try { blob = await backend().get(k); } catch (e) { blob = null; }
  if (!blob) return null;
  const u = URL.createObjectURL(blob);
  urls.set(k, u);
  return u;
}

/** Picture as a data: URL (for the standalone HTML download). */
export async function dataUrl(temaId, id) {
  const u = await url(temaId, id);
  if (!u) return null;
  const blob = await (await fetch(u)).blob();
  return new Promise((res) => { const fr = new FileReader(); fr.onload = () => res(fr.result); fr.onerror = () => res(null); fr.readAsDataURL(blob); });
}

export async function removeTema(temaId) {
  for (const k of [...urls.keys()]) if (k.startsWith(temaId + '/')) { URL.revokeObjectURL(urls.get(k)); urls.delete(k); }
  try { await backend().delPrefix(temaId + '/'); } catch (e) { console.warn('could not delete pictures of', temaId, e); }
}

bus.on('change', (e) => { if (e.kind === 'temas' && e.deleted && e.id) removeTema(e.id); });
