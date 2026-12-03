// PDF / DOCX / HTML → text (and, with { images: true }, the pictures in it) in the browser.
// PDF uses the vendored pdf.js (Apache-2.0, vendor/pdfjs), loaded only when a PDF is dropped.
// Pictures: photos and scans (image XObjects) and dense vector drawings (diagrams) are cut out of the rendered
// page, so labels and arrows drawn over them come along. Each leaves a `[[IMG:id]]` marker line in the page text
// at its position (lib/figures.js). Logos and slide templates that repeat across pages are skipped.

import { marker, aHash, pickRegions } from './figures.js';

let lib = null;
// The site ships pdf.js in vendor/. The preview inside Claude has no vendor/ folder, so it falls back to the
// same version on cdnjs (allowed by Claude's page policy); pdf.js then runs its worker from there.
const CDN = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/6.2.108/';
async function load() {
  if (lib) return lib;
  try {
    lib = await import('../../vendor/pdfjs/pdf.min.mjs');
    lib.GlobalWorkerOptions.workerSrc = new URL('../../vendor/pdfjs/pdf.worker.min.mjs', import.meta.url).href;
  } catch (e) {
    try {
      lib = await import(CDN + 'pdf.min.mjs');
      lib.GlobalWorkerOptions.workerSrc = CDN + 'pdf.worker.min.mjs';
    } catch (e2) {
      lib = null;
      throw new Error('el lector de PDF no está disponible aquí; sube el tema como .txt, .docx o pega el texto');
    }
  }
  return lib;
}

const MAX_W = 1200;         // px width of a saved picture
const MAX_IMAGES = 60;      // per tema
const PER_PAGE = 8;

/* ---------- geometry helpers ---------- */
const mul = (m, n) => [m[0] * n[0] + m[2] * n[1], m[1] * n[0] + m[3] * n[1], m[0] * n[2] + m[2] * n[3], m[1] * n[2] + m[3] * n[3], m[0] * n[4] + m[2] * n[5] + m[4], m[1] * n[4] + m[3] * n[5] + m[5]];
function box(m, x0, y0, x1, y1) {
  const pts = [[x0, y0], [x1, y0], [x0, y1], [x1, y1]].map(([x, y]) => [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]]);
  const xs = pts.map((p) => p[0]), ys = pts.map((p) => p[1]);
  return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
}

/** Walk the operator list: image placements (with their object ids) and painted path boxes, in page space. */
async function scanPage(page, OPS) {
  const ol = await page.getOperatorList();
  const [vx0, vy0] = page.view;
  let ctm = [1, 0, 0, 1, -vx0, -vy0];
  const stack = [];
  const imgs = [], paths = [];
  const PAINT = new Set([OPS.fill, OPS.eoFill, OPS.stroke, OPS.closeStroke, OPS.fillStroke, OPS.eoFillStroke, OPS.closeFillStroke, OPS.closeEOFillStroke].filter((x) => x != null));
  const IMG = new Set([OPS.paintImageXObject, OPS.paintInlineImageXObject, OPS.paintImageXObjectRepeat, OPS.paintImageMaskXObject].filter((x) => x != null));
  for (let i = 0; i < ol.fnArray.length; i++) {
    const fn = ol.fnArray[i], a = ol.argsArray[i];
    if (fn === OPS.save) stack.push(ctm);
    else if (fn === OPS.restore) ctm = stack.pop() || ctm;
    else if (fn === OPS.transform && a) ctm = mul(ctm, a);
    else if (fn === OPS.paintFormXObjectBegin) { stack.push(ctm); if (Array.isArray(a?.[0]) || ArrayBuffer.isView(a?.[0])) ctm = mul(ctm, [...a[0]]); }
    else if (fn === OPS.paintFormXObjectEnd) ctm = stack.pop() || ctm;
    else if (IMG.has(fn)) {
      if (fn === OPS.paintImageMaskXObject) continue; // stencil masks are glyph-like: skip
      imgs.push({ rect: box(ctm, 0, 0, 1, 1), objId: typeof a?.[0] === 'string' ? a[0] : null });
    } else if (fn === OPS.constructPath && Array.isArray(a)) {
      const paint = a[0], mm = a[2];
      if (!PAINT.has(paint) || !mm || mm.length < 4 || ![...mm].slice(0, 4).every(Number.isFinite)) continue;
      paths.push(box(ctm, mm[0], mm[1], mm[2], mm[3]));
    }
  }
  return { imgs, paths };
}

