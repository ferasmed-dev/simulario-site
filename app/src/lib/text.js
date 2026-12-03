// Pure text tools: cleaning extracted PDF text, guessing titles and sections, keywords and TF-IDF similarity.
// No DOM — unit-tested in tests/text.test.mjs and reused by tema intake, the simulator catalogue and exam2radar.

export const fold = (s) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

const STOP = new Set(('a al algo algunas algunos ante antes como con contra cual cuales cuando de del desde donde dos el ella ellas ellos en entre era es esa esas ese eso esos esta estas este esto estos fue ha hace hasta hay la las le les lo los mas me mi mientras muy mucho mas ni no nos o otra otro para pero poco por porque que quien se sea segun ser si sido sin sino sobre son su sus tambien tanto te tiene tienen todo todos tras tu un una uno unas unos y ya puede pueden asi aunque cada estan estar mismo misma solo tipo forma parte caso casos ver tabla figura nivel niveles mayor menor alta alto baja bajo debe deben suele suelen produce producen tras '
  + 'the of and to in is are for with on by as an be or at from that this which it its not can may than also between these those into over per').split(/\s+/));

export function tokens(s) {
  return fold(s).replace(/[^a-z0-9ñ+\-]+/g, ' ').split(/\s+/).filter((w) => w.length > 2 && !STOP.has(w) && !/^\d+$/.test(w));
}

