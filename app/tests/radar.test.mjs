import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { splitQuestions, assignTemas, heatmap, repeated, focus, styleMix, detectYear } from '../src/lib/radar.js';

const exams = JSON.parse(fs.readFileSync(new URL('../data/demo/radar-exams.json', import.meta.url)));
const temas = [
  { id: 'na', number: 10, title: 'Alteraciones hidroelectrolíticas', text: 'sodio hiponatremia hipernatremia SIADH ADH osmolalidad potasio hiperpotasemia hipopotasemia gluconato cálcico desmopresina diabetes insípida central suero salino' },
  { id: 'tub', number: 12, title: 'Tubulopatías', text: 'Fanconi cistinuria cistina Bartter Gitelman Liddle acidosis tubular renal ATR glucosuria renal diabetes insípida nefrogénica nefrocalcinosis' },
];

test('years come from the file name or the first lines', () => {
  assert.equal(detectYear('Nefro 2019.pdf'), 2019);
  assert.equal(detectYear('examen.pdf', 'Convocatoria curso 2018-19'), 2019);
  assert.equal(detectYear('examen.pdf', 'sin fecha'), null);
});

test('questions, options and the answer key are split', () => {
  const qs = splitQuestions(exams['Nefrologia-parcial-2023.txt']);
  assert.equal(qs.length, 7);
  assert.ok(qs.every((q) => q.options.length === 5));
  assert.deepEqual(qs.map((q) => q.answer).join(''), 'bccbcdb');
  assert.equal(qs[6].options[4].text, 'Alport'); // the answer line is not glued to the last option
});

test('options packed on one line are split', () => {
  const qs = splitQuestions('1. ¿Cuál es la capital?\na) Roma b) París c) Madrid d) Lisboa\n2. Segunda pregunta larga aquí\na) uno\nb) dos');
  assert.equal(qs.length, 2);
  assert.equal(qs[0].options.length, 4);
  assert.equal(qs[0].options[2].text, 'Madrid');
});

test('numbering that restarts under «T7)» headings keeps the tema and its answer section', () => {
  const txt = 'T7) Vascular\n1. Pregunta sobre HTA renovascular larga\na. uno\nb. dos\n2. Otra pregunta vascular larga\na. x\nb. y\nT10) Agua y sodio\n1. Pregunta de sodio bastante larga\na. a\nb. b\nT7) Respuestas\n1. b\n2. a\nT10) Respuestas\n1. a';
  const qs = splitQuestions(txt);
  assert.equal(qs.length, 3);
  assert.equal(qs[2].section.number, 10);
  assert.deepEqual(qs.map((q) => q.answer), ['b', 'a', 'a']);
  const tagged = assignTemas(qs, temas);
  assert.equal(tagged[2].temaId, 'na'); // by heading, not by words
  assert.equal(tagged[2].via, 'section');
  assert.equal(tagged[0].temaId, null); // «T7)» is a tema the student has not uploaded
  assert.equal(tagged[0].via, 'section-other');
});

test('tagging, heatmap, repeats and focus on the demo exams', () => {
  const ex = Object.entries(exams).map(([name, text], i) => ({ id: 'e' + i, year: detectYear(name, text), questions: assignTemas(splitQuestions(text), temas) }));
  const all = ex.flatMap((e) => e.questions);
  assert.equal(all.length, 22);
  const by = (id) => all.filter((q) => q.temaId === id).length;
  assert.ok(by('na') >= 8, `na=${by('na')}`);
  assert.ok(by('tub') >= 7, `tub=${by('tub')}`);
  assert.ok(all.filter((q) => /membranosa|IgA|faringitis/i.test(q.text)).every((q) => q.temaId === null), 'glomerular questions stay unassigned');
  const hm = heatmap(ex, temas);
  assert.deepEqual(hm.years, [2023, 2024, 2025]);
  assert.equal(hm.rows[0].yearsPresent, 3);
  assert.equal(hm.totalQuestions, 22);
  const sum = hm.rows.reduce((a, r) => a + r.total, 0);
  assert.equal(sum, 22);
  const rep = repeated(ex, { threshold: 0.35 });
  assert.ok(rep.length >= 1);
  const f = focus(hm.rows, { na: 0.9, tub: 0 }, 2);
  assert.equal(f[0].temaId, 'tub'); // less mastered wins when yields are close
  const st = styleMix(all);
  assert.ok(st.negative >= 4 && st.caseBased >= 3);
});
