# Tech steering — ReCeefax

## Stack

| Layer | Choice |
|-------|--------|
| Client rendering | Vanilla JavaScript (ES2022 modules) |
| Styling | Single CSS file, CSS custom properties |
| Offline | Native service worker (no Workbox) |
| Speech | Browser `window.SpeechSynthesis` only |
| Build pipeline | Node.js scripts (no bundler for client) |
| Testing | Vitest + fast-check |
| Deployment | Static hosting (GitHub Pages) |
| AI editor | Groq Chat Completions API, model `qwen/qwen3.8-27b`, via `src/editor.js` (local pipeline only, never in the browser) |
| Weather | Open-Meteo (no API key) |
| News | Free RSS/Atom feeds (no key) |

## Hard constraints

- No client-side framework (React, Vue, Svelte, etc.)
- No CSS preprocessor or utility framework
- No external font CDN — system monospace stack only
- No cookies, no localStorage for personal data
- No API key or secret in any client-side file
- No inline `<script>` tags (CSP requirement)
- No `eval()`, no `new Function()`, no dynamic import
  of remote modules
- Client JS payload ≤ 30 KB gzipped (excluding sw.js)
- Individual page JSON ≤ 10 KB each

## Module boundaries

```
site/js/renderer.js   — pure: JSON → DOM, no fetch
site/js/router.js     — fetch + DOM, calls renderer; geolocation
                        and the live Open-Meteo call, P311 only
site/js/speech.js     — wraps SpeechSynthesis
site/js/local-weather.js — pure: timezone matching, P311 rows
site/js/search.js     — pure: page search index and matching
site/js/carousel.js   — pure: PLAY playlist stepping
site/sw.js            — cache logic only, no business logic
src/*.js              — build pipeline only, never served
```

## Naming conventions

- Files: kebab-case
- JS variables: camelCase
- CSS custom properties: `--cf-{name}`
- CSS classes: `cf-{name}`
- Page JSON: `{NNN}.json` where NNN is the 3-digit page number

## Testing rules

- Property-based tests live in `tests/pbt/`
- Unit tests live in `tests/unit/`
- Every PBT invariant from requirements.md must have a
  corresponding test file
- Tests run with `npm test`
- CI must pass all tests before deployment

## Pipeline commands

```
npm run ingest:news     # BBC News + Sport RSS → P200-P206, P300s
npm run ingest:weather  # Open-Meteo → P302, P303, P310
npm run ingest:all      # both ingest scripts
npm run edit:news       # Groq rewrite of P201-P206 (edit is an alias)
npm run audit:pages     # read-only page audit
npm run gen:index       # rebuild the A-Z index, P102
npm test                # runs all tests
npm start               # serves site/ on port 3000
```

## Security checklist

- CSP header: `default-src 'self'; connect-src api.open-meteo.com`
- No secrets in git history
- `GROQ_API_KEY` is read by `src/editor.js` from the environment
  variable, or from a local git-ignored `.env` file. Never commit
  it, log it, or put it in any client-side file.
- RSS proxy (if needed) runs server-side, not in the browser
