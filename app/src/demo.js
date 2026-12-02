// «Ver un ejemplo»: a Nefrología subject with two temas and everything generated, so a new student sees the
// whole platform before uploading anything. Content lives in data/ (banks from tema2exam, demo web/sim/radar).
import { store } from './store/index.js';
import { keywords } from './lib/text.js';
import { splitQuestions, assignTemas, heatmap } from './lib/radar.js';
import { uid } from './util.js';

const get = async (p) => (await fetch(new URL(`../data/${p}`, import.meta.url))).json();
const clean = (notes) => notes.replace(/^Apuntes del Tema \d+[^:]*:\s*/, '');

export async function loadDemo() {
  const [b10, b12, w10, w12, s10, exams] = await Promise.all([
    get('nefro-t10.bank.json'), get('nefro-t12.bank.json'), get('demo/t10.web.json'), get('demo/t12.web.json'), get('demo/t10.sim.json'), get('demo/radar-exams.json'),
  ]);
  const subject = await store.put('subjects', { name: 'Nefrología (ejemplo)', color: '#4B3FE0', examDate: new Date(Date.now() + 21 * 86400000).toISOString().slice(0, 10), demo: true });
  const temas = [];
  for (const [bank, web, sim] of [[b10, w10, s10], [b12, w12, null]]) {
    const text = `${web.overview}\n\n${clean(bank.notes)}\n\n${web.sections.map((s) => `${s.title}\n${s.summary}`).join('\n\n')}`;
    const t = await store.put('temas', { subjectId: subject.id, number: bank.tema.number, title: bank.tema.title, slug: bank.tema.id, text, pages: 1, keywords: keywords(text, 30), source: { fileName: 'ejemplo' }, demo: true });
    temas.push(t);
    const base = { temaId: t.id, subjectId: subject.id, title: t.title, status: 'ready', source: 'demo' };
    await store.put('items', { ...base, id: `${t.id}-web`, kind: 'web', data: web });
    await store.put('items', { ...base, id: `${t.id}-exam`, kind: 'exam', opts: { style: 'exam' }, data: { ...bank, subject: subject.name, source: 'Simulario', notes: clean(bank.notes) } });
    if (sim) await store.put('items', { ...base, id: `${t.id}-sim`, kind: 'sim', data: sim });
  }
  const parsed = Object.entries(exams).map(([name, text]) => ({ id: uid(), name, year: Number(/20\d{2}/.exec(name)[0]), questions: assignTemas(splitQuestions(text), temas).map(({ text: _t, ...q }) => q) }));
  await store.put('items', { id: `${subject.id}-radar`, kind: 'radar', subjectId: subject.id, temaId: null, title: `Radar · ${subject.name}`, status: 'ready', source: 'demo', data: { exams: parsed, summary: heatmap(parsed, temas) } });
  return subject;
}
