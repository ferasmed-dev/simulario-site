// tema2web view for `simulario/web@2`: the tema as a page of apuntes (lilac title band, mint section bands,
// teal / purple sub-headings, coral key data, ★ IMP · ⚠️ Revisar · Ampliación boxes, the tema's own pictures,
// drawn diagrams, hover glossary). Pieces fill their slots as the job writes them (jobs.js → runWeb).
import { h, esc, fold, debounce, toast, modal, download } from '../util.js';
import { store } from '../store/index.js';
import * as jobs from '../jobs.js';
import * as ai from '../ai.js';
import * as assets from '../assets.js';
import { inline, plainText, svgTree, svgFlow } from '../lib/web2.js';

export const T2W_CSS = `
.t2w{--t2w-ink:#1b1b1b;display:grid;grid-template-columns:190px minmax(0,1fr);background:#f3f2ef;min-height:100%}
.t2w-toc{position:sticky;top:0;align-self:start;max-height:calc(100dvh - 160px);overflow:auto;padding:16px 8px 16px 14px;font:13px/1.35 Inter,system-ui,sans-serif}
.t2w-toc a{display:flex;gap:6px;padding:4px 8px;border-radius:7px;color:var(--muted,#5A5F7A);text-decoration:none}
.t2w-toc a:hover{background:#ECEAFE;color:#12142B}
.t2w-toc a.done{color:#12142B}.t2w-toc .st{width:14px;flex:none;text-align:center}.t2w-toc a.done .st{color:#3127B8}
.t2w-toc .sep{height:8px}
.t2w-main{padding:12px 22px 60px;min-width:0}
.t2w-tools{display:flex;gap:8px;align-items:center;flex-wrap:wrap;position:sticky;top:0;z-index:4;background:#f3f2ef;padding:8px 0 10px}
.t2w-tools input[type=search]{width:170px;min-width:0;flex:0 1 170px;min-height:32px;padding:5px 10px}
.t2w-tools select.idxbtn{display:none;width:auto;max-width:150px;min-height:32px;padding:4px 8px;flex:none}
.t2w-tools .btn{flex:none}
.t2w-tools .chip{font:600 12px Inter,sans-serif}
#hv-toggle{font:600 12px Inter,system-ui,sans-serif;border:1px solid #b7abe8;background:#f2effb;color:#5B4BC4;border-radius:12px;padding:4px 10px;cursor:pointer}
.t2w .paper{max-width:860px;margin:0 auto;background:#fff;padding:40px 52px;box-shadow:0 2px 18px rgba(0,0,0,.08);font-family:Aptos,Inter,Carlito,"Segoe UI",system-ui,sans-serif;color:var(--t2w-ink);font-size:15.5px;line-height:1.5}
.paper p,.paper li{text-align:justify}
.paper .run{display:flex;justify-content:space-between;gap:12px;font-size:13px;color:#6b6b6b;margin-bottom:10px}
.paper h1.band{background:#E6E1F7;text-align:center;font-weight:700;text-transform:uppercase;font-size:21px;padding:12px 10px;margin:0 0 10px;letter-spacing:.3px;color:var(--t2w-ink);font-family:inherit}
.paper h1.band small{display:block;font-size:14px;font-weight:600;text-transform:none}
.paper h2{background:#DFF3EA;font-weight:400;font-size:19px;padding:6px 10px;margin:30px 0 12px;color:var(--t2w-ink);font-family:inherit;scroll-margin-top:64px}
.paper h3{color:#0F8B8D;font-weight:700;text-transform:uppercase;font-size:15.5px;margin:22px 0 8px;font-family:inherit}
.paper h4{color:#5B4BC4;font-weight:700;text-transform:uppercase;font-size:14px;margin:16px 0 6px;font-family:inherit}
.paper h4::before{content:"⇒ "}
.paper .mark{color:#6b6b6b;font-size:12px;font-weight:400;text-transform:none}
.paper .k{color:#E2574C;font-weight:700}
.paper .muted{color:#6b6b6b}.paper .mini{font-size:14px}
.paper .idx{font-size:13.5px;margin:6px 0 4px}.paper .idx a{color:#5B4BC4;text-decoration:none}
.paper ul{padding-left:22px}.paper ul.t{list-style:none;padding-left:16px}.paper ul.t>li::before{content:"~ ";color:#0F8B8D;font-weight:700;margin-left:-14px}
.paper table{border-collapse:collapse;width:100%;margin:8px 0 12px;font-size:14px;display:table}
.paper th,.paper td{border:1px solid #d9d4cc;padding:5px 8px;vertical-align:top;text-align:left}
.paper th{background:#E6E1F7;font-weight:700}
.paper caption{caption-side:top;text-align:left;font-size:13px;color:#6b6b6b;padding-bottom:4px}
.paper .tablas table{font-size:12.5px}.paper .tablas th,.paper .tablas td{padding:3px 6px}
.paper .star{background:#fcecea;border-left:4px solid #E2574C;padding:6px 10px;margin:8px 0;font-size:14.5px}
.paper .rev{background:#FFF6DA;border-left:4px solid #e6b800;padding:6px 10px;margin:8px 0;font-size:14px}
.paper .amp{background:#f2effb;border-left:4px solid #b7abe8;padding:6px 10px;margin:8px 0;font-size:14px}
.paper .mnemo{background:#e3f3f3;border-left:4px solid #0F8B8D;border-radius:0;padding:6px 10px;margin:8px 0;font-size:14px;font-style:normal;color:var(--t2w-ink)}
.paper .formula{margin:10px 0;padding:8px 12px;border:1px solid #d9d4cc;border-radius:6px}.paper .formula code{font:600 14px "JetBrains Mono",monospace}
.paper figure.rx{display:flex;flex-wrap:wrap;justify-content:center;gap:10px;margin:12px 0}
.paper figure.rx img{height:190px;width:auto;max-width:100%;border-radius:4px;box-shadow:0 0 0 1px #d9d4cc;background:#fff;cursor:zoom-in;object-fit:contain}
.paper figure.rx img.page{height:300px}
.paper figure.rx .miss{height:120px;width:180px;display:flex;align-items:center;justify-content:center;text-align:center;font-size:12px;color:#6b6b6b;border-radius:4px;background:repeating-linear-gradient(135deg,#f4f2ee 0 10px,#ebe8e2 10px 20px)}
.paper figure.rx figcaption{flex-basis:100%;text-align:center;font-size:12.5px;color:#6b6b6b}
.paper figure.dg{margin:14px 0}.paper figure.dg svg{width:100%;height:auto;display:block}
.paper .dg-t{font-weight:700;font-size:15px;margin-bottom:6px}.paper .dg-c{font-size:12.5px;color:#6b6b6b;text-align:center;margin-top:4px}
.paper .leg{font-size:12.5px;margin:4px 0}
.paper .pill{display:inline-block;border-radius:9px;font-size:11.5px;font-weight:700;padding:0 7px;border:1px solid;white-space:nowrap}
.paper .pill.c{background:#fcecea;color:#E2574C;border-color:#E2574C}.paper .pill.t{background:#e3f3f3;color:#0F8B8D;border-color:#0F8B8D}.paper .pill.i{background:#f2effb;color:#5B4BC4;border-color:#b7abe8}
.paper .quiz li{margin-bottom:8px}
.paper details summary{color:#5B4BC4;font-weight:700;cursor:pointer;font-size:14px}
.paper .hint{font-size:12.5px;color:#6b6b6b}
.paper .sk{background:linear-gradient(90deg,#eeece8,#f6f5f2,#eeece8);background-size:200% 100%;animation:t2wsk 1.4s ease-in-out infinite;border-radius:4px;height:11px;margin:8px 0}
@keyframes t2wsk{0%{background-position:100% 0}100%{background-position:-100% 0}}
.paper .writing{font:12.5px Inter,sans-serif;color:#3127B8;margin:0 0 4px}.paper .queued{font:12.5px Inter,sans-serif;color:#5A5F7A;margin:0}
.paper .status{margin:22px 0;border:1px solid #E1E3EE;border-radius:12px;padding:16px 18px;background:#FAFAFE;font-family:Inter,sans-serif}
.paper .status b.t{font-family:"Space Grotesk",Inter,sans-serif;font-size:16px;color:#12142B}
.paper .status .bar{height:6px;background:#ECEAFE;border-radius:999px;margin:12px 0}.paper .status .bar i{display:block;height:6px;background:#4B3FE0;border-radius:999px;transition:width .4s}
.paper .status ul{list-style:none;margin:0;padding:0;font-size:14px;display:flex;flex-direction:column;gap:6px;text-align:left}
.paper .status li{text-align:left}.paper .status .ok{color:#0F8B8D;font-weight:700}.paper .status .now{color:#3127B8}.paper .status .later{color:#5A5F7A}
.paper .status p{margin:12px 0 0;font-size:13px;color:#5A5F7A;text-align:left}
.paper .hv{border-bottom:1.5px dotted #E2574C;cursor:help;border-radius:2px}.paper .hv:hover,.paper .hv:focus{background:#fcecea;outline:none}
.t2w.hv-off .paper .hv{border-bottom:0;cursor:auto}.t2w.hv-off .paper .hv:hover{background:none}
#pv{position:fixed;z-index:90;max-width:320px;min-width:200px;background:#fff;border:1px solid #d9d4cc;border-top:3px solid #5B4BC4;border-radius:8px;box-shadow:0 8px 24px rgba(40,30,80,.16);padding:10px 12px;font:13.5px/1.42 Inter,system-ui,sans-serif;color:#1b1b1b;opacity:0;pointer-events:none;transform:translateY(4px);transition:opacity .12s,transform .12s}
#pv.on{opacity:1;pointer-events:auto;transform:none}
.pv-t{font-weight:700;color:#5B4BC4;margin-bottom:5px;display:flex;justify-content:space-between;gap:8px;align-items:baseline}
.pv-src{font-weight:600;font-size:10.5px;border-radius:9px;padding:1px 7px;white-space:nowrap;border:1px solid}
.pv-src.a{background:#e3f3f3;color:#0F8B8D;border-color:#9fd3d4}.pv-src.x{background:#f2effb;color:#5B4BC4;border-color:#b7abe8}
.paper .gl-list{display:grid;grid-template-columns:repeat(auto-fill,minmax(220px,1fr));gap:10px;margin-top:10px}
.paper .gl-item{border:1px solid #d9d4cc;border-radius:8px;padding:8px 10px;font-size:12.5px;line-height:1.4;background:#fff;text-align:left}
.t2w.review .paper .sec li,.t2w.review .paper .sec td,.t2w.review .paper .sec .star,.t2w.review .paper .sec .amp{filter:blur(4px);transition:filter .2s}
.t2w.review .paper .sec li:hover,.t2w.review .paper .sec td:hover,.t2w.review .paper .sec .star:hover,.t2w.review .paper .sec .amp:hover{filter:none}
.paper mark{background:#FFF1A8;color:inherit}
.t2w-zoom img{max-width:min(92vw,1200px);max-height:80vh;display:block;margin:0 auto}
@container pane (max-width:760px){.t2w{grid-template-columns:1fr}.t2w-toc{display:none}.t2w-main{padding:8px 10px 40px}.t2w-tools select.idxbtn{display:inline-block}.t2w .paper{padding:18px 18px;font-size:14.5px}.paper p,.paper li{text-align:left}.paper figure.rx img{height:auto;max-height:200px}}
@media (max-width:640px){.t2w{grid-template-columns:1fr}.t2w-toc{display:none}.t2w-main{padding:8px}.t2w-tools select.idxbtn{display:inline-block}.t2w .paper{padding:18px 14px}.paper p,.paper li{text-align:left}}
@media print{.t2w{display:block;background:#fff}.t2w-toc,.t2w-tools,.paper .status,#pv{display:none!important}.t2w .paper{box-shadow:none;padding:0;max-width:none}}
`;

