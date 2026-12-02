// Pieces the tool panes share: the generation state screen, the regenerate button and the tutor chat.
import { h, icon, esc, toast, bus } from '../util.js';
import * as ai from '../ai.js';
import * as jobs from '../jobs.js';
import { tutorSystem } from '../prompts.js';

const COPY = {
  web: { what: 'la web del tema', how: 'Claude resume el tema por secciones, con tablas, algoritmos, glosario y autoevaluación.' },
  exam: { what: 'el banco de examen', how: 'Claude escribe ~30 preguntas al estilo de tu facultad (negativas, casos, relacionar, ordenar, abiertas) y tarjetas.' },
  sim: { what: 'la simulación', how: 'Claude diseña un modelo con parámetros que puedes mover, presets de cada entidad y su interpretación.' },
};

/** Screen shown while generating, or when nothing exists yet. */
export function genScreen(kind, { tema, subject, state = 'empty', error, onStart, extra }) {
  const box = h('div.gen');
  if (state === 'generating') {
    const stream = h('div.stream');
    box.append(h('div.spinner'), h('h3', `Generando ${COPY[kind].what}…`), h('p', 'Puedes seguir usando las otras herramientas. Tarda entre 1 y 3 minutos.'), stream,
      h('button.btn.sm.ghost', { onclick: () => jobs.cancel(tema.id, kind) }, 'Cancelar'));
    const off = bus.on('job', (e) => { if (e.temaId === tema.id && e.kind === kind && e.state === 'progress') { const t = jobs.progress(tema.id, kind); stream.textContent = t.slice(-600); } });
    box._off = off;
    return box;
  }
  box.append(h('div', { html: icon(kind === 'web' ? 'web' : kind === 'exam' ? 'exam' : 'sim', 34), style: { color: 'var(--indigo)' } }),
    h('h3', error ? 'No se pudo generar' : `Aún no hay ${COPY[kind].what}`),
    h('p', error || COPY[kind].how));
  if (extra) box.append(extra);
  if (ai.available()) box.append(h('button.btn.primary', { onclick: onStart, html: `${icon('spark')}Generar con ${esc(ai.providerLabel())}` }));
  else box.append(h('p', { style: { fontSize: '13px' } }, 'Necesitas conectar la IA: '), h('a.btn', { href: '#/ajustes' }, 'Conectar IA'));
  return box;
}

export async function start(kind, tema, subject, opts) {
  try { await jobs.generate(kind, tema, subject, opts); }
  catch (e) { toast(e.message, 'bad'); }
}

/** Floating tutor chat bound to a tema. */
export function tutor(container, { tema, subject, context }) {
  if (!ai.available()) return null;
  const log = h('div.tutor-log', h('div.m.sys', 'Pregunta lo que no entiendas de este tema. Respondo con el tema como contexto.'));
  const input = h('input', { type: 'text', placeholder: 'Escribe tu duda…', 'aria-label': 'Pregunta al tutor' });
  const history = [];
  let busy = false;
  const box = h('div.tutor-box.hide', log, h('form', { onsubmit: async (e) => {
    e.preventDefault();
    const q = input.value.trim(); if (!q || busy) return;
    input.value = ''; busy = true;
    log.append(h('div.m.user', q));
    const out = h('div.m.assistant', '…'); log.append(out); log.scrollTop = log.scrollHeight;
    history.push({ role: 'user', content: q });
    try {
      const text = await ai.complete({ system: tutorSystem({ subject: subject.name, tema, extra: context ? context() : '' }), messages: history.slice(-10), maxTokens: 1200, tier: 'quick', task: 'tutor', onText: (t) => { out.textContent = t; log.scrollTop = log.scrollHeight; } });
      out.textContent = text; history.push({ role: 'assistant', content: text });
    } catch (err) { out.textContent = err.message; history.pop(); }
    busy = false;
  } }, input, h('button.btn.primary.sm', { type: 'submit' }, 'Enviar')));
  const btn = h('button.btn.primary', { 'aria-expanded': 'false', html: `${icon('chat')}Tutor`, onclick: () => { const o = box.classList.toggle('hide'); btn.setAttribute('aria-expanded', String(!o)); if (!o) input.focus(); } });
  const wrap = h('div.tutor', box, btn);
  container.append(wrap);
  return { ask(q) { box.classList.remove('hide'); input.value = q; input.focus(); } };
}

export function regenButton(kind, tema, subject, optsFn) {
  if (!ai.available()) return null;
  return h('button.btn.ghost.sm', { title: 'Volver a generar con IA', html: `${icon('spark', 15)}<span>Regenerar</span>`, onclick: async () => {
    if (jobs.isRunning(tema.id, kind)) return;
    start(kind, tema, subject, optsFn ? optsFn() : {});
  } });
}
