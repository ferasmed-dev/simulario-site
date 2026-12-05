// Header search: subjects, temas, web sections, exam questions and flashcards in the mochila.
import { h, icon, fold, debounce, bus } from './util.js';
import { store } from './store/index.js';
import { SIMULATORS } from './lib/catalog.js';

let index = null;
bus.on('change', () => { index = null; });

async function build() {
  const [subjects, temas, items] = await Promise.all([store.subjects(), store.list('temas'), store.list('items')]);
  const tById = Object.fromEntries(temas.map((t) => [t.id, t]));
  const tl = (t) => (t ? `${t.number != null ? `T${t.number} · ` : ''}${t.title}` : '');
  const out = [];
  for (const s of subjects) out.push({ kind: 'Asignatura', text: s.name, sub: '', href: `#/s/${s.id}` });
  for (const t of temas) out.push({ kind: 'Tema', text: tl(t), sub: subjects.find((s) => s.id === t.subjectId)?.name || '', href: `#/t/${t.id}` });
  for (const i of items) {
    const t = tById[i.temaId]; if (!t || !i.data) continue;
    if (i.kind === 'web') for (const sec of i.data.sections || []) out.push({ kind: 'Web', text: sec.title, sub: tl(t), href: `#/t/${t.id}?focus=web`, more: sec.summary || '' });
    if (i.kind === 'exam') {
      for (const q of i.data.questions || []) out.push({ kind: 'Pregunta', text: q.stem, sub: tl(t), href: `#/t/${t.id}?focus=exam` });
      for (const c of i.data.cards || []) out.push({ kind: 'Tarjeta', text: c.front || String(c.text || '').replace(/\{\{c\d+::([^}]*)\}\}/g, '$1'), sub: tl(t), href: `#/t/${t.id}?focus=exam` });
    }
  }
  for (const s of SIMULATORS) out.push({ kind: 'Simulador', text: s.title, sub: s.area, href: s.url, more: s.kw });
  return out.map((e) => ({ ...e, key: fold(`${e.text} ${e.more || ''}`) }));
}

export function mountSearch(root) {
  const input = h('input', { type: 'search', placeholder: 'Busca un tema, un simulador o una pregunta', 'aria-label': 'Buscar temas y simuladores', autocomplete: 'off', role: 'combobox', 'aria-expanded': 'false', 'aria-controls': 'searchList' });
  const list = h('div#searchList.search-list', { role: 'listbox', hidden: true });
  root.append(h('span.search-ic', { html: icon('search', 17) }), input, list);
  let results = [], cur = -1;

  const close = () => { list.hidden = true; input.setAttribute('aria-expanded', 'false'); cur = -1; };
  const open = () => { list.hidden = false; input.setAttribute('aria-expanded', 'true'); };
  const draw = () => {
    list.innerHTML = '';
    if (!results.length) { list.append(h('div.search-empty', 'Nada con esas palabras en tu mochila ni en los simuladores.')); return; }
    results.forEach((r, i) => list.append(h('a.search-item' + (i === cur ? '.on' : ''), { href: r.href, role: 'option', 'aria-selected': String(i === cur), onclick: () => { close(); input.value = ''; } },
      h('span.pill-s', r.kind), h('span.search-txt', h('b', r.text.length > 110 ? r.text.slice(0, 108) + '…' : r.text), r.sub ? h('small', r.sub) : null))));
  };
  const run = debounce(async () => {
    const q = fold(input.value.trim());
    if (q.length < 2) { close(); return; }
    index ||= await build();
    const words = q.split(/\s+/);
    const order = { Asignatura: 0, Tema: 1, Web: 2, Pregunta: 3, Tarjeta: 4 };
    results = index.filter((e) => words.every((w) => e.key.includes(w))).sort((a, b) => order[a.kind] - order[b.kind]).slice(0, 9);
    cur = results.length ? 0 : -1;
    draw(); open();
  }, 120);
  input.addEventListener('input', run);
  input.addEventListener('focus', () => { if (input.value.trim().length >= 2) run(); });
  input.addEventListener('keydown', (e) => {
    if (list.hidden) return;
    if (e.key === 'ArrowDown') { e.preventDefault(); cur = Math.min(results.length - 1, cur + 1); draw(); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); cur = Math.max(0, cur - 1); draw(); }
    else if (e.key === 'Enter' && results[cur]) { e.preventDefault(); location.hash = results[cur].href.slice(1); close(); input.value = ''; input.blur(); }
    else if (e.key === 'Escape') close();
  });
  document.addEventListener('click', (e) => { if (!root.contains(e.target)) close(); });
  window.addEventListener('hashchange', close);
}
