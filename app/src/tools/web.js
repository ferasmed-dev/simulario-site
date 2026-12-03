// tema2web: the tema as an interactive study page (sections, tables, algorithms, glossary hovers, self-checks, review mode).
import { h, icon, esc, rich, bus, fold, debounce, now } from '../util.js';
import { store } from '../store/index.js';
import * as jobs from '../jobs.js';
import { genScreen, start, tutor, regenButton } from './shared.js';
import * as web2 from './web2.js';
import { WEB2 } from '../lib/web2.js';

export async function mount(body, { tema, subject, actions }) {
  const id = jobs.itemId(tema.id, 'web');
  let offs = [];
  let io = null;
  const st0 = await store.temaState(tema.id);
  let read = new Set(st0.read || (await store.pref(`read:${tema.id}`, [])));
  let lastSeen = null;
  let view = null;

  // draws are queued: a piece can land while the previous draw is still awaiting the store
  let drawing = Promise.resolve();
  const draw = () => (drawing = drawing.then(paint).catch((e) => console.error(e)));
  async function paint() {
    offs.forEach((f) => f()); offs = [];
    io?.disconnect();
    view?.destroy(); view = null;
    document.querySelectorAll('.gl-pop').forEach((p) => p.remove());
    body.innerHTML = '';
    actions.innerHTML = '';
    await jobs.ensureOfflineWeb(tema);
    const item = await store.get('items', id);
    const running = jobs.isRunning(tema.id, 'web');
    // simulario/web@2: the apuntes-style page, written section by section (tools/web2.js)
    if (running || item?.data?.schema === WEB2) {
      if (running) actions.append(h('button.btn.ghost.sm', { onclick: () => jobs.cancel(tema.id, 'web') }, 'Cancelar'));
      else { const rb = regenButton('web', tema, subject); if (rb) actions.append(rb); }
      view = await web2.render({ body, actions, tema, subject, item, running, error: item?.error });
      const t = tutor(body, { tema, subject, context: () => `La web del tema tiene estas secciones: ${(item?.data?.sections || []).map((s) => s.title).join('; ')}.` });
      if (t) body.querySelector('.paper')?.addEventListener('mouseup', () => {
        const sel = String(getSelection()).trim();
        if (sel.length > 8 && sel.length < 300) tipAsk.show(sel, (q) => t.ask(`Explícame: «${q}»`));
      });
      return;
    }
    const w = item.data;
    const rb = regenButton('web', tema, subject);
    if (rb) actions.append(rb);
    const root = h('div.web');
    const toc = h('nav.web-toc', { 'aria-label': 'Secciones' });
    const main = h('div.web-main');
    root.append(toc, main);
    body.append(root);

    if (item.source === 'offline' || item.status === 'error') {
      main.append(h('div.callout.tip', { style: { marginBottom: '14px', alignItems: 'center' } },
        h('span', item.status === 'error' ? `No se pudo generar la web: ${item.error}` : 'Vista básica: el texto del tema ordenado por secciones. La web completa añade resumen, tablas, algoritmos, glosario y autoevaluación.'),
        genScreen('web', { tema, subject, onStart: () => start('web', tema, subject) }).querySelector('.btn') || null));
    }

    const search = h('input', { type: 'search', placeholder: 'Buscar en el tema', 'aria-label': 'Buscar en el tema' });
    const reviewBtn = h('button.btn.sm', { 'aria-pressed': 'false', title: 'Oculta el contenido: intenta recordarlo y pasa el ratón para comprobarlo', onclick: () => { const on = root.classList.toggle('review'); reviewBtn.setAttribute('aria-pressed', String(on)); reviewBtn.classList.toggle('primary', on); } }, 'Modo repaso');
    const foldBtn = h('button.btn.sm.ghost', { onclick: () => { const all = [...main.querySelectorAll('.wsec')]; const closing = all.some((s) => !s.classList.contains('closed')); all.forEach((s) => s.classList.toggle('closed', closing)); foldBtn.textContent = closing ? 'Desplegar todo' : 'Plegar todo'; } }, 'Plegar todo');
    const progress = h('span.chip', '');
    main.append(h('div.web-tools', search, reviewBtn, foldBtn, h('span', { style: { flex: 1 } }), progress));

    main.append(h('div.web-hero', h('h2', w.title || tema.title), w.subtitle ? h('p', w.subtitle) : null));
    if (w.overview) main.append(h('div.overview', { html: rich(w.overview) }));

    const secs = (w.sections || []).map((s, i) => {
      const sec = h('section.wsec', { id: `w-${tema.id}-${s.id}`, dataset: { sid: s.id } },
        h('header', { onclick: () => sec.classList.toggle('closed') }, h('span.n', String(i + 1).padStart(2, '0')), h('h3', s.title), h('span', { html: icon('back', 16), style: { transform: 'rotate(-90deg)', color: 'var(--muted)' } })),
        h('div.wbody',
          s.summary ? h('p.sum', { html: rich(s.summary) }) : null,
          (s.blocks || []).map(block),
          s.check?.length ? h('div.checks', h('span.lbl', 'Comprueba que lo sabes'), s.check.map((c) => h('details', h('summary', c.q), h('p', { html: rich(c.a) })))) : null));
      toc.append(h('a', { href: `#`, class: read.has(s.id) ? 'read' : '', dataset: { sid: s.id }, onclick: (e) => { e.preventDefault(); sec.classList.remove('closed'); sec.scrollIntoView({ behavior: 'smooth', block: 'start' }); } }, s.title));
      main.append(sec);
      return sec;
    });
    if (w.highYield?.length && item.source !== 'offline') main.append(h('div.hy', h('h3', 'Alto rendimiento de examen'), h('ul', w.highYield.map((x) => h('li', { html: rich(x) })))));
    else if (w.highYield?.length) main.append(h('div.card.pad', h('span.lbl', 'Palabras que más se repiten'), h('div.row', { style: { marginTop: '8px' } }, w.highYield.map((x) => h('span.chip', x)))));
    if (w.pitfalls?.length) main.append(h('div.wsec', h('header', h('h3', 'Confusiones típicas')), h('div.wbody', h('div.wb', h('ul', w.pitfalls.map((x) => h('li', { html: rich(x) })))))));
    if (w.glossary?.length) {
      main.append(h('div.wsec.closed', h('header', { onclick: (e) => e.currentTarget.parentNode.classList.toggle('closed') }, h('h3', `Glosario (${w.glossary.length})`)),
        h('div.wbody', h('dl', { style: { display: 'grid', gridTemplateColumns: 'minmax(120px,auto) 1fr', gap: '6px 14px', margin: 0 } }, w.glossary.flatMap((g) => [h('dt', { style: { fontWeight: 600 } }, g.term), h('dd', { style: { margin: 0 } }, g.def)])))));
      glossarize(main, w.glossary);
    }
    main.append(h('p.muted', { style: { fontSize: '12px', marginTop: '30px' } }, 'Herramienta docente · no apta para uso clínico.'));

    const setProgress = () => { progress.textContent = `${Math.min(read.size, secs.length)}/${secs.length} leídas`; };
    setProgress();
    io = new IntersectionObserver((ents) => {
      let changed = false;
      for (const en of ents) {
        if (!en.isIntersecting || en.intersectionRatio <= 0.6) continue;
        const sid = en.target.dataset.sid;
        lastSeen = { sid, title: (w.sections || []).find((x) => x.id === sid)?.title || '', total: secs.length };
        if (!read.has(sid)) { read.add(sid); toc.querySelector(`[data-sid="${sid}"]`)?.classList.add('read'); setProgress(); }
        changed = true;
      }
      if (changed) saveRead();
    }, { root: body, threshold: [0.6] });
    secs.forEach((s) => io.observe(s.querySelector('.wbody') ? s : s));

    search.addEventListener('input', debounce(() => {
      const q = fold(search.value.trim());
      main.querySelectorAll('mark').forEach((m) => m.replaceWith(document.createTextNode(m.textContent)));
      secs.forEach((s) => { s.style.display = !q || fold(s.textContent).includes(q) ? '' : 'none'; if (q) s.classList.remove('closed'); });
      if (q.length > 2) highlight(main, q);
    }, 200));

    const t = tutor(body, { tema, subject, context: () => `La web del tema tiene estas secciones: ${(w.sections || []).map((s) => s.title).join('; ')}.` });
    if (t) {
      main.addEventListener('mouseup', () => {
        const sel = String(getSelection()).trim();
        if (sel.length > 8 && sel.length < 300) tipAsk.show(sel, (q) => t.ask(`Explícame: «${q}»`));
      });
    }
  }
  const saveRead = debounce(() => store.patchTemaState(tema.id, { read: [...read], ...(lastSeen ? { webPos: { ...lastSeen, at: now() } } : {}) }), 1200);

  const offStart = bus.on('job', (e) => {
    if (e.temaId !== tema.id || e.kind !== 'web') return;
    if (e.state === 'part' || e.state === 'progress') { if (view) view.update(e); else if (e.state === 'part') draw(); }
    else draw();
  });
  await draw();
  return { destroy() { offs.forEach((f) => f()); offStart(); io?.disconnect(); view?.destroy(); tipAsk.hide(); document.querySelectorAll('.gl-pop').forEach((p) => p.remove()); } };
}

