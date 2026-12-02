// Tutor adapter: one interface, several back ends.
//   1. Inside a Claude artifact: window.claude.use("sample")
//   2. On the Simulario platform: POST to window.TEMA2EXAM.tutorUrl  → { text }
//   3. Neither available: returns null and the app hides the chat.
// Contract for (2): request { messages:[{role:"user"|"assistant", content}], system } ; response { text }.

export async function getTutor() {
  const cfg = (typeof window !== 'undefined' && window.TEMA2EXAM) || {};
  if (typeof cfg.tutor === 'function') return cfg.tutor; // [simulario] platform tutor
  if (cfg.tutorUrl) {
    return async (messages, system, onText) => {
      const r = await fetch(cfg.tutorUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...(cfg.tutorHeaders || {}) },
        body: JSON.stringify({ messages, system }),
        credentials: 'include',
      });
      if (!r.ok) throw { code: r.status === 429 ? 'rate_limited' : 'error', message: `HTTP ${r.status}` };
      const j = await r.json();
      onText && onText(j.text || '');
      return j.text || '';
    };
  }
  try {
    if (typeof window !== 'undefined' && window.claude && window.claude.use) {
      const sample = await window.claude.use('sample');
      if (sample) {
        return async (messages, system, onText) => {
          const msgs = messages.slice();
          const last = msgs.pop();
          msgs.push({ role: 'user', content: `${system}\n\nPregunta del alumno: ${last.content}` });
          const r = await sample(msgs, { cache: false, onText: ({ text }) => onText && onText(text) });
          return r.text;
        };
      }
    }
  } catch (e) { /* no tutor */ }
  return null;
}
