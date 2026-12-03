import { test } from 'node:test';
import assert from 'node:assert/strict';
import { extractMarkers, withMarkers, markersIn, stripMarkers, aHash, pickRegions } from '../src/lib/figures.js';
import { cleanPages } from '../src/lib/text.js';
import { inline, validateOutline, validateSection, validateClose, sliceByAnchors, placeMissing, svgTree, svgFlow, fallbackSection, figIds } from '../src/lib/web2.js';
import { webSectionPrompt, webOutlinePrompt } from '../src/prompts.js';

const TEXT = `Introducción
La nutrición del niño debe permitir crecer.
[[IMG:p1-1]]
Balance energético del niño
En el adulto el balance es neutro.
[[IMG:p2-1]]
[[IMG:p2-2]]
Proteínas
La histidina es esencial el primer año.
Grasas
Monoinsaturados: los mejores.`;

test('figures: markers come out of the text with their offsets and go back in at line starts', () => {
  const { text, at } = extractMarkers(TEXT);
  assert.equal(markersIn(text).length, 0);
  assert.deepEqual(Object.keys(at), ['p1-1', 'p2-1', 'p2-2']);
  assert.ok(text.slice(at['p1-1']).startsWith('Balance energético'));
  const back = withMarkers(text, Object.entries(at).map(([id, a]) => ({ id, at: a })));
  assert.deepEqual(markersIn(back), ['p1-1', 'p2-1', 'p2-2']);
  assert.ok(/neutro\.\n\[\[IMG:p2-1\]\]\n\[\[IMG:p2-2\]\]\nProteínas/.test(back));
  assert.equal(stripMarkers(back).includes('[[IMG'), false);
});

test('figures: cleanPages never drops image markers, even repeated-looking ones', () => {
  const pages = ['Cabecera\n[[IMG:p1-1]]\nUno', 'Cabecera\n[[IMG:p2-1]]\nDos', 'Cabecera\n[[IMG:p3-1]]\nTres'];
  const out = cleanPages(pages);
  assert.deepEqual(out, ['[[IMG:p1-1]]\nUno', '[[IMG:p2-1]]\nDos', '[[IMG:p3-1]]\nTres']);
});

test('figures: region picking keeps photos and diagrams, skips icons, templates, backgrounds and tables', () => {
  const page = { w: 600, h: 800, textChars: 900 };
  const imgs = [
    { rect: [50, 400, 300, 600], hash: 'aa' },   // photo
    { rect: [10, 760, 40, 790], hash: 'bb' },    // icon
    { rect: [400, 700, 560, 780], hash: 'logo' },// repeated logo
    { rect: [0, 0, 600, 800], hash: 'bg' },      // background behind text
  ];
  const diagram = Array.from({ length: 20 }, (_, i) => [320 + (i % 5) * 50, 100 + Math.floor(i / 5) * 40, 360 + (i % 5) * 50, 130 + Math.floor(i / 5) * 40]);
  const table = Array.from({ length: 30 }, (_, i) => (i % 2 ? [50, 50 + i * 4, 290, 51 + i * 4] : [50 + i * 8, 50, 51 + i * 8, 170]));
  const got = pickRegions(page, imgs, [...diagram, ...table], { repeated: new Set(['logo']) });
  assert.deepEqual(got.map((g) => g.kind), ['img', 'diagram']);
  assert.ok(got[1].rect[0] >= 300);
  const scan = pickRegions({ w: 600, h: 800, textChars: 20 }, [{ rect: [0, 0, 600, 800] }], []);
  assert.deepEqual(scan.map((g) => g.kind), ['page']);
  assert.equal(aHash(Array.from({ length: 64 }, (_, i) => (i < 32 ? 0 : 255))), '00000000ffffffff');
});

test('web2: inline markup is escaped first and supports apuntes marks', () => {
  assert.equal(inline('<b>x</b>'), '&lt;b&gt;x&lt;/b&gt;');
  assert.equal(inline('**GET** = ==MB 45%== {i:cálculo}'), '<b>GET</b> = <span class="k">MB 45%</span> <span class="pill i">cálculo</span>');
  assert.equal(inline('ver [[IMG:p1-1]] aquí'), 'ver  aquí');
  assert.equal(inline('a *b* c'), 'a <i>b</i> c');
});

const OUTLINE = {
  title: 'Nutrición infantil', number: 9, subtitle: '(Energía y lactancia)', university: null,
  s30: ['★ crecer', 'MB 45%', 'fibra edad + 5'],
  mapa: { root: 'TEMA 9', sub: 'crecer', branches: [{ title: 'Energía', items: ['MB 45%'] }, { title: 'Grasas', items: [] }] },
  tablas: [{ title: 'Energía', rows: [['GET', 'MB 45%'], ['Kcal', '107-110']] }],
  plan: [
    { id: 'b1', title: 'Introducción', start: 'La nutrición del niño debe permitir' },
    { id: 'b2', title: 'Balance energético', start: 'Balance energetico del niño' },
    { id: 'b3', title: 'Proteínas', start: 'Esto no aparece en el texto en absoluto' },
    { id: 'b4', title: 'Grasas', start: 'Grasas Monoinsaturados: los mejores' },
  ],
};

