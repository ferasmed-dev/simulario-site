// tema2web content model `simulario/web@2`, written section by section (jobs.js → runWeb):
//   1. outline  (one charged call): title, subtitle, «En 30 segundos», mapa conceptual, tablas resumen, plan of sections
//   2. sections (free calls hanging from the outline, 3 at a time): blocks in the apuntes style, with the tema's pictures
//   3. close    (free call): conceptos clave, alto rendimiento, mnemotecnias, autoevaluación, glosario
// This file has no DOM: validators, text slicing, inline markup and the SVG diagrams. Tested in tests/web2.test.mjs.

import { markersIn, MARK_RE } from './figures.js';

export const WEB2 = 'simulario/web@2';
export const TONES = ['mint', 'purple', 'plain', 'coral', 'lav', 'teal'];
export const BLOCKS2 = ['h3', 'h4', 'p', 'ul', 'ol', 'table', 'star', 'rev', 'amp', 'fig', 'dg', 'formula', 'mnemo'];
const TONE = {
  lav: ['#E6E1F7', '#b7abe8', '#1b1b1b'], purple: ['#f2effb', '#b7abe8', '#5B4BC4'], mint: ['#DFF3EA', '#9fd3c0', '#1b1b1b'],
  coral: ['#fcecea', '#E2574C', '#E2574C'], teal: ['#e3f3f3', '#0F8B8D', '#0F8B8D'], plain: ['#fff', '#d9d4cc', '#1b1b1b'],
};

export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const PILL = { c: 'c', t: 't', i: 'i' };

/** Apuntes markup → safe HTML: **bold**, ==key data== (coral), {c:…} {t:…} {i:…} pills, *italic*, `code`. Escapes first. */
export function inline(s) {
  return esc(String(s ?? '').replace(MARK_RE, ''))
    .replace(/\*\*([^*]+)\*\*/g, '<b>$1</b>')
    .replace(/==([^=]+)==/g, '<span class="k">$1</span>')
    .replace(/\{([cti]):([^{}]+)\}/g, (m, k, x) => `<span class="pill ${PILL[k]}">${x.trim()}</span>`)
    .replace(/(^|[^*\w])\*([^*\n]+)\*(?!\w)/g, '$1<i>$2</i>')
    .replace(/`([^`]+)`/g, '<code>$1</code>');
}
/** Same text without any markup (search, glossary matching). */
export const plainText = (s) => String(s ?? '').replace(MARK_RE, '').replace(/\*\*|==|`/g, '').replace(/\{[cti]:([^{}]+)\}/g, '$1');

const str = (x) => typeof x === 'string' && x.trim().length > 0;
const arr = (x, min = 1) => Array.isArray(x) && x.length >= min;

/* ---------------- validation ---------------- */

export function validateOutline(o) {
  const e = [];
  if (!o || typeof o !== 'object') return ['la respuesta no es un objeto'];
  if (!str(o.title)) e.push('falta title');
  if (!arr(o.s30, 2) || !o.s30.every(str)) e.push('s30 necesita 3–5 viñetas de texto');
  const m = o.mapa;
  if (!m || !str(m.root) || !arr(m.branches, 2)) e.push('mapa necesita root y al menos 2 branches');
  else m.branches.forEach((b, i) => { if (!str(b?.title) || !Array.isArray(b.items)) e.push(`mapa.branches[${i}] necesita title e items`); });
  if (!arr(o.tablas)) e.push('tablas necesita al menos una tabla');
  else o.tablas.forEach((t, i) => {
    if (!str(t?.title) || !arr(t.rows, 2)) e.push(`tablas[${i}] necesita title y al menos 2 rows`);
    else t.rows.forEach((r, k) => { if (!Array.isArray(r) || r.length !== 2 || !r.every(str)) e.push(`tablas[${i}].rows[${k}] debe ser ["concepto", "clave"]`); });
  });
  if (!arr(o.plan, 2)) e.push('plan necesita al menos 2 secciones');
  else {
    const ids = new Set();
    o.plan.forEach((p, i) => {
      if (!str(p?.id) || !/^[A-Za-z0-9_-]{1,20}$/.test(p.id) || ids.has(p.id)) e.push(`plan[${i}].id falta, no es válido o está repetido`);
      ids.add(p?.id);
      if (!str(p?.title)) e.push(`plan[${i}] sin title`);
      if (!str(p?.start)) e.push(`plan[${i}] sin start (primeras palabras literales de la sección)`);
    });
  }
  return e;
}

