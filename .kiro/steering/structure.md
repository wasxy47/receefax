# Structure steering — ReCeefax

## Directory layout

```
receefax/
├── .kiro/
│   ├── specs/receefax/
│   │   ├── requirements.md
│   │   ├── design.md
│   │   └── tasks.md
│   └── steering/
│       ├── product.md
│       ├── tech.md
│       ├── structure.md        ← this file
│       └── teletext-style.md
│
├── data/
│   └── raw/                    ← git-ignored, transient
│
├── site/                       ← everything served to browsers
│   ├── index.html              ← single HTML file
│   ├── voices.html / voices.js ← developer voice test page (not linked, not cached)
│   ├── manifest.json           ← PWA manifest
│   ├── sw.js                   ← service worker
│   ├── cache-manifest.json     ← generated at build time
│   ├── data/
│   │   └── pages/              ← page JSON (single source of truth)
│   │       ├── 100.json
│   │       ├── 302.json
│   │       ├── 401.json
│   │       └── 404.json
│   ├── icons/
│   │   ├── icon-192.png
│   │   └── icon-512.png
│   ├── css/
│   │   └── teletext.css
│   └── js/
│       ├── renderer.js
│       ├── router.js
│       ├── speech.js
│       ├── local-weather.js    ← pure helpers for P310 highlight, P311
│       ├── search.js           ← pure page search for the SEARCH panel
│       └── carousel.js         ← pure playlist stepping for PLAY
│
├── src/                        ← build pipeline only (not served)
│   ├── ingest-news.js          ← BBC News + Sport RSS → P200s, P300s
│   ├── ingest-weather.js       ← Open-Meteo → P302, P303, P310
│   ├── headers.js              ← mosaic art rows for P200, P300, P302
│   ├── provenance.js           ← source + update-time line on row 22
│   ├── gen-index.js            ← builds the A-Z index, P102
│   ├── editor.js               ← AI editor (Groq, qwen/qwen3.8-27b)
│   ├── audit-pages.js          ← read-only page auditor
│   ├── mcp-server.js           ← MCP server (4 pipeline tools)
│   └── gen-icons.js            ← generates the PWA icons
│
├── tests/
│   ├── pbt/                    ← property-based tests
│   │   ├── line-length.test.js
│   │   ├── offline-parity.test.js
│   │   ├── page-size.test.js
│   │   ├── page-numbers.test.js
│   │   ├── palette.test.js
│   │   ├── frame-dimensions.test.js
│   │   └── no-external-refs.test.js
│   └── unit/
│       ├── renderer.test.js
│       └── router.test.js
│
├── .gitignore
├── FRONTEND_DESIGN_RULES.md
├── LICENSE
├── README.md
└── package.json
```

## File ownership rules

- `site/` contains only files served directly to the browser.
  No build artefacts, no source maps in production.
- `src/` contains only Node.js pipeline scripts.
  Nothing in `src/` is ever fetched by the browser.
- `data/raw/` is git-ignored; it holds transient fetch output.
- `site/data/pages/` is committed; it is the single source of truth for
  page JSON. The dev server and deployed site both serve it at
  `/data/pages/{NNN}.json`. Nothing reads page JSON from outside `site/`.
- `tests/` mirrors the module structure it tests.

## One HTML file

The entire client runs from a single `site/index.html`.
There are no server-side routes. All navigation is
client-side via hash changes and the router module.

## Import discipline

- `renderer.js` imports nothing.
- `router.js` imports `renderer.js`, `speech.js`, `local-weather.js`,
  `search.js` and `carousel.js`.
- `speech.js` imports nothing.
- `local-weather.js`, `search.js` and `carousel.js` import nothing
  (pure: no DOM, no fetch).
- `sw.js` imports nothing (service workers cannot use ES modules
  in all target browsers without a flag).
- No circular imports.