function block(b) {
  const wrap = h('div.wb');
  switch (b.type) {
    case 'points': wrap.append(h('ul', b.items.map((x) => h('li', { html: rich(x) })))); break;
    case 'steps': if (b.title) wrap.append(h('b', b.title)); wrap.append(h('ol.steps', b.items.map((x) => h('li', { html: rich(x) })))); break;
    case 'table': wrap.innerHTML = `<table>${b.caption ? `<caption>${esc(b.caption)}</caption>` : ''}<thead><tr>${b.columns.map((c) => `<th>${rich(c)}</th>`).join('')}</tr></thead><tbody>${b.rows.map((r) => `<tr>${r.map((c) => `<td>${rich(c)}</td>`).join('')}</tr>`).join('')}</tbody></table>`; break;
    case 'callout': wrap.append(h(`div.callout.${['exam', 'warn', 'tip'].includes(b.tone) ? b.tone : 'tip'}`, h('b.k', { exam: 'Cae en examen', warn: 'Ojo', tip: 'Truco' }[b.tone] || 'Nota'), h('span', { html: rich(b.text) }))); break;
    case 'formula': wrap.append(h('div.formula', b.label ? h('div.lbl', b.label) : null, h('code', b.expr), b.note ? h('div.muted', { style: { fontSize: '13.5px', marginTop: '4px' }, html: rich(b.note) }) : null)); break;
    case 'compare': if (b.title) wrap.append(h('b', b.title)); wrap.append(h('div.compare', b.items.map((it) => h('div', h('h5', it.name), h('ul', { style: { paddingLeft: '18px', margin: 0 } }, (it.points || []).map((p) => h('li', { html: rich(p) }))))))); break;
    case 'mnemonic': wrap.append(h('div.mnemo', { html: `<b>Regla mnemotécnica:</b> ${rich(b.text)}` })); break;
    default: return null;
  }
  return wrap;
}

