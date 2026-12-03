# Simulario — the platform

Upload a tema and study it three ways, side by side: **tema2web** (the tema as an interactive study page), **tema2exam** (faculty-style exams, flashcards and Anki) and **tema2simulation** (a parameter model you can move, plus the matching Simulario simulators). The fourth tool, **exam2radar**, reads past exams and shows what falls most, what repeats and what to study tonight. Everything a student makes lands in **Mi mochila**, a bag of subjects they come back to, not an account page.

Spanish-first UI, Simulario brand (indigo `#4B3FE0`, mint `#3DDCB0`, night `#12142B`; Space Grotesk / Inter / JetBrains Mono). Plain HTML/CSS/JS ES modules: no build step, no framework, no CDN at runtime except Google Fonts.

![Workspace](docs/workspace.png)

## What's in it

| Screen | Route | What it does |
| --- | --- | --- |
| Entrar | `#/entrar` | Only when Supabase is configured: start without an account (anonymous), Google, or email magic link. An anonymous user can attach an email later and keeps everything. |
| Mi mochila | `#/` | Subjects with mastery, exam countdown and what was generated; «Sigue donde lo dejaste»; due reviews; recent materials; «Ver un ejemplo» loads a complete Nefrología demo. |
| Asignatura | `#/s/:id` | Temas with web / exam / sim status, «Generar lo que falta», radar summary, review entry, edit / delete. |
| Subir temas | `#/nuevo` | Drop PDFs (one per tema; several at once), DOCX, TXT, MD or HTML, or paste text. Text is extracted in the browser (vendored pdf.js), headers/footers repeated across pages are removed, number and title are guessed from the file name. Optionally generates everything right away. |
| Workspace | `#/t/:id` | The split screen. Four panes (web, exam, sim, radar), draggable dividers (pointer, keyboard ←/→, double-click to even out), presets Igual / Estudiar / Examen / Simular, close × and reopen from the toolbar, panes under 14 % fold into a rail, layout saved per student. On phones the panes become tabs. Panes never reload when others open, close or resize. |
| exam2radar | `#/s/:id/radar` | Upload past exams → questions and options split, answer sheets read («Respuestas: 1. b …»), «T10)» headings respected, each question assigned to the student's own temas (TF-IDF, free and offline; «Revisar temas con IA» re-tags with Claude). Ranking, tema × year heatmap, repeated questions, question style mix, unassigned questions to fix by hand, and tonight's plan weighted by the student's mastery. |
| Repasar | `#/repasar` | Spaced repetition (SM-2) over every question answered in tema2exam; keyboard: space, 1–4. |
| Ajustes | `#/ajustes` | Account, AI connection, theme, export / import / delete everything. |

### The tools inside the workspace

- **tema2web** renders `simulario/web@2`, a page in the apuntes style (lilac title band, mint section bands, teal / purple sub-headings, coral key data, ★ IMP · ⚠️ Revisar · Ampliación boxes): En 30 segundos, Mapa conceptual and Tablas resumen first, then the tema section by section with its **own photos, scans and diagrams**, then Conceptos clave, Alto rendimiento, Mnemotecnias, Autoevaluación and a hover Glosario visual. It is written in pieces (`src/jobs.js` → `runWeb`): one outline call, then the sections 3 at a time plus a closing call, each well under the Edge Function's time limit; pieces fill their slots as they land and are saved, so a closed tab continues where it stopped. The header reads «Apuntes de» + the student's name (Ajustes → Perfil); the university shows only if the student sets it or the document names it. «Descargar» saves a standalone HTML copy. Older `simulario/web@1` items and the offline view still render as before.
- **Pictures at upload** (`src/lib/pdf.js`, `src/lib/figures.js`): photos and scans (image objects) and dense vector drawings are cut out of the rendered PDF page; logos and templates repeated across pages, icons, slide backgrounds and thin-line tables are skipped. DOCX media and data-URI images in HTML are kept too. Each picture leaves its position in the text, and lives in `src/assets.js` (IndexedDB locally, the private `study-assets` Supabase bucket in the cloud, one folder per user).
- **tema2exam** is the tema2exam web app itself (`tools/exam/`, built from the tema2exam repo by `scripts/build-exam.mjs` with three marked patches). It gets every bank in the subject, preselects the current tema, uses the platform's tutor, and reports each finished exam back (attempts + review cards).
- **tema2simulation** runs `simulario/sim@1`: inputs (sliders), outputs (formulas), rules (clinical interpretation), presets, a sweep chart with a table view and «¿qué pasa si…?» questions. Formulas run in a safe evaluator (`src/lib/expr.js`): numbers, variables, operators and a fixed list of math functions, nothing else, so generated specs never execute code. The «Simuladores» tab matches the tema against the 24 published Simulario simulators and embeds them.
- **exam2radar** is the subject's radar, compact, with the current tema highlighted.

