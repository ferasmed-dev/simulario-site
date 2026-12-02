import { buildExam, buildDeck, available, pool, validateBank, normalizeSettings, score, points, toAnkiTSV, label, STYLE_PRESETS } from './engine.js';
import { getTutor } from './tutor.js';

const $ = (id) => document.getElementById(id);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const safeSrc = (s) => (/^data:image\/(svg\+xml|png|jpe?g|webp|gif);base64,[A-Za-z0-9+/=]+$/.test(s) || /^https:\/\//.test(s) || /^[\w./-]+\.(svg|png|jpe?g|webp|gif)$/i.test(s) ? s : '');
const DIFF_LABEL = { easy: 'Fácil', medium: 'Media', hard: 'Difícil', mixed: 'Mixta' };
const DIFF_NOTE = {
  easy: 'Preguntas de recuerdo y los distractores más evidentes.',
  medium: 'Preguntas de aplicación; siempre hay al menos un distractor tentador.',
  hard: 'Casos e integración, con los distractores más parecidos a la respuesta.',
  mixed: 'Reparte fácil, media y difícil a partes iguales.',
};
const STYLE_NOTE = {
  study: 'Preguntas variadas para aprender, con 4 opciones por defecto.',
  exam: 'Como el examen de la facultad: 5 opciones (a–e), casi la mitad en negativo (NO / falsa / EXCEPTO), casos encadenados con analítica, «todas son ciertas», relacionar, ordenar y abiertas.',
};
const LEVEL_LABEL = { 1: 'Fácil', 2: 'Media', 3: 'Difícil' };
const TYPE_LABEL = { mcq: 'Pregunta', match: 'Relacionar', order: 'Ordenar', open: 'Abierta' };
const TYPE_ROW = { mcq: 'Test', negative: 'En negativo (NO / falsa)', case: 'Casos clínicos', match: 'Relacionar', order: 'Ordenar', open: 'Abiertas' };
const KEY = 'tema2exam:v2';

const state = {
  banks: [],
  settings: { temas: [], style: 'study', difficulty: 'mixed', options: 4, count: 20, mode: 'test', includeCards: true, special: true, seed: '' },
  view: 'setup',
  exam: null, answers: [], drafts: [], i: 0,
  deck: [], flip: false,
};

/* ---------- persistence ---------- */
function load() {
  try { const s = JSON.parse(localStorage.getItem(KEY) || 'null'); if (s && s.settings) Object.assign(state.settings, s.settings); } catch (e) {}
}
function save() {
  try { localStorage.setItem(KEY, JSON.stringify({ settings: state.settings })); } catch (e) {}
}

/* ---------- banks ---------- */
function addBank(b, origin) {
  const errs = validateBank(b);
  if (errs.length) throw new Error(`${origin}: ${errs.slice(0, 3).join('; ')}${errs.length > 3 ? '…' : ''}`);
  const i = state.banks.findIndex((x) => x.tema.id === b.tema.id);
  if (i >= 0) state.banks[i] = b; else state.banks.push(b);
  state.banks.sort((a, c) => (a.tema.number ?? 1e9) - (c.tema.number ?? 1e9) || a.tema.title.localeCompare(c.tema.title));
}
async function loadBanks() {
  const cfg = window.TEMA2EXAM || {};
  for (const b of cfg.banks || []) addBank(b, b?.tema?.id || 'banco');
  for (const url of cfg.bankUrls || []) {
    try { const r = await fetch(url); addBank(await r.json(), url); } catch (e) { $('setupErr').textContent = `No se pudo cargar ${url}.`; }
  }
  const valid = state.settings.temas.filter((id) => state.banks.some((b) => b.tema.id === id));
  state.settings.temas = valid.length ? valid : state.banks.map((b) => b.tema.id);
}

/* ---------- setup view ---------- */
function renderSetup() {
  const s = state.settings;
  $('title').textContent = 'Prepara tu examen';
  $('kicker').textContent = state.banks.length ? state.banks[0].subject + (state.banks.length > 1 ? ` · ${state.banks.length} temas` : '') : 'tema2exam';
  $('subtitle').textContent = 'Elige temas, estilo, dificultad y número de opciones.';
  $('hdr').innerHTML = '';
  $('temas').innerHTML = state.banks.length ? state.banks.map((b) => `
    <label class="tema"><input type="checkbox" value="${esc(b.tema.id)}" ${s.temas.includes(b.tema.id) ? 'checked' : ''}>
      <span><span class="tn">${b.tema.number != null ? `Tema ${esc(b.tema.number)} · ` : ''}${esc(b.tema.title)}</span><br><span class="tm">${esc(b.subject)}${(b.cases || []).length ? ` · ${b.cases.length} casos` : ''}</span></span>
      <span class="tc mono">${b.questions.length} preg.${(b.cards || []).length ? ` · ${b.cards.length} tarj.` : ''}</span></label>`).join('')
    : '<p class="meta">Aún no hay bancos. Añade un archivo .json generado con tema2exam.</p>';
  for (const [id, key] of [['style', 'style'], ['mode', 'mode'], ['difficulty', 'difficulty'], ['options', 'options']]) {
    $(id).querySelectorAll('button').forEach((b) => b.setAttribute('aria-pressed', String(String(s[key]) === b.dataset.v)));
  }
  $('styleNote').textContent = STYLE_NOTE[s.style];
  $('diffNote').textContent = DIFF_NOTE[s.difficulty];
  const flash = s.mode === 'flash';
  $('f-options').classList.toggle('hide', flash);
  $('f-count').classList.toggle('hide', flash);
  $('f-cards').classList.toggle('hide', !flash);
  $('includeCards').checked = !!s.includeCards;
  $('special').checked = !!s.special;
  const total = pool(state.banks, s.temas, { special: s.special }).length;
  const exact = available(state.banks, s.temas, s.difficulty, { special: s.special });
  const max = Math.max(1, total);
  const c = $('count');
  c.max = max;
  s.count = Math.max(1, Math.min(s.count || 20, max));
  c.value = s.count;
  $('countOut').textContent = s.count;
  $('availNote').textContent = s.difficulty === 'mixed' || exact >= s.count
    ? `${total} preguntas disponibles en los temas elegidos. Los casos clínicos cuentan todas sus preguntas.`
    : `Solo hay ${exact} de dificultad ${DIFF_LABEL[s.difficulty].toLowerCase()}; se completará con el nivel más cercano.`;
  $('seed').value = s.seed || '';
  const deckN = flash ? buildDeck(state.banks, s.temas, { includeCards: s.includeCards, difficulty: s.difficulty, special: s.special }).length : 0;
  const temaTxt = s.temas.length === state.banks.length && state.banks.length > 1 ? 'Todos' : s.temas.map((id) => { const b = state.banks.find((x) => x.tema.id === id); return b?.tema.number != null ? `T${b.tema.number}` : b?.tema.title; }).join(', ') || '—';
  const lab = s.style === 'exam' ? 'abcde' : 'ABCDE';
  $('summary').innerHTML = flash
    ? `<dt>Modo</dt><dd>Flashcards</dd><dt>Temas</dt><dd>${esc(temaTxt)}</dd><dt>Dificultad</dt><dd>${DIFF_LABEL[s.difficulty]}</dd><dt>Tarjetas</dt><dd class="mono">${deckN}</dd>`
    : `<dt>Estilo</dt><dd>${s.style === 'exam' ? 'Examen' : 'Estudio'}</dd><dt>Temas</dt><dd>${esc(temaTxt)}</dd><dt>Dificultad</dt><dd>${DIFF_LABEL[s.difficulty]}</dd><dt>Opciones</dt><dd class="mono">${s.options} (${lab[0]}–${lab[s.options - 1]})</dd><dt>Preguntas</dt><dd class="mono">${s.count}</dd>`;
  $('start').disabled = !s.temas.length || (flash ? !deckN : !total);
}

function bindSetup() {
  $('temas').addEventListener('change', (e) => {
    if (e.target.type !== 'checkbox') return;
    const id = e.target.value, s = state.settings;
    s.temas = e.target.checked ? [...new Set([...s.temas, id])] : s.temas.filter((x) => x !== id);
    save(); renderSetup();
  });
  $('style').addEventListener('click', (e) => {
    const b = e.target.closest('button'); if (!b) return;
    state.settings.style = b.dataset.v;
    state.settings.options = STYLE_PRESETS[b.dataset.v].options; // the student can still change it afterwards
    if (b.dataset.v === 'exam') state.settings.special = true;
    save(); renderSetup();
  });
  for (const [id, key, num] of [['mode', 'mode'], ['difficulty', 'difficulty'], ['options', 'options', true]]) {
    $(id).addEventListener('click', (e) => { const b = e.target.closest('button'); if (!b) return; state.settings[key] = num ? +b.dataset.v : b.dataset.v; save(); renderSetup(); });
  }
  $('count').addEventListener('input', (e) => { state.settings.count = +e.target.value; $('countOut').textContent = e.target.value; save(); renderSetup(); });
  $('includeCards').addEventListener('change', (e) => { state.settings.includeCards = e.target.checked; save(); renderSetup(); });
  $('special').addEventListener('change', (e) => { state.settings.special = e.target.checked; save(); renderSetup(); });
  $('seed').addEventListener('change', (e) => { state.settings.seed = e.target.value.replace(/\D/g, ''); save(); });
  $('bankFile').addEventListener('change', async (e) => {
    $('setupErr').textContent = '';
    for (const f of e.target.files) {
      try { const b = JSON.parse(await f.text()); addBank(b, f.name); if (!state.settings.temas.includes(b.tema.id)) state.settings.temas.push(b.tema.id); }
      catch (err) { $('setupErr').textContent = err.message || `${f.name} no es un banco válido.`; }
    }
    e.target.value = '';
    save(); renderSetup();
  });
  $('start').addEventListener('click', start);
}

function start() {
  const s = state.settings;
  state.i = 0; state.flip = false;
  if (s.mode === 'flash') {
    state.deck = buildDeck(state.banks, s.temas, { includeCards: s.includeCards, difficulty: s.difficulty, special: s.special });
    if (!state.deck.length) { $('setupErr').textContent = 'No hay tarjetas con estos ajustes.'; return; }
  } else {
    state.exam = buildExam(state.banks, { ...s, seed: s.seed ? +s.seed : undefined });
    state.answers = Array(state.exam.questions.length).fill(null);
    state.drafts = state.exam.questions.map((q) => (q.type === 'match' ? { sel: q.left.map(() => -1) } : q.type === 'order' ? { seq: q.items.slice() } : q.type === 'open' ? { text: '', shown: false } : null));
  }
  show('run');
}

/* ---------- views ---------- */
function show(v) {
  state.view = v;
  for (const x of ['setup', 'run', 'results']) $('v-' + x).classList.toggle('hide', x !== v);
  if (v === 'setup') renderSetup();
  if (v === 'run') renderRun();
  if (v === 'results') renderResults();
  window.scrollTo({ top: 0 });
}

function header(kicker) {
  const s = state.settings;
  $('kicker').textContent = kicker;
  $('hdr').innerHTML = `<button class="btn" id="toSetup">← Ajustes</button>`;
  $('toSetup').onclick = () => show('setup');
  if (s.mode === 'flash') {
    $('title').textContent = 'Flashcards';
    $('subtitle').textContent = `${state.deck.length} tarjetas · ${DIFF_LABEL[s.difficulty].toLowerCase()}`;
  } else {
    const e = state.exam, sc = score(e, state.answers);
    $('title').textContent = e.settings.style === 'exam' ? 'Examen' : 'Repaso';
    $('subtitle').innerHTML = `${e.questions.length} preguntas · ${DIFF_LABEL[e.settings.difficulty].toLowerCase()} · ${e.settings.options} opciones · <span class="mono">${fmt(sc.ok)} / ${sc.answered} puntos</span> · semilla <span class="mono">${e.seed}</span>`;
  }
}
const fmt = (x) => (Math.round(x * 10) / 10).toLocaleString('es-ES');
const temaKicker = (q) => `${q.temaNumber != null ? `Tema ${q.temaNumber} · ` : ''}${q.temaTitle}`;

function caseBox(c) {
  if (!c) return '';
  return `<div class="case"><div class="case-h">${esc(c.title)} · pregunta ${c.step} de ${c.of}</div><p>${esc(c.vignette)}</p>
    ${c.labs.length ? `<div class="labs">${c.labs.map((l) => `<div class="${String(l.value).length > 22 ? 'wide' : ''}"><span>${esc(l.label)}</span><span>${esc(l.value)}</span></div>`).join('')}</div>` : ''}</div>`;
}
function imageBox(img) {
  const src = img && safeSrc(img.src);
  return src ? `<figure class="qimg"><img src="${esc(src)}" alt="${esc(img.alt || '')}">${img.caption ? `<figcaption>${esc(img.caption)}</figcaption>` : ''}</figure>` : '';
}

function renderRun() {
  if (state.settings.mode === 'flash') return renderFlash();
  try { const c = window.TEMA2EXAM || {}; if (typeof c.onProgress === 'function') c.onProgress({ exam: state.exam, answers: state.answers, drafts: state.drafts, i: state.i }); } catch (err) { console.error(err); } // [simulario]
  const e = state.exam, q = e.questions[state.i], lab = e.settings.labels;
  header(temaKicker(q));
  const ans = state.answers[state.i], done = ans != null, last = state.i === e.questions.length - 1;
  const allDone = state.answers.every((a) => a != null);
  let body = '', after = '';
  if (q.type === 'mcq') {
    body = `<div class="opts">${q.options.map((o, k) => {
      let cls = '', tag = '';
      if (done) { if (k === q.correct) { cls = 'ok'; tag = 'correcta'; } else if (k === ans) { cls = 'bad'; tag = 'tu respuesta'; } }
      return `<button class="opt ${cls}" data-k="${k}" ${done ? 'disabled' : ''}><span class="l">${label(k, lab)}${lab === 'lower' ? ')' : ''}</span>${esc(o.text)}${tag ? `<span class="tag">· ${tag}</span>` : ''}${done ? `<span class="why">${k === q.correct ? '✅' : '❌'} ${esc(o.why)}</span>` : ''}</button>`;
    }).join('')}</div>`;
    after = done ? verdict(points(q, ans)) : hint(q);
  } else if (q.type === 'match') {
    const d = state.drafts[state.i];
    body = q.left.map((l, i) => {
      const v = done ? ans.sel[i] : d.sel[i], ok = done && v === q.solution[i];
      return `<div class="mrow ${done ? (ok ? 'ok' : 'bad') : ''}"><span>${esc(l)}</span>
        <select data-m="${i}" ${done ? 'disabled' : ''} aria-label="Pareja de ${esc(l)}"><option value="-1">Elige…</option>${q.right.map((r, k) => `<option value="${k}" ${v === k ? 'selected' : ''}>${esc(r)}</option>`).join('')}</select>
        ${done && !ok ? `<span class="fix">Correcta: ${esc(q.right[q.solution[i]])}</span>` : ''}</div>`;
    }).join('');
    after = done ? verdict(points(q, ans)) + `<div class="why-box">${esc(q.why)}</div>` : `<div class="actions"><button class="btn pri" id="check">Comprobar</button></div>${hint(q)}`;
  } else if (q.type === 'order') {
    const seq = done ? ans.seq : state.drafts[state.i].seq;
    body = `<ol class="olist">${seq.map((x, i) => {
      const ok = done && x === q.solution[i];
      return `<li class="${done ? (ok ? 'ok' : 'bad') : ''}"><span class="n">${i + 1}</span><span class="tx">${esc(x)}${done && !ok ? `<br><span class="fix">Aquí va: ${esc(q.solution[i])}</span>` : ''}</span>
        ${done ? '' : `<span class="mv"><button data-up="${i}" ${i ? '' : 'disabled'} aria-label="Subir">↑</button><button data-down="${i}" ${i < seq.length - 1 ? '' : 'disabled'} aria-label="Bajar">↓</button></span>`}</li>`;
    }).join('')}</ol>`;
    after = done ? verdict(points(q, ans)) + `<div class="why-box">${esc(q.why)}</div>` : `<div class="actions"><button class="btn pri" id="check">Comprobar</button></div>${hint(q)}`;
  } else if (q.type === 'open') {
    const d = state.drafts[state.i];
    body = `<div class="open"><textarea id="openText" placeholder="Escribe tu respuesta…" aria-label="Tu respuesta">${esc(d.text)}</textarea></div>`;
    after = d.shown
      ? `<div class="model"><h3>Respuesta modelo</h3><p>${esc(q.modelAnswer)}</p><ul>${q.keyPoints.map((k) => `<li>${esc(k)}</li>`).join('')}</ul></div>
         <div class="grade"><span class="meta">¿Cómo te ha ido?</span>${[['ok', 'La sabía'], ['half', 'A medias'], ['no', 'No la sabía']].map(([g, t]) => `<button class="btn" data-grade="${g}" aria-pressed="${ans?.grade === g}">${t}</button>`).join('')}
         ${tutor ? '<button class="btn" id="tutorGrade">Corregir con Claude</button>' : ''}</div>`
      : `<div class="actions"><button class="btn pri" id="showModel">Ver respuesta modelo</button></div>${hint(q)}`;
  }
  $('card').innerHTML = `<div class="bar"><i style="width:${((state.i + 1) / e.questions.length) * 100}%"></i></div>
  <div class="qn"><span class="pill">${TYPE_LABEL[q.type]}</span><span class="mono">${state.i + 1} / ${e.questions.length}</span><span class="tagd">${LEVEL_LABEL[q.difficulty]}</span><span>${esc(q.topic)}</span></div>
  ${caseBox(q.case)}${imageBox(q.image)}
  <p class="prompt">${esc(q.stem)}</p>${body}${after}
  <div class="nav"><button class="btn" id="prev" ${state.i ? '' : 'disabled'}>← Anterior</button>
  ${allDone || last ? `<button class="btn" id="finish">Ver resultados</button>` : ''}
  <button class="btn pri" id="next" ${last ? 'disabled' : ''}>Siguiente →</button></div>`;
  $('ctx').textContent = `Contexto: pregunta ${state.i + 1}${done ? ' (respondida)' : ' (sin responder)'}`;
  setChips(done ? ['¿Por qué es esa la correcta?', '¿Por qué fallé?', 'Explícalo más simple', 'Dame un truco para recordarlo'] : ['Dame otra pista sin la respuesta', 'Explícame el concepto de fondo']);
}
const hint = (q) => `<details class="hint"><summary>Pista</summary>${esc(q.hint)}</details>`;
function verdict(p) {
  const full = p === 1, zero = p === 0;
  const txt = full ? 'Correcto.' : zero ? 'No es esa. Mira la justificación.' : `Parcialmente correcto: ${fmt(p * 100)}%.`;
  return `<p class="verdict" style="color:var(--${full ? 'okt' : 'bad'})">${txt}</p>`;
}

function renderFlash() {
  const c = state.deck[state.i], flip = state.flip;
  const b = state.banks.find((x) => x.tema.id === c.tema);
  header(b ? `${b.tema.number != null ? `Tema ${b.tema.number} · ` : ''}${b.tema.title}` : '');
  const kind = { question: 'Pregunta', basic: 'Tarjeta', cloze: 'Completa' }[c.kind];
  const img = c.image && safeSrc(c.image.src) ? `<img src="${esc(safeSrc(c.image.src))}" alt="${esc(c.image.alt || '')}">` : '';
  $('card').innerHTML = `<div class="bar"><i style="width:${((state.i + 1) / state.deck.length) * 100}%"></i></div>
  <div class="qn"><span class="pill">${kind}</span><span class="mono">${state.i + 1} / ${state.deck.length}</span><span>${esc(c.topic)}</span></div>
  <button class="flash ${flip ? 'back' : ''}" id="flip" aria-pressed="${flip}" aria-label="${flip ? 'Ver el anverso' : 'Ver la respuesta'}">
    <span class="side">${flip ? 'Respuesta' : kind}</span>${flip ? '' : img}
    <p class="fq">${esc(c.kind === 'cloze' && flip ? c.back : c.front)}</p>
    ${flip ? `${c.kind === 'cloze' ? '' : `<p class="fa">${esc(c.back)}</p>`}${c.extra ? `<p class="fw">${esc(c.extra)}</p>` : ''}<p class="ft">Toca para volver</p>` : '<p class="ft">Toca o pulsa espacio para ver la respuesta</p>'}
  </button>
  ${!flip && c.hint ? `<details class="hint"><summary>Pista</summary>${esc(c.hint)}</details>` : ''}
  <div class="nav"><button class="btn" id="prev" ${state.i ? '' : 'disabled'}>← Anterior</button>
  <button class="btn" id="flipb">${flip ? 'Ocultar respuesta' : 'Ver respuesta'}</button>
  <button class="btn pri" id="next" ${state.i < state.deck.length - 1 ? '' : 'disabled'}>Siguiente →</button></div>`;
  $('ctx').textContent = `Contexto: tarjeta ${state.i + 1}${flip ? ' (respuesta vista)' : ' (sin girar)'}`;
  setChips(flip ? ['Explícalo más simple', 'Dame un truco para recordarlo', 'Hazme una pregunta parecida'] : ['Dame otra pista sin la respuesta', 'Explícame el concepto de fondo']);
}

function renderResults() {
  const e = state.exam, sc = score(e, state.answers);
  try { if (!e._reported && typeof (window.TEMA2EXAM || {}).onResult === 'function') { e._reported = true; window.TEMA2EXAM.onResult({ exam: e, answers: state.answers, score: sc, points: e.questions.map((q, i) => points(q, state.answers[i])) }); } } catch (err) { console.error(err); } // [simulario]
  const pct = sc.total ? Math.round((sc.ok / sc.total) * 100) : 0;
  $('kicker').textContent = 'Resultados';
  $('title').textContent = 'Así ha ido';
  $('subtitle').innerHTML = `Semilla <span class="mono">${e.seed}</span> · ${e.settings.style === 'exam' ? 'estilo examen' : 'estilo estudio'} · ${DIFF_LABEL[e.settings.difficulty].toLowerCase()} · ${e.settings.options} opciones`;
  $('hdr').innerHTML = '';
  const row = (lab, m) => `<div class="row"><span>${esc(lab)}</span><span class="meter"><i style="width:${m.n ? (m.ok / m.n) * 100 : 0}%"></i></span><span class="mono">${fmt(m.ok)}/${m.n}</span></div>`;
  const temaRows = Object.entries(sc.byTema).map(([id, m]) => { const b = state.banks.find((x) => x.tema.id === id); return row(b ? `${b.tema.number != null ? `T${b.tema.number} · ` : ''}${b.tema.title}` : id, m); }).join('');
  const diffRows = Object.entries(sc.byDifficulty).sort().map(([d, m]) => row(LEVEL_LABEL[d], m)).join('');
  const typeRows = Object.entries(sc.byType).map(([t, m]) => row(TYPE_ROW[t] || t, m)).join('');
  const missed = e.questions.map((q, i) => ({ q, i })).filter(({ i }) => sc.points[i] !== 1);
  $('v-results').innerHTML = `<div class="setup">
    <div class="panel pad">
      <span class="flabel">Puntuación</span>
      <p class="big mono">${fmt(sc.ok)}<span style="font-size:.45em;color:var(--mute)"> / ${sc.total}</span></p>
      <p class="meta">${pct}% · ${sc.total - sc.answered ? `${sc.total - sc.answered} sin responder · ` : ''}relacionar y ordenar puntúan por aciertos parciales</p>
      <h2 style="margin-top:20px">Por tema</h2><div class="rows">${temaRows}</div>
      <h2>Por tipo de pregunta</h2><div class="rows">${typeRows}</div>
      <h2>Por dificultad</h2><div class="rows">${diffRows}</div>
      <div class="actions">
        ${missed.length ? '<button class="btn pri" id="retry">Repetir las falladas</button>' : ''}
        <button class="btn" id="again">Nuevo examen</button>
        <button class="btn" id="export">Exportar a Anki (.txt)</button>
      </div>
      <p class="seg-note" id="exportNote"></p>
    </div>
    <div class="panel pad">
      <h2>${missed.length ? 'Para repasar' : 'Sin fallos'}</h2>
      ${missed.length ? `<ul class="miss">${missed.map(({ q, i }) => `<li><button data-i="${i}"><span class="mono">${i + 1}.</span> ${q.case ? `<span class="meta">${esc(q.case.title)} ·</span> ` : ''}${esc(q.stem)}</button></li>`).join('')}</ul>` : '<p class="meta">Has acertado todas. Prueba a subir la dificultad o el estilo examen.</p>'}
    </div></div>`;
  $('again').onclick = () => { state.settings.seed = ''; save(); show('setup'); };
  if ($('retry')) $('retry').onclick = () => {
    // keep whole cases together when repeating
    const keep = new Set(missed.map(({ q }) => q.case?.id || q.id));
    const qs = e.questions.filter((q) => keep.has(q.case?.id || q.id));
    state.exam = { ...e, questions: qs };
    state.answers = Array(qs.length).fill(null);
    state.drafts = qs.map((q) => (q.type === 'match' ? { sel: q.left.map(() => -1) } : q.type === 'order' ? { seq: q.items.slice() } : q.type === 'open' ? { text: '', shown: false } : null));
    state.i = 0; show('run');
  };
  $('export').onclick = () => exportAnki();
  $('v-results').querySelectorAll('.miss button').forEach((b) => (b.onclick = () => { state.i = +b.dataset.i; show('run'); }));
}

async function exportAnki() {
  const deck = buildDeck(state.banks, state.settings.temas, { includeCards: true });
  const tsv = toAnkiTSV(deck, (state.banks[0]?.subject || 'tema2exam').normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/\W+/g, '_'));
  const note = `${deck.length} tarjetas. En Anki: Archivo → Importar.`;
  try {
    const dl = window.claude && window.claude.use ? await window.claude.use('downloads') : null;
    if (dl) { await dl.save({ filename: 'tema2exam-anki.txt', data: tsv }); $('exportNote').textContent = note; return; }
  } catch (err) { if (err && err.code && err.code !== 'not_granted') { $('exportNote').textContent = 'No se pudo guardar el archivo.'; return; } }
  try {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([tsv], { type: 'text/plain;charset=utf-8' }));
    a.download = 'tema2exam-anki.txt';
    document.body.appendChild(a); a.click(); a.remove();
    $('exportNote').textContent = note;
  } catch (err) {
    navigator.clipboard?.writeText(tsv).then(() => ($('exportNote').textContent = 'Copiado al portapapeles: pégalo en un .txt e impórtalo en Anki.'));
  }
}

