# Simulario · landing page

**Live:** https://ferasmed-dev.github.io/simulario-site/ · English: https://ferasmed-dev.github.io/simulario-site/en/

The website of **Simulario**, a collection of interactive simulators for learning medicine: instead of only reading notes, students explore realistic models, change a parameter and watch what happens. Spanish first, with an English version.

![Simulario landing page](docs/screenshot.png)

## What's on the page

- **Menu**: the header (and the footer) lists only the four tools: `tema2web`, `tema2exam`, `tema2simulation` and `exam2radar`. Each one jumps to its card. Below 860 px the four sit in a 2 × 2 row under the header.
- **The tools diagram comes first**, at the top of the page right under the header, followed by the slogan, the intro and the buttons.
  - **The animated diagram**: a tema comes out as `tema2web`, `tema2exam` and `tema2simulation`. Below a divider, past exams go into `exam2radar` and come out as a tema × year heatmap whose hottest cell (the only mint) is marked «Lo que más cae».
    - It is hand-written SVG and CSS with one 5 s timeline (the `fx-*` keyframes in `src/styles.css`). It plays only while on screen.
    - Without JavaScript, or with *reduce motion*, it shows the finished state.
    - Below 640 px a vertical version replaces it. Each tool in it links to that tool's card.
    - The years and heat levels are illustrative.
- **Herramientas**: one card per tool:
    - `tema2web`: a tema becomes an interactive study page where hard terms explain themselves on hover, plus a PDF.
    - `tema2exam`: a tema becomes a multiple-choice exam (difficulty and 3, 4 or 5 options to choose, every option explained, hints, linked clinical cases), plus flashcards and an Anki deck.
    - `tema2simulation`: a tema becomes one simulator covering almost all of it.
    - `exam2radar`: past exams become a tema × year heatmap, with repeated questions and practice.

    The tools run inside the platform at `app/`, so the cards carry no outside link. Each card ends with «Ver en detalle».
- **En detalle** (after the cards): one row per tool, with four numbered steps beside a picture.
  - `tema2web`: a hover-card mock-up.
  - `tema2exam`: an exam-style question mock-up (5 options a–e, the correct one highlighted).
  - `tema2simulation`: the **showcase of the real apps** (below), full width under the four steps.
  - `exam2radar`: a heatmap mock-up. The mock-ups are marked «Ejemplo ilustrativo».
