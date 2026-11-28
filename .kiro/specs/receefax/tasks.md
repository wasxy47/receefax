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

## Phase 6 — Property-based tests (deferred)

- [ ] **T-050** Set up Vitest + fast-check in `tests/pbt/`

- [ ] **T-051** Implement PBT-001: every generated line ≤ 38 chars

- [ ] **T-052** Implement PBT-002: rendered HTML identical offline and online

- [ ] **T-053** Implement PBT-003: no page JSON exceeds 10 KB

- [ ] **T-054** Implement PBT-004: page numbers unique, 100–799

- [ ] **T-055** Implement PBT-005: mosaic palette colours only

- [ ] **T-056** Implement PBT-006: frame exactly 40×25

- [ ] **T-057** Implement PBT-007: no external resource references in page content

---

## Phase 7 — Polish and launch (deferred)

- [ ] **T-060** Write full content for all pages in the REQ-004 catalogue

- [ ] **T-061** Add `npm run build` script that assembles `dist/` for deployment

- [ ] **T-062** Configure GitHub Actions CI: fetch → edit → build → deploy to GitHub Pages

- [ ] **T-063** Lighthouse audit; fix anything below 90 on Performance and Accessibility

- [ ] **T-064** Write final README with screenshots and deployment instructions
