# ReCeefax — Tasks

Version: 0.1  
Status: Draft

Tasks are ordered by dependency. Each task lists the requirements it satisfies.

---

## Phase 1 — Spec and steering (complete)

- [x] **T-001** Write requirements.md (EARS notation)  
- [x] **T-002** Write design.md  
- [x] **T-003** Write tasks.md  
- [x] **T-004** Write steering/product.md  
- [x] **T-005** Write steering/tech.md  
- [x] **T-006** Write steering/structure.md  
- [x] **T-007** Write steering/teletext-style.md  

---

## Phase 2 — Static site shell and page renderer (current)

- [x] **T-010** Scaffold `site/index.html` with 40×25 frame container, header, keypad, and navigation controls  
  Satisfies: REQ-001, REQ-012, REQ-013

- [x] **T-011** Write `site/css/teletext.css` with mosaic palette, fixed-width layout, CRT scanline effect, and colour-attribute mapping  
  Satisfies: REQ-001, REQ-053, REQ-060

- [x] **T-012** Write `site/js/renderer.js` — pure function that maps page JSON to DOM rows  
  Satisfies: REQ-001, REQ-002, REQ-061, REQ-062

- [x] **T-013** Write `site/js/router.js` — digit-buffer input, prev/next, hash navigation, page loader  
  Satisfies: REQ-010, REQ-011, REQ-013, REQ-014

- [x] **T-014** Create stub page JSON files: 100.json (index), 302.json (weather), 401.json (campus notices)  
  Satisfies: REQ-003, REQ-004

- [x] **T-015** Create `site/manifest.json` (PWA manifest)

- [x] **T-016** Create `data/pages/404.json` (not-found page)

---

## Phase 3 — Offline caching (complete)

- [x] **T-020** Write `site/sw.js` service worker with cache-first + stale-while-revalidate strategies  
  Satisfies: REQ-030, REQ-031, REQ-032, REQ-033

- [x] **T-021** Generate `site/cache-manifest.json` at build time listing all static assets and page JSON files  
  _(Replaced by inline asset list in sw.js; build-time generation deferred to T-061)_

- [x] **T-022** Register the service worker from the entry point (`site/js/main.js`)  
  Satisfies: REQ-030

---

## Phase 4 — RSS ingestion and AI editor (complete)

- [x] **T-030** Write `src/ingest-news.js` — fetches BBC News/Sport RSS feeds, writes page JSON  
  _(Originally fetch-feeds.js; implemented as ingest-news.js with direct page output)_

- [x] **T-031** Write `src/ingest-weather.js` — fetches Open-Meteo for Karachi, writes pages 302–303  
  _(Originally fetch-weather.js)_

- [x] **T-032** Write `src/editor.js` — passes raw items to Groq free-tier (qwen/qwen3.8-27b), enforces ≤38-char lines and mosaic palette, writes page JSON to `site/data/pages/`. Falls back to rule-based text if key is absent or API call fails.  
  Satisfies: REQ-022, REQ-023, REQ-024, REQ-025

- [x] **T-033** Add `npm run ingest:news`, `npm run ingest:weather`, `npm run edit:news`, `npm run audit:pages` scripts to `package.json`

---

## Phase 5 — Read-aloud (complete)

- [x] **T-040** Write `site/js/speech.js` wrapping `window.SpeechSynthesis`  
  Satisfies: REQ-040, REQ-041, REQ-042

- [x] **T-041** Add read-aloud Listen/Stop toggle button with ARIA controls to `index.html`; wired through `router.js` using `extractPlainText()` from renderer; auto-stops on page change  
  Satisfies: REQ-040, REQ-041

---

## Phase 6 — Property-based tests (complete)

- [x] **T-050** Set up Vitest in `tests/pbt/` with a custom seeded PRNG (no fast-check dependency); `npm test` runs the full suite  
  Satisfies: REQ-070

- [x] **T-051** Implement PBT-001 (`line-length.test.js`): every output line from `wrapText()` is ≤38 chars for arbitrary inputs, whitespace-only inputs, and force-split long tokens — 3 000 cases  
  Satisfies: REQ-002

- [x] **T-052** Implement PBT-002 (`word-wrap.test.js`): `wrapText()` never splits a word (for word-only inputs), all sentence-wrapped lines ≤38 chars, wrapping is idempotent — 3 000 cases  
  Satisfies: REQ-002

- [x] **T-053** Implement PBT-003 (`page-numbers.test.js`): every page number is in 100–799, no duplicates, all P{NNN} cross-references resolve to real files, router PAGE_LIST matches disk — exhaustive over 22 pages + 108 refs  
  Satisfies: REQ-003, REQ-004

- [x] **T-054** Implement PBT-004 (`page-size.test.js`): every committed page JSON is under 10 KB and structurally valid; generated page JSON also stays under budget — 22 + 1 000 cases  
  Satisfies: REQ-005

- [x] **T-055** Implement PBT-005 (`palette.test.js`): `validateLines()` correctly accepts rewrites that keep all numeric tokens and rejects those that drop them; all committed pages use only the 8 mosaic colours — 2 000 + 550 row cases  
  Satisfies: REQ-022, REQ-053

- [x] **T-056** Implement PBT-006 (`offline-parity.test.js`): rendering the same page JSON twice produces identical output (no hidden state); mutation of one row changes output; all committed pages are render-idempotent — 2 000 + 22 cases  
  Satisfies: REQ-031, REQ-061

- [x] **T-057** Implement PBT-007 (`frame-dimensions.test.js`) + PBT-008 (`no-external-refs.test.js`): every page has exactly 25 rows and no row text exceeds 40 chars; `padTo(x,40)` always returns exactly 40 chars; router digit-buffer resolves known pages to themselves and unknown pages to 404, never grows beyond 3 digits; no client file references an external domain — 4 000 + 29-file scan cases  
  Satisfies: REQ-001, REQ-010, REQ-011, REQ-060

---

## Phase 7 — Polish and launch (deferred)

- [ ] **T-060** Write full content for all pages in the REQ-004 catalogue

- [ ] **T-061** Add `npm run build` script that assembles `dist/` for deployment

- [ ] **T-062** Configure GitHub Actions CI: fetch → edit → build → deploy to GitHub Pages

- [ ] **T-063** Lighthouse audit; fix anything below 90 on Performance and Accessibility

- [ ] **T-064** Write final README with screenshots and deployment instructions