function injectCss() {
  if (document.getElementById('t2w-css')) return;
  document.head.append(h('style#t2w-css', T2W_CSS));
}

let uidN = 0;
const uid = () => `w${++uidN}`;
const date = (iso) => { const d = iso ? new Date(iso) : new Date(); return d.toLocaleDateString('es-ES', { day: '2-digit', month: '2-digit', year: 'numeric' }); };

/* ---------- blocks → HTML ---------- */

function itemsHtml(items, tag = 'ul') {
  return `<${tag}>${(items || []).map((it) => (typeof it === 'string' ? `<li>${inline(it)}</li>` : `<li>${inline(it.x)}${it.sub?.length ? `<ul class="t">${it.sub.map((x) => `<li>${inline(x)}</li>`).join('')}</ul>` : ''}</li>`)).join('')}</${tag}>`;
}
function tableHtml(cols, rows, cap, cls = '') {
  return `<table${cls ? ` class="${cls}"` : ''}>${cap ? `<caption>${inline(cap)}</caption>` : ''}<thead><tr>${cols.map((c) => `<th>${inline(c)}</th>`).join('')}</tr></thead><tbody>${rows.map((r) => `<tr>${r.map((c) => `<td>${inline(c)}</td>`).join('')}</tr>`).join('')}</tbody></table>`;
}
function figHtml(b, images) {
  const imgs = (b.imgs || []).map((id) => {
    const im = images.find((x) => x.id === id);
    return `<img data-img="${esc(id)}" class="${im?.kind === 'page' ? 'page' : ''}" alt="${esc(plainText(b.cap || 'Imagen de los apuntes'))}" loading="lazy" tabindex="0">`;
  }).join('');
  return `<figure class="rx">${imgs}${b.cap ? `<figcaption>${inline(b.cap)}</figcaption>` : ''}</figure>`;
}
function dgHtml(b) {
  const svg = b.kind === 'flow' ? svgFlow(b, uid()) : svgTree(b, uid());
  return `<figure class="dg">${b.title ? `<div class="dg-t">${inline(b.title)}</div>` : ''}${svg}${b.cap ? `<div class="dg-c">${inline(b.cap)}</div>` : ''}</figure>`;
}
export function blocksHtml(blocks, images = []) {
  return (blocks || []).map((b) => {
    switch (b.t) {
      case 'h3': return `<h3>${inline(String(b.x).replace(/:\s*$/, ''))}:</h3>`;
      case 'h4': return `<h4>${inline(String(b.x).replace(/:\s*$/, ''))}:</h4>`;
      case 'p': return `<p>${inline(b.x)}</p>`;
      case 'ul': return itemsHtml(b.items, 'ul');
      case 'ol': return itemsHtml(b.items, 'ol');
      case 'table': return tableHtml(b.cols, b.rows, b.cap);
      case 'star': return `<div class="star">★ ${inline(String(b.x).replace(/^\s*★\s*/, '')).replace(/^(IMP|IMPORTANTE)\b:?/i, '<span class="mark">IMP</span>:')}</div>`;
      case 'rev': return `<div class="rev">⚠️ Revisar: ${inline(String(b.x).replace(/^\s*(⚠️\s*)?revisar:\s*/i, ''))}</div>`;
      case 'amp': return `<div class="amp">Ampliación: ${inline(String(b.x).replace(/^\s*ampliaci[oó]n:\s*/i, ''))}</div>`;
      case 'mnemo': return `<div class="mnemo"><b>Mnemotecnia:</b> ${inline(b.x)}</div>`;
      case 'formula': return `<div class="formula">${b.label ? `<b>${inline(b.label)}</b><br>` : ''}<code>${esc(b.expr)}</code>${b.note ? `<div class="mini muted">${inline(b.note)}</div>` : ''}</div>`;
      case 'fig': return figHtml(b, images);
      case 'dg': return dgHtml(b);
      default: return '';
    }
  }).join('');
}