/** Image object → 8×8 grey thumbnail hash (used to spot logos and templates repeated across pages). */
function objHash(page, objId) {
  if (!objId) return Promise.resolve(null);
  return new Promise((resolve) => {
    let done = false;
    const fin = (o) => {
      if (done) return; done = true;
      try {
        const src = o?.bitmap || o?.image || null;
        const c = document.createElement('canvas'); c.width = 8; c.height = 8;
        const g = c.getContext('2d', { willReadFrequently: true });
        if (src) g.drawImage(src, 0, 0, 8, 8);
        else if (o?.data && o.width && o.height) {
          const full = document.createElement('canvas'); full.width = o.width; full.height = o.height;
          const fg = full.getContext('2d');
          const id = fg.createImageData(o.width, o.height);
          const ch = o.data.length / (o.width * o.height);
          for (let p = 0, q = 0; p < o.width * o.height; p++) {
            const r = o.data[p * ch], gg = o.data[p * ch + (ch >= 3 ? 1 : 0)], b = o.data[p * ch + (ch >= 3 ? 2 : 0)];
            id.data[q++] = r; id.data[q++] = gg; id.data[q++] = b; id.data[q++] = 255;
          }
          fg.putImageData(id, 0, 0); g.drawImage(full, 0, 0, 8, 8);
        } else return resolve(null);
        const d = g.getImageData(0, 0, 8, 8).data;
        const px = []; for (let p = 0; p < 64; p++) px.push((d[p * 4] + d[p * 4 + 1] + d[p * 4 + 2]) / 3);
        resolve(aHash(px));
      } catch (e) { resolve(null); }
    };
    try { page.objs.get(objId, fin); } catch (e) { try { page.commonObjs.get(objId, fin); } catch (e2) { fin(null); } }
    setTimeout(() => fin(null), 2000);
  });
}

const toBlob = (canvas, q = 0.82) => new Promise((res) => canvas.toBlob((b) => res(b), 'image/jpeg', q));

/** Copy a region of a canvas into a new JPEG no wider than MAX_W. */
async function crop(src, x, y, w, h, maxW = MAX_W) {
  const s = Math.min(1, maxW / w);
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(w * s)); c.height = Math.max(1, Math.round(h * s));
  const g = c.getContext('2d');
  g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height);
  g.drawImage(src, x, y, w, h, 0, 0, c.width, c.height);
  return { blob: await toBlob(c), w: c.width, h: c.height };
}