test('web2: outline, section and close validators catch the usual model mistakes', () => {
  assert.deepEqual(validateOutline(OUTLINE), []);
  assert.match(validateOutline({ ...OUTLINE, plan: [{ id: 'b1', title: 'x' }, { id: 'b1', title: 'y', start: 'a' }] }).join(' | '), /start.*\|.*repetido/);
  assert.match(validateOutline({ ...OUTLINE, tablas: [{ title: 't', rows: [['a', 'b', 'c'], ['d', 'e']] }] }).join(), /rows\[0\]/);
  const sec = { id: 'b2', blocks: [{ t: 'h3', x: 'Requerimientos' }, { t: 'ul', items: ['a', { x: 'b', sub: ['c'] }] }, { t: 'table', cols: ['a', 'b'], rows: [['1', '2']] }, { t: 'fig', imgs: ['p2-1'] }, { t: 'dg', kind: 'flow', steps: [{ title: 'a' }, { title: 'b' }] }] };
  assert.deepEqual(validateSection(sec, { id: 'b2', imgs: ['p2-1', 'p2-2'] }), []);
  const bad = validateSection({ id: 'x', blocks: [{ t: 'callout', x: 'a' }, { t: 'fig', imgs: ['p9-9'] }, { t: 'table', cols: ['a'], rows: [['1', '2']] }, { t: 'dg', kind: 'tree', root: 'r', branches: [] }] }, { id: 'b2', imgs: ['p2-1'] }).join(' | ');
  assert.match(bad, /id debe ser "b2"/); assert.match(bad, /callout/); assert.match(bad, /p9-9/); assert.match(bad, /1 celdas/); assert.match(bad, /tree/);
  const close = { conceptos: [{ term: 'a', def: 'b' }, { term: 'c', def: 'd' }, { term: 'e', def: 'f' }], alto: ['a', 'b', 'c'], mnemo: [], auto: Array.from({ length: 5 }, () => ({ q: 'q', a: 'a' })), glossary: Array.from({ length: 6 }, () => ({ term: 't', def: 'd' })) };
  assert.deepEqual(validateClose(close), []);
  assert.match(validateClose({ ...close, auto: [] }).join(), /auto/);
});

test('web2: the tema is cut where each section starts; unfound starts share text; each picture has one owner', () => {
  const chunks = sliceByAnchors(TEXT, OUTLINE.plan);
  assert.deepEqual(chunks.map((c) => c.id), ['b1', 'b2', 'b3', 'b4']);
  assert.ok(chunks[0].text.startsWith('Introducción'));
  assert.ok(chunks[1].text.startsWith('Balance energético'));
  assert.equal(chunks[2].shared, true); // b3 not found: shares b2's text
  assert.ok(chunks[2].text.includes('histidina'));
  assert.deepEqual(chunks[1].imgs, ['p2-1', 'p2-2']);
  assert.deepEqual(chunks[2].imgs, []); // the shared copy does not own b2's pictures
  assert.equal(chunks[2].text.includes('[[IMG'), false);
  assert.ok(chunks[3].text.startsWith('Grasas'));
  assert.deepEqual(chunks[0].imgs, ['p1-1']);
});

test('web2: forgotten pictures are appended, foreign ones dropped', () => {
  const s = placeMissing({ id: 'b2', blocks: [{ t: 'ul', items: ['a'] }, { t: 'fig', imgs: ['p2-1', 'p7-7'] }] }, ['p2-1', 'p2-2'], () => 2);
  assert.deepEqual(figIds(s), ['p2-1', 'p2-2']);
  assert.equal(s.blocks.at(-1).cap, 'Imágenes de los apuntes (pág. 2)');
  const fb = fallbackSection({ id: 'b2', text: 'Uno\n• dos\n[[IMG:p2-1]]\ntres' });
  assert.deepEqual(fb.blocks.map((b) => b.t), ['ul', 'fig', 'ul']);
});

test('web2: diagrams are well-formed SVG with escaped text', () => {
  const t = svgTree({ root: 'TEMA <9>', sub: 'crecer', branches: [{ title: 'Energía & más', items: ['MB 45%', 'Un texto muy largo que hay que partir en dos líneas'] }, { title: 'Grasas', tone: 'coral', items: [] }] }, 'x');
  assert.ok(t.startsWith('<svg') && t.endsWith('</svg>'));
  assert.ok(t.includes('TEMA &lt;9&gt;') && t.includes('Energía &amp; más'));
  assert.equal((t.match(/<rect/g) || []).length, 1 + 2 + 2);
  const f = svgFlow({ steps: Array.from({ length: 6 }, (_, i) => ({ title: `Fase ${i + 1}`, sub: 'detalle' })) }, 'y');
  assert.equal((f.match(/<rect/g) || []).length, 6);
  assert.ok(/viewBox="0 0 760 \d+"/.test(f));
});

test('prompts: the section prompt lists its pictures and the outline never sees markers', () => {
  const chunks = sliceByAnchors(TEXT, OUTLINE.plan);
  const p = webSectionPrompt({ tema: { title: 'Nutrición infantil' }, subject: 'Pediatría', plan: OUTLINE.plan, index: 1, chunk: chunks[1], pages: { 'p2-1': 2 } });
  assert.match(p, /2 imágenes de los apuntes \(p2-1 pág\. 2, p2-2\)/);
  assert.match(p, /"id": "b2"/);
  const p3 = webSectionPrompt({ tema: { title: 'x' }, subject: 's', plan: OUTLINE.plan, index: 2, chunk: chunks[2] });
  assert.match(p3, /no tiene imágenes/);
  assert.match(p3, /secciones vecinas/);
  const o = webOutlinePrompt({ title: 'x', text: extractMarkers(TEXT).text }, 'Pediatría');
  assert.equal(o.includes('[[IMG'), false);
});
