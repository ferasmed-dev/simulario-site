// tema2exam engine — pure functions, no DOM. Shared by the web app, the CLI build and tests.
//
// Question types (bank@1):
//   mcq   – stem + answer + ≥4 distractors (each with plausibility). Options can be "special":
//           {special:"all"} = "Todas son ciertas", {special:"none"} = "Ninguna es correcta"; they stay last.
//   match – relate left items to right items (pairs).
//   order – put items in the correct order.
//   open  – free answer with a model answer and key points (self-graded or graded by the tutor).
// Any question can belong to a linked case (bank.cases[]: shared vignette + labs) via {case, step}
// and can carry an image ({src, alt, caption}). mcq questions have polarity "positive" | "negative" (NO/falsa/EXCEPTO).

export const DIFFICULTIES = ['easy', 'medium', 'hard', 'mixed'];
export const OPTION_COUNTS = [3, 4, 5];
export const STYLES = ['study', 'exam'];
export const TYPES = ['mcq', 'match', 'order', 'open'];
export const SPECIAL_TEXT = { all: 'Todas son ciertas', none: 'Ninguna es correcta' };
/** Exam style mirrors the faculty's real exams: 5 options a–e, about 45% negative stems, linked cases and every format. */
export const STYLE_PRESETS = {
  study: { options: 4, labels: 'upper', negativeShare: null, special: true },
  exam: { options: 5, labels: 'lower', negativeShare: 0.45, special: true },
};
const LEVEL = { easy: 1, medium: 2, hard: 3 };
export const qtype = (q) => q.type || 'mcq';

