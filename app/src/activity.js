// Everything the home page shows is derived from what is already saved: no separate log to keep in sync.
//   snapshot()  → one read of the whole mochila
//   activity()  → «Actividad reciente» (exams taken, reviews, materials created, uploads, radar, simulations)
//   resume()    → «Sigue donde lo dejaste» (exam in progress, flashcards due, web, simulation)
import { store } from './store/index.js';
import { isDue, mastery } from './lib/srs.js';

const KIND_LABEL = { web: 'Web', exam: 'Examen', sim: 'Simulación', radar: 'Radar' };

export async function snapshot() {
  const [subjects, temas, items, cards, attempts, prefs] = await Promise.all([
    store.subjects(), store.list('temas'), store.list('items'), store.list('cards'), store.list('attempts'), store.list('prefs'),
  ]);
  const state = {};
  for (const p of prefs) if (String(p.id).startsWith('tema:')) state[p.id.slice(5)] = { ...(p.value || {}), updatedAt: p.updatedAt };
  const temaById = Object.fromEntries(temas.map((t) => [t.id, t]));
  const subjectById = Object.fromEntries(subjects.map((s) => [s.id, s]));
  return { subjects, temas, items, cards, attempts, state, temaById, subjectById, prefs };
}

export const temaLabel = (t) => (t ? `${t.number != null ? `Tema ${t.number} · ` : ''}${t.title}` : 'Tema');
export const temaShort = (t) => (t ? `${t.number != null ? `T${t.number} ` : ''}${t.title}` : 'Tema');

/** Newest first. Each entry: { type, what, when (ISO), detail, href, subjectId, temaId }. */
export function activity(snap) {
  const out = [];
  const { temaById, subjectById } = snap;
  for (const a of snap.attempts) {
    const t = temaById[a.temaId];
    out.push({ type: 'Examen', what: temaShort(t), when: a.createdAt, detail: `${fmtScore(a.ok)}/${a.total} · ${a.settings?.style === 'exam' ? 'estilo examen' : 'estudio'}`, href: t ? `#/t/${t.id}?focus=exam` : '#/', subjectId: a.subjectId, temaId: a.temaId });
  }
  // Reviews: one entry per tema and day.
  const days = new Map();
  for (const c of snap.cards) {
    if (!c.lastReview) continue;
    const key = `${c.temaId}|${c.lastReview.slice(0, 10)}`;
    const d = days.get(key) || { n: 0, when: c.lastReview, c };
    d.n++; if (c.lastReview > d.when) d.when = c.lastReview;
    days.set(key, d);
  }
  for (const { n, when, c } of days.values()) {
    const t = temaById[c.temaId];
    out.push({ type: 'Tarjetas', what: temaShort(t), when, detail: `${n} repasadas`, href: `#/repasar/${c.subjectId}`, subjectId: c.subjectId, temaId: c.temaId });
  }
  for (const i of snap.items) {
    if (i.source === 'offline' || i.status !== 'ready' || !i.data) continue;
    const t = temaById[i.temaId];
    const s = subjectById[i.subjectId];
    if (i.kind === 'radar') out.push({ type: 'Radar', what: s?.name || 'Radar', when: i.updatedAt, detail: `${i.data.exams?.length || 0} exámenes subidos`, href: `#/s/${i.subjectId}/radar`, subjectId: i.subjectId });
    else out.push({ type: KIND_LABEL[i.kind], what: temaShort(t), when: i.createdAt || i.updatedAt, detail: i.source === 'demo' ? 'ejemplo' : 'creada con IA', href: t ? `#/t/${t.id}?focus=${i.kind}` : '#/', subjectId: i.subjectId, temaId: i.temaId });
  }
  for (const t of snap.temas) {
    out.push({ type: 'Tema', what: temaShort(t), when: t.createdAt, detail: t.source?.fileName && t.source.fileName !== 'ejemplo' ? 'subido desde archivo' : 'añadido', href: `#/t/${t.id}`, subjectId: t.subjectId, temaId: t.id });
  }
  for (const [tid, st] of Object.entries(snap.state)) {
    const t = temaById[tid]; if (!t) continue;
    if (st.exam?.at) out.push({ type: 'Examen', what: temaShort(t), when: st.exam.at, detail: `pregunta ${Math.min(st.exam.i + 1, st.exam.n)} de ${st.exam.n}`, href: `#/t/${tid}?focus=exam&resume=1`, subjectId: t.subjectId, temaId: tid });
    if (st.sim?.at) out.push({ type: 'Sim', what: temaShort(t), when: st.sim.at, detail: st.sim.preset || 'valores propios', href: `#/t/${tid}?focus=sim`, subjectId: t.subjectId, temaId: tid });
  }
  return out.filter((e) => e.when).sort((a, b) => b.when.localeCompare(a.when));
}

