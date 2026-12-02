// exam2radar UI, used both as a workspace pane and as a full page (#/s/:id/radar).
import { h, icon, esc, toast, uid, bus } from '../util.js';
import { store } from '../store/index.js';
import { config } from '../config.js';
import * as ai from '../ai.js';
import { fileToText } from '../lib/pdf.js';
import { cleanPages } from '../lib/text.js';
import { splitQuestions, assignTemas, heatmap, repeated, focus, styleMix, detectYear } from '../lib/radar.js';
import { radarTagPrompt } from '../prompts.js';
import { mastery } from '../lib/srs.js';

export async function radarUI(root, subject, { compact = false, currentTemaId = null } = {}) {
  const id = `${subject.id}-radar`;
  let item = (await store.get('items', id)) || { id, kind: 'radar', subjectId: subject.id, temaId: null, title: `Radar · ${subject.name}`, status: 'ready', data: { exams: [] } };
  let temas = await store.temas(subject.id);
  const tname = (tid) => { const t = temas.find((x) => x.id === tid); return t ? `${t.number != null ? `T${t.number} · ` : ''}${t.title}` : 'Sin tema asignado'; };

  async function save() {
    item.data.summary = heatmap(item.data.exams, temas);
    item = await store.put('items', item);
  }

  async function addFiles(files, status) {
    temas = await store.temas(subject.id);
    for (const f of files) {
      status.textContent = `Leyendo ${f.name}…`;
      try {
        const r = await fileToText(f, { onProgress: (i, n) => { status.textContent = `Leyendo ${f.name}: página ${i} de ${n}`; } });
        const text = cleanPages(r.pages).join('\n');
        const qs = assignTemas(splitQuestions(text), temas);
        if (!qs.length) { toast(`${f.name}: no encontré preguntas numeradas. ¿Es un PDF escaneado?`, 'bad'); continue; }
        item.data.exams.push({ id: uid(), name: f.name, year: detectYear(f.name, text), questions: qs.map(({ text: _t, ...q }) => q) });
        toast(`${f.name}: ${qs.length} preguntas`);
      } catch (e) { toast(`${f.name}: ${e.message}`, 'bad'); }
    }
    status.textContent = '';
    await save(); draw();
  }

  async function aiRetag(btn) {
    btn.disabled = true;
    try {
      const all = item.data.exams.flatMap((e) => e.questions.map((q) => ({ e, q })));
      for (let i = 0; i < all.length; i += 40) {
        btn.textContent = `Etiquetando ${Math.min(i + 40, all.length)}/${all.length}…`;
        const batch = all.slice(i, i + 40);
        const res = await ai.json({ prompt: radarTagPrompt(temas, batch.map((b) => b.q)), maxTokens: 4000, tier: 'quick', task: 'radar', validate: (o) => (Array.isArray(o?.tags) ? [] : ['falta tags']) });
        for (const t of res.tags) {
          const b = batch[t.i]; if (!b) continue;
          b.q.temaId = temas.some((x) => x.id === t.tema) ? t.tema : null;
          b.q.type = t.type; b.q.concept = t.concept; b.q.via = 'ai';
        }
      }
      await save(); toast('Etiquetado revisado con IA');
    } catch (e) { toast(e.message, 'bad'); }
    draw();
  }

  function draw() {
    root.innerHTML = '';
    const exams = item.data.exams;
    const input = h('input', { type: 'file', multiple: true, accept: '.pdf,.txt,.md,.docx', class: 'hide', onchange: () => { addFiles([...input.files], status); input.value = ''; } });
    const status = h('span.muted', { style: { fontSize: '13px' } });
    const head = h('div.row.between', { style: { marginBottom: '14px' } },
      h('div', h('h2', { style: { fontSize: compact ? '18px' : '24px' } }, compact ? `Radar de ${subject.name}` : `Radar de ${subject.name}`),
        h('p.muted', { style: { margin: '2px 0 0', fontSize: '14px' } }, exams.length ? `${exams.length} exámenes · ${item.data.summary?.totalQuestions || 0} preguntas` : 'Sube exámenes de otros años (PDF con texto o .txt).')),
      h('div.row', input, status,
        exams.length && ai.available() ? h('button.btn.sm.ghost', { onclick: (e) => aiRetag(e.currentTarget), html: `${icon('spark', 15)}Revisar temas con IA` }) : null,
        h('button.btn.sm.primary', { onclick: () => input.click(), html: `${icon('up', 15)}Subir exámenes` })));
    root.append(head);
    if (!temas.length) root.append(h('div.callout.warn', h('b.k', 'Antes'), h('span', 'Sube los temas de la asignatura: el radar reparte las preguntas entre tus temas.')));
    if (!exams.length) {
      const drop = h('div.drop', { onclick: () => input.click() }, h('div', { html: icon('radar', 34), style: { color: 'var(--indigo)' } }), h('h3', 'Arrastra aquí exámenes de otros años'),
        h('p.muted', { style: { margin: 0 } }, 'El año se lee del nombre del archivo («Nefro 2019.pdf»). Si el examen tiene apartados por tema («T10)…») o una hoja de respuestas, también se usan.'));
      drop.addEventListener('dragover', (e) => { e.preventDefault(); drop.classList.add('over'); });
      drop.addEventListener('dragleave', () => drop.classList.remove('over'));
      drop.addEventListener('drop', (e) => { e.preventDefault(); drop.classList.remove('over'); addFiles([...e.dataTransfer.files], status); });
      root.append(drop);
      if (config().radarUrl) root.append(h('p.muted', { style: { fontSize: '13px' } }, '¿Exámenes escaneados o fotos? ', h('a', { href: config().radarUrl, target: '_blank', rel: 'noopener' }, 'Usa Radar completo'), ', que los lee con IA.'));
      return;
    }
    const sum = item.data.summary || heatmap(exams, temas);
    store.list('cards', { subjectId: subject.id }).then((cards) => {
      const m = {}; for (const t of temas) m[t.id] = mastery(cards.filter((c) => c.temaId === t.id));
      const f = focus(sum.rows, m, 3);
      if (!f.length) return;
      tonight.append(h('span.lbl', 'Qué estudiar esta noche'), h('div.stack', { style: { gap: '6px', marginTop: '8px' } }, f.map((r, i) => h('a.row.between', { href: `#/t/${r.temaId}`, style: { textDecoration: 'none', color: 'var(--ink)' } },
        h('span', h('b.mono', { style: { color: 'var(--indigo-s)', marginRight: '8px' } }, String(i + 1)), tname(r.temaId)),
        h('span.muted', { style: { fontSize: '13px' } }, `${r.total} preg. · ${Math.round((m[r.temaId] || 0) * 100)} % dominio`)))));
    });
    const tonight = h('div.card.pad');
    root.append(tonight);

    // Ranking
    const ranked = sum.rows.filter((r) => r.temaId);
    const maxY = Math.max(...ranked.map((r) => r.yield), 1);
    root.append(h('h3.sec-t', 'Lo que más cae'), h('div.card.pad.rank', ranked.slice(0, compact ? 6 : 12).map((r, i) => h('div.r',
      h('span.n', String(i + 1)), h('span', { style: { overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', fontWeight: r.temaId === currentTemaId ? 700 : 400 } }, tname(r.temaId)),
      h('div.bar', h('i', { style: { width: `${(r.yield / maxY) * 100}%` } })), h('span.mono', { style: { fontSize: '13px', textAlign: 'right' } }, `${r.total}`)))));

    // Heatmap
    if (sum.years.length) {
      const max = Math.max(1, ...sum.rows.flatMap((r) => sum.years.map((y) => r.counts[y] || 0)));
      const tbl = `<table><thead><tr><th></th>${sum.years.map((y) => `<th class="mono">${y}</th>`).join('')}<th>Total</th></tr></thead><tbody>${sum.rows.map((r) => `<tr><td class="t" title="${esc(tname(r.temaId))}">${esc(tname(r.temaId))}</td>${sum.years.map((y) => {
        const n = r.counts[y] || 0, p = n / max;
        return `<td style="background:${n ? `color-mix(in srgb,var(--indigo) ${Math.round(18 + p * 82)}%,var(--card))` : 'var(--soft)'};color:${p > 0.5 ? '#fff' : 'var(--ink)'}">${n || ''}</td>`;
      }).join('')}<td class="mono" style="font-weight:700">${r.total}</td></tr>`).join('')}</tbody></table>`;
      root.append(h('h3.sec-t', 'Tema × año'), h('div.card.pad', h('div.heat', { html: tbl }),
        h('div.legend', { style: { marginTop: '10px' } }, 'menos', ...[0.1, 0.4, 0.7, 1].map((p) => h('i', { style: { background: `color-mix(in srgb,var(--indigo) ${Math.round(18 + p * 82)}%,var(--card))` } })), 'más preguntas')));
    }

    // Repeated
    const reps = repeated(exams).slice(0, compact ? 4 : 10);
    if (reps.length) {
      root.append(h('h3.sec-t', 'Lo que más se repite'), h('div.stack', reps.map((g) => h('div.qcard',
        h('div.row.between', h('span.chip.on', `${g.size} veces${g.years.length ? ` · ${g.years.join(', ')}` : ''}`), h('span.muted', { style: { fontSize: '12.5px' } }, tname(g.temaId))),
        h('p', { style: { margin: '8px 0 0' } }, g.stem.slice(0, 260))))));
    }

    // Style
    const all = exams.flatMap((e) => e.questions);
    const st = styleMix(all);
    root.append(h('h3.sec-t', 'Cómo pregunta'), h('div.tiles',
      [['negativas (NO / falsa / excepto)', st.negative], ['casos clínicos', st.caseBased], ['con cifras o umbrales', st.numeric]].map(([l, n]) => h('div.card.tile', h('div.n', `${Math.round(n / st.total * 100)} %`), h('div.muted', { style: { fontSize: '13px' } }, l)))));

    // Exams + unassigned
    if (!compact) {
      const un = all.filter((q) => !q.temaId);
      root.append(h('h3.sec-t', 'Exámenes'), h('div.card', exams.map((e) => h('div.tema-row', { style: { gridTemplateColumns: '90px 1fr auto auto' } },
        h('input', { type: 'number', value: e.year || '', placeholder: 'Año', 'aria-label': 'Año', onchange: async (ev) => { e.year = Number(ev.target.value) || null; await save(); draw(); } }),
        h('span', h('span.t', e.name), h('br'), h('span.muted', { style: { fontSize: '13px' } }, `${e.questions.length} preguntas · ${e.questions.filter((q) => q.answer).length} con respuesta`)),
        h('span'),
        h('button.btn.ghost.icon', { 'aria-label': 'Quitar examen', html: icon('trash'), onclick: async () => { item.data.exams = item.data.exams.filter((x) => x !== e); await save(); draw(); } })))));
      if (un.length) {
        root.append(h('h3.sec-t', `Sin tema asignado (${un.length})`), h('div.stack', un.slice(0, 30).map((q) => {
          const sel = h('select', { 'aria-label': 'Asignar tema', style: { maxWidth: '260px' }, onchange: async (ev) => { q.temaId = ev.target.value || null; q.via = 'manual'; await save(); draw(); } },
            h('option', { value: '' }, 'Asignar a…'), temas.map((t) => h('option', { value: t.id }, tname(t.id))));
          return h('div.qcard.row.between', h('span', { style: { flex: 1, minWidth: '200px' } }, q.stem.slice(0, 200)), sel);
        })));
      }
      if (config().radarUrl) root.append(h('p', h('a.btn', { href: config().radarUrl, target: '_blank', rel: 'noopener', html: `${icon('ext', 16)}Abrir Radar completo (lee escaneados, agrupa preguntas con IA)` })));
    }
  }

  draw();
  const off = bus.on('change', async (e) => { if (e.kind === 'temas') { temas = await store.temas(subject.id); } });
  return { destroy: off };
}
