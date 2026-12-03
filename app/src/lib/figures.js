// Images taken from an uploaded tema (photos, scans, diagrams) and where they sit in its text.
// During extraction each image leaves a marker line `[[IMG:<id>]]` in the text at its position on the page.
// After cleaning, the markers are lifted out: the tema keeps clean text plus `images: [{ id, at, page, w, h, kind }]`
// (`at` = character offset in the clean text), and tema2web puts the markers back only in its own prompts.
// No DOM: unit-tested in tests/web2.test.mjs.

export const MARK_RE = /\[\[IMG:([A-Za-z0-9_-]+)\]\]/g;
export const marker = (id) => `[[IMG:${id}]]`;
export const isMarkerLine = (l) => /^\s*\[\[IMG:[A-Za-z0-9_-]+\]\]\s*$/.test(l);

/** Text with markers → { text (markers and their line breaks removed), at: { id: offset } }. */
export function extractMarkers(text) {
  const src = String(text || '');
  const at = {};
  let out = '', last = 0;
  for (const m of src.matchAll(MARK_RE)) {
    out += src.slice(last, m.index);
    if (!(m[1] in at)) at[m[1]] = out.length;
    last = m.index + m[0].length;
    // drop the line break that only existed to hold the marker
    if ((out === '' || out.endsWith('\n')) && src[last] === '\n') last++;
  }
  out += src.slice(last);
  return { text: out, at };
}

/** Clean text + images → text with a marker line at each image's offset (for the tema2web prompts). */
export function withMarkers(text, images = []) {
  const src = String(text || '');
  const pts = (images || []).filter((im) => im && im.id).map((im) => ({ id: im.id, at: Math.max(0, Math.min(src.length, Number(im.at) || 0)) }))
    .sort((a, b) => a.at - b.at);
  let out = '', last = 0;
  for (const p of pts) {
    // put the marker at the start of the line that holds the offset, so it never cuts a word
    let at = p.at;
    while (at > last && src[at - 1] !== '\n') at--;
    out += src.slice(last, at) + marker(p.id) + '\n';
    last = at;
  }
  return out + src.slice(last);
}

/** Ids of the markers present in a piece of text, in order. */
export const markersIn = (text) => [...String(text || '').matchAll(MARK_RE)].map((m) => m[1]);

/** Removes every marker (for prompts that do not place images). */
export const stripMarkers = (text) => String(text || '').replace(/\n?\[\[IMG:[A-Za-z0-9_-]+\]\]\n?/g, '\n');

/** Tiny average hash of an 8×8 grey thumbnail (array of 64 numbers 0–255) → 16 hex chars. */
export function aHash(px) {
  const avg = px.reduce((a, b) => a + b, 0) / (px.length || 1);
  let bits = '';
  for (const v of px) bits += v >= avg ? '1' : '0';
  let hex = '';
  for (let i = 0; i < bits.length; i += 4) hex += parseInt(bits.slice(i, i + 4).padEnd(4, '0'), 2).toString(16);
  return hex;
}

/**
 * Pick which regions of a page become figures. Pure geometry so it can be tested.
 * page: { w, h, textChars }, imgs: [{ rect:[x0,y0,x1,y1], hash? }], paths: [[x0,y0,x1,y1]...]
 * Returns [{ rect, kind: 'img'|'page'|'diagram', hash }].
 */
export function pickRegions(page, imgs, paths, { repeated = new Set() } = {}) {
  const area = (r) => Math.max(0, r[2] - r[0]) * Math.max(0, r[3] - r[1]);
  const pa = page.w * page.h;
  const clip = (r) => [Math.max(0, r[0]), Math.max(0, r[1]), Math.min(page.w, r[2]), Math.min(page.h, r[3])];
  const inter = (a, b) => area([Math.max(a[0], b[0]), Math.max(a[1], b[1]), Math.min(a[2], b[2]), Math.min(a[3], b[3])]);
  const out = [];
  for (const im of imgs) {
    const r = clip(im.rect);
    const w = r[2] - r[0], h = r[3] - r[1];
    if (w < 40 || h < 40 || area(r) < pa * 0.012) continue; // icons, bullets, logos
    if (im.hash && repeated.has(im.hash)) continue; // the same picture on many pages: template or logo
    const full = area(r) >= pa * 0.85;
    if (full && page.textChars > 150) continue; // slide background behind real text
    // overlapping pictures (mosaics, layered crops) become one figure
    const dup = out.find((o) => inter(o.rect, r) > 0.5 * Math.min(area(o.rect), area(r)));
    if (dup) { dup.rect = [Math.min(dup.rect[0], r[0]), Math.min(dup.rect[1], r[1]), Math.max(dup.rect[2], r[2]), Math.max(dup.rect[3], r[3])]; continue; }
    out.push({ rect: r, kind: full ? 'page' : 'img', hash: im.hash || null });
  }
  // vector drawings: cluster painted paths that touch; keep the dense, real-looking ones (not tables or rules)
  const ps = paths.map(clip).filter((r) => area(r) < pa * 0.9 && (r[2] - r[0] > 0.5 || r[3] - r[1] > 0.5));
  const clusters = [];
  for (const r of ps) {
    const near = (c) => r[0] <= c.rect[2] + 14 && r[2] >= c.rect[0] - 14 && r[1] <= c.rect[3] + 14 && r[3] >= c.rect[1] - 14;
    let c = clusters.find(near);
    if (!c) { clusters.push({ rect: [...r], n: 0, thin: 0 }); c = clusters[clusters.length - 1]; }
    c.rect = [Math.min(c.rect[0], r[0]), Math.min(c.rect[1], r[1]), Math.max(c.rect[2], r[2]), Math.max(c.rect[3], r[3])];
    c.n++;
    if (r[2] - r[0] < 2.5 || r[3] - r[1] < 2.5) c.thin++;
  }
  // clusters that grew next to each other: merge until nothing changes
  const touch = (a, b) => a[0] <= b[2] + 14 && a[2] >= b[0] - 14 && a[1] <= b[3] + 14 && a[3] >= b[1] - 14;
  for (let changed = true; changed;) {
    changed = false;
    for (let i = 0; i < clusters.length; i++) for (let j = i + 1; j < clusters.length; j++) {
      const a = clusters[i], b = clusters[j];
      if (a && b && touch(a.rect, b.rect)) {
        a.rect = [Math.min(a.rect[0], b.rect[0]), Math.min(a.rect[1], b.rect[1]), Math.max(a.rect[2], b.rect[2]), Math.max(a.rect[3], b.rect[3])];
        a.n += b.n; a.thin += b.thin; clusters[j] = null; changed = true;
      }
    }
  }
  for (const c of clusters.filter(Boolean)) {
    const w = c.rect[2] - c.rect[0], h = c.rect[3] - c.rect[1];
    if (c.n < 12 || w < 110 || h < 70 || area(c.rect) < pa * 0.04 || area(c.rect) > pa * 0.9) continue;
    if (c.thin / c.n > 0.85) continue; // grids of thin lines = tables, already rebuilt as text
    if (out.some((o) => inter(o.rect, c.rect) > 0.6 * area(c.rect))) continue;
    out.push({ rect: c.rect, kind: 'diagram', hash: null });
  }
  return out.sort((a, b) => b.rect[3] - a.rect[3] || a.rect[0] - b.rect[0]);
}