/* ---------- the paper ---------- */

function headerHtml(d, ctx) {
  const left = [ctx.subject?.name, ctx.profile.course, ctx.profile.university || d.university].filter(Boolean).map(esc).join(' · ');
  const right = `${ctx.profile.name ? `Apuntes de ${esc(ctx.profile.name)} · ` : ''}${date(d.generatedAt)}`;
  const num = d.number ?? ctx.tema.number;
  const title = String(d.title || ctx.tema.title).replace(/^\s*tema\s*\d+\s*[:.\-–]?\s*/i, '');
  return `<div class="run no-hv"><span>${left}</span><span>${right}</span></div>
<h1 class="band">${num != null ? `Tema ${esc(num)}: ` : ''}${esc(title)}${d.subtitle ? `<small>${esc(d.subtitle)}</small>` : ''}</h1>`;
}

function statusHtml(d, ctx) {
  const total = (d.sections?.length || 0) + 2;
  const done = (d.stage !== 'outline' ? 1 : 0) + (d.sections || []).filter((s) => s.state === 'done' || s.state === 'error').length + (d.closeState === 'done' || d.closeState === 'error' ? 1 : 0);
  const imgs = ctx.tema.images?.length || 0;
  const writing = (d.sections || []).filter((s) => s.state === 'writing').length;
  const secDone = (d.sections || []).filter((s) => s.state === 'done').length;
  if (ctx.running) {
    return `<div class="status no-hv" role="status"><b class="t">${d.stage === 'outline' ? 'Preparando tu web del tema' : 'Escribiendo tu web, sección a sección'}</b>
<div class="bar"><i style="width:${Math.max(6, Math.round((done / total) * 100))}%"></i></div>
<ul>
<li><span class="ok">✓</span> Texto leído${ctx.tema.pages ? ` · ${esc(ctx.tema.pages)} páginas` : ''}</li>
${imgs ? `<li><span class="ok">✓</span> ${imgs} ${imgs === 1 ? 'imagen guardada' : 'imágenes guardadas'} de tus apuntes</li>` : ''}
<li>${d.stage === 'outline' ? '<b class="now">●</b> <b>Esquema del tema:</b> en 30 segundos, mapa conceptual y tablas resumen…' : '<span class="ok">✓</span> Esquema, mapa conceptual y tablas resumen'}</li>
<li class="${d.stage === 'outline' ? 'later' : ''}">${d.stage === 'outline' ? '○ Secciones, de 3 en 3' : `${secDone === d.sections.length ? '<span class="ok">✓</span>' : '<b class="now">●</b>'} Secciones: ${secDone} de ${d.sections.length}${writing ? ` · escribiendo ${writing}` : ''}`}</li>
<li class="${d.closeState === 'done' ? '' : 'later'}">${d.closeState === 'done' ? '<span class="ok">✓</span>' : d.closeState === 'writing' ? '<b class="now">●</b>' : '○'} Repaso final: conceptos clave, autoevaluación y glosario</li>
</ul>
<p>Puedes seguir con las otras herramientas. Cada parte aparece en cuanto está lista; si cierras, al volver sigue donde lo dejó.</p></div>`;
  }
  if (!jobs.webUnfinished(d)) return '';
  const left = (d.sections || []).filter((s) => s.state !== 'done').length + (d.closeState === 'done' ? 0 : 1);
  return `<div class="status no-hv"><b class="t">Faltan ${left} ${left === 1 ? 'parte' : 'partes'} de esta web</b>
<p>${ctx.error ? esc(ctx.error) + ' ' : ''}Lo que ya está escrito se ha guardado.${ai.available() ? '' : ' Conecta la IA en Ajustes para terminarla.'}</p>
${ai.available() ? '<p><button type="button" class="btn primary sm" data-act="resume">Continuar donde lo dejó</button></p>' : ''}</div>`;
}

