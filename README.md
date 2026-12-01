# ReCeefax: Teletext, Exhumed

**Live:** https://wasxy47.github.io/receefax/

ReCeefax brings back 1970s teletext as an offline-first web app. It
shows news, sport, weather and campus notices on a fixed 40-column
teletext screen. An AI editor rewrites every news story in plain
English, in lines of 38 characters or fewer.

**Who it is for:**
- Students on campuses with slow or costly internet.
- Older people who find modern websites too busy.
- Anyone who wants the news in plain words, using very little data.

**Why it is light:** A ReCeefax page is about 3 KB. A typical web
page is about 2,000 KB, so ReCeefax uses about 700 times less data.
The 2,000 KB figure is conservative. The HTTP Archive measures the
median web page at 2,164 KB on mobile and 2,412 KB on desktop
([Web Almanac 2025, Page Weight chapter](https://almanac.httparchive.org/en/2025/page-weight)).
After the first visit, every page works with no internet at all.
There is no login, no tracking and no ads.

Type a 3-digit page number (try `302` for weather), use the arrow
keys or the buttons, or press **LISTEN** to hear the page read aloud.

## Screenshots

<table>
  <tr>
    <td align="center">
      <img src="screenshots/page100.png" alt="Page 100 index" width="380"><br>
      Page 100 index
    </td>
    <td align="center">
      <img src="screenshots/page302.png" alt="Page 302 Karachi weather" width="380"><br>
      Page 302 Karachi weather
    </td>
  </tr>
  <tr>
    <td align="center">
      <img src="screenshots/page200.png" alt="Page 200 news" width="380"><br>
      Page 200 news
    </td>
    <td align="center">
      <img src="screenshots/page600.png" alt="Page 600 quiz" width="380"><br>
      Page 600 quiz
    </td>
  </tr>
</table>

## How the AI editor pipeline works

```
BBC News + Sport RSS ──► ingest-news.js ──┐
Open-Meteo weather   ──► ingest-weather.js ┼─► site/data/pages/*.json ──► audit ──► GitHub Pages
                           editor.js (AI) ─┘
```

1. **Ingest.** `npm run ingest:all` fetches the BBC News and BBC Sport
   RSS feeds, the Open-Meteo forecast for Karachi, and current weather
   for 6 world cities. None of them needs an API key. The scripts build
   pages 200 to 206, 300, 301, 304 to 308, 302, 303 and 310 using fixed
   rules: they shorten headlines, wrap text at word boundaries and add
   the mosaic art headers. Each page is stamped with its source and
   fetch time, which appear as a line such as "Source: BBC, updated
   09:19 UTC".
2. **Edit.** `npm run edit:news` sends each story on P201 to P206 to a
   Groq-hosted model (`qwen/qwen3.8-27b`). The model rewrites it in
   short, simple sentences.
3. **Validate.** The editor rejects any rewrite that drops a number
   from the source text. It wraps every line to fit the 38-character
   limit and never cuts a word. If the model fails or a check fails,
   the rule-based page stays as it is. No empty page is ever written.
4. **Audit.** `npm run audit:pages` checks every page for long lines,
   cut-off words, invalid colours, broken page links and size.
5. **Ship.** You commit the pages, and a push to `main` deploys `site/`
   to GitHub Pages. The service worker caches the app and all pages,
   so the site works offline.

The API key stays in a local `.env` file, or in the environment, and
never in client code. The browser only loads static files.

## Built with Kiro

| Kiro feature | In this repo |
|---|---|
| **Spec** | `.kiro/specs/receefax/`: `requirements.md` (9 requirement areas, 7 property-based invariants), `design.md` and `tasks.md` (36 tasks, 31 done) |
| **Steering docs** | 5 files in `.kiro/steering/`: `product.md`, `tech.md`, `structure.md`, `teletext-style.md` and `frontend-rules.md`. The teletext style guide wins any conflict. |
| **Custom agents** | 2 in `.kiro/agents/`: `teletext-editor` rewrites feed text into valid pages, and `page-auditor` is a read-only checker |
| **MCP server** | `src/mcp-server.js` (`receefax`), with no dependencies and 4 tools: `ingest_weather`, `ingest_news`, `edit_news` and `audit_pages` |
| **Hook** | `.kiro/hooks/audit-on-page-save.json` runs the page audit every time a page JSON file is saved |
| **Power** | `.kiro/powers/teletext/` (`plugin.json`, `skills/teletext/SKILL.md`, and `POWER.md` for the legacy format) teaches any Kiro agent the grid, the 38-character rule, the colours, the block graphics, plain language and the checks |
| **Property-based tests** | 8 files in `tests/pbt/` with 32 tests and 19,203 generated cases per run. They cover line length, page size, page numbers, palette, frame size, offline parity, word wrap and external references. Eight unit test files in `tests/unit/` add 155 more tests (headers, local weather, provenance, renderer, router, search, speech and the speech queue), for 187 in total. |

## Pages

| Page | Content |
|---|---|
| 100 to 102 | Index, help and how to use, and the A-Z index of every page |
| 200 to 206 | National news index and top 6 stories |
| 300 to 311 | Sport index and stories, weather today (302), 3-day forecast (303), world weather (310, with your time-zone city highlighted) and your weather (311) |
| 400 to 403 | Campus index, notices, exam timetable, library and study spaces |
| 500 to 502 | Entertainment index, TV tonight and radio tonight |
| 600 | Teletext quiz: tap the page or press R to reveal the answers |
| 404 | Page not found |

The current build has 30 pages: 29 page JSON files, plus P311, which
is built in the browser. The JSON files average 3,037 bytes (2.97 KB).
2,000 KB divided by 2.97 KB is about 674, which rounds to "about 700
times less data".

**SEARCH** looks through every cached page in the browser, so it works
offline. **PLAY** shows the main pages one by one, 8 seconds each,
until you press a key, tap or click.

**P311 YOUR WEATHER** asks for location only on that page, and only
after you type 311 or tap: if the site opens straight onto P311, it
waits for a tap first. With permission and a connection, it sends your
position, rounded to about 1 km, to Open-Meteo once, and shows the
current weather where you are. Nothing is stored or cached. If
location is off, times out or fails, or you are offline, the page says
so and points to P310 and P302.

**Campus pages 400 to 403 are sample content for a fictional campus.
They describe no real university.** **Entertainment pages 500 to 502
are sample listings on made-up channels and stations. They are not
real broadcast schedules.**

## Run it locally

```
npm install
npm start               # serves site/ at http://localhost:3000
npm test                # Vitest + property-based tests
npm run audit:pages     # page audit
npm run ingest:all      # refresh news, sport and weather
npm run gen:index       # rebuild the A-Z index on P102
npm run edit:news       # AI rewrite (needs GROQ_API_KEY in .env)
```

## Constraints

- Vanilla JavaScript, with no framework and no bundler.
- System monospace font only, with no web fonts or CDNs.
- Only the 7 teletext colours plus black.
- Each page JSON is under 10 KB.

Built for Kiroween 2026. MIT licence.