function bindRun() {
  $('card').addEventListener('click', (e) => {
    const flash = state.settings.mode === 'flash';
    if (flash) {
      if (e.target.closest('#flip') || e.target.id === 'flipb') { state.flip = !state.flip; renderRun(); return; }
    } else {
      const q = state.exam.questions[state.i], d = state.drafts[state.i];
      const o = e.target.closest('.opt');
      if (o && !o.disabled) { state.answers[state.i] = +o.dataset.k; renderRun(); return; }
      const up = e.target.closest('[data-up]'), down = e.target.closest('[data-down]');
      if (up || down) {
        const i = +(up ? up.dataset.up : down.dataset.down), j = up ? i - 1 : i + 1;
        [d.seq[i], d.seq[j]] = [d.seq[j], d.seq[i]];
        renderRun();
        const again = $('card').querySelector(`[data-${up ? 'up' : 'down'}="${j}"]`) || $('card').querySelector(`[data-${up ? 'down' : 'up'}="${j}"]`);
        again && again.focus();
        return;
      }
      if (e.target.id === 'check') {
        if (q.type === 'match') {
          if (d.sel.some((v) => v < 0)) { flashMsg('Relaciona todos los elementos antes de comprobar.'); return; }
          state.answers[state.i] = { sel: d.sel.slice(), checked: true };
        } else state.answers[state.i] = { seq: d.seq.slice(), checked: true };
        renderRun(); return;
      }
      if (e.target.id === 'showModel') { d.text = $('openText').value; d.shown = true; renderRun(); return; }
      const g = e.target.closest('[data-grade]');
      if (g) { d.text = $('openText').value; state.answers[state.i] = { text: d.text, grade: g.dataset.grade }; renderRun(); return; }
      if (e.target.id === 'tutorGrade') {
        d.text = $('openText').value;
        ask(d.text.trim() ? `Corrige mi respuesta comparándola con los puntos clave. Di qué tengo bien, qué me falta y qué nota me pondrías (la sé / a medias / no la sé). Mi respuesta: «${d.text.trim()}»` : 'No he escrito respuesta. Explícame los puntos clave que debería haber incluido.');
        return;
      }
    }
    if (e.target.id === 'prev') { state.i--; state.flip = false; renderRun(); }
    if (e.target.id === 'next') { state.i++; state.flip = false; renderRun(); }
    if (e.target.id === 'finish') show('results');
  });
  $('card').addEventListener('change', (e) => {
    const s = e.target.closest('select[data-m]');
    if (s) state.drafts[state.i].sel[+s.dataset.m] = +s.value;
  });
  $('card').addEventListener('input', (e) => { if (e.target.id === 'openText') state.drafts[state.i].text = e.target.value; });
  document.addEventListener('keydown', (e) => {
    if (state.view !== 'run' || ['TEXTAREA', 'INPUT', 'SELECT'].includes(e.target.tagName)) return;
    const flash = state.settings.mode === 'flash';
    const n = flash ? state.deck.length : state.exam.questions.length;
    if (e.key === 'ArrowRight' && state.i < n - 1) { state.i++; state.flip = false; renderRun(); return; }
    if (e.key === 'ArrowLeft' && state.i > 0) { state.i--; state.flip = false; renderRun(); return; }
    if (flash) {
      if ((e.key === ' ' || e.key === 'Enter') && !['BUTTON', 'SUMMARY', 'A'].includes(e.target.tagName)) { e.preventDefault(); state.flip = !state.flip; renderRun(); }
      return;
    }
    const q = state.exam.questions[state.i];
    if (q.type !== 'mcq') return;
    const k = 'abcde'.indexOf(e.key.toLowerCase()), d = '12345'.indexOf(e.key);
    const idx = k >= 0 ? k : d;
    if (idx >= 0 && idx < q.options.length && state.answers[state.i] == null) { state.answers[state.i] = idx; renderRun(); }
  });
}
function flashMsg(t) {
  let m = $('card').querySelector('.verdict.tmp');
  if (!m) { m = document.createElement('p'); m.className = 'verdict tmp'; m.style.color = 'var(--bad)'; $('card').querySelector('.actions')?.after(m); }
  m.textContent = t;
}