/** The four «Sigue donde lo dejaste» cards, each null when there's nothing to resume. */
export function resume(snap) {
  const { temaById, subjectById } = snap;
  const entries = Object.entries(snap.state).filter(([tid]) => temaById[tid]);
  const latest = (key) => entries.filter(([, s]) => s[key]?.at).sort((a, b) => b[1][key].at.localeCompare(a[1][key].at))[0];

  let exam = null;
  const ex = latest('exam');
  if (ex) {
    const [tid, s] = ex; const t = temaById[tid];
    exam = { t, s: subjectById[t.subjectId], when: s.exam.at, i: s.exam.i, n: s.exam.n, answered: s.exam.answered, settings: s.exam.settings, href: `#/t/${tid}?focus=exam&resume=1`, inProgress: true };
  } else {
    const a = [...snap.attempts].sort((x, y) => y.createdAt.localeCompare(x.createdAt))[0];
    if (a && temaById[a.temaId]) { const t = temaById[a.temaId]; exam = { t, s: subjectById[t.subjectId], when: a.createdAt, ok: a.ok, total: a.total, settings: a.settings, href: `#/t/${t.id}?focus=exam`, inProgress: false }; }
  }

  const due = snap.cards.filter((c) => isDue(c));
  const bySubject = {};
  for (const c of due) {
    const b = (bySubject[c.subjectId] ||= { n: 0, temas: new Set() });
    b.n++; const t = temaById[c.temaId]; if (t) b.temas.add(t.number != null ? `T${t.number}` : t.title);
  }
  const cards = { n: due.length, parts: Object.entries(bySubject).sort((a, b) => b[1].n - a[1].n).map(([sid, b]) => `${b.n} de ${subjectById[sid]?.name || 'otra'}${b.temas.size ? ` (${[...b.temas].slice(0, 3).join(', ')})` : ''}`), minutes: Math.max(1, Math.round(due.length * 0.5)), next: snap.cards.filter((c) => !isDue(c)).map((c) => c.due).sort()[0] || null };

  let web = null;
  const w = latest('webPos');
  if (w) { const [tid, s] = w; const t = temaById[tid]; web = { t, s: subjectById[t.subjectId], when: s.webPos.at, section: s.webPos.title, pct: s.webPos.total ? Math.round(((s.read || []).length / s.webPos.total) * 100) : 0, href: `#/t/${tid}?focus=web` }; }

  let sim = null;
  const m = latest('sim');
  if (m) { const [tid, s] = m; const t = temaById[tid]; sim = { t, s: subjectById[t.subjectId], when: s.sim.at, preset: s.sim.preset, summary: s.sim.summary, href: `#/t/${tid}?focus=sim` }; }

  return { exam, cards, web, sim };
}

/** Per-subject numbers for the subject cards. */
export function subjectStats(snap, s) {
  const temas = snap.temas.filter((t) => t.subjectId === s.id).sort((a, b) => (a.number ?? 1e9) - (b.number ?? 1e9));
  const items = snap.items.filter((i) => i.subjectId === s.id && i.source !== 'offline' && i.status === 'ready' && i.data);
  const cards = snap.cards.filter((c) => c.subjectId === s.id);
  const count = (k) => items.filter((i) => i.kind === k).length;
  return {
    temas,
    created: items.length,
    mastery: Math.round(mastery(cards) * 100),
    cells: temas.map((t) => { const tc = cards.filter((c) => c.temaId === t.id); return { t, m: tc.length ? Math.round(mastery(tc) * 100) : null }; }),
    badges: [[count('web'), 'web', 'webs'], [count('exam'), 'examen', 'exámenes'], [cards.length, 'tarjeta en repaso', 'tarjetas en repaso'], [count('sim'), 'simulación', 'simulaciones'], [count('radar'), 'radar', 'radar']].filter(([n]) => n).map(([n, one, many]) => `${n} ${n === 1 ? one : many}`),
  };
}

export const fmtScore = (x) => String(Math.round((x || 0) * 10) / 10).replace('.', ',');
