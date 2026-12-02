// exam2radar, in the browser: past exams → questions → temas → what falls most, what repeats, what to study tonight.
// Pure functions (tested in tests/radar.test.mjs). Tagging is TF-IDF against the student's own temas, so it is free
// and works offline; Claude can re-tag when AI is connected (prompts.radarTag).

import { tfidf, jaccard, fold } from './text.js';

/** Year from a file name or the first lines of the exam ("2019", "curso 2018-19" → 2019). */
export function detectYear(name, text = '') {
  const pick = (s) => {
    const range = /(20\d{2})\s*[-/]\s*(20)?(\d{2})\b/.exec(s);
    if (range) return Number(range[1]) + 1;
    const y = /(?:^|\D)(19[89]\d|20\d{2})(?!\d)/.exec(s);
    return y ? Number(y[1]) : null;
  };
  return pick(String(name || '')) || pick(String(text).slice(0, 600)) || null;
}

const Q_START = /^\s*(?:(?:pregunta|preg\.?|p)\s*)?(\d{1,3})\s*[.)\-–:]\s*(\S.*)$/i;
const OPT = /^\s*(?:\(?([a-eA-E])\s*[).\-–:]|([a-eA-E])\s{2,})\s*(.+)$/;

/** Split exam text into questions with options. Tolerates options on one line ("a) … b) …"). */
export function splitQuestions(text) {
  const lines = String(text).split('\n').map((l) => l.replace(/\s+/g, ' ').trim()).filter(Boolean);
  const out = [];
  let cur = null, expect = 1, section = null;
  const keys = [];
  const flush = () => { if (cur && cur.stem.length > 8) out.push(cur); cur = null; };
  for (const raw of lines) {
    const sec = /^(?:T|tema)\s?(\d{1,3})\s*[).:\-–]\s*(\S.{2,80})$/i.exec(raw);
    if (sec) { flush(); section = { number: Number(sec[1]), title: sec[2].trim(), answers: /respuesta|soluci|plantilla|clave/i.test(sec[2]) }; expect = 1; continue; }
    if (/^(respuestas|soluciones|plantilla|clave de respuestas|hoja de respuestas)\b/i.test(raw)) { flush(); section = { ...(section || {}), number: section?.number ?? null, answers: true }; }
    if (section?.answers) { // answer key block: "1. b", "2) c - explanation"
      for (const m of raw.matchAll(/(?:^|\s)(\d{1,3})\s*[.)\-:]\s*([a-eA-E])(?=\b|\s|$)/g)) keys.push({ section: section.number, n: Number(m[1]), answer: m[2].toLowerCase() });
      continue;
    }
    // Options packed in one line: "a) x b) y c) z"
    const packed = raw.split(/\s(?=[b-eB-E]\)\s)/);
    for (const line of packed) {
      const q = Q_START.exec(line);
      const n = q ? Number(q[1]) : null;
      const restart = n === 1 && cur && (cur.options.length >= 2 || cur.stem.length > 60);
      if (q && (n === expect || restart || (cur === null && n <= 3) || (n > expect && n - expect <= 3)) && !(cur && !cur.options.length && cur.stem.length < 20)) {
        flush();
        cur = { n, stem: q[2], options: [], section };
        expect = n + 1;
        continue;
      }
      if (!cur) continue;
      const o = OPT.exec(line);
      if (o) { cur.options.push({ label: (o[1] || o[2]).toLowerCase(), text: o[3] }); continue; }
      if (cur.options.length) cur.options[cur.options.length - 1].text += ' ' + line;
      else cur.stem += ' ' + line;
    }
  }
  flush();
  return out.map((q) => {
    const k = keys.find((x) => x.n === q.n && (x.section ?? null) === (q.section?.number ?? null));
    return { ...q, answer: k ? k.answer : null, text: q.stem + ' ' + q.options.map((o) => o.text).join(' ') };
  });
}

