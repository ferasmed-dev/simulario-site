// Cloud backend: Supabase PostgREST over plain fetch (no SDK, no build step).
// Each kind is one table `study_<kind>` with (owner_id, id) as primary key and the record in `doc` jsonb.
// Row-level security makes every row visible to its owner only (backend/migration.sql).

const PAGE = 1000;
const TABLE = { subjects: 'study_subjects', temas: 'study_temas', items: 'study_items', attempts: 'study_attempts', cards: 'study_cards', prefs: 'study_prefs' };

export function supabaseStore({ url, anonKey, getToken, userId, fetchImpl }) {
  const f = fetchImpl || ((...a) => fetch(...a));
  const base = url.replace(/\/$/, '') + '/rest/v1/';

  async function call(path, init = {}) {
    const token = await getToken();
    const r = await f(base + path, {
      ...init,
      headers: { apikey: anonKey, Authorization: `Bearer ${token}`, 'Content-Type': 'application/json', ...(init.headers || {}) },
    });
    if (!r.ok) {
      let msg = `HTTP ${r.status}`;
      try { const j = await r.json(); msg = j.message || j.hint || msg; } catch (e) { /* no body */ }
      const err = new Error(msg); err.status = r.status; throw err;
    }
    if (r.status === 204) return null;
    const txt = await r.text();
    return txt ? JSON.parse(txt) : null;
  }
  const q = (v) => encodeURIComponent(v);
  const toRow = (rec) => ({ owner_id: userId(), id: rec.id, subject_id: rec.subjectId ?? null, tema_id: rec.temaId ?? null, doc: rec, updated_at: rec.updatedAt || new Date().toISOString() });

  return {
    name: 'cloud',
    async list(kind, where = {}) {
      let p = `${TABLE[kind]}?select=doc&order=updated_at.desc`;
      if (where.subjectId) p += `&subject_id=eq.${q(where.subjectId)}`;
      if (where.temaId) p += `&tema_id=eq.${q(where.temaId)}`;
      // PostgREST caps a response at max_rows (1000 on Supabase): page through.
      const rows = [];
      for (let off = 0; ; off += PAGE) {
        const page = await call(`${p}&limit=${PAGE}&offset=${off}`);
        rows.push(...page);
        if (page.length < PAGE) break;
      }
      return rows.map((r) => r.doc).filter((d) => {
        for (const [k, v] of Object.entries(where)) if (v !== undefined && d[k] !== v) return false;
        return true;
      });
    },
    async get(kind, id) {
      const rows = await call(`${TABLE[kind]}?select=doc&id=eq.${q(id)}&limit=1`);
      return rows[0]?.doc || null;
    },
    async put(kind, rec) {
      await call(`${TABLE[kind]}?on_conflict=owner_id,id`, {
        method: 'POST',
        headers: { Prefer: 'resolution=merge-duplicates,return=minimal' },
        body: JSON.stringify(toRow(rec)),
      });
      return rec;
    },
    async del(kind, id) { await call(`${TABLE[kind]}?id=eq.${q(id)}`, { method: 'DELETE' }); },
    async wipe() { for (const t of Object.values(TABLE).reverse()) await call(`${t}?owner_id=eq.${q(userId())}`, { method: 'DELETE' }); },
    /** Checks the tables exist (migration applied). */
    async ping() { await call('study_prefs?select=id&limit=1'); return true; },
  };
}