function checkItems(items, at, e) {
  if (!arr(items)) { e.push(`${at} sin items`); return; }
  items.forEach((it, k) => {
    if (str(it)) return;
    if (it && str(it.x) && (it.sub == null || (Array.isArray(it.sub) && it.sub.every(str)))) return;
    e.push(`${at}.items[${k}] debe ser texto o {"x": "...", "sub": ["..."]}`);
  });
}

export function validateDiagram(b, at, e) {
  if (b.kind === 'tree') {
    if (!str(b.root) || !arr(b.branches, 2)) e.push(`${at} (tree) necesita root y 2+ branches`);
    else b.branches.forEach((br, k) => { if (!str(br?.title) || !Array.isArray(br.items)) e.push(`${at}.branches[${k}] necesita title e items`); });
  } else if (b.kind === 'flow') {
    if (!arr(b.steps, 2) || !b.steps.every((s) => str(s?.title))) e.push(`${at} (flow) necesita 2+ steps con title`);
  } else e.push(`${at}.kind debe ser "tree" o "flow"`);
}

/** imgs: ids this section may use (its own pictures). Missing pictures are not an error: placeMissing() adds them. */
export function validateSection(s, { id, imgs = [] } = {}) {
  const e = [];
  if (!s || typeof s !== 'object') return ['la respuesta no es un objeto'];
  if (id && s.id !== id) e.push(`id debe ser "${id}"`);
  if (!arr(s.blocks)) return [...e, 'blocks necesita al menos un bloque'];
  const allowed = new Set(imgs);
  s.blocks.forEach((b, j) => {
    const at = `blocks[${j}]`;
    if (!b || !BLOCKS2.includes(b.t)) { e.push(`${at}.t «${b?.t}» no válido (${BLOCKS2.join(', ')})`); return; }
    if (['h3', 'h4', 'p', 'star', 'rev', 'amp', 'mnemo'].includes(b.t) && !str(b.x)) e.push(`${at} (${b.t}) sin x`);
    if (b.t === 'ul' || b.t === 'ol') checkItems(b.items, at, e);
    if (b.t === 'table') {
      if (!arr(b.cols) || !arr(b.rows)) e.push(`${at} tabla sin cols/rows`);
      else b.rows.forEach((r, k) => { if (!Array.isArray(r) || r.length !== b.cols.length) e.push(`${at}.rows[${k}] no tiene ${b.cols.length} celdas`); });
    }
    if (b.t === 'fig') {
      if (!arr(b.imgs)) e.push(`${at} fig sin imgs`);
      else b.imgs.forEach((im) => { if (!allowed.has(im)) e.push(`${at}: la imagen «${im}» no es de este fragmento (usa solo: ${imgs.join(', ') || 'ninguna'})`); });
    }
    if (b.t === 'dg') validateDiagram(b, at, e);
    if (b.t === 'formula' && !str(b.expr)) e.push(`${at} formula sin expr`);
  });
  return e;
}

export function validateClose(c) {
  const e = [];
  if (!c || typeof c !== 'object') return ['la respuesta no es un objeto'];
  if (!arr(c.conceptos, 3) || !c.conceptos.every((x) => str(x?.term) && str(x?.def))) e.push('conceptos necesita 8–15 {term, def}');
  if (!arr(c.alto, 3) || !c.alto.every(str)) e.push('alto necesita 8–12 frases');
  if (c.mnemo != null && (!Array.isArray(c.mnemo) || !c.mnemo.every(str))) e.push('mnemo debe ser una lista de textos');
  if (!arr(c.auto, 4) || !c.auto.every((x) => str(x?.q) && str(x?.a))) e.push('auto necesita 10–15 {q, a}');
  if (!arr(c.glossary, 5) || !c.glossary.every((x) => str(x?.term) && str(x?.def))) e.push('glossary necesita 20–45 {term, def}');
  return e;
}

