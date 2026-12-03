// Boot: config → session → storage backend → AI probe → router.
import { loadConfig, cloudEnabled, config } from './config.js';
import * as auth from './auth.js';
import * as ai from './ai.js';
import { store, openLocal } from './store/index.js';
import { supabaseStore } from './store/supabase.js';
import { initShell, refreshAiChip, setCrumbs, go } from './app.js';
import { bus, toast } from './util.js';
import { loadPlan } from './plan.js';
import './assets.js'; // registers picture clean-up when temas are deleted

const routes = [
  [/^\/entrar$/, () => import('./views/login.js')],
  [/^\/$/, () => import('./views/mochila.js')],
  [/^\/repasar(?:\/([\w-]+))?$/, () => import('./views/review.js'), ['subjectId']],
  [/^\/ajustes$/, () => import('./views/settings.js')],
  [/^\/sesion$/, () => import('./views/sesion.js')],
  [/^\/nuevo(?:\/([\w-]+))?$/, () => import('./views/intake.js'), ['subjectId']],
  [/^\/s\/([\w-]+)$/, () => import('./views/subject.js'), ['subjectId']],
  [/^\/s\/([\w-]+)\/radar$/, () => import('./views/radar-page.js'), ['subjectId']],
  [/^\/t\/([\w-]+)$/, () => import('./views/workspace.js'), ['temaId']],
];

let cleanup = null;
let renderId = 0;

async function route() {
  const path = (location.hash.replace(/^#/, '') || '/').split('?')[0];
  const query = Object.fromEntries(new URLSearchParams(location.hash.split('?')[1] || ''));
  if (cloudEnabled() && !auth.current() && path !== '/entrar') return go('/entrar');
  const id = ++renderId;
  if (cleanup) { try { cleanup(); } catch (e) { console.error(e); } cleanup = null; }
  const view = document.getElementById('view');
  for (const [re, load, names = []] of routes) {
    const m = re.exec(path);
    if (!m) continue;
    const params = { ...query };
    names.forEach((n, i) => { if (m[i + 1]) params[n] = m[i + 1]; });
    try {
      const mod = await load();
      if (id !== renderId) return;
      view.innerHTML = '';
      document.body.dataset.view = path.split('/')[1] || 'home';
      setCrumbs([]);
      cleanup = (await mod.render(view, params)) || null;
      view.focus({ preventScroll: true });
    } catch (e) {
      console.error(e);
      view.innerHTML = '';
      const p = document.createElement('div'); p.className = 'page empty';
      p.innerHTML = '<h2>Algo ha fallado</h2><p></p><a class="btn primary" href="#/">Volver a mi mochila</a>';
      p.querySelector('p').textContent = e.message || String(e);
      view.append(p);
    }
    return;
  }
  go('/');
}

async function chooseBackend() {
  if (cloudEnabled() && auth.current()) {
    const cloud = supabaseStore({ url: config().supabaseUrl, anonKey: config().supabaseAnonKey, getToken: auth.token, userId: () => auth.current()?.user?.id });
    try { await cloud.ping(); store.use(cloud); loadPlan(); return; }
    catch (e) {
      console.warn('Cloud store unavailable', e);
      toast('La nube no responde: trabajas en este dispositivo hasta que vuelva.', 'bad');
    }
  }
  store.use(await openLocal());
}

async function boot() {
  await loadConfig();
  initShell();
  await auth.captureRedirect();
  auth.restore();
  await chooseBackend();
  bus.on('auth', async () => { await chooseBackend(); refreshAiChip(); route(); });
  bus.on('auth:error', (m) => toast(m, 'bad'));
  bus.on('ai', refreshAiChip);
  window.addEventListener('hashchange', route);
  route();
  ai.probe().then(refreshAiChip);
  // Theme preference
  try { const t = localStorage.getItem('simTheme'); if (t) document.documentElement.dataset.theme = t; } catch (e) { /* */ }
}

window.__simulario = { store, ai, auth, go };
boot();