/* ---------- tutor chat ---------- */
let tutor = null, busy = false;
const hist = [];
function setChips(list) { $('chips').innerHTML = tutor ? list.map((c) => `<button class="chip">${esc(c)}</button>`).join('') : ''; }
function add(role, text) { const d = document.createElement('div'); d.className = 'm ' + role; d.textContent = text; $('log').appendChild(d); $('log').scrollTop = $('log').scrollHeight; return d; }
function context() {
  if (state.settings.mode === 'flash') {
    const c = state.deck[state.i];
    return `TARJETA ACTUAL (${state.i + 1}/${state.deck.length}): ${c.front}\nRespuesta: ${c.back}${c.extra ? `\nExplicación: ${c.extra}` : ''}\n${state.flip ? 'El alumno ya ha visto la respuesta.' : 'El alumno AÚN NO ha girado la tarjeta: no reveles la respuesta salvo que la pida explícitamente.'}`;
  }
  const q = state.exam.questions[state.i], a = state.answers[state.i], lab = state.exam.settings.labels;
  const head = `PREGUNTA ACTUAL (${state.i + 1}/${state.exam.questions.length}, tipo ${TYPE_LABEL[q.type]}):${q.case ? `\n${q.case.title}: ${q.case.vignette}\nAnalítica: ${q.case.labs.map((l) => `${l.label} ${l.value}`).join(', ')}` : ''}${q.image ? `\nImagen: ${q.image.alt}` : ''}\n${q.stem}`;
  const hide = 'El alumno AÚN NO ha respondido: no reveles la respuesta correcta salvo que la pida explícitamente.';
  if (q.type === 'mcq') return `${head}\n${q.options.map((o, k) => `${label(k, lab)}) ${o.text} — justificación: ${o.why}`).join('\n')}\nCorrecta: ${label(q.correct, lab)}. ${a == null ? hide : `El alumno respondió ${label(a, lab)} (${a === q.correct ? 'acierto' : 'fallo'}).`}`;
  if (q.type === 'match') return `${head}\nParejas correctas: ${q.left.map((l, i) => `${l} → ${q.right[q.solution[i]]}`).join('; ')}\nExplicación: ${q.why}\n${a == null ? hide : `El alumno relacionó: ${q.left.map((l, i) => `${l} → ${q.right[a.sel[i]]}`).join('; ')}.`}`;
  if (q.type === 'order') return `${head}\nOrden correcto: ${q.solution.join(' → ')}\nExplicación: ${q.why}\n${a == null ? hide : `El alumno ordenó: ${a.seq.join(' → ')}.`}`;
  const d = state.drafts[state.i];
  return `${head}\nRespuesta modelo: ${q.modelAnswer}\nPuntos clave: ${q.keyPoints.join(' | ')}\n${d.shown ? 'El alumno ya ha visto la respuesta modelo.' : 'El alumno AÚN NO ha visto la respuesta modelo: no la reveles salvo que la pida.'}${d.text ? `\nRespuesta escrita por el alumno: «${d.text}»` : ''}`;
}
function currentBank() {
  const id = state.settings.mode === 'flash' ? state.deck[state.i]?.tema : state.exam?.questions[state.i]?.tema;
  return state.banks.find((b) => b.tema.id === id);
}
async function ask(text) {
  if (busy || !text.trim() || !tutor) return;
  busy = true; $('send').disabled = true;
  add('u', text);
  const b = currentBank();
  const system = `Eres un tutor de ${b?.subject || 'Medicina'} para un estudiante de Medicina que repasa con un examen. Habla como un compañero de clase que explica bien: tuteo, frases cortas, claro y directo, sin exclamaciones. Responde en el idioma del alumno. Sé breve (máx. ~150 palabras salvo que pida más), texto plano sin markdown ni tablas. Basa tus respuestas en el contenido del tema; si algo va más allá, dilo.\n\nCONTENIDO DEL TEMA (${b?.tema.title || ''}): ${b?.notes || ''}\n\n${context()}`;
  const msgs = [...hist.slice(-8), { role: 'user', content: text }];
  const bubble = add('a', '…');
  try {
    const r = await tutor(msgs, system, (t) => { bubble.textContent = t; $('log').scrollTop = $('log').scrollHeight; });
    bubble.textContent = r;
    hist.push({ role: 'user', content: text }, { role: 'assistant', content: r });
  } catch (err) {
    bubble.remove();
    add('sys', err && err.code === 'not_granted' ? 'Sin permiso para preguntar a Claude.' : err && err.code === 'rate_limited' ? 'Demasiadas preguntas seguidas; espera un momento.' : 'No se pudo obtener respuesta. Inténtalo de nuevo.');
  }
  busy = false; $('send').disabled = false;
}
function bindChat() {
  $('f').addEventListener('submit', (e) => { e.preventDefault(); const t = $('t').value; $('t').value = ''; ask(t); });
  $('t').addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); $('f').requestSubmit(); } });
  $('chips').addEventListener('click', (e) => { const c = e.target.closest('.chip'); if (c) ask(c.textContent); });
}

