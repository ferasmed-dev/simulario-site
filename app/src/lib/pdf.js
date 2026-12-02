// PDF → text in the browser with the vendored pdf.js (Apache-2.0, vendor/pdfjs). Loaded only when a PDF is dropped.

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

/** Returns { pages: string[], numPages }. Lines are rebuilt from item positions; onProgress(done, total). */
export async function pdfToText(file, { onProgress, maxPages = 200 } = {}) {
  const pdfjs = await load();
  const data = new Uint8Array(await file.arrayBuffer());
  const task = pdfjs.getDocument({ data, isEvalSupported: false });
  const doc = await task.promise;
  const n = Math.min(doc.numPages, maxPages);
  const pages = [];
  for (let i = 1; i <= n; i++) {
    const page = await doc.getPage(i);
    const tc = await page.getTextContent();
    const rows = [];
    for (const it of tc.items) {
      if (!it.str || !it.str.trim()) { if (it.hasEOL && rows.length) rows[rows.length - 1].eol = true; continue; }
      const y = Math.round(it.transform[5]);
      const x = it.transform[4];
      let row = rows.find((r) => Math.abs(r.y - y) <= 2);
      if (!row) { row = { y, parts: [] }; rows.push(row); }
      row.parts.push({ x, s: it.str });
    }
    rows.sort((a, b) => b.y - a.y);
    pages.push(rows.map((r) => r.parts.sort((a, b) => a.x - b.x).map((p) => p.s).join(' ').replace(/\s+/g, ' ').trim()).join('\n'));
    onProgress && onProgress(i, n);
  }
  const numPages = doc.numPages;
  try { await task.destroy(); } catch (e) { /* already closed */ }
  return { pages, numPages };
}

/** Plain text files, Markdown and HTML. DOCX is unzipped with DecompressionStream (no library). */
export async function fileToText(file, opts) {
  const name = file.name.toLowerCase();
  if (name.endsWith('.pdf') || file.type === 'application/pdf') return pdfToText(file, opts);
  if (name.endsWith('.docx')) return { pages: [await docxText(file)], numPages: 1 };
  let t = await file.text();
  if (name.endsWith('.html') || name.endsWith('.htm')) {
    const d = new DOMParser().parseFromString(t, 'text/html');
    d.querySelectorAll('script,style,nav,footer').forEach((e) => e.remove());
    t = d.body.innerText || d.body.textContent || '';
  }
  return { pages: [t], numPages: 1 };
}

async function docxText(file) {
  const buf = new Uint8Array(await file.arrayBuffer());
  const dv = new DataView(buf.buffer);
  // Find word/document.xml in the zip central directory.
  let eocd = buf.length - 22;
  while (eocd > 0 && dv.getUint32(eocd, true) !== 0x06054b50) eocd--;
  let p = dv.getUint32(eocd + 16, true);
  const total = dv.getUint16(eocd + 10, true);
  for (let i = 0; i < total; i++) {
    const method = dv.getUint16(p + 10, true), csize = dv.getUint32(p + 20, true);
    const nlen = dv.getUint16(p + 28, true), xlen = dv.getUint16(p + 30, true), clen = dv.getUint16(p + 32, true);
    const local = dv.getUint32(p + 42, true);
    const fname = new TextDecoder().decode(buf.subarray(p + 46, p + 46 + nlen));
    if (fname === 'word/document.xml') {
      const start = local + 30 + dv.getUint16(local + 26, true) + dv.getUint16(local + 28, true);
      let raw = buf.subarray(start, start + csize);
      if (method === 8) raw = new Uint8Array(await new Response(new Blob([raw]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).arrayBuffer());
      const xml = new TextDecoder().decode(raw);
      return xml.replace(/<\/w:p>/g, '\n').replace(/<w:tab\/>/g, '\t').replace(/<[^>]+>/g, '').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&apos;/g, "'");
    }
    p += 46 + nlen + xlen + clen;
  }
  throw new Error('No se encontró el texto del documento .docx');
}