/* ---------------- slicing the tema by the plan ---------------- */

const fold = (s) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

/** Normalized copy of the text (letters/digits, single spaces) with a map back to original offsets. */
function normalized(text) {
  let out = '', space = true;
  const map = [];
  // folded char by char so every kept character maps back to its original offset
  for (let i = 0; i < text.length; i++) {
    const c = fold(text[i]);
    if (/[a-z0-9ñ]/.test(c)) { out += c; map.push(i); space = false; }
    else if (!space) { out += ' '; map.push(i); space = true; }
  }
  return { out, map };
}
const normWords = (s) => fold(s).replace(/[^a-z0-9ñ]+/g, ' ').trim().split(' ').filter(Boolean);

/**
 * Cut the tema text where each planned section starts (its literal first words). Sections whose start is not
 * found share the text between their found neighbours. Each picture belongs to the first section whose text holds
 * its marker; other sections get that marker removed.
 * → [{ id, title, text, imgs, shared }]
 */
export function sliceByAnchors(text, plan, { maxChars = 40000 } = {}) {
  const src = String(text || '');
  const { out, map } = normalized(src);
  const pos = [];
  let from = 0;
  for (const [i, p] of plan.entries()) {
    const w = normWords(p.start);
    let at = -1;
    for (const n of [Math.min(10, w.length), 6, 4]) {
      if (n < 3 && w.length >= 3) continue;
      const needle = w.slice(0, n).join(' ');
      if (!needle) continue;
      const k = out.indexOf(needle, from);
      if (k >= 0) { at = k; break; }
    }
    if (i === 0) at = 0; // whatever comes before the first heading belongs to the first section
    if (at >= 0) { pos.push(map[at] ?? 0); from = at + 1; }
    else pos.push(null);
  }
  const chunks = plan.map((p, i) => {
    let s = pos[i], shared = false;
    if (s == null) { shared = true; for (let j = i - 1; j >= 0; j--) if (pos[j] != null) { s = pos[j]; break; } s ??= 0; }
    let e = src.length;
    for (let j = i + 1; j < plan.length; j++) if (pos[j] != null && pos[j] > s) { e = pos[j]; break; }
    return { id: p.id, title: p.title, text: src.slice(s, e), shared };
  });
  const owner = new Map();
  for (const c of chunks) for (const im of markersIn(c.text)) if (!owner.has(im)) owner.set(im, c.id);
  for (const c of chunks) {
    c.text = c.text.replace(MARK_RE, (m, im) => (owner.get(im) === c.id ? m : ''));
    c.imgs = markersIn(c.text);
    if (c.text.length > maxChars) c.text = c.text.slice(0, maxChars) + '\n[…fragmento recortado…]';
  }
  return chunks;
}

/** Picture ids used by a section's fig blocks. */
export const figIds = (s) => (s?.blocks || []).filter((b) => b.t === 'fig').flatMap((b) => b.imgs || []);

/** Keeps only this section's pictures and appends the ones the model forgot, so no picture is ever lost. */
export function placeMissing(s, imgs, pageOf = () => null) {
  const own = new Set(imgs);
  for (const b of s.blocks || []) if (b.t === 'fig') b.imgs = (b.imgs || []).filter((x) => own.has(x));
  s.blocks = (s.blocks || []).filter((b) => b.t !== 'fig' || b.imgs.length);
  const used = new Set(figIds(s));
  const miss = imgs.filter((x) => !used.has(x));
  if (miss.length) {
    const pages = [...new Set(miss.map(pageOf).filter(Boolean))];
    s.blocks.push({ t: 'fig', imgs: miss, cap: `Imágenes de los apuntes${pages.length ? ` (pág. ${pages.join(', ')})` : ''}`, auto: true });
  }
  return s;
}

