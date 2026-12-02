import { h, icon, toast } from '../util.js';
import * as auth from '../auth.js';
import { cloudEnabled } from '../config.js';
import { go } from '../app.js';

export async function render(el) {
  if (!cloudEnabled() || auth.current()) return go('/');
  const email = h('input', { type: 'email', placeholder: 'tu@correo.com', autocomplete: 'email', required: true });
  const msg = h('p.muted', { style: { margin: 0, fontSize: '13px' } });
  const busy = (b, btn) => { btn.disabled = b; };

  const anon = h('button.btn.primary', { onclick: async (e) => {
    busy(true, e.currentTarget);
    try { await auth.signInAnonymously(); go('/'); } catch (err) { toast(err.message, 'bad'); busy(false, e.target); }
  } }, 'Empezar sin cuenta');
  const magic = h('form', { onsubmit: async (e) => {
    e.preventDefault();
    const b = e.currentTarget.querySelector('button'); busy(true, b);
    try { await auth.sendMagicLink(email.value.trim()); msg.textContent = 'Te hemos enviado un enlace. Ábrelo en este dispositivo para entrar.'; }
    catch (err) { msg.textContent = err.message; }
    busy(false, b);
  }, style: { display: 'grid', gap: '8px' } }, email, h('button.btn', { type: 'submit' }, 'Entrar con enlace por correo'));
  const google = h('button.btn', { onclick: () => auth.signInWithGoogle(), html: `<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path fill="#4285F4" d="M22.5 12.3c0-.8-.1-1.5-.2-2.3H12v4.3h5.9a5 5 0 01-2.2 3.3v2.7h3.5c2.1-1.9 3.3-4.7 3.3-8z"/><path fill="#34A853" d="M12 23c3 0 5.4-1 7.2-2.7l-3.5-2.7c-1 .7-2.2 1-3.7 1-2.9 0-5.3-1.9-6.2-4.5H2.2v2.8A11 11 0 0012 23z"/><path fill="#FBBC05" d="M5.8 14.1a6.6 6.6 0 010-4.2V7.1H2.2a11 11 0 000 9.8z"/><path fill="#EA4335" d="M12 5.4c1.6 0 3.1.6 4.2 1.7l3.1-3.1A11 11 0 002.2 7.1l3.6 2.8C6.7 7.3 9.1 5.4 12 5.4z"/></svg>Continuar con Google` });

  el.append(h('div.login',
    h('div.art',
      h('span.lbl', { style: { color: '#3DDCB0' } }, 'El futuro de aprender'),
      h('h1', 'Sube un tema. Estúdialo de tres formas.'),
      h('p', 'Simulario convierte tus apuntes en una web para entenderlos, un examen para ponerte a prueba y una simulación para verlos funcionar. Todo queda en tu mochila.'),
      h('div.tools3',
        h('div', { html: `${icon('web', 22)}<span><b>tema2web</b> · el tema, resumido y navegable</span>` }),
        h('div', { html: `${icon('exam', 22)}<span><b>tema2exam</b> · preguntas como las de tu facultad</span>` }),
        h('div', { html: `${icon('sim', 22)}<span><b>tema2simulation</b> · mueve parámetros y mira qué pasa</span>` }),
        h('div', { html: `${icon('radar', 22)}<span><b>exam2radar</b> · lo que más cae en tus exámenes</span>` }))),
    h('div.form', h('div',
      h('h2', { style: { fontSize: '24px' } }, 'Entra en tu mochila'),
      h('p.muted', { style: { margin: '0 0 6px' } }, 'Sin cuenta puedes empezar ya; guarda tu correo cuando quieras para no perder nada.'),
      anon, h('div.or', 'o'), google, magic, msg,
      h('p.muted', { style: { fontSize: '12px', marginTop: '10px' } }, 'Al entrar aceptas la ', h('a', { href: '../privacidad/' }, 'política de privacidad'), '. Herramienta docente · no apta para uso clínico.'))),
  ));
}
