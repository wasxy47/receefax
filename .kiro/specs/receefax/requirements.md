# ReCeefax — Requirements (EARS Notation)

Version: 0.1  
Status: Draft

---

## Glossary

| Term | Meaning |
|------|---------|
| Page | A single teletext screen identified by a 3-digit number |
| Frame | One 40-column × 25-row block of text that fills the viewport |
| Line | One row of a frame; maximum 38 printable characters |
| Mosaic palette | The eight CRT colours: black, white, red, green, yellow, blue, magenta, cyan |
| AI editor | The Groq free-tier agent that rewrites feed items (model: qwen/qwen3.8-27b — llama-3.3-70b-versatile and llama-3.1-8b-instant unavailable on this key's free tier) |
| Feed | An RSS/Atom feed or the Open-Meteo JSON API |
| Service worker | The browser worker that intercepts fetches for offline support |

---

## 1  Page catalogue

**REQ-001 — Ubiquitous**  
The system shall display every page within the mosaic palette using a fixed-width typeface at exactly 40 columns and 25 rows.

**REQ-002 — Ubiquitous**  
Every line of every page shall contain at most 38 printable characters.

**REQ-003 — Ubiquitous**  
The system shall assign each page a unique 3-digit number in the range 100–799.

**REQ-004 — Ubiquitous**  
The system shall provide the following pages at minimum:

| Number | Title |
|--------|-------|
| 100 | Index / Front Page |
| 101 | Help |
| 200 | National News |
| 201–209 | News items 1–9 |
| 300 | Sport |
| 301–309 | Sport items 1–9 |
| 302 | Weather summary |
| 303 | Weather forecast (3-day) |
| 400 | Campus / Community index |
| 401 | Campus Notices |
| 402–409 | Campus items 1–9 |
| 500 | Entertainment index |

---

## 2  Navigation

**REQ-010 — Ubiquitous**  
The system shall allow the user to navigate to any page by typing its 3-digit number.

**REQ-011 — Ubiquitous**  
The system shall allow the user to navigate to the next or previous page with a single keypress or button tap.

**REQ-012 — Ubiquitous**  
The system shall display the current page number, the index page number (100), and the current time in the header on every page.

**REQ-013 — Event-driven**  
When the user presses a digit key (0–9), the system shall begin accumulating the page number and navigate when three digits have been entered.

**REQ-014 — Event-driven**  
When the user presses Escape or clears the digit buffer, the system shall cancel page-number entry and remain on the current page.

---

## 3  Content generation

**REQ-020 — Ubiquitous**  
The system shall source news and sport content exclusively from free, unauthenticated RSS feeds (no paid API keys).

**REQ-021 — Ubiquitous**  
The system shall source weather data exclusively from the Open-Meteo API (no API key required).

**REQ-022 — Ubiquitous**  
The AI editor (Groq free tier, model qwen/qwen3.8-27b) shall rewrite every feed item into plain English at a reading level no higher than Grade 8 (Flesch-Kincaid). If the API key is absent or the call fails, the editor falls back to the existing rule-based text without crashing.

**REQ-023 — Ubiquitous**  
The AI editor shall ensure no generated line exceeds 38 characters.

**REQ-024 — Ubiquitous**  
The AI editor shall use only mosaic-palette colour codes; it shall not introduce external CSS colour values.

**REQ-025 — Event-driven**  
When a feed item is processed, the system shall store the resulting page JSON in the `data/pages/` directory so the site can be built statically.

---

## 4  Offline-first behaviour

**REQ-030 — Ubiquitous**  
The system shall register a service worker that pre-caches all static assets and all current page data on first load.

**REQ-031 — Ubiquitous**  
Every page shall render identically whether the browser is online or offline.

**REQ-032 — Ubiquitous**  
The service worker shall serve stale-while-revalidate for page data and cache-first for static assets.

**REQ-033 — Event-driven**  
When the browser is offline, the system shall display an offline indicator in the header without altering page content.

---

## 5  Read-aloud

**REQ-040 — Event-driven**  
When the user activates the read-aloud function, the system shall use the Web Speech API to read the visible page text from top to bottom.

**REQ-041 — Event-driven**  
When the user navigates away from a page while read-aloud is active, the system shall stop the current utterance and begin reading the new page.

**REQ-042 — Ubiquitous**  
The system shall not use any third-party speech library; only the browser-native `SpeechSynthesis` API is permitted.

---

## 6  Performance and size

**REQ-050 — Ubiquitous**  
No individual page JSON file shall exceed 10 KB.

**REQ-051 — Ubiquitous**  
The total initial JS payload (excluding the service worker) shall not exceed 30 KB gzipped.

**REQ-052 — Ubiquitous**  
The site shall achieve a Lighthouse Performance score of 90 or above on a simulated fast 3G connection.

**REQ-053 — Ubiquitous**  
The CSS shall not reference any external font CDN; the system shall use a system monospace stack only.

---

## 7  Accessibility

**REQ-060 — Ubiquitous**  
Every page shall pass WCAG 2.1 AA colour-contrast requirements when rendered on a black background.

**REQ-061 — Ubiquitous**  
The page renderer shall expose all text content as plain DOM text nodes, not as images or canvas elements.

**REQ-062 — Ubiquitous**  
The system shall provide an ARIA live region that announces the page number and title when navigation occurs.

---

## 8  Privacy and security

**REQ-070 — Ubiquitous**  
The site shall not set any cookies or use localStorage for personal data.

**REQ-071 — Ubiquitous**  
No API key, secret, or credential shall appear in any client-side file.

**REQ-072 — Ubiquitous**  
The Content Security Policy shall disallow inline scripts and all external origins except Open-Meteo and the configured RSS proxy.

---

## 9  Property-based testing invariants

The following properties shall hold for every generated page and must be exercised by the property-based test suite:

| ID | Property | Oracle |
|----|----------|--------|
| PBT-001 | Every line is ≤ 38 chars | `line.length <= 38` for all lines |
| PBT-002 | Every page renders identically offline and online | Rendered HTML string diff is empty |
| PBT-003 | No page JSON exceeds 10 KB | `JSON.stringify(page).length <= 10240` |
| PBT-004 | Page numbers are unique integers 100–799 | No two entries share a number |
| PBT-005 | Mosaic palette only | No colour value outside `{black,white,red,green,yellow,blue,magenta,cyan}` |
| PBT-006 | Frame is exactly 40 × 25 | Row count = 25; each row padded to 40 chars |
| PBT-007 | No external resource reference in page JSON | No `http` or `//` string in page content |