- **Showcase** (in «En detalle», `tema2simulation`): a browser window that plays smooth 24–30 fps screen recordings of the real apps, one tab each. It loads and plays only while on screen and pauses when you scroll away. They play at 1.6× speed; each clip starts mid-motion and the next tab's recording fades in 0.15 s after the previous one ends (no sliding):
  1. **Atlas TC** — the [whole-body CT atlas](https://github.com/ferasmed-dev/whole-body-ct-atlas) in triple view, scrolling from the aortic arch to the heart with its segmentations and labels, ending on the hover tooltip.
  2. **Neuroatlas** — the 3D brain model and the 7 T MRI slice from the neuroanatomy atlas (preview, not public yet, so this tab has no link).
  3. **Hiperfiltración** — the [glomerular hyperfiltration simulator](https://github.com/ferasmed-dev/simulator-glomerular-of-hyperfiltration) running its *HTA mantenida* scenario over 30 years.
  4. **Examen** — the CT atlas exam mode: "¿Qué lesión es?", answered correctly.

  Visitors can click any tab; the address bar opens the live app. The progress line follows the video's own clock. With *reduce motion* switched on, nothing autoplays and each tab shows its final frame; if a browser blocks autoplay (e.g. iOS Low Power Mode), the slides still advance on a timer.
- **Cómo funciona**: three steps for the platform — Sube · Elige · Estudia.
- **Hecho con Simulario** (`#simuladores`): four featured simulators (tagged with the tool behind them) and the full list of the 26 published simulators by area, the same list as `app/src/lib/catalog.js`. Keep both in sync when a simulator is published.
- **Mi mochila** (`#mochila`): what the user area keeps, with an illustrative mock of subjects, «Sigue donde lo dejaste», today's reviews and the split screen. Links to `app/`.
- **Empieza gratis** (`#empieza`): the free plan (2 subjects, unlimited temas, no account needed) and Pro «Próximamente», plus an FAQ (uploads, account, privacy, other subjects, teachers).
- A final call to action («Sube tu primer tema» → `app/`) and the footer.
- Scroll-in and hover animations are CSS only and stay subtle.

## Layout

```
index.html            Spanish page (default)
en/index.html         English page
src/styles.css        all styles (Simulario brand colours, type and radii)
src/main.js           showcase player + diagram trigger (no libraries)
assets/brand/         logo, favicons, app icon
assets/video/         showcase videos (H.264 MP4, 1280 × 800) + first/last-frame posters
assets/og.jpg         social preview image
tests/site.test.js    static checks (links, assets, both languages)
docs/screenshot.png
```

Plain HTML, CSS and JavaScript: no build step, no frameworks. Fonts (Space Grotesk, Inter, JetBrains Mono) load from Google Fonts, as the brand guidelines specify; system fonts are the fallback.

## Editing

- **Simulator addresses**: every simulator lives at `simulario.es/<slug>/`. The 24 older ones are separate repos on GitHub Pages; their folder here holds a small full-screen page that shows the repo's live Pages site (query string and hash are passed through), so the address stays on simulario.es. The catalog builds every `url` from `https://simulario.es/`.
- **Two languages**: every simulator has a Spanish address `simulario.es/<slug>/` and an English one `simulario.es/en/<en-slug>/` (English slug, e.g. `en/joints-planes-levers/`). Both are listed in `catalog.js` (`en`, `titleEn`; `url`, `urlEn`) and carry `hreflang` alternates. The English landing links to the `en/` addresses. Wrapper pages for the older simulators pass `lang=en`; simulators built here pick English when the path has `/en/` and their ES/EN button moves between the two addresses.
- **New simulators from `simulario-daily`**: each one is copied to `<slug>/index.html` at the root, so it lives at `simulario.es/<slug>/`. Never reuse a name already taken at the root (`app`, `en`, `assets`, `src`, `tests`, `docs`, `privacidad`, or an existing simulator): add a suffix such as `-sim` instead (source: github.com/ferasmed-dev/simulario-daily). Add it to `app/src/lib/catalog.js` (with its `url`), to the «Todos los simuladores» list in both pages, and update the simulator count. The platform's header search also finds simulators from the catalog.
- **Copy**: edit the text in `index.html` and `en/index.html` directly. Keep the two pages in step (the tests check that both have the same sections and showcase).
- **Links**: the *Autorregulación renal* card still points to `#`; replace it with the simulator's URL when it is published. When a tool goes live, add a link at the end of its card in both pages (e.g. a `tlink` after the `tool-flow` line).
- **Showcase timing**: `RATE` (playback speed, 1.6×), `HOLD` (gap after each video, 150 ms) and `APPEAR` (fade-in, 220 ms) at the top of `src/main.js`; keep the `appear` animation on `.wslide.cur` in `src/styles.css` the same length.
- **New recordings**: replace a video in `assets/video/` keeping its name (1280 × 800, H.264, muted, `-movflags +faststart`), and update its `-first.webp` / `-last.webp` posters. Any length works: the player waits for the video to end.

## Run locally

```
python3 -m http.server 8000
# open http://localhost:8000  (English: http://localhost:8000/en/)
```

## Tests

```
npm test
```

Checks that every local file the pages point to exists, that the Spanish and English pages have the same structure and showcase (4 tabs, one muted inline video per tab with posters), that language links and `hreflang` alternates are in place, and that the showcase script parses. GitHub Actions runs them on every push.

## Deploy (GitHub Pages)

1. Create an empty **public** repository named `simulario-site` (no README or licence).
2. Push these files to `main` (they must sit at the root, with `index.html` at the top).
3. **Settings → Pages → Deploy from a branch → `main` / `(root)`**.
4. After 1–2 minutes the site is live at `https://ferasmed-dev.github.io/simulario-site/`.

To use a custom domain later (e.g. `simulario.es`), add it under Settings → Pages and update the `canonical`, `hreflang` and `og:` URLs in both pages.

## Credits

- CT images: TotalSegmentator dataset, case s0591 (Wasserthal J. et al., *Radiology: AI* 2023), CC BY 4.0, as used in the whole-body CT atlas.
- Brain images: Lüsebrink F, Mattern H, Yakupov R, et al. *Comprehensive ultrahigh resolution whole brain in vivo MRI dataset as a human phantom.* Sci Data 2021;8:138 (data CC0); segmentation with SynthSeg (Billot B, et al. *Med Image Anal* 2023).

Teaching tools · not for clinical use.

© 2026 Feras Elhissi. All rights reserved (see `LICENSE`).