/** Returns { pages: string[], numPages, images? }. Lines are rebuilt from item positions; onProgress(done, total). */
export async function pdfToText(file, { onProgress, maxPages = 200, images = false } = {}) {
  const pdfjs = await load();
  const data = new Uint8Array(await file.arrayBuffer());
  const task = pdfjs.getDocument({ data, isEvalSupported: false });
  const doc = await task.promise;
  const n = Math.min(doc.numPages, maxPages);
  const pages = [];
  const scans = [];
  // pass 1: text, plus where the pictures are
  for (let i = 1; i <= n; i++) {
    const page = await doc.getPage(i);
    const tc = await page.getTextContent();
    const [vx0, vy0, vx1, vy1] = page.view;
    const rows = [];
    let chars = 0;
    for (const it of tc.items) {
      if (!it.str || !it.str.trim()) { if (it.hasEOL && rows.length) rows[rows.length - 1].eol = true; continue; }
      chars += it.str.length;
      const y = Math.round(it.transform[5] - vy0);
      const x = it.transform[4];
      let row = rows.find((r) => Math.abs(r.y - y) <= 2);
      if (!row) { row = { y, parts: [] }; rows.push(row); }
      row.parts.push({ x, s: it.str });
    }
    let found = null;
    if (images) {
      try {
        const sc = await scanPage(page, pdfjs.OPS);
        for (const im of sc.imgs) im.hash = await objHash(page, im.objId);
        found = { page: { w: vx1 - vx0, h: vy1 - vy0, textChars: chars }, ...sc };
      } catch (e) { console.warn('image scan failed on page', i, e); }
    }
    scans.push({ rows, found });
    onProgress && onProgress(i, n * (images ? 2 : 1));
  }
  // logos / templates: the same picture on ≥ 3 pages and ≥ 30 % of them
  const seen = new Map();
  for (const s of scans) for (const h of new Set((s.found?.imgs || []).map((im) => im.hash).filter(Boolean))) seen.set(h, (seen.get(h) || 0) + 1);
  const repeated = new Set([...seen].filter(([, c]) => c >= 3 && c >= n * 0.3).map(([h]) => h));

  // pass 2: cut the pictures out of the rendered page and leave markers in the text
  const out = [];
  for (let i = 1; i <= n; i++) {
    const { rows, found } = scans[i - 1];
    if (found && out.length < MAX_IMAGES) {
      const regions = pickRegions(found.page, found.imgs, found.paths, { repeated }).slice(0, PER_PAGE);
      if (regions.length) {
        try {
          const page = await doc.getPage(i);
          const scale = Math.min(3, Math.max(1.2, 1600 / found.page.w));
          const vp = page.getViewport({ scale });
          const canvas = document.createElement('canvas');
          canvas.width = Math.ceil(vp.width); canvas.height = Math.ceil(vp.height);
          const g = canvas.getContext('2d');
          g.fillStyle = '#fff'; g.fillRect(0, 0, canvas.width, canvas.height);
          await page.render({ canvasContext: g, viewport: vp, canvas }).promise;
          let k = 0;
          for (const r of regions) {
            if (out.length >= MAX_IMAGES) break;
            const pad = 4;
            const x = Math.max(0, r.rect[0] * scale - pad), w = Math.min(canvas.width - x, (r.rect[2] - r.rect[0]) * scale + 2 * pad);
            const y = Math.max(0, (found.page.h - r.rect[3]) * scale - pad), h = Math.min(canvas.height - y, (r.rect[3] - r.rect[1]) * scale + 2 * pad);
            if (w < 30 || h < 30) continue;
            const c = await crop(canvas, x, y, w, h, r.kind === 'page' ? 1400 : MAX_W);
            if (!c.blob) continue;
            const id = `p${i}-${++k}`;
            out.push({ id, page: i, kind: r.kind, w: c.w, h: c.h, blob: c.blob });
            rows.push({ y: r.rect[3] + 0.5, parts: [{ x: 0, s: marker(id) }], mark: true });
          }
          canvas.width = 0; canvas.height = 0;
        } catch (e) { console.warn('could not render page', i, e); }
      }
    }
    rows.sort((a, b) => b.y - a.y || (b.mark ? 1 : 0) - (a.mark ? 1 : 0));
    pages.push(rows.map((r) => r.parts.sort((a, b) => a.x - b.x).map((p) => p.s).join(' ').replace(/\s+/g, ' ').trim()).join('\n'));
    if (images) onProgress && onProgress(n + i, n * 2);
  }
  const numPages = doc.numPages;
  try { await task.destroy(); } catch (e) { /* already closed */ }
  return images ? { pages, numPages, images: out } : { pages, numPages };
}

/** Any image blob → JPEG no wider than MAX_W, or null if it is tiny (icons) or unreadable. */
async function normalize(blob) {
  try {
    const bmp = await createImageBitmap(blob);
    if (bmp.width < 60 || bmp.height < 60) { bmp.close?.(); return null; }
    const r = await crop(bmp, 0, 0, bmp.width, bmp.height);
    bmp.close?.();
    return r.blob ? r : null;
  } catch (e) { return null; }
}