## AI: four ways, zero cost by default

`src/ai.js` picks the first that works (or the one chosen in Ajustes):

| Provider | When | Who pays |
| --- | --- | --- |
| `artifact` | Simulario opened inside Claude (the published preview) | The viewer's own Claude plan |
| `edge` | `aiEdge: true` and signed in | Simulario's Anthropic key, behind a per-user daily quota |
| `byok` | The student pasted their Anthropic key (kept only in their browser) | The student |
| none | — | Nobody: banks, demo content, offline web view, simulator catalogue and radar still work |

Every generation asks for one JSON object, validates it (`validateOutline` / `validateSection` / `validateClose`, `validateSim`, tema2exam's `validateBank`) and sends the errors back once for a repair. Prompts are in `src/prompts.js`; the exam prompt is tema2exam's own (`data/prompts/exam.md`).

## Data and scaling

The app talks to one storage interface (`src/store/index.js`) with two back ends:

- **Local** (default, no setup): IndexedDB in the browser.
- **Cloud**: Supabase over plain `fetch` (PostgREST + GoTrue, no SDK). Tables `study_subjects`, `study_temas`, `study_items`, `study_attempts`, `study_cards`, `study_prefs`, keyed by `(owner_id, id)` with the record in `doc` jsonb. Row-level security makes every row owner-only; composite foreign keys keep children inside their owner's subject and cascade deletes; triggers set `updated_at` from the server clock, lock `owner_id` and cap rows per user; documents are capped at 2 MB. Lists page through PostgREST's 1000-row limit.

The backend lives in the private simulario-radar repo (`supabase/migrations/20261202222655_platform_study.sql`, `supabase/functions/platform-ai`), the same Supabase project as Radar (EU, Paris), so a student has one account for both. Free accounts keep 2 subjects; Simulario-paid AI is closed except for admins (`private.platform_admins`) until `private.platform_settings.ai_open` is switched on.

Why this scales: the app is static files on a CDN (no server to grow), each request is a single indexed query filtered by RLS, heavy work (PDF reading, radar analysis) runs in the student's browser, and AI cost is either not Simulario's or capped per user per day (`private.ai_daily_units`: 3 units for anonymous accounts, 12 for registered ones; a web, exam or simulation costs 1, a tutor or radar call 0.1; a web's section and closing calls are free `web_part` calls that must hang from its charged outline call).

## Run locally

```bash
python3 -m http.server 8080   # then open http://localhost:8080
```

Local mode needs nothing else. With AI: paste an Anthropic key in Ajustes.

## Supabase

`config.json` points at the simulario-radar project, whose migration and `platform-ai` function are applied. Remaining dashboard steps:

1. Supabase → Authentication → URL configuration: add `https://simulario.es/app/` to the redirect URLs (magic links and Google come back there).
2. Authentication → Providers: anonymous sign-ins and Google on.
3. Optional: set `radarUrl` in `config.json` once Radar is deployed.

## Deploy

It is served at **https://simulario.es/app/** from the simulario-site repo (GitHub Pages). The anon key in `config.json` is public by design; row-level security protects the data.

## Tests

- `npm test`: expression evaluator and its sandboxing, simulation and web validators, text cleaning, TF-IDF, radar parsing on demo exams (answer keys, restarting numbering, packed options, tagging, heatmap, repeats, focus), SRS, the store facade and the PostgREST request shapes (including paging).
- Backend tests (Edge Function, RLS, plan limits, quotas) live with the backend in simulario-radar.
- The site's CI runs these with `node --test`.

## Layout

```
index.html  config.json  manifest.webmanifest
src/
  main.js app.js config.js auth.js ai.js prompts.js jobs.js demo.js util.js styles.css
  store/   index.js (facade) local.js (IndexedDB) supabase.js (PostgREST)
  lib/     text.js pdf.js expr.js sim.js web.js radar.js srs.js catalog.js engine.js (tema2exam)
  views/   login mochila subject intake workspace review settings radar-page common
  tools/   web.js exam.js sim.js radar.js radar-ui.js shared.js
tools/exam/            tema2exam web app, built by scripts/build-exam.mjs
vendor/pdfjs/          pdf.js 6.2 (Apache-2.0)
data/                  tema2exam banks, prompts, demo content
tests/                 node:test suites
```

Herramienta docente · no apta para uso clínico.
