// Ajustes: account, AI connection, appearance, and the student's data (export / import / delete).
import { h, icon, toast, download, confirmBox, bus } from '../util.js';
import { store, openLocal } from '../store/index.js';
import { setCrumbs, go, refreshAiChip } from '../app.js';
import { cloudEnabled, config } from '../config.js';
import * as auth from '../auth.js';
import * as ai from '../ai.js';
import { plan } from '../plan.js';

export async function render(el) {
  setCrumbs([{ label: 'Mi mochila', href: '/' }, { label: 'Ajustes' }]);
  const page = h('div.page', { style: { maxWidth: '760px' } });
  el.append(page);
  const prof = (await store.pref('profile', null)) || {};
  const draw = () => {
    page.innerHTML = '';
    page.append(h('div.page-h', h('div', h('h1', 'Ajustes'))));

    // Account
    const u = auth.user();
    const acct = h('div.card.pad.stack', h('h3', 'Cuenta'));
    if (!cloudEnabled()) {
      acct.append(h('p.muted', { style: { margin: 0 } }, 'Modo local: tu mochila se guarda en este navegador. Exporta una copia de vez en cuando (abajo).'));
    } else if (auth.isAnonymous()) {
      const email = h('input', { type: 'email', placeholder: 'tu@correo.com' });
      acct.append(h('p.muted', { style: { margin: 0 } }, 'Estás sin cuenta. Añade tu correo para no perder tu mochila y abrirla en otros dispositivos.'),
        h('form.row', { onsubmit: async (e) => { e.preventDefault(); try { await auth.sendMagicLink(email.value.trim()); toast('Revisa tu correo para confirmar.'); } catch (err) { toast(err.message, 'bad'); } } }, h('div', { style: { flex: 1 } }, email), h('button.btn.primary', { type: 'submit' }, 'Guardar mi mochila')));
    }
    if (cloudEnabled() && auth.current()) {
      const p = plan();
      acct.append(h('p.muted', { style: { margin: 0, fontSize: '14px' } }, p.isAdmin
        ? `Cuenta de administración: asignaturas sin límite e IA de Simulario (${String(p.aiRemaining).replace('.', ',')} unidades hoy).`
        : `Plan gratuito: hasta ${p.maxSubjects} asignaturas y temas sin límite.${p.aiDailyLimit > 0 ? ` IA de Simulario: ${String(p.aiRemaining).replace('.', ',')} de ${p.aiDailyLimit} unidades hoy.` : ''}`));
    }
    if (cloudEnabled() && !auth.isAnonymous()) {
      acct.append(h('div.row.between', h('span', h('b', u?.email || 'Cuenta'), h('br'), h('span.muted', { style: { fontSize: '13px' } }, `Datos en la nube (${store.backend === 'cloud' ? 'sincronizado' : 'sin conexión: guardando en este dispositivo'})`)),
        h('button.btn', { onclick: async () => { await auth.signOut(); go('/entrar'); } }, 'Cerrar sesión')));
    }
    page.append(acct);

    // Profile: name and course shown on Mi mochila
    const nameIn = h('input', { type: 'text', value: prof.name || '', placeholder: 'Tu nombre', maxlength: 60 });
    const courseIn = h('input', { type: 'text', value: prof.course || '', placeholder: '4º de Medicina', maxlength: 60 });
    const uniIn = h('input', { type: 'text', value: prof.university || '', placeholder: 'Opcional', maxlength: 80 });
    page.append(h('form.card.pad.stack', { style: { marginTop: '16px' }, onsubmit: async (e) => { e.preventDefault(); Object.assign(prof, { name: nameIn.value.trim(), course: courseIn.value.trim(), university: uniIn.value.trim() }); await store.setPref('profile', prof); toast('Perfil guardado'); } },
      h('h3', 'Perfil'),
      h('div.row', { style: { alignItems: 'end' } }, h('label.field', { style: { flex: '1 1 180px' } }, 'Cómo te llamamos', nameIn), h('label.field', { style: { flex: '1 1 160px' } }, 'Curso o carrera', courseIn), h('label.field', { style: { flex: '1 1 180px' } }, 'Universidad', uniIn), h('button.btn', { type: 'submit' }, 'Guardar')),
      h('p.muted', { style: { margin: 0, fontSize: '12.5px' } }, 'Tu nombre sale en la cabecera de tus webs de tema («Apuntes de …»). La universidad solo aparece si la pones aquí.')));

    // AI
    const p = ai.prefs();
    const key = h('input', { type: 'password', value: p.key, placeholder: 'sk-ant-…', autocomplete: 'off' });
    const opts = [['auto', 'Automático'], ['artifact', 'Claude (si abres Simulario dentro de Claude)'], ['edge', 'Simulario (cuota diaria gratuita)'], ['byok', 'Mi clave de Anthropic']];
    const sel = h('select', { onchange: () => { ai.setPrefs({ provider: sel.value }); refreshAiChip(); bus.emit('ai'); draw(); } }, opts.map(([v, l]) => h('option', { value: v, selected: p.provider === v }, l)));
    page.append(h('div.card.pad.stack', { style: { marginTop: '16px' } },
      h('div.row.between', h('h3', 'Inteligencia artificial'), h('span.chip' + (ai.available() ? '.ok' : '.warn'), ai.available() ? `Activa · ${ai.providerLabel()}` : 'Sin conectar')),
      h('p.muted', { style: { margin: 0, fontSize: '14px' } }, 'La IA genera la web, el examen y la simulación de cada tema y responde en el tutor. Sin ella puedes usar bancos ya hechos, la vista básica del tema, los simuladores publicados y el radar.'),
      h('label.field', 'Usar', sel),
      h('label.field', 'Tu clave de Anthropic (se guarda solo en este navegador)', h('div.row', h('div', { style: { flex: 1 } }, key),
        h('button.btn', { onclick: async () => { ai.setPrefs({ key: key.value.trim() }); refreshAiChip(); bus.emit('ai'); toast(key.value.trim() ? 'Clave guardada en este navegador' : 'Clave borrada'); draw(); } }, 'Guardar'))),
      h('p.muted', { style: { margin: 0, fontSize: '12.5px' } }, 'Con tu clave pagas tú el uso directamente a Anthropic (unos céntimos por tema). ', h('a', { href: 'https://console.anthropic.com/settings/keys', target: '_blank', rel: 'noopener' }, 'Crear una clave')),
      cloudEnabled() && !config().aiEdge ? h('p.muted', { style: { margin: 0, fontSize: '12.5px' } }, 'La cuota gratuita de Simulario aún no está activada en este servidor.') : null));

    // Appearance
    let theme = ''; try { theme = localStorage.getItem('simTheme') || ''; } catch (e) { /* */ }
    const seg = h('div.seg', [['', 'Automático'], ['light', 'Claro'], ['dark', 'Noche']].map(([v, l]) => h('button', { 'aria-pressed': String(theme === v), onclick: () => {
      try { v ? localStorage.setItem('simTheme', v) : localStorage.removeItem('simTheme'); } catch (e) { /* */ }
      if (v) document.documentElement.dataset.theme = v; else delete document.documentElement.dataset.theme;
      draw();
    } }, l)));
    page.append(h('div.card.pad.stack', { style: { marginTop: '16px' } }, h('h3', 'Apariencia'), seg));

    // Data
    const file = h('input', { type: 'file', accept: '.json', class: 'hide', onchange: async () => {
      try { const n = await store.restore(JSON.parse(await file.files[0].text())); toast(`${n} elementos importados`); } catch (e) { toast(e.message, 'bad'); }
      file.value = '';
    } });
    const data = h('div.card.pad.stack', { style: { marginTop: '16px' } }, h('h3', 'Tus datos'),
      h('p.muted', { style: { margin: 0, fontSize: '14px' } }, 'Todo lo que generas es tuyo. Descárgalo cuando quieras o bórralo.'),
      h('div.row', file,
        h('button.btn', { html: `${icon('file')}Exportar mi mochila`, onclick: async () => { const d = await store.dump(); await download(`simulario-mochila-${new Date().toISOString().slice(0, 10)}.json`, JSON.stringify(d)); } }),
        h('button.btn', { onclick: () => file.click() }, 'Importar'),
        h('button.btn.ghost', { style: { color: 'var(--bad)' }, onclick: async () => { if (await confirmBox('¿Borrar toda tu mochila?', 'Se borran asignaturas, temas, exámenes, simulaciones, radar y repasos. No se puede deshacer.', 'Borrar todo', true)) { await store.wipe(); toast('Mochila vacía'); go('/'); } } }, 'Borrar todo')));
    if (store.backend === 'cloud') {
      data.append(h('button.btn.sm', { style: { justifySelf: 'start' }, onclick: async () => {
        const local = await openLocal();
        const n = (await local.list('subjects')).length;
        if (!n) { toast('No hay nada guardado en este dispositivo.'); return; }
        const dump = { schema: 'simulario/mochila@1' };
        for (const k of ['subjects', 'temas', 'items', 'attempts', 'cards', 'prefs']) dump[k] = await local.list(k);
        const c = await store.restore(dump); toast(`${c} elementos subidos a tu cuenta`);
      } }, 'Subir a mi cuenta lo guardado en este dispositivo'));
    }
    page.append(data);
    page.append(h('p.muted', { style: { fontSize: '12px', marginTop: '24px' } }, 'Simulario · El futuro de aprender. Herramienta docente · no apta para uso clínico.'));
  };
  draw();
}