/** Plain text files, Markdown and HTML. DOCX is unzipped with DecompressionStream (no library). */
export async function fileToText(file, opts = {}) {
  const name = file.name.toLowerCase();
  if (name.endsWith('.pdf') || file.type === 'application/pdf') return pdfToText(file, opts);
  if (name.endsWith('.docx')) return docx(file, opts);
  let t = await file.text();
  const images = [];
  if (name.endsWith('.html') || name.endsWith('.htm')) {
    const d = new DOMParser().parseFromString(t, 'text/html');
    d.querySelectorAll('script,style,nav,footer').forEach((e) => e.remove());
    if (opts.images) {
      let k = 0;
      for (const img of [...d.querySelectorAll('img')]) {
        const src = img.getAttribute('src') || '';
        if (!src.startsWith('data:image/') || images.length >= MAX_IMAGES) { img.remove(); continue; }
        const r = await normalize(await (await fetch(src)).blob());
        if (!r) { img.remove(); continue; }
        const id = `h${++k}`;
        images.push({ id, page: 1, kind: 'img', w: r.w, h: r.h, blob: r.blob });
        img.replaceWith(d.createTextNode(`\n${marker(id)}\n`));
      }
    }
    t = d.body.innerText || d.body.textContent || '';
  }
  return opts.images ? { pages: [t], numPages: 1, images } : { pages: [t], numPages: 1 };
}

/* ---------- DOCX ---------- */

async function unzip(file) {
  const buf = new Uint8Array(await file.arrayBuffer());
  const dv = new DataView(buf.buffer);
  let eocd = buf.length - 22;
  while (eocd > 0 && dv.getUint32(eocd, true) !== 0x06054b50) eocd--;
  let p = dv.getUint32(eocd + 16, true);
  const total = dv.getUint16(eocd + 10, true);
  const entries = new Map();
  for (let i = 0; i < total; i++) {
    const method = dv.getUint16(p + 10, true), csize = dv.getUint32(p + 20, true);
    const nlen = dv.getUint16(p + 28, true), xlen = dv.getUint16(p + 30, true), clen = dv.getUint16(p + 32, true);
    const local = dv.getUint32(p + 42, true);
    const fname = new TextDecoder().decode(buf.subarray(p + 46, p + 46 + nlen));
    entries.set(fname, async () => {
      const start = local + 30 + dv.getUint16(local + 26, true) + dv.getUint16(local + 28, true);
      const raw = buf.subarray(start, start + csize);
      return method === 8 ? new Uint8Array(await new Response(new Blob([raw]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).arrayBuffer()) : raw;
    });
    p += 46 + nlen + xlen + clen;
  }
  return entries;
}

const xmlText = (xml) => xml.replace(/<\/w:p>/g, '\n').replace(/<w:tab\/>/g, '\t').replace(/<[^>]+>/g, '')
  .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&apos;/g, "'");

async function docx(file, opts) {
  const zip = await unzip(file);
  const docEntry = zip.get('word/document.xml');
  if (!docEntry) throw new Error('No se encontró el texto del documento .docx');
  let xml = new TextDecoder().decode(await docEntry());
  const images = [];
  if (opts.images) {
    const relsEntry = zip.get('word/_rels/document.xml.rels');
    const rels = new Map();
    if (relsEntry) {
      const rx = new TextDecoder().decode(await relsEntry());
      for (const m of rx.matchAll(/<Relationship\b[^>]*>/g)) {
        const id = /Id="([^"]+)"/.exec(m[0])?.[1], target = /Target="([^"]+)"/.exec(m[0])?.[1];
        if (id && target) rels.set(id, target.replace(/^\.?\//, '').replace(/^word\//, ''));
      }
    }
    const found = [];
    xml = xml.replace(/<w:drawing>[\s\S]*?<\/w:drawing>|<w:pict>[\s\S]*?<\/w:pict>/g, (frag) => {
      const rid = /r:embed="([^"]+)"/.exec(frag)?.[1] || /r:id="([^"]+)"/.exec(frag)?.[1];
      const target = rid && rels.get(rid);
      if (!target || !/\.(png|jpe?g|gif|bmp|webp)$/i.test(target) || found.length >= MAX_IMAGES) return '';
      const id = `d${found.length + 1}`;
      found.push({ id, path: 'word/' + target });
      return `</w:p>${marker(id)}</w:p>`;
    });
    for (const f of found) {
      const entry = zip.get(f.path);
      const r = entry ? await normalize(new Blob([await entry()])) : null;
      if (r) images.push({ id: f.id, page: 1, kind: 'img', w: r.w, h: r.h, blob: r.blob });
      else xml = xml.replace(marker(f.id), '');
    }
  }
  const text = xmlText(xml);
  return opts.images ? { pages: [text], numPages: 1, images } : { pages: [text], numPages: 1 };
}