/* ---------- theme ---------- */
function bindTheme() {
  const tb = document.querySelectorAll('.theme button');
  const set = (t) => {
    if (t) document.documentElement.dataset.theme = t; else delete document.documentElement.dataset.theme;
    tb.forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.t === t)));
    try { localStorage.setItem('simTheme', t); } catch (e) {}
  };
  tb.forEach((b) => b.addEventListener('click', () => set(b.dataset.t)));
  let t0 = ''; try { t0 = localStorage.getItem('simTheme') || ''; } catch (e) {}
  set(t0);
}

/* ---------- init ---------- */
async function init() {
  const cfg = window.TEMA2EXAM || {};
  load();
  if (cfg.defaults) Object.assign(state.settings, cfg.defaults); // a build's preset settings win over the last session
  bindTheme(); bindSetup(); bindRun(); bindChat();
  await loadBanks();
  const n = normalizeSettings(state.settings, state.banks);
  state.settings = { ...state.settings, temas: n.temas, style: n.style, difficulty: n.difficulty, options: n.options, count: n.count, special: n.special };
  const r = cfg.resume; // [simulario] reopen an exam in progress
  if (r && r.exam && Array.isArray(r.answers)) { state.exam = r.exam; state.answers = r.answers; state.drafts = r.drafts || []; state.i = Math.min(r.i || 0, r.exam.questions.length - 1); state.settings.mode = 'test'; show('run'); }
  else show('setup');
  tutor = await getTutor();
  if (!tutor) { $('f').classList.add('hide'); add('sys', 'El chat se activa dentro de Claude o en la plataforma Simulario.'); }
  if (state.view === 'run') renderRun();
}

window.__t2e = { state, buildExam, buildDeck, show };
init();