/** Clean text from a PDF: drop lines repeated on many pages (headers, footers, credits), page numbers, join hyphenation. */
export function cleanPages(pages) {
  const count = new Map();
  const norm = (l) => fold(l).replace(/\d+/g, '#').trim();
  const isMark = (l) => /^\s*\[\[IMG:[A-Za-z0-9_-]+\]\]\s*$/.test(l); // image markers (lib/figures.js) always stay
  for (const p of pages) for (const l of new Set(p.split('\n').filter((x) => !isMark(x)).map(norm).filter(Boolean))) count.set(l, (count.get(l) || 0) + 1);
  const limit = Math.max(3, Math.ceil(pages.length * 0.4));
  return pages.map((p) => p.split('\n')
    .filter((l) => { if (isMark(l)) return true; const n = norm(l); return n && !(count.get(n) >= limit && pages.length >= 3) && !/^(pag(ina)?\.?\s*)?#(\s*(\/|de)\s*#)?$/.test(n); })
    .join('\n')
    .replace(/(\w)-\n(\w)/g, '$1$2'));
}

/** "Tema_10_Alteraciones-hidroelectroliticas.pdf" → { number: 10, title: "Alteraciones hidroelectrolíticas" }. */
export function guessFromFilename(name) {
  const base = String(name || '').replace(/\.[a-z0-9]+$/i, '').replace(/^[0-9a-f]{6,}-/i, '');
  const m = /(?:tema|t|unidad|lecci[oó]n|cap[ií]tulo)[\s_\-.]*(\d{1,3})/i.exec(base);
  const title = base.replace(/(?:tema|unidad|lecci[oó]n|cap[ií]tulo)[\s_\-.]*\d{1,3}/i, '').replace(/[_\-]+/g, ' ').replace(/\s+/g, ' ').trim();
  return { number: m ? Number(m[1]) : null, title: title ? title[0].toUpperCase() + title.slice(1) : '' };
}

/** Headings: numbered lines ("2.1 Hiponatremia"), short ALL-CAPS lines, or short title-like lines without a final period. */
export function isHeading(line) {
  const l = line.trim();
  if (l.length < 3 || l.length > 90) return false;
  if (/^(\d{1,2}(\.\d{1,2}){0,3}\.?|[IVX]{1,5}\.|[A-H]\))\s+\p{Lu}/u.test(l) && !/[.:;,]$/.test(l)) return true;
  const letters = l.replace(/[^\p{L}]/gu, '');
  return letters.length >= 5 && letters === letters.toUpperCase() && !/[.;,]$/.test(l) && l.split(/\s+/).length <= 9;
}

/** Split cleaned text into sections { title, text }. Very long sections are cut at paragraph boundaries. */
export function sections(text, { maxChars = 6000 } = {}) {
  const out = [];
  let cur = { title: 'Introducción', lines: [] };
  for (const line of String(text).split('\n')) {
    if (isHeading(line)) {
      if (cur.lines.join(' ').trim().length > 40 || out.length === 0 && cur.lines.length) out.push(cur);
      else if (cur.lines.length) { /* tiny section: merge into heading */ }
      cur = { title: line.trim().replace(/\s+/g, ' '), lines: cur.lines.join(' ').trim().length > 40 ? [] : cur.lines };
    } else cur.lines.push(line);
  }
  out.push(cur);
  const res = [];
  for (const s of out) {
    const body = s.lines.join('\n').replace(/\n{3,}/g, '\n\n').trim();
    if (!body && !res.length) continue;
    if (body.length <= maxChars) { res.push({ title: s.title, text: body }); continue; }
    let part = '', k = 1;
    for (const para of body.split(/\n\s*\n|\n(?=[•\-–·▪●])/)) {
      if ((part + para).length > maxChars && part) { res.push({ title: `${s.title} (${k++})`, text: part.trim() }); part = ''; }
      part += para + '\n';
    }
    if (part.trim()) res.push({ title: k > 1 ? `${s.title} (${k})` : s.title, text: part.trim() });
  }
  return res.filter((s) => s.text || s.title);
}

/** Top keywords of one text by frequency (bigrams included), ignoring stop words. */
export function keywords(text, n = 25) {
  const tk = tokens(text);
  const f = new Map();
  for (let i = 0; i < tk.length; i++) {
    f.set(tk[i], (f.get(tk[i]) || 0) + 1);
    if (i + 1 < tk.length) { const b = tk[i] + ' ' + tk[i + 1]; f.set(b, (f.get(b) || 0) + 1.5); }
  }
  return [...f.entries()].filter(([w, c]) => c >= 2).sort((a, b) => b[1] - a[1]).slice(0, n).map(([w]) => w);
}

/** TF-IDF index over documents [{id, text}] with cosine similarity queries. */
export function tfidf(docs) {
  const df = new Map();
  const vecs = docs.map((d) => {
    const tf = new Map();
    for (const w of tokens(d.text)) tf.set(w, (tf.get(w) || 0) + 1);
    for (const w of tf.keys()) df.set(w, (df.get(w) || 0) + 1);
    return { id: d.id, tf };
  });
  const N = docs.length;
  const idf = (w) => Math.log(1 + N / (1 + (df.get(w) || 0)));
  const weigh = (tf) => {
    const v = new Map(); let norm = 0;
    for (const [w, c] of tf) { const x = (1 + Math.log(c)) * idf(w); v.set(w, x); norm += x * x; }
    norm = Math.sqrt(norm) || 1;
    for (const [w, x] of v) v.set(w, x / norm);
    return v;
  };
  const weighted = vecs.map((d) => ({ id: d.id, v: weigh(d.tf) }));
  return {
    query(text) {
      const tf = new Map();
      for (const w of tokens(text)) tf.set(w, (tf.get(w) || 0) + 1);
      const q = weigh(tf);
      return weighted.map((d) => {
        let s = 0;
        for (const [w, x] of q) { const y = d.v.get(w); if (y) s += x * y; }
        return { id: d.id, score: s };
      }).sort((a, b) => b.score - a.score);
    },
  };
}

/** Jaccard similarity of two texts' token sets (used for repeated questions). */
export function jaccard(a, b) {
  const A = new Set(tokens(a)), B = new Set(tokens(b));
  if (!A.size || !B.size) return 0;
  let i = 0; for (const w of A) if (B.has(w)) i++;
  return i / (A.size + B.size - i);
}