/* ---------- randomness ---------- */
export function rng(seed) {
  let a = (seed >>> 0) || 1;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
export function shuffle(arr, rand) {
  const a = arr.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

/* ---------- validation ---------- */
/** Structural validation (full JSON Schema: tema2exam/bank.schema.json). Returns a list of errors. */
export function validateBank(b) {
  const err = [];
  if (!b || b.schema !== 'tema2exam/bank@1') err.push('schema must be "tema2exam/bank@1"');
  if (!b?.tema?.id) err.push('tema.id missing');
  if (!Array.isArray(b?.questions) || !b.questions.length) err.push('questions missing');
  const caseIds = new Set((b?.cases || []).map((c) => c.id));
  (b?.cases || []).forEach((c, i) => { if (!c.id || !c.vignette) err.push(`cases[${i}] needs id and vignette`); });
  const ids = new Set();
  const steps = {};
  (b?.questions || []).forEach((q, i) => {
    const at = `questions[${i}]`, t = qtype(q);
    if (!q.id) err.push(`${at}.id missing`);
    if (ids.has(q.id)) err.push(`${at}.id duplicated: ${q.id}`);
    ids.add(q.id);
    if (!TYPES.includes(t)) err.push(`${at}.type must be one of ${TYPES.join(', ')}`);
    if (![1, 2, 3].includes(q.difficulty)) err.push(`${at}.difficulty must be 1, 2 or 3`);
    if (!q.stem) err.push(`${at}.stem missing`);
    if (!q.hint) err.push(`${at}.hint missing`);
    if (q.case != null) {
      if (!caseIds.has(q.case)) err.push(`${at}.case "${q.case}" not found in cases`);
      if (!Number.isInteger(q.step) || q.step < 1) err.push(`${at}.step must be 1, 2, 3…`);
      (steps[q.case] ||= []).push(q.step);
    }
    if (q.image && !q.image.src) err.push(`${at}.image.src missing`);
    if (t === 'mcq') {
      if (q.polarity && !['positive', 'negative'].includes(q.polarity)) err.push(`${at}.polarity must be positive or negative`);
      const a = q.answer || {};
      if (!(a.text || a.special) || !a.why) err.push(`${at}.answer needs text (or special) and why`);
      const ds = q.distractors || [];
      if (ds.filter((d) => !d.special).length < 4) err.push(`${at} needs at least 4 normal distractors (for 5-option exams)`);
      const seen = new Set([optText(a).trim().toLowerCase()]);
      ds.forEach((d, k) => {
        if (!(d.text || d.special) || !d.why) err.push(`${at}.distractors[${k}] needs text and why`);
        if (![1, 2, 3].includes(d.plausibility)) err.push(`${at}.distractors[${k}].plausibility must be 1, 2 or 3`);
        if (d.special && !SPECIAL_TEXT[d.special]) err.push(`${at}.distractors[${k}].special must be all or none`);
        const tx = optText(d).trim().toLowerCase();
        if (seen.has(tx)) err.push(`${at}.distractors[${k}] repeats another option`);
        seen.add(tx);
      });
      if (a.special && ds.some((d) => d.special === a.special)) err.push(`${at} answer and a distractor are the same special option`);
    } else if (t === 'match') {
      if (!Array.isArray(q.pairs) || q.pairs.length < 3) err.push(`${at}.pairs needs at least 3 {left, right}`);
      const rs = (q.pairs || []).map((p) => p.right);
      if (new Set(rs).size !== rs.length) err.push(`${at}.pairs right items must be distinct`);
      if (!q.why) err.push(`${at}.why missing`);
    } else if (t === 'order') {
      if (!Array.isArray(q.items) || q.items.length < 3) err.push(`${at}.items needs at least 3 entries in the correct order`);
      if (!q.why) err.push(`${at}.why missing`);
    } else if (t === 'open') {
      if (!q.modelAnswer) err.push(`${at}.modelAnswer missing`);
      if (!Array.isArray(q.keyPoints) || !q.keyPoints.length) err.push(`${at}.keyPoints missing`);
    }
  });
  for (const [c, s] of Object.entries(steps)) {
    const sorted = s.slice().sort((a, b) => a - b);
    if (sorted.some((v, k) => v !== k + 1)) err.push(`case "${c}" steps must be 1..${s.length} without gaps`);
  }
  return err;
}
export const optText = (o) => (o.special ? o.text || SPECIAL_TEXT[o.special] : o.text || ''); // a special may override its wording, e.g. "Todas las anteriores"

/* ---------- pools and units ---------- */
/** All questions from the selected temas, tagged with their tema and resolved case. */
export function pool(banks, temaIds, { special = true } = {}) {
  const want = temaIds && temaIds.length ? new Set(temaIds) : null;
  return banks.filter((b) => !want || want.has(b.tema.id)).flatMap((b) => {
    const cases = Object.fromEntries((b.cases || []).map((c) => [c.id, c]));
    return b.questions
      .filter((q) => special || qtype(q) === 'mcq')
      .map((q) => ({ ...q, type: qtype(q), tema: b.tema.id, temaTitle: b.tema.title, temaNumber: b.tema.number, caseObj: q.case ? cases[q.case] : null }));
  });
}

/** Group a pool into units: a linked case (all its questions, in step order) or a single question. */
export function units(p) {
  const out = [], byCase = {};
  for (const q of p) {
    if (q.caseObj) {
      const k = q.tema + '/' + q.case;
      if (!byCase[k]) { byCase[k] = { id: k, tema: q.tema, qs: [] }; out.push(byCase[k]); }
      byCase[k].qs.push(q);
    } else out.push({ id: q.id, tema: q.tema, qs: [q] });
  }
  for (const u of out) {
    u.qs.sort((a, b) => (a.step || 0) - (b.step || 0));
    u.size = u.qs.length;
    u.level = Math.round(u.qs.reduce((t, q) => t + q.difficulty, 0) / u.size);
    u.neg = u.qs.filter((q) => q.polarity === 'negative').length;
  }
  return out;
}

export function available(banks, temaIds, difficulty, opts) {
  const p = pool(banks, temaIds, opts);
  return difficulty === 'mixed' ? p.length : p.filter((q) => q.difficulty === LEVEL[difficulty]).length;
}

/** Candidate order: exact level first, then nearest (hard → medium → easy); mixed = round-robin by level. */
function candidates(us, difficulty, rand) {
  const byLevel = (l) => shuffle(us.filter((u) => u.level === l), rand);
  if (difficulty === 'mixed') {
    const lv = [byLevel(1), byLevel(2), byLevel(3)], out = [];
    while (lv.some((l) => l.length)) for (const l of lv) if (l.length) out.push(l.shift());
    return out;
  }
  const order = { easy: [1, 2, 3], medium: [2, 1, 3], hard: [3, 2, 1] }[difficulty] || [2, 1, 3];
  return order.flatMap(byLevel);
}

/** Pick units up to `count` questions. With negativeShare, units holding negative stems are taken first until
 *  that share of the exam is reached, then the rest follows the difficulty order. Cases are never split. */
export function pickUnits(us, difficulty, count, rand, negativeShare = null, ensure = []) {
  const cand = candidates(us, difficulty, rand);
  const chosen = [];
  let n = 0, neg = 0;
  const take = (u) => { if (!chosen.includes(u) && n + u.size <= count) { chosen.push(u); n += u.size; neg += u.neg; } };
  for (const pred of ensure) { const u = cand.find((x) => pred(x) && n + x.size <= count); if (u) take(u); }
  if (negativeShare) {
    const target = Math.round(negativeShare * count);
    for (const u of cand) if (u.neg && neg < target) take(u);
    for (const u of cand) if (!u.neg) take(u);
  }
  for (const u of cand) take(u);
  // order: cases and singles interleaved across temas, then shuffled lightly so negatives aren't bunched
  const groups = {};
  for (const u of shuffle(chosen, rand)) (groups[u.tema] ||= []).push(u);
  const lists = shuffle(Object.values(groups), rand), out = [];
  while (lists.some((l) => l.length)) for (const l of lists) if (l.length) out.push(l.shift());
  return out;
}

/** Choose the normal distractors (n − 1 minus pinned specials). Hard: most tempting; easy: most obvious;
 *  medium/mixed: seeded mix that always keeps the most tempting one. */
export function pickDistractors(q, nOptions, difficulty, rand) {
  const pinned = (q.distractors || []).filter((d) => d.special);
  const normal = shuffle((q.distractors || []).filter((d) => !d.special), rand);
  const pinnedKeep = pinned.slice(0, Math.max(0, nOptions - 2)); // always leave room for one normal distractor
  const need = Math.max(1, Math.min(normal.length, nOptions - 1 - pinnedKeep.length));
  let picked;
  if (difficulty === 'hard') picked = normal.slice().sort((a, b) => b.plausibility - a.plausibility).slice(0, need);
  else if (difficulty === 'easy') picked = normal.slice().sort((a, b) => a.plausibility - b.plausibility).slice(0, need);
  else {
    const best = normal.slice().sort((a, b) => b.plausibility - a.plausibility)[0];
    picked = [best, ...normal.filter((d) => d !== best).slice(0, need - 1)];
  }
  return { normal: picked, pinned: pinnedKeep };
}

/** Options for one mcq: shuffled normal options, then pinned specials ("todas" before "ninguna"). */
export function buildOptions(q, nOptions, difficulty, rand) {
  const { normal, pinned } = pickDistractors(q, nOptions, difficulty, rand);
  const a = { text: optText(q.answer), why: q.answer.why, special: q.answer.special || null, ok: true };
  const free = shuffle([...(a.special ? [] : [a]), ...normal.map((d) => ({ text: d.text, why: d.why, special: null }))], rand);
  const tail = [...(a.special ? [a] : []), ...pinned.map((d) => ({ text: optText(d), why: d.why, special: d.special }))]
    .sort((x, y) => (x.special === 'all' ? 0 : 1) - (y.special === 'all' ? 0 : 1));
  const opts = [...free, ...tail];
  return { options: opts.map(({ text, why, special }) => ({ text, why, ...(special ? { special } : {}) })), correct: opts.findIndex((o) => o.ok) };
}

/** Build an exam: { seed, settings, questions:[…] } — each question ready to render, by type. */
export function buildExam(banks, settings = {}) {
  const s = normalizeSettings(settings, banks);
  const rand = rng(s.seed);
  const p = pool(banks, s.temas, { special: s.special });
  const neg = s.style === 'exam' ? STYLE_PRESETS.exam.negativeShare : null;
  // exam style always includes at least one linked case and one non-test format when the exam is long enough
  const ensure = s.style === 'exam' && s.count >= 10 ? [(u) => u.qs[0].caseObj, (u) => u.qs[0].type !== 'mcq'] : [];
  const qs = pickUnits(units(p), s.difficulty, s.count, rand, neg, ensure).flatMap((u) => u.qs.map((q, k) => {
    const base = {
      id: q.id, type: q.type, tema: q.tema, temaTitle: q.temaTitle, temaNumber: q.temaNumber, topic: q.topic,
      difficulty: q.difficulty, polarity: q.polarity || 'positive', stem: q.stem, hint: q.hint, image: q.image || null,
      case: q.caseObj ? { id: q.case, title: q.caseObj.title || 'Caso clínico', vignette: q.caseObj.vignette, labs: q.caseObj.labs || [], step: k + 1, of: u.size } : null,
    };
    if (q.type === 'mcq') return { ...base, ...buildOptions(q, s.options, s.difficulty, rand) };
    if (q.type === 'match') {
      const right = shuffle(q.pairs.map((pr, i) => ({ text: pr.right, i })), rand);
      return { ...base, left: q.pairs.map((pr) => pr.left), right: right.map((r) => r.text), solution: q.pairs.map((_, i) => right.findIndex((r) => r.i === i)), why: q.why };
    }
    if (q.type === 'order') {
      let idx = q.items.map((_, i) => i);
      for (let t = 0; t < 5 && idx.every((v, i) => v === i); t++) idx = shuffle(idx, rand);
      return { ...base, items: idx.map((i) => q.items[i]), solution: q.items.slice(), why: q.why };
    }
    return { ...base, modelAnswer: q.modelAnswer, keyPoints: q.keyPoints };
  }));
  return { seed: s.seed, settings: s, questions: qs };
}

export function normalizeSettings(s, banks) {
  const style = STYLES.includes(s.style) ? s.style : 'study';
  const special = s.special == null ? true : !!s.special;
  const temas = (s.temas && s.temas.length ? s.temas : banks.map((b) => b.tema.id)).filter((id) => banks.some((b) => b.tema.id === id));
  const total = pool(banks, temas, { special }).length;
  const count = Math.max(1, Math.min(total || 1, Math.round(+s.count || Math.min(20, total || 1))));
  return {
    temas, style, special,
    difficulty: DIFFICULTIES.includes(s.difficulty) ? s.difficulty : 'mixed',
    options: OPTION_COUNTS.includes(+s.options) ? +s.options : STYLE_PRESETS[style].options,
    labels: s.labels === 'lower' || s.labels === 'upper' ? s.labels : STYLE_PRESETS[style].labels,
    count,
    seed: Number.isFinite(+s.seed) && +s.seed > 0 ? Math.floor(+s.seed) : 1 + Math.floor(Math.random() * 2 ** 31),
  };
}

export const label = (k, labels) => (labels === 'lower' ? 'abcde'[k] : 'ABCDE'[k]);

/* ---------- scoring ---------- */
/** Points for one answer, 0–1 (null = not answered yet).
 *  mcq: index · match: {sel:[rightIdx per left], checked} · order: {seq:[items], checked} · open: {grade:'ok'|'half'|'no'} */
export function points(q, a) {
  if (a == null) return null;
  if (q.type === 'mcq' || !q.type) return a === q.correct ? 1 : 0;
  if (q.type === 'match') return a.checked ? a.sel.filter((v, i) => v === q.solution[i]).length / q.solution.length : null;
  if (q.type === 'order') return a.checked ? a.seq.filter((v, i) => v === q.solution[i]).length / q.solution.length : null;
  if (q.type === 'open') return a.grade ? { ok: 1, half: 0.5, no: 0 }[a.grade] : null;
  return null;
}

export function score(exam, answers) {
  const pts = exam.questions.map((q, i) => points(q, answers[i]));
  const by = (keyFn) => {
    const m = {};
    exam.questions.forEach((q, i) => {
      const k = keyFn(q);
      m[k] ||= { ok: 0, n: 0, answered: 0 };
      m[k].n++;
      if (pts[i] != null) { m[k].answered++; m[k].ok += pts[i]; }
    });
    return m;
  };
  const ok = pts.reduce((t, v) => t + (v || 0), 0);
  return {
    ok: Math.round(ok * 100) / 100, answered: pts.filter((v) => v != null).length, total: exam.questions.length, points: pts,
    byTema: by((q) => q.tema), byDifficulty: by((q) => q.difficulty),
    byType: by((q) => (q.type === 'mcq' ? (q.case ? 'case' : q.polarity === 'negative' ? 'negative' : 'mcq') : q.type)),
  };
}

/* ---------- flashcards ---------- */
/** Every selected question as a card, plus the bank's extra cards (basic and cloze). */
export function buildDeck(banks, temaIds, { includeCards = true, difficulty = 'mixed', special = true } = {}) {
  const want = temaIds && temaIds.length ? new Set(temaIds) : null;
  const deck = [];
  for (const b of banks) {
    if (want && !want.has(b.tema.id)) continue;
    const cases = Object.fromEntries((b.cases || []).map((c) => [c.id, c]));
    for (const q of b.questions) {
      const t = qtype(q);
      if (!special && t !== 'mcq') continue;
      if (difficulty !== 'mixed' && q.difficulty !== LEVEL[difficulty]) continue;
      deck.push({ id: q.id, tema: b.tema.id, kind: 'question', ...cardFace(q, cases[q.case]), hint: q.hint, topic: q.topic, image: q.image || null });
    }
    if (includeCards) for (const c of b.cards || []) {
      if (c.type === 'cloze') for (const n of clozeNumbers(c.text)) deck.push({ id: `${c.id}-c${n}`, tema: b.tema.id, kind: 'cloze', front: clozeFront(c.text, n), back: clozeBack(c.text, n), extra: c.extra || '', hint: '', topic: c.topic, image: null });
      else deck.push({ id: c.id, tema: b.tema.id, kind: 'basic', front: c.front, back: c.back, extra: '', hint: '', topic: c.topic, image: null });
    }
  }
  return deck;
}

/** Front/back text of a question used as a flashcard (also used by the Anki export). */
export function cardFace(q, caseObj) {
  const pre = caseObj ? `${caseObj.title || 'Caso clínico'}: ${caseObj.vignette}${(caseObj.labs || []).length ? ' · ' + caseObj.labs.map((l) => `${l.label} ${l.value}`).join(', ') : ''}\n\n` : '';
  const t = qtype(q);
  if (t === 'match') return { front: pre + q.stem + '\n' + q.pairs.map((p) => '• ' + p.left).join('\n'), back: q.pairs.map((p) => `${p.left} → ${p.right}`).join('\n'), extra: q.why };
  if (t === 'order') return { front: pre + q.stem, back: q.items.map((x, i) => `${i + 1}. ${x}`).join('\n'), extra: q.why };
  if (t === 'open') return { front: pre + q.stem, back: q.modelAnswer, extra: q.keyPoints.map((k) => '• ' + k).join('\n') };
  const back = q.answer.special === 'all'
    ? 'Todas son ciertas: ' + q.distractors.filter((d) => !d.special).map((d) => d.text).join('; ')
    : optText(q.answer);
  return { front: pre + q.stem, back, extra: q.answer.why };
}

const CLOZE = /\{\{c(\d+)::(.*?)(?:::(.*?))?\}\}/g;
export function clozeNumbers(text) {
  return [...new Set([...String(text).matchAll(CLOZE)].map((m) => +m[1]))].sort((a, b) => a - b);
}
export function clozeFront(text, n) {
  return String(text).replace(CLOZE, (_, k, ans, hint) => (+k === n ? `[${hint || '…'}]` : ans));
}
export function clozeBack(text, n) {
  return String(text).replace(CLOZE, (_, k, ans) => (+k === n ? `⟦${ans}⟧` : ans));
}

/** Tab-separated export for Anki's text importer (Basic note type: Front, Back; tags in the 3rd column). */
export function toAnkiTSV(deck, subjectTag = 'tema2exam') {
  const esc = (s) => String(s || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  const clean = (s) => esc(s).replace(/\t/g, ' ').replace(/\r?\n/g, '<br>');
  const lines = ['#separator:tab', '#html:true', '#tags column:3'];
  for (const c of deck) {
    const img = c.image ? `<br><img src="${String(c.image.src).replace(/"/g, '%22')}">` : '';
    const back = c.extra ? `${clean(c.back)}<br><br><small>${clean(c.extra)}</small>` : clean(c.back);
    lines.push([clean(c.front) + img, back, `${subjectTag}::${c.tema} ${slug(c.topic)}`].join('\t'));
  }
  return lines.join('\n') + '\n';
}
const slug = (s) => String(s || 'general').normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^A-Za-z0-9]+/g, '_').replace(/^_|_$/g, '');
