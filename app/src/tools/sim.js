// tema2simulation pane: a parameter model generated for this tema (lib/sim.js, safe evaluator) and the
// Simulario simulators that match the tema, embedded on demand.
import { h, icon, esc, bus, debounce, now } from '../util.js';
import { store } from '../store/index.js';
import * as jobs from '../jobs.js';
import { genScreen, start, regenButton, tutor } from './shared.js';
import { run, sweep, defaults } from '../lib/sim.js';
import { SIMULATORS } from '../lib/catalog.js';
import { tfidf } from '../lib/text.js';

// Inside Claude the page runs in a sandbox that refuses frames of other sites: simulators open in a new tab there.
const CAN_EMBED = typeof window === 'undefined' || !window.claude;

export function matchSimulators(tema, n = 4) {
  const idx = tfidf(SIMULATORS.map((s) => ({ id: s.slug, text: `${s.title} ${s.title} ${s.kw} ${s.kw}` })));
  return idx.query(`${tema.title} ${tema.title} ${(tema.keywords || []).join(' ')} ${(tema.text || '').slice(0, 20000)}`)
    .filter((r) => r.score > 0.05).slice(0, n).map((r) => ({ ...SIMULATORS.find((s) => s.slug === r.id), score: r.score }));
}

export async function mount(body, { tema, subject, actions }) {
  let tab = 'model';
  let offs = [];
  const matches = matchSimulators(tema);

  async function draw() {
    offs.forEach((f) => f()); offs = [];
    body.innerHTML = ''; actions.innerHTML = '';
    const item = await store.get('items', jobs.itemId(tema.id, 'sim'));
    const seg = h('div.seg', { style: { margin: '10px 14px 0' } },
      h('button', { 'aria-pressed': String(tab === 'model'), onclick: () => { tab = 'model'; draw(); } }, 'Modelo del tema'),
      h('button', { 'aria-pressed': String(tab === 'cat'), onclick: () => { tab = 'cat'; draw(); } }, `Simuladores (${matches.length})`));
    body.append(seg);
    if (tab === 'cat') return catalog();
    if (item?.status === 'generating' && jobs.isRunning(tema.id, 'sim')) { const g = genScreen('sim', { tema, subject, state: 'generating' }); body.append(g); offs.push(g._off); return; }
    if (!item?.data) {
      body.append(genScreen('sim', { tema, subject, state: item?.status === 'error' ? 'error' : 'empty', error: item?.error, onStart: () => start('sim', tema, subject),
        extra: matches.length ? h('button.btn.sm.ghost', { onclick: () => { tab = 'cat'; draw(); } }, `Ver ${matches.length} simuladores relacionados`) : null }));
      return;
    }
    const rb = regenButton('sim', tema, subject); if (rb) actions.append(rb);
    await model(item.data);
  }

  function catalog(open) {
    const wrap = h('div.cat');
    if (!matches.length) wrap.append(h('p.muted', 'Ningún simulador publicado encaja con este tema todavía.'));
    for (const s of matches) {
      wrap.append(h('div.card.cat-item',
        h('span', { html: icon('sim', 22), style: { color: 'var(--indigo)' } }),
        h('div', h('b', s.title), h('div.muted', { style: { fontSize: '13px' } }, s.area)),
        h('div.sp'),
        CAN_EMBED ? h('button.btn.sm', { onclick: () => embed(s) }, 'Abrir aquí') : null,
        h(CAN_EMBED ? 'a.btn.sm.ghost.icon' : 'a.btn.sm', { href: s.url, target: '_blank', rel: 'noopener', 'aria-label': 'Abrir en otra pestaña', html: CAN_EMBED ? icon('ext', 16) : `${icon('ext', 15)}Abrir` })));
    }
    body.append(wrap);
    if (open) embed(open);
  }
  function embed(s) {
    body.innerHTML = '';
    body.append(h('div.row', { style: { padding: '8px 12px', borderBottom: '1px solid var(--line)' } },
      h('button.btn.sm.ghost', { onclick: () => draw(), html: `${icon('back', 15)}Volver` }), h('b', s.title), h('div', { style: { flex: 1 } }),
      h('a.btn.sm.ghost', { href: s.url, target: '_blank', rel: 'noopener', html: `${icon('ext', 15)}Pestaña nueva` })));
    body.append(h('iframe.frame', { src: s.url + '?lang=es', title: s.title, style: { height: 'calc(100% - 50px)' }, allow: 'fullscreen' }));
  }

  async function model(spec) {
    const saved = (await store.temaState(tema.id)).sim;
    const vals = { ...defaults(spec), ...(saved?.spec === spec.title ? saved.vals : {}) };
    let presetLabel = saved?.spec === spec.title ? saved.preset || '' : '';
    const saveSim = debounce(() => {
      const changed = spec.inputs.filter((x) => vals[x.key] !== x.value).slice(0, 2);
      const summary = (changed.length ? changed : spec.inputs.slice(0, 1)).map((x) => `${x.label} ${fmt(vals[x.key], x.step && x.step < 1 ? 1 : 0)}${x.unit ? ' ' + x.unit : ''}`).join(' · ');
      store.patchTemaState(tema.id, { sim: { spec: spec.title, vals: { ...vals }, preset: presetLabel, summary, at: now() } });
    }, 900);
    let userMoved = false;
    const root = h('div.sim');
    const ctl = h('div.ctl');
    const view = h('div.stack');
    root.append(ctl, view);
    body.append(h('div', { style: { padding: '12px 14px 0' } }, h('h3', { style: { fontSize: '18px' } }, spec.title), spec.summary ? h('p.muted', { style: { margin: '4px 0 0', fontSize: '14px' } }, spec.summary) : null), root);

    if (spec.presets?.length) {
      const pre = h('div.stack', { style: { gap: '6px' } }, h('span.lbl', 'Casos'));
      const row = h('div.row', { style: { gap: '6px' } });
      const note = h('p.muted', { style: { fontSize: '13px', margin: 0 } });
      row.append(h('button.btn.sm', { onclick: () => { Object.assign(vals, defaults(spec)); presetLabel = ''; note.textContent = ''; userMoved = true; sync(); } }, 'Normal'));
      for (const p of spec.presets) row.append(h('button.btn.sm', { onclick: () => { Object.assign(vals, defaults(spec), p.values); presetLabel = p.label; note.textContent = p.explain || ''; userMoved = true; sync(); } }, p.label));
      pre.append(row, note); ctl.append(pre);
    }
    const sliders = {};
    for (const x of spec.inputs) {
      const out = h('span.v', '');
      const r = h('input', { type: 'range', min: x.min, max: x.max, step: x.step || (x.max - x.min) / 100, value: x.value, 'aria-label': x.label, oninput: (e) => { vals[x.key] = +e.target.value; presetLabel = ''; userMoved = true; sync(); } });
      sliders[x.key] = { r, out };
      ctl.append(h('label.slider', { title: x.help || '' }, h('div.row', h('span', x.label), out), r,
        Array.isArray(x.normal) ? h('span.muted', { style: { fontSize: '11.5px' } }, `normal ${fmt(x.normal[0])}–${fmt(x.normal[1])} ${x.unit || ''}`) : null));
    }
    const outs = h('div.out-grid');
    const rules = h('div.rules', { 'aria-live': 'polite' });
    const chart = h('div.chart.card.pad');
    view.append(outs, h('div.stack', h('span.lbl', 'Interpretación'), rules), chart);
    if (spec.questions?.length) view.append(h('div.checks', h('span.lbl', '¿Qué pasa si…?'), spec.questions.map((q) => h('details', h('summary', q.q), h('p', q.a), q.preset ? h('button.btn.sm', { onclick: () => { const p = spec.presets.find((x) => x.key === q.preset); if (p) { Object.assign(vals, defaults(spec), p.values); presetLabel = p.label; userMoved = true; sync(); } } }, 'Probarlo') : null))));
    if (spec.notes) view.append(h('p.muted', { style: { fontSize: '12.5px' } }, h('span.chip', 'Modelo'), ' ', spec.notes));
    view.append(h('p.muted', { style: { fontSize: '12px' } }, 'Herramienta docente · no apta para uso clínico.'));

    function sync() {
      for (const x of spec.inputs) { sliders[x.key].r.value = vals[x.key]; sliders[x.key].out.textContent = `${fmt(vals[x.key], x.step && x.step < 1 ? 1 : 0)} ${x.unit || ''}`; }
      let res;
      try { res = run(spec, vals); } catch (e) { rules.textContent = e.message; return; }
      outs.innerHTML = '';
      for (const o of spec.outputs) {
        const st = res.status[o.key];
        outs.append(h(`div.out${st ? '.' + st : ''}`, { title: o.help || '' }, h('div.k', o.label), h('div', h('span.v', fmt(res.out[o.key], o.digits ?? 1)), ' ', h('span.u', o.unit || '')),
          st ? h('div.st', st === 'low' ? 'Bajo' : st === 'high' ? 'Alto' : 'Normal') : null));
      }
      rules.innerHTML = '';
      if (!res.fired.length) rules.append(h('div.rule.ok', 'Sin hallazgos fuera de lo normal con estos valores.'));
      for (const r of res.fired) rules.append(h(`div.rule.${['warn', 'ok', 'info'].includes(r.tone) ? r.tone : 'info'}`, r.text));
      drawChart(chart, spec, vals);
      if (userMoved) saveSim();
    }
    sync();
    const t = tutor(body, { tema, subject, context: () => `El alumno está en la simulación «${spec.title}» con estos valores: ${Object.entries(vals).map(([k, v]) => `${k}=${v}`).join(', ')}.` });
  }

  const offJob = bus.on('job', (e) => { if (e.temaId === tema.id && e.kind === 'sim' && e.state !== 'progress') draw(); });
  await draw();
  return { destroy() { offs.forEach((f) => f()); offJob(); } };
}

