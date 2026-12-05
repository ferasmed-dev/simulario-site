// Static checks for the landing page: run with `node --test`.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { dirname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const PAGES = { es: 'index.html', en: 'en/index.html' };
const read = (p) => readFileSync(join(ROOT, p), 'utf8');
const html = Object.fromEntries(Object.entries(PAGES).map(([l, p]) => [l, read(p)]));

const localRefs = (page, src) => {
  const out = [];
  for (const m of src.matchAll(/(?:src|href|poster|data-poster-end)="([^"#]+)"/g)) {
    const u = m[1];
    if (/^(https?:|mailto:|data:)/.test(u)) continue;
    out.push(normalize(join(dirname(page), u)));
  }
  return out;
};

test('every local file a page points to exists', () => {
  for (const [lang, page] of Object.entries(PAGES)) {
    for (const ref of localRefs(page, html[lang])) {
      const p = join(ROOT, ref.split(/[?#]/)[0]);
      const target = ref.split(/[?#]/)[0].endsWith('/') || ref === '.' || ref === '..' ? join(p, 'index.html') : p;
      assert.ok(existsSync(target), `${page} → ${ref} is missing`);
    }
  }
});

test('both languages have the same structure', () => {
  const ids = (s) => [...s.matchAll(/\sid="([^"]+)"/g)].map((m) => m[1]);
  assert.deepEqual(ids(html.es), ids(html.en));
  for (const lang of ['es', 'en']) {
    assert.equal((html[lang].match(/class="wtab[ "]/g) || []).length, 4, `${lang}: 4 showcase tabs`);
    assert.equal((html[lang].match(/class="wslide( cur)?"/g) || []).length, 4, `${lang}: 4 showcase slides`);
    const vids = html[lang].match(/<video [\s\S]*?<\/video>/g) || [];
    const showcase = vids.filter((v) => v.includes('class="vid"'));
    assert.equal(showcase.length, 4, `${lang}: one video per slide`);
    assert.equal(vids.filter((v) => v.includes('class="dvid"')).length, 0, `${lang}: no separate recording any more`);
    const sim = html[lang].match(/<article id="detalle-tema2simulation"[\s\S]*?<\/article>/)[0];
    assert.ok(sim.includes('<div class="win">') && (sim.match(/class="wslide( cur)?"/g) || []).length === 4, `${lang}: the four-tab showcase lives in the tema2simulation detail`);
    const main = html[lang].match(/<main[\s\S]*?<\/main>/)[0];
    assert.ok(main.indexOf('<figure class="flow') < main.indexOf('<h1'), `${lang}: the tools diagram is the first thing on the page`);
    assert.ok(main.indexOf('<figure class="flow') < main.indexOf('class="win"'), `${lang}: showcase no longer in the hero`);
    for (const v of vids) {
      for (const attr of ['muted', 'playsinline', 'poster=', 'data-poster-end=', 'type="video/mp4"', 'aria-label=']) assert.ok(v.includes(attr), `${lang}: video missing ${attr}`);
    }
  }
});

test('language attributes and alternates are set', () => {
  assert.match(html.es, /<html lang="es">/);
  assert.match(html.en, /<html lang="en">/);
  for (const s of Object.values(html)) {
    assert.match(s, /hreflang="es"/);
    assert.match(s, /hreflang="en"/);
  }
  assert.match(html.es, /href="en\/"/, 'ES page links to the English page');
  assert.match(html.en, /href="\.\.\/"/, 'EN page links back to Spanish');
});

test('the menu holds only the four tools, each linking to its card', () => {
  const TOOLS = ['tema2web', 'tema2exam', 'tema2simulation', 'exam2radar'];
  for (const [lang, s] of Object.entries(html)) {
    const header = s.match(/<header[\s\S]*?<\/header>/)[0];
    const headerLinks = [...header.matchAll(/class="nl[^"]*" href="#([^"]+)"/g)].map((m) => m[1]);
    assert.deepEqual(headerLinks, TOOLS, `${lang}: header menu`);
    const mobile = s.match(/<nav class="mnav"[\s\S]*?<\/nav>/)[0];
    assert.deepEqual([...mobile.matchAll(/href="#([^"]+)"/g)].map((m) => m[1]), TOOLS, `${lang}: mobile menu`);
    const cards = [...s.matchAll(/<article id="([^"]+)" class="card lift reveal tool">/g)].map((m) => m[1]);
    assert.deepEqual(cards, TOOLS, `${lang}: one card per tool, in menu order`);
    const flow = s.match(/<figure class="flow[\s\S]*?<\/figure>/);
    assert.ok(flow, `${lang}: tools diagram`);
    for (const t of TOOLS) assert.ok(flow[0].includes(`href="#${t}"`), `${lang}: diagram links to ${t}`);
    assert.ok(flow[0].includes('<figcaption class="sr-only">'), `${lang}: diagram has a text description`);
    const details = [...s.matchAll(/<article id="detalle-([^"]+)" class="detail/g)].map((m) => m[1]);
    assert.deepEqual(details, TOOLS, `${lang}: one detail row per tool`);
    for (const t of TOOLS) assert.ok(s.includes(`href="#detalle-${t}"`), `${lang}: card links to its detail`);
  }
});

test('no leftovers from the design canvas', () => {
  for (const s of Object.values(html)) {
    for (const bad of ['{{', '/_blob/', '.dc.html', 'sc-if', 'support.js', 'Tema ', 'SobreValiente']) {
      assert.ok(!s.includes(bad), `found "${bad}"`);
    }
  }
});

test('showcase script parses; images and videos are described and sized', () => {
  new vm.Script(read('src/main.js'));
  for (const s of Object.values(html)) {
    for (const m of s.matchAll(/<img [^>]*>/g)) assert.match(m[0], /\salt="/, 'img without alt');
    assert.equal((s.match(/<img class="still"/g) || []).length, 4, 'a still frame under each video');
    for (const m of s.matchAll(/<video [^>]*>/g)) assert.match(m[0], /width="1280" height="800"/);
  }
});