function mapaHtml(m) {
  if (!m) return '';
  return `<h2 id="mapa">Mapa conceptual:</h2><figure class="dg">${m.caption ? `<div class="dg-t">${inline(m.caption)}</div>` : ''}${svgTree(m, uid())}<div class="dg-c">Mapa conceptual del tema</div></figure>`;
}
function tablasHtml(t) {
  if (!t?.length) return '';
  const pills = JSON.stringify(t).match(/\{[cti]:/g) || [];
  const has = (k) => pills.some((p) => p[1] === k);
  const leg = [has('c') ? '<span class="pill c">evitar / riesgo</span>' : '', has('t') ? '<span class="pill t">recomendado</span>' : '', has('i') ? '<span class="pill i">cálculo</span>' : ''].filter(Boolean).join(' ');
  return `<section id="tablas" class="tablas"><h2>Tablas resumen:</h2><p class="leg">Leyenda: ${leg ? leg + ' · ' : ''}<span class="k">coral</span> = dato clave · ★ = importante.</p>
${t.map((x) => `<table><thead><tr><th style="width:22%">${inline(x.title)}</th><th>Clave</th></tr></thead><tbody>${x.rows.map((r) => `<tr><td><b>${inline(r[0])}</b></td><td>${inline(r[1])}</td></tr>`).join('')}</tbody></table>`).join('')}</section>`;
}

function sectionInner(s, i, ctx) {
  const head = `<h2 id="${ctx.anchor(s.id)}">${i + 1}. ${inline(s.title)}:</h2>`;
  if (s.state === 'done') return head + blocksHtml(s.blocks, ctx.images);
  if (s.state === 'error') return head + `<div class="rev no-hv">⚠️ No se pudo redactar esta sección con IA (${esc(s.error || 'error')}); abajo tienes el texto original.</div>` + blocksHtml(s.blocks, ctx.images);
  if (s.state === 'writing') {
    const n = jobs.partProgress(ctx.tema.id, s.id);
    return head + `<p class="writing no-hv" data-progress="${esc(s.id)}">Escribiendo esta sección…${n ? ` (${(n / 1000).toFixed(1)} mil caracteres)` : ''}</p><div class="sk" style="width:94%"></div><div class="sk" style="width:86%"></div><div class="sk" style="width:90%"></div>`;
  }
  return head.replace('<h2 ', '<h2 style="opacity:.55" ') + `<p class="queued no-hv">${ctx.running ? 'En cola' : 'Sin escribir todavía'}</p>`;
}

function closeInner(d, ctx) {
  const c = d.close;
  if (!c) {
    if (d.stage === 'outline') return '';
    const st = d.closeState === 'writing' ? `<p class="writing no-hv" data-progress="close">Escribiendo conceptos clave, autoevaluación y glosario…</p><div class="sk" style="width:80%"></div>` : d.closeState === 'error' ? `<div class="rev no-hv">⚠️ No se pudo escribir el repaso final (${esc(d.closeError || 'error')}).</div>` : `<p class="queued no-hv">${ctx.running ? 'En cola: conceptos clave, autoevaluación y glosario' : 'Repaso final sin escribir todavía'}</p>`;
    return `<h2 id="${ctx.anchor('conceptos')}" style="opacity:.55">Conceptos clave:</h2>${st}`;
  }
  let s = `<h2 id="${ctx.anchor('conceptos')}">Conceptos clave:</h2><table><tbody>${c.conceptos.map((x) => `<tr><td style="width:28%"><b>${inline(x.term)}</b></td><td>${inline(x.def)}</td></tr>`).join('')}</tbody></table>`;
  s += `<h2 id="${ctx.anchor('alto')}">Alto rendimiento (lo que más puede caer):</h2><ul>${c.alto.map((x) => `<li>${inline(x)}</li>`).join('')}</ul>`;
  if (c.mnemo?.length) s += `<h2 id="${ctx.anchor('mnemo')}">Mnemotecnias:</h2><ul>${c.mnemo.map((x) => `<li>${inline(x)}</li>`).join('')}</ul>`;
  s += `<h2 id="${ctx.anchor('auto')}">Autoevaluación:</h2><ol class="quiz">${c.auto.map((x) => `<li>${inline(x.q)}<details><summary>Solución</summary>${inline(x.a)}</details></li>`).join('')}</ol>`;
  const gl = [...(c.glossary || [])].sort((a, b) => a.term.localeCompare(b.term, 'es'));
  s += `<section class="no-hv" id="${ctx.anchor('glosario')}"><h2>Glosario visual:</h2><p class="mini">Todos los términos con hover (A–Z). <span class="pv-src a">de los apuntes</span> = explicado en tu material; <span class="pv-src x">ampliación</span> = conocimiento general para entenderlo.</p>
<div class="gl-list">${gl.map((g) => `<div class="gl-item">${cardHtml(g)}</div>`).join('')}</div></section>`;
  return s;
}

const cardHtml = (g) => `<div class="pv-t">${esc(g.term)}${g.src === 'apuntes' ? '<span class="pv-src a">de los apuntes</span>' : '<span class="pv-src x">ampliación</span>'}</div><div>${inline(g.def)}</div>`;

/* ---------- hover glossary ---------- */

function glossarize(root, glossary) {
  const short = [], long = [];
  glossary.forEach((g, gi) => {
    for (const t of [g.term, ...(g.alt || [])].filter((x) => x && x.length >= 2)) (t.length <= 5 && t === t.toUpperCase() ? short : long).push([t, gi]);
  });
  const reOf = (pairs, flags) => {
    if (!pairs.length) return null;
    pairs.sort((a, b) => b[0].length - a[0].length);
    const e = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    return new RegExp(`(?<![\\p{L}\\p{N}])(${pairs.map((p) => e(p[0])).join('|')})(?![\\p{L}\\p{N}])`, flags);
  };
  const rs = reOf(short, 'gu'), rl = reOf(long, 'giu');
  const find = new Map([...short, ...long].map(([t, gi]) => [fold(t), gi]));
  const skip = (n) => n.parentElement?.closest('h1,h2,svg,figcaption,.no-hv,.hv,summary,code,a,button,.run');
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  const nodes = [];
  while (walker.nextNode()) { const n = walker.currentNode; if (n.nodeValue.trim() && !skip(n)) nodes.push(n); }
  for (const n of nodes) {
    const s = n.nodeValue;
    const hits = [];
    for (const re of [rs, rl].filter(Boolean)) { re.lastIndex = 0; let m; while ((m = re.exec(s))) hits.push([m.index, m[1]]); }
    if (!hits.length) continue;
    hits.sort((a, b) => a[0] - b[0] || b[1].length - a[1].length);
    const f = document.createDocumentFragment();
    let last = 0;
    for (const [i, w] of hits) {
      if (i < last) continue;
      const gi = find.get(fold(w));
      if (gi == null) continue;
      f.append(s.slice(last, i));
      f.append(h('span.hv', { tabindex: 0, dataset: { g: String(gi) } }, w));
      last = i + w.length;
    }
    f.append(s.slice(last));
    n.replaceWith(f);
  }
}

/* ---------- mount ---------- */

/**
 * render({ body, actions, tema, subject, item, running, onResume, onRegenerate }) → { update(event), destroy() }
 */
export async function render({ body, actions, tema, subject, item, running, error }) {
  injectCss();
  const profile = (await store.pref('profile', null)) || {};
  const temaState = await store.temaState(tema.id);
  const read = new Set(temaState.read || []);
  let d = item?.data?.schema === 'simulario/web@2' ? item.data : { schema: 'simulario/web@2', stage: 'outline', title: tema.title, sections: [] };
  const anchor = (sid) => `w2-${tema.id}-${sid}`;
  const ctx = { tema, subject, profile, running, error, images: d.images || tema.images || [], anchor };

  const root = h('div.t2w');
  const toc = h('nav.t2w-toc', { 'aria-label': 'Secciones' });
  const main = h('div.t2w-main');
  const paper = h('article.paper', { lang: 'es' });
  const search = h('input', { type: 'search', placeholder: 'Buscar en el tema', 'aria-label': 'Buscar en el tema' });
  const idxSel = h('select.idxbtn', { 'aria-label': 'Ir a la sección', onchange: () => { jump(idxSel.value); idxSel.value = ''; } });
  const reviewBtn = h('button.btn.sm', { type: 'button', 'aria-pressed': 'false', title: 'Oculta el contenido: intenta recordarlo y pasa el ratón para comprobarlo', onclick: () => { const on = root.classList.toggle('review'); reviewBtn.setAttribute('aria-pressed', String(on)); reviewBtn.classList.toggle('primary', on); } }, 'Modo repaso');
  const hvBtn = h('button#hv-toggle', { type: 'button', 'aria-pressed': 'true', onclick: () => { const off = root.classList.toggle('hv-off'); hvBtn.textContent = off ? 'Hover: OFF' : 'Hover: ON'; hvBtn.setAttribute('aria-pressed', String(!off)); } }, 'Hover: ON');
  const chip = h('span.chip', '');
  const dl = h('button.btn.sm.ghost', { type: 'button', title: 'Descarga una copia de la web que puedes abrir sin conexión', 'aria-label': 'Descargar HTML', onclick: () => exportHtml() }, 'Descargar');
  main.append(h('div.t2w-tools.no-hv', search, idxSel, reviewBtn, hvBtn, h('span', { style: { flex: 1 } }), chip, dl), paper);
  root.append(toc, main);
  body.append(root);

  const parts = () => [
    ...(d.s30 ? [['s30', 'En 30 segundos', 'done'], ['mapa', 'Mapa conceptual', 'done'], ['tablas', 'Tablas resumen', 'done']] : []),
    ...(d.sections || []).map((s, i) => [s.id, `${i + 1}. ${s.title}`, s.state]),
    ...(d.close ? [['conceptos', 'Conceptos clave', 'done'], ['alto', 'Alto rendimiento', 'done'], ...(d.close.mnemo?.length ? [['mnemo', 'Mnemotecnias', 'done']] : []), ['auto', 'Autoevaluación', 'done'], ['glosario', 'Glosario visual', 'done']] : d.stage !== 'outline' ? [['conceptos', 'Repaso y glosario', d.closeState || 'queued']] : []),
  ];
  const jump = (sid) => { const el = paper.querySelector(`#${CSS.escape(sid === 's30' || sid === 'mapa' || sid === 'tablas' ? sid : anchor(sid))}`); el?.scrollIntoView({ behavior: 'smooth', block: 'start' }); };

  function drawToc() {
    toc.innerHTML = '';
    idxSel.innerHTML = '<option value="">Índice ▾</option>';
    const ps = parts();
    ps.forEach(([sid, label, st], i) => {
      if (i > 0 && (sid === 'b1' || sid === (d.sections?.[0]?.id) || sid === 'conceptos')) toc.append(h('div.sep'));
      const icon = st === 'writing' ? '◐' : st === 'queued' ? '○' : st === 'error' ? '!' : read.has(sid) ? '✓' : '';
      toc.append(h('a', { href: '#', class: st === 'done' && read.has(sid) ? 'done' : '', onclick: (e) => { e.preventDefault(); jump(sid); } }, h('span.st', icon), h('span', label)));
      idxSel.append(h('option', { value: sid }, label));
    });
    const secs = d.sections || [];
    chip.textContent = ctx.running ? `Generando · ${secs.filter((s) => s.state === 'done').length} de ${secs.length || '…'}` : secs.length ? `${secs.filter((s) => read.has(s.id)).length}/${secs.length} leídas` : '';
  }

  function drawPaper() {
    const keep = body.scrollTop;
    paper.innerHTML = headerHtml(d, ctx);
    if (d.s30 || d.close) paper.insertAdjacentHTML('beforeend', `<p class="hint no-hv">Pasa el ratón (o toca) sobre las palabras <span style="border-bottom:1.5px dotted #E2574C">subrayadas</span> para ver qué significan${d.close ? '' : ' (aparecen al terminar el glosario)'}.</p>`);
    if (d.s30) paper.insertAdjacentHTML('beforeend', `<nav class="idx no-hv"><b>Índice:</b> ${parts().map(([sid, label]) => `<a href="#" data-jump="${esc(sid)}">${esc(label)}</a>`).join(' · ')}</nav>`);
    const st = statusHtml(d, ctx);
    if (st) paper.insertAdjacentHTML('beforeend', st);
    if (d.stage === 'outline') {
      paper.insertAdjacentHTML('beforeend', `<h2 style="color:#9a958d">En 30 segundos:</h2><div class="sk" style="width:96%"></div><div class="sk" style="width:88%"></div><div class="sk" style="width:92%"></div><h2 style="color:#9a958d">Mapa conceptual:</h2><div style="display:flex;gap:10px"><div class="sk" style="flex:1;height:70px"></div><div class="sk" style="flex:1;height:70px"></div><div class="sk" style="flex:1;height:70px"></div><div class="sk" style="flex:1;height:70px"></div></div>`);
    } else {
      paper.insertAdjacentHTML('beforeend', `<h2 id="s30">En 30 segundos:</h2><ul>${(d.s30 || []).map((x) => `<li>${inline(x)}</li>`).join('')}</ul>`);
      paper.insertAdjacentHTML('beforeend', mapaHtml(d.mapa));
      paper.insertAdjacentHTML('beforeend', tablasHtml(d.tablas));
      (d.sections || []).forEach((s, i) => paper.append(h('section.sec', { dataset: { slot: s.id, sid: s.id }, html: sectionInner(s, i, ctx) })));
      paper.append(h('section.sec-close', { dataset: { slot: 'close' }, html: closeInner(d, ctx) }));
      paper.insertAdjacentHTML('beforeend', '<p class="mini muted no-hv" style="margin-top:28px">Herramienta docente · no apta para uso clínico.</p>');
    }
    afterPaint(paper);
    body.scrollTop = keep;
  }

  function afterPaint(el) {
    el.querySelectorAll('img[data-img]').forEach(async (img) => {
      const u = await assets.url(tema.id, img.dataset.img);
      if (u) img.src = u;
      else img.replaceWith(h('div.miss', 'Imagen no disponible en este dispositivo'));
    });
    if (d.close?.glossary?.length) glossarize(el, d.close.glossary);
  }

  // pieces landing while the page is open: redraw only their slot
  function update(e) {
    if (e.state === 'progress') {
      const p = paper.querySelector(`[data-progress="${CSS.escape(e.sid)}"]`);
      if (p && e.chars) p.textContent = `${e.sid === 'close' ? 'Escribiendo conceptos clave, autoevaluación y glosario' : 'Escribiendo esta sección'}… (${(e.chars / 1000).toFixed(1)} mil caracteres)`;
      return;
    }
    store.get('items', jobs.itemId(tema.id, 'web')).then((it) => {
      if (!it?.data || it.data.schema !== 'simulario/web@2') return;
      const wasOutline = d.stage === 'outline' || !d.s30;
      d = it.data; ctx.images = d.images || ctx.images;
      if (wasOutline || e.sid === 'outline') { drawPaper(); drawToc(); return; }
      const statusEl = paper.querySelector('.status');
      const st = statusHtml(d, ctx);
      if (statusEl) { if (st) statusEl.outerHTML = st; else statusEl.remove(); }
      const i = (d.sections || []).findIndex((s) => s.id === e.sid);
      const slot = paper.querySelector(`[data-slot="${CSS.escape(e.sid === 'close' ? 'close' : e.sid)}"]`);
      if (slot) {
        slot.innerHTML = e.sid === 'close' ? closeInner(d, ctx) : sectionInner(d.sections[i], i, ctx);
        if (e.sid === 'close' && d.close?.glossary?.length) { drawPaper(); } else afterPaint(slot);
      }
      drawToc();
    });
  }

  // popover for glossary terms
  const pop = h('div#pv', { role: 'tooltip' });
  document.body.append(pop);
  let cur = null, hideT = null;
  const showPop = (el) => {
    if (root.classList.contains('hv-off')) return;
    clearTimeout(hideT); if (cur === el) return; cur = el;
    const g = d.close?.glossary?.[Number(el.dataset.g)];
    if (!g) return;
    pop.innerHTML = cardHtml(g); pop.classList.add('on');
    const r = el.getBoundingClientRect(), pw = pop.offsetWidth, ph = pop.offsetHeight;
    pop.style.left = Math.max(8, Math.min(r.left + r.width / 2 - pw / 2, innerWidth - pw - 8)) + 'px';
    pop.style.top = (r.bottom + 8 + ph > innerHeight - 8 && r.top - ph - 8 > 0 ? r.top - ph - 8 : r.bottom + 8) + 'px';
  };
  const hidePop = () => { hideT = setTimeout(() => { pop.classList.remove('on'); cur = null; }, 140); };
  paper.addEventListener('mouseover', (e) => { const t = e.target.closest?.('.hv'); if (t) showPop(t); });
  paper.addEventListener('mouseout', (e) => { if (e.target.closest?.('.hv')) hidePop(); });
  paper.addEventListener('focusin', (e) => { if (e.target.classList?.contains('hv')) showPop(e.target); });
  paper.addEventListener('focusout', (e) => { if (e.target.classList?.contains('hv')) hidePop(); });
  pop.addEventListener('mouseenter', () => clearTimeout(hideT)); pop.addEventListener('mouseleave', hidePop);
  const onScroll = () => { pop.classList.remove('on'); cur = null; };
  body.addEventListener('scroll', onScroll, { passive: true });

  paper.addEventListener('click', (e) => {
    const j = e.target.closest?.('[data-jump]');
    if (j) { e.preventDefault(); jump(j.dataset.jump); return; }
    const hv = e.target.closest?.('.hv');
    if (hv) { if (cur === hv) { pop.classList.remove('on'); cur = null; } else showPop(hv); return; }
    const img = e.target.closest?.('img[data-img]');
    if (img?.src) modal((close) => h('div.t2w-zoom', { onclick: () => close() }, h('img', { src: img.src, alt: img.alt }), h('p.muted', { style: { textAlign: 'center', margin: '8px 0 0', fontSize: '13px' } }, img.alt)));
    const act = e.target.closest?.('[data-act="resume"]');
    if (act) jobs.generate('web', tema, subject, { resume: true }).catch((err) => toast(err.message, 'bad'));
  });
  paper.addEventListener('keydown', (e) => { if (e.key === 'Enter' && e.target.matches?.('img[data-img]')) e.target.click(); });

  // reading progress: a section counts as read once most of it has been on screen
  const io = new IntersectionObserver((ents) => {
    let changed = false;
    for (const en of ents) {
      if (!en.isIntersecting) continue;
      const sid = en.target.dataset.sid;
      if (sid && !read.has(sid)) { read.add(sid); changed = true; }
    }
    if (changed) { drawToc(); saveRead(); }
  }, { root: body, threshold: [0.5] });
  const observe = () => { io.disconnect(); paper.querySelectorAll('section.sec').forEach((s) => io.observe(s)); };
  const saveRead = debounce(() => store.patchTemaState(tema.id, { read: [...read] }), 1200);

  search.addEventListener('input', debounce(() => {
    const q = fold(search.value.trim());
    paper.querySelectorAll('mark').forEach((m) => m.replaceWith(document.createTextNode(m.textContent)));
    paper.normalize();
    paper.querySelectorAll('section.sec').forEach((s) => { s.style.display = !q || fold(s.textContent).includes(q) ? '' : 'none'; });
    if (q.length > 2) {
      const walker = document.createTreeWalker(paper, NodeFilter.SHOW_TEXT);
      const ns = []; while (walker.nextNode()) ns.push(walker.currentNode);
      for (const n of ns) {
        if (n.parentNode.closest('svg')) continue;
        const i = fold(n.nodeValue).indexOf(q);
        if (i < 0) continue;
        n.replaceWith(document.createTextNode(n.nodeValue.slice(0, i)), h('mark', n.nodeValue.slice(i, i + q.length)), document.createTextNode(n.nodeValue.slice(i + q.length)));
      }
    }
  }, 200));

  async function exportHtml() {
    if (ctx.running) { toast('Espera a que termine de generarse.'); return; }
    const clone = paper.cloneNode(true);
    clone.querySelectorAll('.status,.hint').forEach((x) => x.remove());
    for (const img of clone.querySelectorAll('img[data-img]')) {
      const u = await assets.dataUrl(tema.id, img.dataset.img);
      if (u) img.setAttribute('src', u); else img.remove();
    }
    const gl = JSON.stringify(d.close?.glossary || []).replace(/</g, '\\u003c');
    const script = `(function(){var G=${gl};var p=document.createElement('div');p.id='pv';document.body.appendChild(p);var c=null,t=null;function e(s){return String(s).replace(/[&<>"]/g,function(x){return{'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[x]})}function card(g){return '<div class="pv-t">'+e(g.term)+(g.src==='apuntes'?'<span class="pv-src a">de los apuntes</span>':'<span class="pv-src x">ampliación</span>')+'</div><div>'+e(g.def).replace(/\\*\\*([^*]+)\\*\\*/g,'<b>$1</b>')+'</div>'}function show(el){clearTimeout(t);if(c===el)return;c=el;var g=G[+el.dataset.g];if(!g)return;p.innerHTML=card(g);p.classList.add('on');var r=el.getBoundingClientRect();p.style.left=Math.max(8,Math.min(r.left+r.width/2-p.offsetWidth/2,innerWidth-p.offsetWidth-8))+'px';p.style.top=(r.bottom+8+p.offsetHeight>innerHeight-8?r.top-p.offsetHeight-8:r.bottom+8)+'px'}function hide(){t=setTimeout(function(){p.classList.remove('on');c=null},140)}document.addEventListener('mouseover',function(ev){var h=ev.target.closest&&ev.target.closest('.hv');if(h)show(h)});document.addEventListener('mouseout',function(ev){if(ev.target.closest&&ev.target.closest('.hv'))hide()});document.addEventListener('click',function(ev){var h=ev.target.closest&&ev.target.closest('.hv');if(h){show(h)}else if(!p.contains(ev.target)){p.classList.remove('on');c=null}});addEventListener('scroll',function(){p.classList.remove('on');c=null},{passive:true});document.querySelectorAll('[data-jump]').forEach(function(a){a.addEventListener('click',function(ev){ev.preventDefault();var id=a.dataset.jump;var el=document.getElementById(id)||document.getElementById('${anchor('')}'+id);if(el)el.scrollIntoView({behavior:'smooth'})})})})();`;
    const title = `${d.number != null ? `Tema ${d.number} – ` : ''}${d.title || tema.title}`;
    const html = `<!doctype html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(title)}</title><style>body{margin:0;background:#f3f2ef}.t2w{display:block}.t2w .paper{margin:24px auto}${T2W_CSS}</style></head><body><div class="t2w">${clone.outerHTML}</div><script>${script}<\/script></body></html>`;
    await download(`${title.replace(/[^\p{L}\p{N} ._-]+/gu, '').trim() || 'tema'}.html`, html, 'text/html');
  }

  drawPaper();
  drawToc();
  observe();
  const reobserve = new MutationObserver(debounce(observe, 300));
  reobserve.observe(paper, { childList: true });

  return {
    update,
    destroy() { io.disconnect(); reobserve.disconnect(); pop.remove(); body.removeEventListener('scroll', onScroll); },
  };
}
