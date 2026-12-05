import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { parse, evaluate, compile, variables } from '../src/lib/expr.js';
import { validateSim, run, sweep, defaults } from '../src/lib/sim.js';
import { validateWeb, offlineWeb } from '../src/lib/web.js';
import { cleanPages, guessFromFilename, sections, keywords, tfidf, jaccard, isHeading } from '../src/lib/text.js';
import { newCard, review, isDue, mastery } from '../src/lib/srs.js';
import { extractJSON } from '../src/ai.js';
import { SIMULATORS } from '../src/lib/catalog.js';

const json = (p) => JSON.parse(fs.readFileSync(new URL(p, import.meta.url)));

test('expr: arithmetic, precedence, functions, ternary', () => {
  assert.equal(compile('2*na + glu/18 + urea/6')({ na: 140, glu: 90, urea: 30 }), 290);
  assert.equal(compile('2^3^2')({}), 512);
  assert.equal(compile('-2^2')({}), -4);
  assert.equal(compile('x > 5 ? 1 : 0')({ x: 6 }), 1);
  assert.equal(compile('a < 1 && b > 2 || !c')({ a: 0, b: 3, c: 1 }), 1);
  assert.equal(compile('clamp(x, 0, 10)')({ x: 42 }), 10);
  assert.equal(compile('round(pi, 2)')({}), 3.14);
  assert.deepEqual([...variables(parse('max(a, b) + c*2'))].sort(), ['a', 'b', 'c']);
});

test('expr: rejects anything that is not arithmetic', () => {
  for (const bad of ['alert(1)', 'x.constructor', 'a[0]', '"s"', 'a = 1', 'this', '1 +', '() => 1']) assert.throws(() => evaluate(parse(bad), { x: 1, a: 1 }), bad);
  assert.throws(() => compile('y + 1')({}), /desconocida/);
});

test('sim: demo spec validates and every preset gives finite outputs', () => {
  const s = json('../data/demo/t10.sim.json');
  assert.deepEqual(validateSim(s), []);
  const base = run(s, defaults(s));
  assert.equal(Math.round(base.out.posm), 291);
  assert.ok(base.fired.some((r) => r.tone === 'ok'));
  const siadh = run(s, { ...defaults(s), ...s.presets.find((p) => p.key === 'siadh').values });
  assert.ok(siadh.fired.some((r) => /SIADH/.test(r.text)));
  const sw = sweep(s, defaults(s));
  assert.equal(sw.x.length, 60);
  assert.ok(sw.series[0].y.every(Number.isFinite));
});

test('sim: validation catches unknown variables, bad ranges and bad presets', () => {
  const s = { schema: 'simulario/sim@1', title: 't', inputs: [{ key: 'a', min: 0, max: 10, value: 5 }, { key: 'b', min: 0, max: 1, value: 2 }], outputs: [{ key: 'o', expr: 'a + zz' }], presets: [{ key: 'p', values: { q: 1 } }] };
  const e = validateSim(s).join(' | ');
  assert.match(e, /fuera de rango/); assert.match(e, /zz/); assert.match(e, /«q»/);
});

test('web: demo pages validate; validator catches broken tables and blocks', () => {
  assert.deepEqual(validateWeb(json('../data/demo/t10.web.json')), []);
  assert.deepEqual(validateWeb(json('../data/demo/t12.web.json')), []);
  const bad = { schema: 'simulario/web@1', title: 'x', sections: [{ id: 's1', title: 'a', blocks: [{ type: 'table', columns: ['a', 'b'], rows: [['1']] }] }, { id: 's1', title: 'b', blocks: [{ type: 'video' }] }] };
  const e = validateWeb(bad).join(' | ');
  assert.match(e, /2 celdas/); assert.match(e, /repetido/); assert.match(e, /video/);
});

test('web: offline builder keeps the source words and validates', () => {
  const text = 'HIPONATREMIA\nEl sodio bajo es frecuente en hospitalizados. Se define por Na menor de 135.\n• Hipotónica\n• Isotónica\n\nTRATAMIENTO\nSuero salino 3 % si hay clínica grave. No corregir más de 10 en 24 h.';
  const w = offlineWeb({ title: 'Sodio', text });
  assert.deepEqual(validateWeb(w), []);
  assert.equal(w.sections[0].title, 'HIPONATREMIA');
  assert.ok(JSON.stringify(w).includes('Isotónica'));
});

test('text: file names, headings, repeated headers, keywords', () => {
  assert.deepEqual(guessFromFilename('b7e2274a-Tema_10_Alteraciones-hidroelectroliticas.pdf'), { number: 10, title: 'Alteraciones hidroelectroliticas' });
  assert.equal(guessFromFilename('notas.pdf').number, null);
  assert.ok(isHeading('2.1 Hiponatremia'));
  assert.ok(isHeading('SÍNDROME DE FANCONI'));
  assert.ok(!isHeading('El túbulo proximal reabsorbe casi todo.'));
  const pages = ['Apuntes de X\nContenido uno\n1', 'Apuntes de X\nContenido dos\n2', 'Apuntes de X\nContenido tres\n3'];
  assert.deepEqual(cleanPages(pages), ['Contenido uno', 'Contenido dos', 'Contenido tres']);
  assert.ok(keywords('hiponatremia grave hiponatremia grave sodio sodio sodio', 3).includes('sodio'));
  const secs = sections('INTRO\n' + 'texto '.repeat(20) + '\nSEGUNDA PARTE\n' + 'más texto '.repeat(20));
  assert.equal(secs.length, 2);
});

test('text: tf-idf ranks the right document and jaccard spots repeats', () => {
  const idx = tfidf([{ id: 'na', text: 'hiponatremia sodio adh siadh osmolalidad' }, { id: 'k', text: 'potasio hiperpotasemia ecg calcio insulina' }]);
  assert.equal(idx.query('paciente con hiperpotasemia y T picudas en el ECG')[0].id, 'k');
  assert.ok(jaccard('¿Cuál es el tratamiento de la hiperpotasemia grave?', '¿Cuál es el tratamiento de una hiperpotasemia grave?') > 0.7);
});

test('catalog: every simulator has a GitHub Pages or simulario.es url and keywords', () => {
  for (const s of SIMULATORS) { assert.match(s.url, /^https:\/\/(ferasmed-dev\.github\.io|simulario\.es\/s)\/[a-z0-9-]+\/$/); assert.ok(s.kw.split(' ').length > 5, s.slug); }
});

test('srs: intervals grow when right, reset when wrong', () => {
  const t0 = Date.UTC(2026, 0, 1);
  let c = newCard({ id: 'x' });
  assert.ok(isDue(c));
  c = review(c, 2, t0); assert.equal(c.interval, 1);
  c = review(c, 2, t0); assert.equal(c.interval, 6);
  c = review(c, 2, t0); assert.equal(c.interval, 15);
  assert.ok(!isDue(c, t0 + 86400000));
  c = review(c, 0, t0); assert.equal(c.interval, 0); assert.equal(c.lapses, 1); assert.ok(c.ease < 2.5);
  assert.equal(mastery([]), 0);
  assert.ok(mastery([{ reps: 3 }, { reps: 0 }]) === 0.5);
});

test('ai: extractJSON tolerates fences, prose and braces inside strings', () => {
  assert.deepEqual(extractJSON('Aquí tienes:\n```json\n{"a": "x } y", "b": [1, {"c": 2}]}\n```'), { a: 'x } y', b: [1, { c: 2 }] });
  assert.throws(() => extractJSON('{"a": 1'), /incompleto/);
  assert.throws(() => extractJSON('nada'), /no contiene JSON/);
});
