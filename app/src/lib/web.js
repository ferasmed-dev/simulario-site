// tema2web content model `simulario/web@1`: validation and an offline builder that structures the raw tema text
// when no AI is connected (sections, bullet points and key sentences — no invented content).

import { sections as splitSections, keywords } from './text.js';

export const BLOCKS = ['points', 'table', 'callout', 'steps', 'formula', 'compare', 'mnemonic'];

export function validateWeb(w) {
  const e = [];
  if (!w || w.schema !== 'simulario/web@1') return ['schema debe ser "simulario/web@1"'];
  if (!w.title) e.push('falta title');
  if (!Array.isArray(w.sections) || w.sections.length < 2) e.push('sections necesita al menos 2 secciones');
  const ids = new Set();
  for (const [i, s] of (w.sections || []).entries()) {
    if (!s.id || ids.has(s.id)) e.push(`sections[${i}].id falta o está repetido`); ids.add(s.id);
    if (!s.title) e.push(`sections[${i}] sin title`);
    for (const [j, b] of (s.blocks || []).entries()) {
      const at = `sections[${i}].blocks[${j}]`;
      if (!BLOCKS.includes(b.type)) { e.push(`${at}.type «${b.type}» no válido (${BLOCKS.join(', ')})`); continue; }
      if ((b.type === 'points' || b.type === 'steps') && !(Array.isArray(b.items) && b.items.length)) e.push(`${at} sin items`);
      if (b.type === 'table') {
        if (!Array.isArray(b.columns) || !Array.isArray(b.rows) || !b.rows.length) e.push(`${at} tabla sin columns/rows`);
        else b.rows.forEach((r, k) => { if (!Array.isArray(r) || r.length !== b.columns.length) e.push(`${at}.rows[${k}] no tiene ${b.columns.length} celdas`); });
      }
      if ((b.type === 'callout' || b.type === 'mnemonic') && !b.text) e.push(`${at} sin text`);
      if (b.type === 'formula' && !b.expr) e.push(`${at} sin expr`);
      if (b.type === 'compare' && !(Array.isArray(b.items) && b.items.length >= 2)) e.push(`${at} compare necesita 2+ items`);
    }
    for (const [j, c] of (s.check || []).entries()) if (!c.q || !c.a) e.push(`sections[${i}].check[${j}] necesita q y a`);
  }
  for (const [i, g] of (w.glossary || []).entries()) if (!g.term || !g.def) e.push(`glossary[${i}] necesita term y def`);
  return e;
}

const firstSentences = (t, n = 2) => (String(t).replace(/\s+/g, ' ').match(/[^.!?]+[.!?]+/g) || [String(t).slice(0, 240)]).slice(0, n).join(' ').trim();

/** Deterministic web from raw text: keeps the author's own words, never adds facts. */
export function offlineWeb(tema) {
  const secs = splitSections(tema.text || '').slice(0, 40);
  return {
    schema: 'simulario/web@1',
    generatedBy: 'offline',
    title: tema.title,
    subtitle: 'Vista estructurada del texto original. Conecta la IA para el resumen completo.',
    overview: firstSentences(secs.find((s) => s.text.length > 120)?.text || tema.text || '', 3),
    sections: secs.map((s, i) => {
      const lines = s.text.split('\n').map((l) => l.trim()).filter(Boolean);
      const bullets = lines.filter((l) => /^[•\-–·▪●*]/.test(l)).map((l) => l.replace(/^[•\-–·▪●*]\s*/, ''));
      const prose = lines.filter((l) => !/^[•\-–·▪●*]/.test(l)).join(' ');
      const blocks = [];
      if (bullets.length) blocks.push({ type: 'points', items: bullets.slice(0, 30) });
      if (prose.length > 200) blocks.push({ type: 'points', items: (prose.match(/[^.!?]+[.!?]+/g) || [prose]).map((x) => x.trim()).filter((x) => x.length > 25).slice(0, 14) });
      return { id: `s${i + 1}`, title: s.title, summary: bullets.length && prose.length < 200 ? prose : firstSentences(prose || bullets.join('. '), 2), blocks, check: [] };
    }),
    glossary: [],
    highYield: keywords(tema.text || '', 12),
  };
}
