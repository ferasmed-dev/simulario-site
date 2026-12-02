// Generic simulation model `simulario/sim@1`: inputs (sliders) → outputs (formulas) → rules (interpretation).
// Claude writes the spec as JSON; this module validates and runs it with the safe evaluator, so no generated code runs.

import { parse, evaluate, variables } from './expr.js';

export function validateSim(s) {
  const e = [];
  if (!s || s.schema !== 'simulario/sim@1') return ['schema debe ser "simulario/sim@1"'];
  if (!s.title) e.push('falta title');
  if (!Array.isArray(s.inputs) || s.inputs.length < 2) e.push('inputs necesita al menos 2 entradas');
  if (!Array.isArray(s.outputs) || !s.outputs.length) e.push('outputs vacío');
  const known = new Set();
  for (const [i, x] of (s.inputs || []).entries()) {
    if (!/^[A-Za-z_]\w*$/.test(x.key || '')) e.push(`inputs[${i}].key no válida`);
    if (!(Number.isFinite(x.min) && Number.isFinite(x.max) && x.max > x.min)) e.push(`inputs[${i}] min/max no válidos`);
    if (!Number.isFinite(x.value) || x.value < x.min || x.value > x.max) e.push(`inputs[${i}].value fuera de rango`);
    known.add(x.key);
  }
  for (const [i, o] of (s.outputs || []).entries()) {
    if (!/^[A-Za-z_]\w*$/.test(o.key || '')) { e.push(`outputs[${i}].key no válida`); continue; }
    try {
      const vs = variables(parse(o.expr));
      for (const v of vs) if (!known.has(v)) e.push(`outputs[${i}] (${o.key}) usa «${v}», que no es una entrada ni una salida anterior`);
    } catch (err) { e.push(`outputs[${i}].expr: ${err.message}`); }
    known.add(o.key);
  }
  for (const [i, r] of (s.rules || []).entries()) {
    try { for (const v of variables(parse(r.when))) if (!known.has(v)) e.push(`rules[${i}] usa «${v}» desconocida`); } catch (err) { e.push(`rules[${i}].when: ${err.message}`); }
    if (!r.text) e.push(`rules[${i}] sin text`);
  }
  const inKeys = new Set((s.inputs || []).map((x) => x.key));
  for (const [i, p] of (s.presets || []).entries()) {
    for (const k of Object.keys(p.values || {})) if (!inKeys.has(k)) e.push(`presets[${i}] fija «${k}», que no es una entrada`);
  }
  if (s.chart) {
    if (!inKeys.has(s.chart.x)) e.push('chart.x debe ser una entrada');
    for (const y of s.chart.y || []) if (!(s.outputs || []).some((o) => o.key === y)) e.push(`chart.y «${y}» no es una salida`);
  }
  if (!e.length) { // smoke-run every preset and the defaults
    for (const p of [{ values: {} }, ...(s.presets || [])]) {
      try { const r = run(s, { ...defaults(s), ...p.values }); for (const [k, v] of Object.entries(r.out)) if (!Number.isFinite(v)) e.push(`la salida ${k} no es un número con ${p.key || 'los valores por defecto'}`); }
      catch (err) { e.push(err.message); }
    }
  }
  return e;
}

export const defaults = (s) => Object.fromEntries(s.inputs.map((x) => [x.key, x.value]));

const cache = new WeakMap();
function compiled(s) {
  if (!cache.has(s)) cache.set(s, { outs: s.outputs.map((o) => ({ ...o, ast: parse(o.expr) })), rules: (s.rules || []).map((r) => ({ ...r, ast: parse(r.when) })) });
  return cache.get(s);
}

/** run(spec, values) → { out: {key: number}, fired: rules[], status: {key: 'low'|'high'|'ok'} } */
export function run(s, values) {
  const c = compiled(s);
  const vars = { ...values };
  const out = {};
  for (const o of c.outs) { const v = evaluate(o.ast, vars); vars[o.key] = v; out[o.key] = v; }
  const fired = c.rules.filter((r) => { try { return !!evaluate(r.ast, vars); } catch (e) { return false; } });
  const status = {};
  for (const x of [...s.inputs, ...s.outputs]) {
    if (!Array.isArray(x.normal)) continue;
    const v = vars[x.key];
    status[x.key] = v < x.normal[0] ? 'low' : v > x.normal[1] ? 'high' : 'ok';
  }
  return { out, fired, status, vars };
}

/** Sweep chart.x across its range, holding the other inputs. */
export function sweep(s, values, n = 60) {
  const ch = s.chart; if (!ch) return null;
  const inp = s.inputs.find((x) => x.key === ch.x);
  const from = ch.from ?? inp.min, to = ch.to ?? inp.max;
  const xs = Array.from({ length: n }, (_, i) => from + (to - from) * i / (n - 1));
  return { x: xs, series: (ch.y || []).map((k) => ({ key: k, y: xs.map((xv) => run(s, { ...values, [ch.x]: xv }).out[k]) })) };
}
