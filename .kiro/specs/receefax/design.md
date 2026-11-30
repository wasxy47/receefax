# ReCeefax — Design

Version: 0.1  
Status: Draft

---

## 1  System overview

ReCeefax is a fully static, offline-first Progressive Web App. There is no backend server
and no runtime API calls from the browser. All content is pre-rendered into page JSON files
at build time by a Node.js pipeline that fetches RSS feeds and Open-Meteo data, then passes
each item through the Groq free-tier editor agent (model: qwen/qwen3.8-27b — the
originally-specified llama-3.3-70b-versatile and llama-3.1-8b-instant are not available
on this key's free tier; openai/gpt-oss-120b is a reasoning model that bleeds
chain-of-thought into output; qwen/qwen3.8-27b is the first clean chat model available). The browser loads these
JSON files, renders them into a teletext-style frame, and serves everything from a
service-worker cache.

```
┌────────────────────────────────────────────────────────────┐
│  Build pipeline (Node.js, runs in CI or locally)           │
│                                                            │
│  RSS feeds  ──► ingest-news.js    ──► news + sport pages   │
│  Open-Meteo ──► ingest-weather.js ──► P302, P303, P310     │
│                      │                                     │
│                      ▼                                     │
│              editor.js  (Groq free tier,                   │
│              │           qwen/qwen3.8-27b)                 │
│              ├─ rewrites P201-P206 to ≤38 chars/line       │
│              ├─ enforces mosaic palette                    │
│              └─ outputs page JSON                          │
│                      │                                     │
│                      ▼                                     │
│       site/data/pages/{NNN}.json  (static files)           │
└────────────────────────────────────────────────────────────┘
                       │
          deployed as static site
                       │
┌──────────────────────▼─────────────────────────────────────┐
│  Browser (PWA)                                             │
│                                                            │
│  index.html                                                │
│  ├─ site/css/teletext.css     (mosaic theme)               │
│  ├─ site/js/router.js         (page-number input)          │
│  ├─ site/js/renderer.js       (JSON → DOM frame)           │
│  ├─ site/js/speech.js         (Web Speech API)             │
│  └─ site/sw.js                (service worker)             │
└────────────────────────────────────────────────────────────┘
```

---

## 2  Page JSON schema

Each page is stored as `site/data/pages/{NNN}.json` — inside the served directory so the static server can reach it at `/data/pages/{NNN}.json`.

```jsonc
{
  "page":    302,          // integer 100–799
  "title":   "WEATHER",   // ≤38 chars, uppercase
  "updated": "2025-07-23T14:00:00Z",  // ISO 8601
  "rows": [               // exactly 25 elements
    {
      "text":  "BBC WEATHER   WED 23 JUL  14:03",
      "fg":    "cyan",    // mosaic palette colour name
      "bg":    "black",
      "bold":  false
    }
    // … 24 more rows …
  ]
}
```

Constraints enforced by the build pipeline and checked by PBT:
- `rows` length = 25
- Every `rows[n].text` padded with spaces to exactly 40 characters
- Printable characters per row ≤ 38 (cols 0 and 39 are reserved border space)
- `fg` and `bg` values are members of `MOSAIC_PALETTE`
- File size ≤ 10 KB

---

## 3  Mosaic palette

The eight classic CRT teletext colours are expressed as CSS custom properties:

```css
--cf-black:   #000000;
--cf-white:   #ffffff;
--cf-red:     #ff0000;
--cf-green:   #00ff00;
--cf-yellow:  #ffff00;
--cf-blue:    #0000ff;
--cf-magenta: #ff00ff;
--cf-cyan:    #00ffff;
```

These are the only colours used anywhere in the UI. No other colour values are permitted.
Contrast check (WCAG AA at ≥ 4.5:1 against `#000000` background):
- White 21:1 ✓, Yellow 19.6:1 ✓, Cyan 15.3:1 ✓, Green 15.3:1 ✓
- Red 5.25:1 ✓, Magenta 6.3:1 ✓, Blue 2.4:1 ✗ — blue used only for backgrounds/borders, never body text

---

## 4  Frame renderer

`site/js/renderer.js` receives a page JSON object and builds a DOM fragment:

1. Clear the `#frame` container.
2. For each of the 25 rows, create a `<div class="cf-row">` element.
3. Set `data-fg` and `data-bg` attributes; the CSS maps these to `var(--cf-{colour})`.
4. Set the text content to exactly the 40-character padded string.
5. Append to `#frame`.
6. Update the ARIA live region `#page-announce` with `"Page {NNN}: {title}"`.

The renderer is pure (same input → same output) to satisfy PBT-002.

---

## 5  Router

`site/js/router.js` manages page-number entry and navigation:

- Maintains a 1–3 digit input buffer.
- On digit keypress: append digit. When buffer reaches 3 digits, call `loadPage(number)`.
- On Escape: clear buffer.
- `loadPage(n)` fetches `data/pages/{n}.json` (relative to site root) from the service-worker cache (or network),
  then calls `renderer.render(pageData)`.