/** Assign each question to its tema: the exam's own «T10)» heading when present, else the closest tema by TF-IDF. temas: [{id, number, title, text}] → question.temaId (or null) + score. */
export function assignTemas(questions, temas, { min = 0.06 } = {}) {
  if (!temas.length) return questions.map((q) => ({ ...q, temaId: null, score: 0 }));
  const idx = tfidf(temas.map((t) => ({ id: t.id, text: `${t.title} ${t.title} ${t.title} ${t.text || ''}` })));
  return questions.map((q) => {
    const bySection = q.section && temas.find((t) => t.number != null && t.number === q.section.number);
    if (bySection) return { ...q, temaId: bySection.id, score: 1, margin: 1, via: 'section' };
    // The exam says which tema it is («T7)») and the student hasn't uploaded that tema: leave it unassigned.
    if (q.section?.number != null && temas.some((t) => t.number != null)) return { ...q, temaId: null, score: 0, margin: 0, via: 'section-other' };
    const [best, second] = idx.query(q.text);
    // Clear winner even with a weak score (one distinctive word, e.g. «Gitelman») also counts.
    const clear = temas.length > 1 && best && best.score >= min / 3 && (second.score === 0 || best.score >= 2 * second.score);
    return { ...q, temaId: best && (best.score >= min || clear) ? best.id : null, score: best?.score || 0, margin: best ? best.score - (second?.score || 0) : 0 };
  });
}

/** exams: [{id, year, questions:[{temaId, ...}]}] → { years, rows:[{temaId, counts:{year:n}, total, yearsPresent, last, yield}] } */
export function heatmap(exams, temas) {
  const years = [...new Set(exams.map((e) => e.year).filter(Boolean))].sort();
  const totalQ = exams.reduce((a, e) => a + e.questions.length, 0) || 1;
  const ids = [...temas.map((t) => t.id), null];
  const rows = ids.map((id) => {
    const counts = {};
    let total = 0;
    for (const e of exams) for (const q of e.questions) if (q.temaId === id) { counts[e.year || 0] = (counts[e.year || 0] || 0) + 1; total++; }
    const present = years.filter((y) => counts[y]);
    const last = present.length ? present[present.length - 1] : null;
    // Yield: share of questions (how much it weighs) × presence across years (how reliably it falls), boosted if recent.
    const share = total / totalQ;
    const presence = years.length ? present.length / years.length : total ? 1 : 0;
    const recency = last && years.length ? 0.85 + 0.15 * (years.indexOf(last) + 1) / years.length : 1;
    return { temaId: id, counts, total, yearsPresent: present.length, last, share, yield: +(share * (0.5 + 0.5 * presence) * recency * 100).toFixed(2) };
  }).filter((r) => r.temaId !== null || r.total > 0);
  rows.sort((a, b) => b.yield - a.yield);
  return { years, rows, totalQuestions: exams.reduce((a, e) => a + e.questions.length, 0) };
}

/** Groups of near-identical questions across exams (same fact asked again). */
export function repeated(exams, { threshold = 0.5 } = {}) {
  const all = [];
  for (const e of exams) for (const q of e.questions) all.push({ ...q, examId: e.id, year: e.year });
  const parent = all.map((_, i) => i);
  const find = (i) => (parent[i] === i ? i : (parent[i] = find(parent[i])));
  for (let i = 0; i < all.length; i++) {
    for (let j = i + 1; j < all.length; j++) {
      if (all[i].examId === all[j].examId) continue;
      if (jaccard(all[i].stem, all[j].stem) >= threshold) parent[find(i)] = find(j);
    }
  }
  const groups = new Map();
  all.forEach((q, i) => { const r = find(i); if (!groups.has(r)) groups.set(r, []); groups.get(r).push(q); });
  return [...groups.values()].filter((g) => g.length > 1)
    .map((g) => ({ size: g.length, years: [...new Set(g.map((q) => q.year).filter(Boolean))].sort(), temaId: g[0].temaId, stem: g[0].stem, questions: g }))
    .sort((a, b) => b.size - a.size || b.years.length - a.years.length);
}

/** Tonight's plan: high-yield temas weighted by how little the student has mastered them (0–1). */
export function focus(rows, masteryByTema = {}, n = 3) {
  return rows.filter((r) => r.temaId).map((r) => ({ ...r, need: r.yield * (1.15 - (masteryByTema[r.temaId] ?? 0)) }))
    .sort((a, b) => b.need - a.need).slice(0, n);
}

/** Question style mix (negatives, cases, numeric cut-offs) — what the professor likes to ask. */
export function styleMix(questions) {
  const n = questions.length || 1;
  const has = (re) => questions.filter((q) => re.test(fold(q.stem))).length;
  return {
    negative: has(/\b(no es|falsa|incorrecta|excepto|menos probable|no se|no corresponde)\b/),
    caseBased: has(/\b(\d{1,3} anos|paciente|varon|mujer|acude|ingresa)\b/),
    numeric: has(/\d+\s*(mg|meq|mmol|mosm|ml|%|g\/dl|mmhg)/),
    total: n,
  };
}