/** Wrap the first mention of each glossary term per section in a hoverable span. */
function glossarize(root, glossary) {
  const terms = glossary.filter((g) => g.term.length > 2).sort((a, b) => b.term.length - a.term.length);
  const pop = h('div.gl-pop.hide', { role: 'tooltip' });
  document.body.append(pop);
  root._pop = pop;
  for (const sec of root.querySelectorAll('.wsec .wbody')) {
    const used = new Set();
    const walker = document.createTreeWalker(sec, NodeFilter.SHOW_TEXT, { acceptNode: (n) => (n.parentNode.closest('.gl,code,summary') ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT) });
    const nodes = []; while (walker.nextNode()) nodes.push(walker.currentNode);
    for (const node of nodes) {
      for (const g of terms) {
        if (used.has(g.term)) continue;
        const i = fold(node.nodeValue).indexOf(fold(g.term));
        if (i < 0) continue;
        const before = node.nodeValue.slice(0, i), word = node.nodeValue.slice(i, i + g.term.length), after = node.nodeValue.slice(i + g.term.length);
        if (/[\p{L}]$/u.test(before) || /^[\p{L}]/u.test(after)) continue;
        const span = h('span.gl', { tabindex: 0, dataset: { def: g.def, term: g.term } }, word);
        node.replaceWith(document.createTextNode(before), span, document.createTextNode(after));
        used.add(g.term);
        break;
      }
    }
  }
  const show = (e) => {
    const t = e.target.closest?.('.gl'); if (!t) return;
    pop.innerHTML = `<b>${esc(t.dataset.term)}</b>${esc(t.dataset.def)}`;
    pop.classList.remove('hide');
    const r = t.getBoundingClientRect();
    pop.style.left = Math.min(window.innerWidth - 316, Math.max(8, r.left)) + 'px';
    pop.style.top = (r.bottom + 8 + 120 > window.innerHeight ? r.top - pop.offsetHeight - 8 : r.bottom + 8) + 'px';
  };
  const hide = (e) => { if (e.target.closest?.('.gl')) pop.classList.add('hide'); };
  root.addEventListener('mouseover', show); root.addEventListener('focusin', show);
  root.addEventListener('mouseout', hide); root.addEventListener('focusout', hide);
}

function highlight(root, q) {
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  const nodes = []; while (walker.nextNode()) nodes.push(walker.currentNode);
  for (const n of nodes) {
    if (n.parentNode.closest('.web-tools')) continue;
    const i = fold(n.nodeValue).indexOf(q);
    if (i < 0) continue;
    const m = h('mark', n.nodeValue.slice(i, i + q.length));
    n.replaceWith(document.createTextNode(n.nodeValue.slice(0, i)), m, document.createTextNode(n.nodeValue.slice(i + q.length)));
  }
}

/** Small "Preguntar" bubble on text selection. */
const tipAsk = (() => {
  let el = null;
  return {
    show(text, cb) {
      this.hide();
      const r = getSelection().getRangeAt(0).getBoundingClientRect();
      el = h('button.btn.primary.sm', { style: { position: 'fixed', left: Math.max(8, r.left) + 'px', top: Math.max(8, r.top - 40) + 'px', zIndex: 70 }, html: `${icon('chat', 14)}Preguntar`, onmousedown: (e) => e.preventDefault(), onclick: () => { cb(text); this.hide(); } });
      document.body.append(el);
      setTimeout(() => document.addEventListener('mousedown', () => this.hide(), { once: true }), 0);
    },
    hide() { el?.remove(); el = null; },
  };
})();