/* ---------------- diagrams (SVG strings, apuntes palette) ---------------- */

function wrap(text, max, lines = 2) {
  const words = String(text || '').split(/\s+/).filter(Boolean);
  const out = [];
  let cur = '';
  for (const w of words) {
    if ((cur + ' ' + w).trim().length <= max) cur = (cur + ' ' + w).trim();
    else { if (cur) out.push(cur); cur = w; }
  }
  if (cur) out.push(cur);
  if (out.length > lines) { const keep = out.slice(0, lines); keep[lines - 1] = keep[lines - 1].replace(/.?$/, '…'); return keep; }
  return out;
}
const tone = (t, i) => TONE[t] || TONE[TONES[i % TONES.length]];
const r1 = (n) => Math.round(n * 10) / 10;

function textBox(x, y, w, h, lines, { size = 11, bold = false, color = '#1b1b1b', first } = {}) {
  const lh = size + 3;
  const top = y + h / 2 - ((lines.length - 1) * lh) / 2 + size * 0.36;
  return lines.map((l, i) => `<text x="${r1(x + w / 2)}" y="${r1(top + i * lh)}" text-anchor="middle" font-size="${i === 0 && first ? first : size}" font-weight="${bold && i === 0 ? 700 : 400}" fill="${color}">${esc(l)}</text>`).join('');
}

/** Concept map / classification: root on top, branches across, items under each branch. */
export function svgTree(d, uid = 't') {
  const W = 760, gap = 12;
  const br = (d.branches || []).slice(0, 7);
  const n = Math.max(1, br.length);
  const bw = (W - 20 - gap * (n - 1)) / n;
  const maxItems = Math.min(6, Math.max(0, ...br.map((b) => (b.items || []).length)));
  const H = Math.max(140, 144 + maxItems * 42);
  const fs = bw < 130 ? 9.5 : bw < 160 ? 10 : 11;
  const cpl = Math.max(8, Math.floor((bw - 18) / (fs * 0.56)));
  const mk = `a${uid}`;
  let s = `<svg viewBox="0 0 ${W} ${H}" xmlns="http://www.w3.org/2000/svg" font-family="Inter,Segoe UI,sans-serif" role="img" aria-label="${esc(d.title || d.root)}"><defs><marker id="${mk}" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto"><path d="M0,0L10,5L0,10z" fill="#9a958d"/></marker></defs>`;
  const rw = Math.min(360, Math.max(240, String(d.root).length * 7.5 + 30));
  s += `<rect x="${r1(380 - rw / 2)}" y="8" width="${r1(rw)}" height="40" rx="6" fill="#E6E1F7" stroke="#b7abe8"/>`;
  s += textBox(380 - rw / 2, 8, rw, 40, [d.root, d.sub].filter(Boolean).map((x) => wrap(x, Math.floor(rw / 7), 1)[0]), { size: 12, bold: true, first: 13 });
  br.forEach((b, i) => {
    const x = 10 + i * (bw + gap), cx = x + bw / 2;
    const [fill, stroke, col] = tone(b.tone, i);
    s += `<path d="M380,48 L380,62 L${r1(cx)},62 L${r1(cx)},80" fill="none" stroke="#9a958d" stroke-width="1.5" marker-end="url(#${mk})"/>`;
    s += `<rect x="${r1(x)}" y="80" width="${r1(bw)}" height="50" rx="6" fill="${fill}" stroke="${stroke}"/>`;
    s += textBox(x, 80, bw, 50, wrap(b.title, cpl, 2), { size: fs + 1, bold: true, color: col });
    (b.items || []).slice(0, 6).forEach((it, k) => {
      const y = 144 + k * 42;
      s += `<rect x="${r1(x + 12)}" y="${y}" width="${r1(bw - 12)}" height="34" rx="6" fill="#fff" stroke="#d9d4cc"/>`;
      s += textBox(x + 12, y, bw - 12, 34, wrap(it, cpl, 2), { size: fs });
      s += `<path d="M${r1(x + 5)},130 L${r1(x + 5)},${y + 17} L${r1(x + 12)},${y + 17}" fill="none" stroke="#9a958d" stroke-width="1.5" marker-end="url(#${mk})"/>`;
    });
  });
  return s + '</svg>';
}

