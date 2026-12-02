// Pieces shared by several views: subject editor, mastery, status dots.
import { h, modal } from '../util.js';
import { store } from '../store/index.js';
import { COLORS } from '../app.js';
import { mastery } from '../lib/srs.js';
import { plan, isPlanLimit } from '../plan.js';

export function subjectForm(subject = {}) {
  return modal((close) => {
    const name = h('input', { type: 'text', value: subject.name || '', placeholder: 'Nefrología, Farmacología, Derecho civil…', maxlength: 80 });
    const date = h('input', { type: 'date', value: subject.examDate || '' });
    let color = subject.color || COLORS[Math.floor(Math.random() * 6)];
    const sw = h('div.row', COLORS.map((c) => h('button', {
      type: 'button', 'aria-label': `Color ${c}`, 'aria-pressed': String(c === color),
      style: { width: '30px', height: '30px', borderRadius: '50%', background: c, border: c === color ? '3px solid var(--ink)' : '2px solid var(--line)', cursor: 'pointer' },
      onclick: (e) => { color = c; sw.querySelectorAll('button').forEach((b) => { b.style.border = b === e.currentTarget ? '3px solid var(--ink)' : '2px solid var(--line)'; }); },
    })));
    const err = h('p', { style: { color: 'var(--bad)', margin: 0, fontSize: '13px' } });
    return h('form', { onsubmit: (e) => {
      e.preventDefault();
      if (name.value.trim().length < 2) { err.textContent = 'Escribe el nombre de la asignatura.'; return; }
      close({ ...subject, name: name.value.trim(), examDate: date.value || null, color });
    } },
    h('h2.m-title', subject.id ? 'Editar asignatura' : 'Nueva asignatura'),
    h('div.stack', h('label.field', 'Nombre', name), h('label.field', 'Fecha del examen (opcional)', date), h('div.field', h('span.lbl', 'Color'), sw), err),
    h('div.m-actions', h('button.btn.ghost', { type: 'button', onclick: () => close(null) }, 'Cancelar'), h('button.btn.primary', { type: 'submit' }, subject.id ? 'Guardar' : 'Crear asignatura')));
  });
}

export function planLimitBox(max) {
  return modal((close) => h('div',
    h('h2.m-title', `Tu plan gratuito incluye ${max} asignaturas`),
    h('p.m-body', 'Puedes seguir añadiendo temas sin límite a las que ya tienes. Para otra asignatura, borra una que ya no uses. Los planes con más asignaturas llegan pronto.'),
    h('div.m-actions', h('button.btn.primary', { onclick: () => close(true) }, 'Entendido'))));
}

export async function createSubject() {
  const max = plan().maxSubjects;
  if (Number.isFinite(max) && (await store.subjects()).length >= max) { await planLimitBox(max); return null; }
  const s = await subjectForm();
  if (!s) return null;
  try { return await store.put('subjects', s); }
  catch (e) { if (isPlanLimit(e)) { await planLimitBox(max); return null; } throw e; }
}

export function daysTo(date) {
  if (!date) return null;
  return Math.ceil((new Date(date + 'T09:00:00').getTime() - Date.now()) / 86400000);
}

export function masteryOf(cards) { return Math.round(mastery(cards) * 100); }

export function statusDots(items, temaId) {
  const by = Object.fromEntries(items.filter((i) => i.temaId === temaId).map((i) => [i.kind, i]));
  const lab = { web: 'Web', exam: 'Examen', sim: 'Simulación' };
  return h('div.dots', ['web', 'exam', 'sim'].map((k) => {
    const it = by[k];
    const st = !it ? '' : it.status === 'generating' ? 'generating' : it.status === 'error' ? 'error' : it.source === 'offline' ? '' : 'ready';
    return h('span', { title: `${lab[k]}: ${!it ? 'sin generar' : it.source === 'offline' ? 'vista básica' : it.status}` }, h(`i.dot${st ? '.' + st : ''}`), lab[k]);
  }));
}
