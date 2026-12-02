// Builds tools/exam/ (the tema2exam web app embedded in a workspace pane) from tema2exam's own sources.
// Usage: node scripts/build-exam.mjs [path/to/tema2exam/tema2exam/web]
// It copies engine/app/tutor/styles and applies small, marked patches:
//   1. config bridge: the pane's parent hands over banks, the tutor and an onResult hook (window.parent.__simExam)
//   2. tutor: use the platform's tutor function when given
//   3. results: report each finished exam to the platform (attempts + spaced-repetition cards)
//   4. progress + resume: report the exam in progress after every answer and reopen it where it was left
import fs from 'node:fs';
import path from 'node:path';

const src = path.resolve(process.argv[2] || '../tema2exam-gh/tema2exam/web');
const out = path.resolve('tools/exam');
fs.mkdirSync(out, { recursive: true });
const read = (p) => fs.readFileSync(path.join(src, p), 'utf8');
const must = (s, a, b) => { if (!s.includes(a)) throw new Error('patch anchor not found: ' + a.slice(0, 60)); return s.replace(a, b); };

fs.writeFileSync(path.join(out, 'engine.js'), read('src/engine.js'));
fs.copyFileSync(path.join(src, 'src/engine.js'), path.resolve('src/lib/engine.js'));

let tutor = read('src/tutor.js');
tutor = must(tutor, "  const cfg = (typeof window !== 'undefined' && window.TEMA2EXAM) || {};\n",
  "  const cfg = (typeof window !== 'undefined' && window.TEMA2EXAM) || {};\n  if (typeof cfg.tutor === 'function') return cfg.tutor; // [simulario] platform tutor\n");
fs.writeFileSync(path.join(out, 'tutor.js'), tutor);

let app = read('src/app.js');
app = must(app, "function renderResults() {\n  const e = state.exam, sc = score(e, state.answers);\n",
  "function renderResults() {\n  const e = state.exam, sc = score(e, state.answers);\n  try { if (!e._reported && typeof (window.TEMA2EXAM || {}).onResult === 'function') { e._reported = true; window.TEMA2EXAM.onResult({ exam: e, answers: state.answers, score: sc, points: e.questions.map((q, i) => points(q, state.answers[i])) }); } } catch (err) { console.error(err); } // [simulario]\n");
app = must(app, "function renderRun() {\n  if (state.settings.mode === 'flash') return renderFlash();\n",
  "function renderRun() {\n  if (state.settings.mode === 'flash') return renderFlash();\n  try { const c = window.TEMA2EXAM || {}; if (typeof c.onProgress === 'function') c.onProgress({ exam: state.exam, answers: state.answers, drafts: state.drafts, i: state.i }); } catch (err) { console.error(err); } // [simulario]\n");
app = must(app, "  show('setup');\n  tutor = await getTutor();",
  "  const r = cfg.resume; // [simulario] reopen an exam in progress\n  if (r && r.exam && Array.isArray(r.answers)) { state.exam = r.exam; state.answers = r.answers; state.drafts = r.drafts || []; state.i = Math.min(r.i || 0, r.exam.questions.length - 1); state.settings.mode = 'test'; show('run'); }\n  else show('setup');\n  tutor = await getTutor();");
fs.writeFileSync(path.join(out, 'app.js'), app);

const css = read('src/styles.css') + `
/* [simulario] embedded in a workspace pane */
.embedded .top{display:none}
.embedded .wrap{padding:16px 16px 40px}
.embedded header h1{font-size:24px}
.embedded body{background:var(--bg)}
`;
fs.writeFileSync(path.join(out, 'styles.css'), css);

let html = read('template.html');
html = html.replace('{{TITLE}}', 'tema2exam · Simulario');
html = html.replace('<!--STYLES-->', '<link rel="stylesheet" href="styles.css">');
html = must(html, '<script>window.TEMA2EXAM = Object.assign(window.TEMA2EXAM || {}, /*CONFIG*/{});</script>',
  `<script>
// [simulario] config bridge: banks, tutor and onResult come from the workspace that hosts this frame.
try {
  var host = window.parent !== window && window.parent.__simExam;
  var cfg = host ? window.parent.__simExam(window.name) : null;
  if (cfg) { window.TEMA2EXAM = cfg; document.documentElement.classList.add('embedded'); }
  var th = window.parent !== window && window.parent.document.documentElement.dataset.theme;
  if (th) document.documentElement.dataset.theme = th;
} catch (e) { /* opened on its own */ }
window.TEMA2EXAM = window.TEMA2EXAM || {};
</script>`);
html = html.replace('<!--SCRIPT-->', '<script type="module" src="app.js"></script>');
fs.writeFileSync(path.join(out, 'index.html'), html);
console.log('tools/exam built from', src);
