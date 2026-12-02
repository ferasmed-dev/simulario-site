// Runtime configuration. Edit config.json (or set window.SIMULARIO_CONFIG before main.js loads).
// With no Supabase values the platform runs in local mode: everything stays in this browser.

const DEFAULTS = {
  supabaseUrl: '',            // https://<ref>.supabase.co
  supabaseAnonKey: '',        // publishable (anon) key — safe in the browser; RLS protects the data
  aiEdge: false,              // true once the platform-ai Edge Function is deployed (server key + per-user quotas)
  radarUrl: '',               // full Radar app (Next.js), e.g. https://radar.simulario.es — linked from exam2radar
  model: 'claude-sonnet-5-5', // model for BYOK and the Edge Function
  quickModel: 'claude-haiku-5-5',
};

let cfg = { ...DEFAULTS };

export async function loadConfig() {
  try {
    const r = await fetch(new URL('../config.json', import.meta.url), { cache: 'no-store' });
    if (r.ok) Object.assign(cfg, await r.json());
  } catch (e) { /* optional file */ }
  if (typeof window !== 'undefined' && window.SIMULARIO_CONFIG) Object.assign(cfg, window.SIMULARIO_CONFIG);
  return cfg;
}

export const config = () => cfg;
export const cloudEnabled = () => !!(cfg.supabaseUrl && cfg.supabaseAnonKey);