const fmt = (v, d = 1) => (Number.isFinite(v) ? v.toLocaleString('es-ES', { maximumFractionDigits: d, minimumFractionDigits: 0 }) : '—');
const SERIES = ['#4B3FE0', '#1B9E77', '#D95F02', '#7570B3'];

function drawChart(el, spec, vals) {
  el.innerHTML = '';
  const sw = sweep(spec, vals);
  if (!sw || !sw.series.length) { el.remove?.(); return; }
  const xIn = spec.inputs.find((x) => x.key === spec.chart.x);
  const W = 560, H = 240, L = 46, R = 14, T = 14, B = 34;
  const all = sw.series.flatMap((s) => s.y).filter(Number.isFinite);
  let lo = Math.min(...all), hi = Math.max(...all); if (hi - lo < 1e-9) { hi += 1; lo -= 1; }
  const pad = (hi - lo) * 0.08; lo -= pad; hi += pad;
  const X = (x) => L + (x - sw.x[0]) / (sw.x[sw.x.length - 1] - sw.x[0]) * (W - L - R);
  const Y = (y) => T + (1 - (y - lo) / (hi - lo)) * (H - T - B);
  const ticks = 4;
  let svg = `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Gráfica de ${esc(sw.series.map((s) => s.key).join(', '))} frente a ${esc(xIn.label)}">`;
  for (let i = 0; i <= ticks; i++) { const v = lo + (hi - lo) * i / ticks; svg += `<line x1="${L}" x2="${W - R}" y1="${Y(v)}" y2="${Y(v)}" stroke="var(--line)" stroke-width="1"/><text x="${L - 6}" y="${Y(v) + 4}" text-anchor="end" font-size="11" fill="var(--muted)" font-family="JetBrains Mono,monospace">${esc(fmt(v, 1))}</text>`; }
  for (let i = 0; i <= 4; i++) { const v = sw.x[0] + (sw.x[sw.x.length - 1] - sw.x[0]) * i / 4; svg += `<text x="${X(v)}" y="${H - 14}" text-anchor="middle" font-size="11" fill="var(--muted)" font-family="JetBrains Mono,monospace">${esc(fmt(v, 1))}</text>`; }
  svg += `<text x="${(L + W - R) / 2}" y="${H - 1}" text-anchor="middle" font-size="11.5" fill="var(--muted)">${esc(xIn.label)}${xIn.unit ? ` (${esc(xIn.unit)})` : ''}</text>`;
  sw.series.forEach((s, k) => {
    const d = s.y.map((y, i) => (Number.isFinite(y) ? `${i && Number.isFinite(s.y[i - 1]) ? 'L' : 'M'}${X(sw.x[i]).toFixed(1)},${Y(y).toFixed(1)}` : '')).join('');
    svg += `<path d="${d}" fill="none" stroke="${SERIES[k % 4]}" stroke-width="2" stroke-linejoin="round"/>`;
  });
  const cx = X(Math.min(Math.max(vals[spec.chart.x], sw.x[0]), sw.x[sw.x.length - 1]));
  svg += `<line x1="${cx}" x2="${cx}" y1="${T}" y2="${H - B}" stroke="var(--ink)" stroke-dasharray="3 3" stroke-width="1"/>`;
  sw.series.forEach((s, k) => { const v = run(spec, vals).out[s.key]; if (Number.isFinite(v)) svg += `<circle cx="${cx}" cy="${Y(v)}" r="4.5" fill="${SERIES[k % 4]}" stroke="var(--card)" stroke-width="2"/>`; });
  svg += '</svg>';
  const label = (k) => spec.outputs.find((o) => o.key === k)?.label || k;
  el.innerHTML = `<div class="row between" style="margin-bottom:6px"><span class="lbl">Cómo cambia al mover «${esc(xIn.label)}»</span><span class="legend">${sw.series.map((s, k) => `<i style="background:${SERIES[k % 4]};height:3px"></i>${esc(label(s.key))}`).join(' ')}</span></div>${svg}`;
  const tbl = h('details', { style: { marginTop: '6px', fontSize: '13px' } }, h('summary', 'Ver como tabla'));
  const rows = sw.x.filter((_, i) => i % 6 === 0);
  tbl.insertAdjacentHTML('beforeend', `<table style="border-collapse:collapse;margin-top:6px"><tr><th style="text-align:left;padding:2px 8px">${esc(xIn.label)}</th>${sw.series.map((s) => `<th style="padding:2px 8px">${esc(label(s.key))}</th>`).join('')}</tr>${rows.map((x, j) => `<tr><td class="mono" style="padding:2px 8px">${esc(fmt(x))}</td>${sw.series.map((s) => `<td class="mono" style="padding:2px 8px">${esc(fmt(s.y[j * 6]))}</td>`).join('')}</tr>`).join('')}</table>`);
  el.append(tbl);
}