- `loadPage` falls back to `data/pages/404.json` if the requested number is not found.
- Previous/next buttons increment/decrement through the ordered page number list.
- Updates `location.hash` to `#NNN` so back/forward navigation works.

---

## 6  Service worker

`site/sw.js` uses a two-strategy approach:

| Asset type | Strategy | Detail |
|-----------|----------|--------|
| HTML, CSS, JS, manifest | Cache-first | Pre-cached on install |
| `data/pages/*.json` (at `/data/pages/`) | Stale-while-revalidate | Pre-cached on install; refreshed in background |

Cache name versioned as `receefax-v1`. On activation, the worker deletes old cache versions.
Install event pre-caches all assets listed in `site/cache-manifest.json` (generated at build time).

---

## 7  Read-aloud

`site/js/speech.js` wraps `window.SpeechSynthesis`:

- On activate: cancel any running utterance, extract plain text from all 25 rows, create one
  `SpeechSynthesisUtterance` per row, and queue them.
- On page navigation: call `speechSynthesis.cancel()`.
- On deactivate button: `speechSynthesis.cancel()`.
- Respects `prefers-reduced-motion`; if set, read-aloud button is still available but
  no auto-read on navigation.

---

## 8  Build pipeline

The pipeline runs outside the browser. No pipeline code is delivered to the client.
These are the real commands in `package.json`:

```
npm run ingest:news     # ingest-news.js → P200-P206, P300, P301, P304-P308
npm run ingest:weather  # ingest-weather.js → P302, P303, P310
npm run ingest:all      # both ingest scripts, weather first
npm run edit:news       # editor.js → site/data/pages/ (news pages 201–206)
npm run audit:pages     # audit-pages.js, read-only checks on every page
npm run gen:index       # gen-index.js → P102 (A-Z index)
npm test                # Vitest property-based and unit tests
npm start               # serves site/ locally on port 3000
```

The editor uses the Groq Chat Completions API
(`https://api.groq.com/openai/v1/chat/completions`) with model
`qwen/qwen3.8-27b` (first available clean chat model on this key's free tier;
preference order llama-3.3-70b-versatile → llama-3.1-8b-instant → openai/gpt-oss-120b
was checked; first two unavailable, gpt-oss-120b is a reasoning model unsuitable
for structured line output). The API key (`GROQ_API_KEY`) is read from a
local `.env` file at build time only; it is never committed or served to
the client. If the key is absent or the API call fails, the editor falls
back to the existing rule-based text for that page and reports the
failure without crashing.

**Amendment (Day 2):** The editor provider is the Groq free tier
(model `qwen/qwen3.8-27b`), called from `src/editor.js`.
Rationale: higher free-tier rate limits and lower per-call latency.

---

## 9  Directory structure

```
receefax/
├── .kiro/
│   ├── specs/receefax/        ← this spec
│   └── steering/              ← project steering docs
├── data/
│   └── raw/                   ← transient fetch outputs (git-ignored)
├── site/                      ← everything served to browsers
│   ├── index.html
│   ├── manifest.json
│   ├── sw.js
│   ├── data/
│   │   └── pages/             ← committed page JSON (single source of truth)
│   │       ├── 100.json
│   │       ├── 302.json
│   │       └── …
│   ├── icons/
│   │   ├── icon-192.png
│   │   └── icon-512.png
│   ├── css/
│   │   └── teletext.css
│   └── js/
│       ├── router.js
│       ├── renderer.js
│       └── speech.js
├── src/                       ← build pipeline only (not served)
│   ├── ingest-news.js         ← BBC News + Sport RSS → P200s, P300s
│   ├── ingest-weather.js      ← Open-Meteo → P302, P303, P310
│   ├── headers.js             ← mosaic art rows for P200, P300, P302
│   ├── provenance.js          ← source + update-time line on row 22
│   ├── gen-index.js           ← builds the A-Z index, P102
│   ├── editor.js              ← AI editor (Groq, qwen/qwen3.8-27b)
│   ├── audit-pages.js         ← read-only page auditor
│   ├── mcp-server.js          ← MCP server (4 pipeline tools)
│   └── gen-icons.js           ← generates the PWA icons
└── tests/
    ├── pbt/                   ← property-based tests
    └── unit/                  ← unit tests
```

---

## 10  Technology choices

| Concern | Choice | Rationale |
|---------|--------|-----------|
| Rendering | Vanilla JS, no framework | Keeps JS payload under 30 KB gzipped; no build step for client |
| Styling | Single CSS file, CSS custom properties | Teletext aesthetic; no toolchain needed |
| Offline | Native service worker | No library overhead |
| Speech | Browser `SpeechSynthesis` | Zero dependency; works offline |
| Testing | Vitest + fast-check | Property-based testing built in; fast |
| Build | Node.js scripts | Minimal; only runs in CI |
| Fonts | System monospace stack | No network request; authentic CRT feel |
| Colour | 8-colour CRT palette | Authentic + simple to enforce |
| AI editor | Groq free tier, qwen/qwen3.8-27b | First available clean chat model on this key's free tier (Day 2 amendment) |
