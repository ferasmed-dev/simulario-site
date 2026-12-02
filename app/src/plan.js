// The signed-in account's plan: subject limit and today's allowance on Simulario's AI (public.platform_status).
// Local mode (no Supabase): no limits.
import { config, cloudEnabled } from './config.js';
import * as auth from './auth.js';
import { bus } from './util.js';

let status = null;

export const plan = () => status || { local: !cloudEnabled(), isAdmin: false, maxSubjects: Infinity, aiDailyLimit: 0, aiRemaining: 0 };

export async function loadPlan() {
  if (!cloudEnabled() || !auth.current()) { status = null; return plan(); }
  try {
    const r = await fetch(config().supabaseUrl.replace(/\/$/, '') + '/rest/v1/rpc/platform_status', {
      method: 'POST',
      headers: { apikey: config().supabaseAnonKey, Authorization: `Bearer ${await auth.token()}`, 'content-type': 'application/json' },
      body: '{}',
    });
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    const [s] = await r.json();
    status = { local: false, isAdmin: !!s.is_admin, maxSubjects: Number(s.max_subjects), aiDailyLimit: Number(s.ai_daily_limit), aiRemaining: Number(s.ai_remaining) };
  } catch (e) {
    console.warn('platform_status unavailable', e);
    status = { local: false, isAdmin: false, maxSubjects: 2, aiDailyLimit: 0, aiRemaining: 0 };
  }
  bus.emit('ai');
  return status;
}

/** Database refusal for the subject limit → friendly message. */
export const isPlanLimit = (e) => /plan_limit/.test(e?.message || '');
