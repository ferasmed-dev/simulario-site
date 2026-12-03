// AI adapter. Four ways to reach Claude, picked automatically (or in Ajustes):
//   artifact — running inside Claude: the viewer's own Claude answers (no cost to Simulario)
//   edge     — Supabase Edge Function `platform-ai`: Simulario's key, per-user daily quota (backend/)
//   byok     — the student's own Anthropic API key, kept only in this browser
//   none     — the platform still works: banks, demo content, offline web view, simulator catalogue, radar
// Everything returns plain text; ai.json() adds JSON extraction, validation and one repair round.

import { config, cloudEnabled } from './config.js';
import * as auth from './auth.js';
import { plan } from './plan.js';

const PREF = 'sim.ai';
let sampleFn = null;
let probed = false;

export function prefs() {
  try { return { provider: 'auto', key: '', ...JSON.parse(localStorage.getItem(PREF) || '{}') }; } catch (e) { return { provider: 'auto', key: '' }; }
}
export function setPrefs(p) { try { localStorage.setItem(PREF, JSON.stringify({ ...prefs(), ...p })); } catch (e) { /* storage off */ } }

/** Probe the artifact capability once (resolves null outside Claude). */
export async function probe() {
  if (probed) return;
  probed = true;
  try {
    if (window.claude?.use) sampleFn = await Promise.race([window.claude.use('sample'), new Promise((r) => setTimeout(() => r(null), 4000))]);
  } catch (e) { sampleFn = null; }
}

function edgeReady() { return cloudEnabled() && config().aiEdge && !!auth.current() && plan().aiDailyLimit > 0; }

/** Which provider would run now, or null. */
export function provider() {
  const p = prefs();
  const can = { artifact: !!sampleFn, edge: edgeReady(), byok: !!p.key };
  if (p.provider !== 'auto') return can[p.provider] ? p.provider : null;
  return ['artifact', 'edge', 'byok'].find((k) => can[k]) || null;
}
export const available = () => !!provider();
export const providerLabel = (p = provider()) => ({ artifact: 'Claude (en esta ventana)', edge: 'Simulario', byok: 'Tu clave de Anthropic' }[p] || 'Sin IA');

/* ---------- transports ---------- */

async function viaArtifact({ system, messages, onText, signal, tier }) {
  const msgs = messages.map((m) => ({ ...m }));
  msgs[0] = { role: 'user', content: (system ? system + '\n\n---\n\n' : '') + msgs[0].content };
  try {
    const r = await sampleFn(msgs, { cache: false, signal, modelTier: tier === 'quick' ? 'quick' : tier === 'complex' ? 'complex' : 'default', onText: onText ? ({ text }) => onText(text) : undefined });
    return r.text;
  } catch (e) {
    const err = new Error(e?.code === 'rate_limited' ? 'Claude está ocupado; espera un momento y vuelve a intentarlo.' : e?.message || 'No se pudo usar Claude.');
    err.code = e?.code; err.partial = e?.text; throw err;
  }
}

async function streamAnthropic(resp, onText) {
  const reader = resp.body.getReader();
  const dec = new TextDecoder();
  let buf = '', text = '', usage = {}, stop = null;
  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    buf += dec.decode(value, { stream: true });
    let i;
    while ((i = buf.indexOf('\n\n')) >= 0) {
      const chunk = buf.slice(0, i); buf = buf.slice(i + 2);
      const data = chunk.split('\n').filter((l) => l.startsWith('data:')).map((l) => l.slice(5).trim()).join('');
      if (!data) continue;
      let ev; try { ev = JSON.parse(data); } catch (e) { continue; }
      if (ev.type === 'content_block_delta' && ev.delta?.type === 'text_delta') { text += ev.delta.text; onText && onText(text); }
      else if (ev.type === 'message_delta') { usage = { ...usage, ...ev.usage }; stop = ev.delta?.stop_reason || stop; }
      else if (ev.type === 'message_start') usage = { ...ev.message?.usage };
      else if (ev.type === 'error') throw new Error(ev.error?.message || 'Error de la API');
    }
  }
  return { text, usage, stop };
}

async function viaByok({ system, messages, maxTokens, onText, signal, tier }) {
  const p = prefs();
  const r = await fetch('https://api.anthropic.com/v1/messages', {
    method: 'POST', signal,
    headers: { 'content-type': 'application/json', 'x-api-key': p.key, 'anthropic-version': '2023-06-01', 'anthropic-dangerous-direct-browser-access': 'true' },
    body: JSON.stringify({ model: tier === 'quick' ? config().quickModel : config().model, max_tokens: maxTokens, system, messages, stream: true }),
  });
  if (!r.ok) {
    let msg = `HTTP ${r.status}`; try { msg = (await r.json()).error?.message || msg; } catch (e) { /* */ }
    throw new Error(r.status === 401 ? 'La clave de Anthropic no es válida.' : msg);
  }
  const out = await streamAnthropic(r, onText);
  if (out.stop === 'max_tokens') { const e = new Error('La respuesta se cortó por longitud.'); e.partial = out.text; e.code = 'max_tokens'; throw e; }
  return out.text;
}

