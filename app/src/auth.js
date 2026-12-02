// Accounts through Supabase Auth (GoTrue REST, no SDK): anonymous start, email magic link, Google.
// Without Supabase configured the platform runs in local mode with a single local user.

import { config, cloudEnabled } from './config.js';
import { bus } from './util.js';

const KEY = 'sim.session';
let session = null;

const base = () => config().supabaseUrl.replace(/\/$/, '') + '/auth/v1';
const headers = (token) => ({ apikey: config().supabaseAnonKey, 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) });

function persist(s) {
  session = s;
  try { s ? localStorage.setItem(KEY, JSON.stringify(s)) : localStorage.removeItem(KEY); } catch (e) { /* storage off */ }
  bus.emit('auth', s);
}
function fromTokenResponse(j) {
  return {
    access_token: j.access_token,
    refresh_token: j.refresh_token,
    expires_at: j.expires_at || Math.floor(Date.now() / 1000) + Number(j.expires_in || 3600),
    user: j.user || null,
  };
}

async function gotrue(path, body, method = 'POST', token) {
  const r = await fetch(base() + path, { method, headers: headers(token), body: body ? JSON.stringify(body) : undefined });
  let j = null; try { j = await r.json(); } catch (e) { /* empty */ }
  if (!r.ok) throw new Error(j?.msg || j?.error_description || j?.message || `HTTP ${r.status}`);
  return j;
}

/** Reads tokens left in the URL hash by a magic link or Google sign-in. Call before the router. */
export async function captureRedirect() {
  if (!cloudEnabled()) return false;
  const hash = location.hash.replace(/^#/, '');
  if (!/access_token=/.test(hash) && !/error_description=/.test(hash)) return false;
  const p = new URLSearchParams(hash);
  history.replaceState(null, '', location.pathname + location.search + '#/');
  if (p.get('error_description')) { bus.emit('auth:error', p.get('error_description')); return false; }
  const s = fromTokenResponse({ access_token: p.get('access_token'), refresh_token: p.get('refresh_token'), expires_in: p.get('expires_in'), expires_at: p.get('expires_at') && Number(p.get('expires_at')) });
  try { s.user = await gotrue('/user', null, 'GET', s.access_token); } catch (e) { /* keep tokens */ }
  persist(s);
  return true;
}

export function restore() {
  if (!cloudEnabled()) { session = null; return null; }
  try { session = JSON.parse(localStorage.getItem(KEY) || 'null'); } catch (e) { session = null; }
  return session;
}

export async function token() {
  if (!session) throw new Error('No hay sesión');
  if (session.expires_at - 60 < Date.now() / 1000) {
    try { persist(fromTokenResponse(await gotrue('/token?grant_type=refresh_token', { refresh_token: session.refresh_token }))); }
    catch (e) { persist(null); throw e; }
  }
  return session.access_token;
}

export const current = () => session;
export const user = () => (cloudEnabled() ? session?.user || null : { id: 'local', local: true });
export const isAnonymous = () => !!session?.user?.is_anonymous;

export async function signInAnonymously() { persist(fromTokenResponse(await gotrue('/signup', { data: {} }))); return session; }

export async function sendMagicLink(email) {
  const redirect = location.origin + location.pathname;
  if (session && isAnonymous()) {
    // Keep the anonymous user's data: attach the email to the same account.
    await gotrue('/user', { email }, 'PUT', await token());
    return 'linked';
  }
  await gotrue(`/otp?redirect_to=${encodeURIComponent(redirect)}`, { email, create_user: true });
  return 'sent';
}

export function signInWithGoogle() {
  const redirect = location.origin + location.pathname;
  location.href = `${base()}/authorize?provider=google&redirect_to=${encodeURIComponent(redirect)}`;
}

export async function signOut() {
  try { if (session) await gotrue('/logout', null, 'POST', session.access_token); } catch (e) { /* already gone */ }
  persist(null);
}
