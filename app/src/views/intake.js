// Upload temas: PDF / DOCX / TXT / MD / HTML or pasted text → text extracted in the browser → temas in a subject.
import { h, icon, toast } from '../util.js';
import { store } from '../store/index.js';
import { setCrumbs, go } from '../app.js';
import { createSubject } from './common.js';
import { fileToText } from '../lib/pdf.js';
import { cleanPages, guessFromFilename, keywords } from '../lib/text.js';
import * as jobs from '../jobs.js';
import * as ai from '../ai.js';
import * as assets from '../assets.js';
import { extractMarkers } from '../lib/figures.js';

const MAX_MB = 40;

export async function render(el, { subjectId, pegar }) {
  setCrumbs([{ label: 'Mi mochila', href: '/' }, { label: 'Subir temas' }]);
  let subjects = await store.subjects();
  let current = subjectId || subjects[0]?.id || '';
  const files = []; // {file, status, text, pages, number, title, error, pct, images, at}

  const page = h('div.page', { style: { maxWidth: '860px' } });
  el.append(page);

  const sel = h('select', { 'aria-label': 'Asignatura' });
  const fillSel = () => {
    sel.innerHTML = '';
    if (!subjects.length) sel.append(h('option', { value: '' }, 'Crea una asignatura primero'));
    for (const s of subjects) sel.append(h('option', { value: s.id, selected: s.id === current }, s.name));
  };
  fillSel();
  sel.onchange = () => { current = sel.value; };

  const input = h('input', { type: 'file', multiple: true, accept: '.pdf,.docx,.txt,.md,.html,.htm', class: 'hide' });
  const drop = h('div.drop', { tabindex: 0, role: 'button', 'aria-label': 'Elegir archivos', onclick: () => input.click(), onkeydown: (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); input.click(); } } },
    h('div', { html: icon('up', 30), style: { color: 'var(--indigo)' } }),
    h('h3', 'Arrastra tus temas aquí'),
    h('p.muted', { style: { margin: 0 } }, 'PDF, Word, texto o Markdown. Uno por tema; puedes subir varios a la vez. El texto se lee en tu navegador.'));
  for (const ev of ['dragenter', 'dragover']) drop.addEventListener(ev, (e) => { e.preventDefault(); drop.classList.add('over'); });
  for (const ev of ['dragleave', 'drop']) drop.addEventListener(ev, (e) => { e.preventDefault(); drop.classList.remove('over'); });
  drop.addEventListener('drop', (e) => addFiles([...e.dataTransfer.files]));
  input.onchange = () => { addFiles([...input.files]); input.value = ''; };

  const list = h('div');
  const paste = h('textarea', { placeholder: 'O pega aquí el texto de un tema…', rows: 6 });
  const pasteTitle = h('input', { type: 'text', placeholder: 'Título del tema' });
  const genNow = h('input', { type: 'checkbox', checked: ai.available(), disabled: !ai.available() });
  const save = h('button.btn.primary', { onclick: saveAll }, 'Guardar en mi mochila');

  page.append(
    h('div.page-h', h('div', h('h1', 'Subir temas'), h('p', 'Cada archivo se convierte en un tema de tu mochila, listo para web, examen y simulación.'))),
    h('div.card.pad.stack',
      h('div.row', h('label.field', { style: { flex: 1 } }, 'Asignatura', sel), h('button.btn', { style: { alignSelf: 'end' }, onclick: async () => { const s = await createSubject(); if (s) { subjects = await store.subjects(); current = s.id; fillSel(); } }, html: `${icon('plus')}Nueva` })),
      drop, input, list,
      h('details', { open: !!pegar }, h('summary', { style: { cursor: 'pointer', fontWeight: 600 } }, 'Pegar texto en lugar de subir un archivo'), h('div.stack', { style: { marginTop: '10px' } }, pasteTitle, paste)),
      h('label.row', { style: { fontSize: '14px' } }, genNow, ai.available() ? `Generar web, examen y simulación al guardar (con ${ai.providerLabel()})` : h('span', 'Generar con IA al guardar: ', h('a', { href: '#/ajustes' }, 'conecta la IA en Ajustes'), '. Sin IA tendrás la vista estructurada del texto.')),
      h('div.row', { style: { justifyContent: 'flex-end' } }, h('a.btn.ghost', { href: current ? `#/s/${current}` : '#/' }, 'Cancelar'), save)));

  function drawList() {
    list.innerHTML = '';
    for (const f of files) {
      const num = h('input', { type: 'number', value: f.number ?? '', placeholder: 'Nº', min: 0, 'aria-label': 'Número de tema', oninput: (e) => { f.number = e.target.value === '' ? null : Number(e.target.value); } });
      const title = h('input', { type: 'text', value: f.title, 'aria-label': 'Título del tema', oninput: (e) => { f.title = e.target.value; } });
      list.append(h('div.file-row', num, h('div.stack', { style: { gap: '6px' } }, title,
        f.status === 'reading' ? h('div.prog', h('i', { style: { width: (f.pct || 5) + '%' } })) :
        f.error ? h('span', { style: { color: 'var(--bad)', fontSize: '13px' } }, f.error) :
        h('span.muted', { style: { fontSize: '12.5px' } }, `${f.file.name} · ${f.pages} pág. · ${(f.text.length / 1000).toFixed(1)} mil caracteres${f.images?.length ? ` · ${f.images.length} ${f.images.length === 1 ? 'imagen' : 'imágenes'}` : ''}${f.text.length < 400 ? ' · casi sin texto: ¿es un PDF escaneado?' : ''}`)),
      h('button.btn.ghost.icon', { 'aria-label': 'Quitar', html: icon('close'), onclick: () => { files.splice(files.indexOf(f), 1); drawList(); } })));
    }
  }

  async function addFiles(fs) {
    for (const file of fs) {
      const g = guessFromFilename(file.name);
      const f = { file, status: 'reading', number: g.number, title: g.title || file.name, text: '', pages: 0, pct: 3 };
      files.push(f);
      drawList();
      if (file.size > MAX_MB * 1048576) { f.status = 'error'; f.error = `Pesa más de ${MAX_MB} MB.`; drawList(); continue; }
      try {
        const r = await fileToText(file, { images: true, onProgress: (i, n) => { f.pct = Math.round(i / n * 100); drawList(); } });
        // pictures leave [[IMG:id]] markers in the text: lift them out and keep their offsets
        const ex = extractMarkers(cleanPages(r.pages).join('\n\n'));
        const lead = ex.text.length - ex.text.trimStart().length;
        f.text = ex.text.trim();
        f.images = (r.images || []).filter((im) => im.id in ex.at).map((im) => ({ ...im, at: Math.max(0, Math.min(f.text.length, ex.at[im.id] - lead)) }));
        f.pages = r.numPages;
        f.status = 'ok';
        if (!g.title) { const first = f.text.split('\n').find((l) => l.trim().length > 6); if (first) f.title = first.trim().slice(0, 90); }
      } catch (e) { console.error(e); f.status = 'error'; f.error = 'No se pudo leer: ' + e.message; }
      drawList();
    }
  }

  async function saveAll() {
    if (!current) { toast('Elige o crea una asignatura.', 'bad'); return; }
    const ready = files.filter((f) => f.status === 'ok' && f.text.length > 50);
    if (paste.value.trim().length > 50) ready.push({ text: paste.value.trim(), title: pasteTitle.value.trim() || paste.value.trim().split('\n')[0].slice(0, 80), number: null, pages: 1, file: { name: 'texto pegado' } });
    if (!ready.length) { toast('Añade al menos un tema con texto.', 'bad'); return; }
    save.disabled = true;
    const subject = await store.get('subjects', current);
    const saved = [];
    for (const f of ready) {
      const t = await store.put('temas', {
        subjectId: current, number: f.number ?? null, title: f.title.trim() || 'Tema sin título', text: f.text, pages: f.pages,
        slug: jobs.slugify(`${f.number != null ? 't' + f.number + '-' : ''}${f.title}`), keywords: keywords(f.text, 30), source: { fileName: f.file.name },
        images: [],
      });
      // pictures go to their own store; the tema keeps only where each one sits in the text
      if (f.images?.length) {
        const kept = [];
        for (const im of f.images) {
          try { await assets.put(t.id, im.id, im.blob); kept.push({ id: im.id, at: im.at, page: im.page, kind: im.kind, w: im.w, h: im.h }); }
          catch (e) { console.warn(e); }
        }
        if (kept.length < f.images.length) toast(`${f.title}: ${f.images.length - kept.length} imágenes no se pudieron guardar.`, 'bad');
        Object.assign(t, await store.patch('temas', t.id, { images: kept }));
      }
      await jobs.ensureOfflineWeb(t);
      saved.push(t);
    }
    await store.put('subjects', subject); // bump updatedAt
    toast(`${saved.length} ${saved.length === 1 ? 'tema guardado' : 'temas guardados'}`);
    if (genNow.checked && ai.available()) {
      (async () => {
        for (const t of saved) for (const k of ['web', 'exam', 'sim']) {
          try { await jobs.generate(k, t, subject, k === 'exam' ? { style: 'exam', n: 30, cards: 15 } : {}); }
          catch (e) { toast(`${t.title}: ${e.message}`, 'bad'); if (e.code === 'quota' || e.code === 'no_ai') return; }
        }
      })();
    }
    go(saved.length === 1 ? `/t/${saved[0].id}` : `/s/${current}`);
  }
}