async function viaEdge({ system, messages, maxTokens, onText, signal, tier, task, parent, meta }) {
  const url = config().supabaseUrl.replace(/\/$/, '') + '/functions/v1/platform-ai';
  const r = await fetch(url, {
    method: 'POST', signal,
    headers: { 'content-type': 'application/json', apikey: config().supabaseAnonKey, Authorization: `Bearer ${await auth.token()}` },
    body: JSON.stringify({ task, system, messages, max_tokens: maxTokens, tier, ...(parent != null ? { parent } : {}) }),
  });
  if (r.status === 429) { const j = await r.json().catch(() => ({})); const e = new Error(j.message || 'Has llegado al límite diario de IA. Vuelve mañana o usa tu propia clave en Ajustes.'); e.code = j.code || 'quota'; throw e; }
  if (!r.ok) { const j = await r.json().catch(() => ({})); const e = new Error(j.message || `HTTP ${r.status}`); e.code = j.code; e.status = r.status; throw e; }
  // the charged call of a multi-part job (tema2web's outline) is the parent of its free parts
  if (meta && r.headers.get('x-ai-usage-id')) meta.usageId = Number(r.headers.get('x-ai-usage-id')) || null;
  const out = await streamAnthropic(r, onText);
  if (out.stop === 'max_tokens') { const e = new Error('La respuesta se cortó por longitud.'); e.partial = out.text; e.code = 'max_tokens'; throw e; }
  return out.text;
}

/**
 * complete({ system, messages | prompt, maxTokens, tier: 'quick'|'default'|'complex', task, onText, signal, parent, meta }) → text
 * parent: usage id of the charged call a free part belongs to (edge only); meta: object that receives { usageId }.
 */
export async function complete(o) {
  const p = provider();
  if (!p) { const e = new Error('No hay IA conectada. Añade tu clave en Ajustes o abre Simulario dentro de Claude.'); e.code = 'no_ai'; throw e; }
  const args = { maxTokens: 16000, tier: 'default', task: 'chat', ...o, messages: o.messages || [{ role: 'user', content: o.prompt }] };
  if (p === 'artifact') return viaArtifact(args);
  if (p === 'edge') return viaEdge(args);
  return viaByok(args);
}

/** Pull the first complete JSON object out of a model answer (tolerates fences and prose). */
export function extractJSON(text) {
  const s = String(text || '').replace(/^```(?:json)?\s*/m, '').replace(/```\s*$/m, '');
  const start = s.indexOf('{');
  if (start < 0) throw new Error('La respuesta no contiene JSON.');
  let depth = 0, inStr = false, escp = false;
  for (let i = start; i < s.length; i++) {
    const c = s[i];
    if (inStr) { if (escp) escp = false; else if (c === '\\') escp = true; else if (c === '"') inStr = false; continue; }
    if (c === '"') inStr = true;
    else if (c === '{') depth++;
    else if (c === '}' && --depth === 0) return JSON.parse(s.slice(start, i + 1));
  }
  throw new Error('El JSON de la respuesta está incompleto.');
}

/**
 * json({ system, prompt, validate(obj) → string[] errors, onText, ... }) → object
 * One repair round: if parsing or validation fails, the errors go back to Claude with its answer.
 */
export async function json(o) {
  const messages = [{ role: 'user', content: o.prompt }];
  let text = await complete({ ...o, messages });
  // repairing a charged multi-part call (tema2web outline) is one of its free parts, not a second charge
  const repair = o.task === 'web' && o.meta?.usageId ? { task: 'web_part', parent: o.meta.usageId, meta: undefined } : {};
  for (let round = 0; round < 2; round++) {
    let obj = null, errs = [];
    try { obj = extractJSON(text); errs = o.validate ? o.validate(obj) : []; } catch (e) { errs = [e.message]; }
    if (!errs.length) return obj;
    if (round === 1) { const e = new Error('La IA devolvió un resultado no válido: ' + errs.slice(0, 3).join('; ')); e.code = 'invalid'; throw e; }
    messages.push({ role: 'assistant', content: text.slice(0, 60000) });
    messages.push({ role: 'user', content: `El JSON tiene estos problemas:\n- ${errs.slice(0, 12).join('\n- ')}\n\nDevuelve el objeto JSON COMPLETO corregido, sin texto alrededor.` });
    text = await complete({ ...o, ...repair, messages });
  }
  return null;
}