/** Process / phases / algorithm: boxes left to right with arrows, wrapping to a new row after 4. */
export function svgFlow(d, uid = 'f') {
  const W = 760, gx = 26, gy = 30, nSteps = Math.min(12, (d.steps || []).length);
  const per = Math.max(1, nSteps <= 5 ? nSteps : nSteps <= 8 ? Math.ceil(nSteps / 2) : 4);
  const steps = (d.steps || []).slice(0, 12);
  const rows = [];
  for (let i = 0; i < steps.length; i += per) rows.push(steps.slice(i, i + per));
  const bw = (W - 20 - gx * (per - 1)) / per;
  const cpl = Math.max(10, Math.floor((bw - 16) / 6.2));
  const mk = `a${uid}`;
  let y = 10, body = '';
  rows.forEach((row, ri) => {
    const laid = row.map((st) => ({ st, t: wrap(st.title, cpl, 2), sub: st.sub ? wrap(st.sub, cpl + 2, 3) : [] }));
    const h = Math.max(...laid.map((l) => 22 + (l.t.length + l.sub.length) * 15));
    laid.forEach((l, i) => {
      const x = 10 + i * (bw + gx);
      const [fill, stroke, col] = tone(l.st.tone, ri * per + i);
      body += `<rect x="${r1(x)}" y="${y}" width="${r1(bw)}" height="${h}" rx="6" fill="${fill}" stroke="${stroke}"/>`;
      const lines = [...l.t, ...l.sub];
      const top = y + h / 2 - ((lines.length - 1) * 15) / 2 + 4;
      lines.forEach((ln, k) => { body += `<text x="${r1(x + bw / 2)}" y="${r1(top + k * 15)}" text-anchor="middle" font-size="${k < l.t.length ? 12 : 11}" font-weight="${k < l.t.length ? 700 : 400}" fill="${k < l.t.length ? col : '#1b1b1b'}">${esc(ln)}</text>`; });
      if (i < laid.length - 1) body += `<path d="M${r1(x + bw + 2)},${r1(y + h / 2)} L${r1(x + bw + gx - 2)},${r1(y + h / 2)}" fill="none" stroke="#9a958d" stroke-width="1.5" marker-end="url(#${mk})"/>`;
    });
    if (ri < rows.length - 1) body += `<path d="M380,${y + h + 2} L380,${y + h + gy - 2}" fill="none" stroke="#9a958d" stroke-width="1.5" marker-end="url(#${mk})"/>`;
    y += h + gy;
  });
  const H = y - gy + 10;
  return `<svg viewBox="0 0 ${W} ${H}" xmlns="http://www.w3.org/2000/svg" font-family="Inter,Segoe UI,sans-serif" role="img" aria-label="${esc(d.title || 'Diagrama')}"><defs><marker id="${mk}" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto"><path d="M0,0L10,5L0,10z" fill="#9a958d"/></marker></defs>${body}</svg>`;
}

/** Fallback content for a section the model could not write: the author's own lines, no invented facts. */
export function fallbackSection(chunk) {
  const lines = String(chunk.text || '').split('\n').map((l) => l.trim()).filter(Boolean);
  const blocks = [];
  let items = [];
  const flush = () => { if (items.length) blocks.push({ t: 'ul', items }); items = []; };
  for (const l of lines) {
    const m = /^\[\[IMG:([A-Za-z0-9_-]+)\]\]$/.exec(l);
    if (m) { flush(); blocks.push({ t: 'fig', imgs: [m[1]], cap: 'Imagen de los apuntes' }); continue; }
    items.push(l.replace(/^[•\-–·▪●*]\s*/, '').replace(/\*/g, ''));
    if (items.length >= 40) flush();
  }
  flush();
  return { id: chunk.id, blocks: blocks.length ? blocks : [{ t: 'p', x: 'Sin texto en esta sección.' }] };
}
