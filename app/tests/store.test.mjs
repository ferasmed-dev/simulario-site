import { test } from 'node:test';
import assert from 'node:assert/strict';
import { memoryStore } from '../src/store/local.js';
import { supabaseStore } from '../src/store/supabase.js';
import { store } from '../src/store/index.js';

test('store facade: put adds ids and timestamps, cascade deletes, dump/restore', async () => {
  store.use(memoryStore());
  const s = await store.put('subjects', { name: 'Nefro' });
  assert.ok(s.id && s.createdAt && s.updatedAt);
  const t = await store.put('temas', { subjectId: s.id, title: 'T1', number: 2 });
  await store.put('temas', { subjectId: s.id, title: 'T0', number: 1 });
  await store.put('items', { id: `${t.id}-web`, subjectId: s.id, temaId: t.id, kind: 'web' });
  await store.put('cards', { id: 'c1', subjectId: s.id, temaId: t.id });
  assert.deepEqual((await store.temas(s.id)).map((x) => x.number), [1, 2]);
  const dump = await store.dump();
  assert.equal(dump.items.length, 1);
  await store.deleteTema(t);
  assert.equal((await store.items({ subjectId: s.id })).length, 0);
  assert.equal((await store.list('cards')).length, 0);
  await store.deleteSubject(s.id);
  assert.equal((await store.list('temas')).length, 0);
  const n = await store.restore(dump);
  assert.equal(n, 5);
  assert.equal((await store.subjects()).length, 1);
  await store.setPref('layout', { a: 1 });
  assert.deepEqual(await store.pref('layout'), { a: 1 });
  await assert.rejects(store.restore({ schema: 'otro' }));
});

test('supabase store: PostgREST requests carry the key, the token, filters and upserts', async () => {
  const calls = [];
  const fake = async (url, init = {}) => {
    calls.push({ url, init });
    if ((init.method || 'GET') === 'GET') return new Response(JSON.stringify([{ doc: { id: 'a', subjectId: 's1', title: 'x' } }]), { status: 200 });
    return new Response(null, { status: 201 });
  };
  const db = supabaseStore({ url: 'https://ref.supabase.co/', anonKey: 'anon', getToken: async () => 'jwt', userId: () => 'u1', fetchImpl: fake });
  const rows = await db.list('temas', { subjectId: 's1' });
  assert.equal(rows[0].title, 'x');
  assert.match(calls[0].url, /\/rest\/v1\/study_temas\?select=doc&order=updated_at\.desc&subject_id=eq\.s1&limit=1000&offset=0$/);
  assert.equal(calls[0].init.headers.apikey, 'anon');
  assert.equal(calls[0].init.headers.Authorization, 'Bearer jwt');
  await db.put('items', { id: 'i1', subjectId: 's1', temaId: 't1', kind: 'web', updatedAt: '2026-01-01T00:00:00Z' });
  const put = calls[1];
  assert.match(put.url, /study_items\?on_conflict=owner_id,id$/);
  assert.equal(put.init.method, 'POST');
  assert.match(put.init.headers.Prefer, /merge-duplicates/);
  const body = JSON.parse(put.init.body);
  assert.deepEqual({ owner_id: body.owner_id, id: body.id, subject_id: body.subject_id, tema_id: body.tema_id }, { owner_id: 'u1', id: 'i1', subject_id: 's1', tema_id: 't1' });
  await db.del('items', 'i1');
  assert.equal(calls[2].init.method, 'DELETE');
  const err = supabaseStore({ url: 'https://x', anonKey: 'a', getToken: async () => 't', userId: () => 'u', fetchImpl: async () => new Response(JSON.stringify({ message: 'relation does not exist' }), { status: 404 }) });
  await assert.rejects(err.ping(), /relation does not exist/);
});

test('supabase store: lists page through more than 1000 rows', async () => {
  const offsets = [];
  const fake = async (url) => {
    const off = Number(/offset=(\d+)/.exec(url)[1]); offsets.push(off);
    const n = off < 2000 ? 1000 : 7;
    return new Response(JSON.stringify(Array.from({ length: n }, (_, i) => ({ doc: { id: `c${off + i}` } }))), { status: 200 });
  };
  const db = supabaseStore({ url: 'https://x', anonKey: 'a', getToken: async () => 't', userId: () => 'u', fetchImpl: fake });
  const rows = await db.list('cards');
  assert.equal(rows.length, 2007);
  assert.deepEqual(offsets, [0, 1000, 2000]);
});
