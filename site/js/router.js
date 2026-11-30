/**
 * router.js — ReCeefax page router
 *
 * Responsibilities:
 *  - Accumulate digit keypresses into a 3-digit page number
 *  - Fetch data/pages/{NNN}.json and hand off to renderer
 *  - Prev / next navigation through the known page list
 *  - Hash-based navigation (#NNN) so back/forward work
 *  - Live clock in the header
 *  - Offline indicator on the body
 *
 * Module boundary: imports renderer.js and speech.js.
 */

import { render, renderPlaceholder, extractPlainText, toggleReveal, markLocalCity } from './renderer.js';
import { stop as stopSpeech, toggle as toggleSpeech, isActive as isSpeechActive } from './speech.js';
import {
  LOCAL_PAGE, cityForTimezone, placeFromTimezone, weatherUrl, readWeather,
  preflightReason, reasonForGeoError, introRows, locatingRows, weatherRows, fallbackRows,
} from './local-weather.js';
import { buildSearchIndex, searchPages, formatResult, searchStatus } from './search.js';
import { PLAYLIST, CAROUSEL_INTERVAL_MS, nextInPlaylist } from './carousel.js';

// ── Configuration ────────────────────────────────────────────

/**
 * Ordered list of all pages the site knows about.
 * The build pipeline will regenerate this from data/pages/
 * in the future; for now it is hand-maintained.
 */
const PAGE_LIST = [
  100, 101, 102,
  200, 201, 202, 203, 204, 205, 206,
  300, 301, 302, 303, 304, 305, 306, 307, 308, 310, 311,
  400, 401, 402, 403,
  500, 501, 502,
  600,
];

/**
 * Pages built in the browser, with no JSON file. They are in PAGE_LIST
 * for navigation, but are never fetched from data/pages/ or cached.
 */
const DYNAMIC_PAGES = [311];

const WORLD_WEATHER_PAGE = 310;
// Our own limit on finding a position. Some browsers never call back
// while the permission prompt is open, so we do not rely on theirs.
const GEO_TIMEOUT_MS     = 30000;
const WEATHER_TIMEOUT_MS = 10000;

const DATA_ROOT = 'data/pages/';
const CLOCK_INTERVAL_MS = 1000;
const DIGIT_TIMEOUT_MS  = 3000;  // reset buffer if idle

// ── State ────────────────────────────────────────────────────

let currentPage   = 100;
let digitBuffer   = '';
let digitTimer    = null;
let frameEl       = null;
let announceEl    = null;
let digitDisplayEl = null;
let listenBtn      = null;
let loadToken      = 0;      // bumped on every page load; stale async results are dropped
let localIntroShown = false; // P311 intro is up, waiting for a tap
let carouselOn     = false;  // PLAY mode
let carouselTimer  = null;

// Characters per search result line (the panel is about 52 wide at
// its font size; 48 leaves room for wider fallback fonts)
const RESULT_WIDTH = 48;
const CACHE_READ_MS = 1500;

// ── Clock ────────────────────────────────────────────────────

function padTwo(n) {
  return String(n).padStart(2, '0');
}

function tickClock() {
  // Target the span that renderer.js injects into row 0 of every page.
  // Falls back silently if the frame hasn't rendered yet.
  const clockEl = document.getElementById('cf-header-clock');
  if (!clockEl) return;
  const now = new Date();
  clockEl.textContent =
    padTwo(now.getHours()) + ':' +
    padTwo(now.getMinutes()) + ':' +
    padTwo(now.getSeconds());
}

// ── Digit buffer ─────────────────────────────────────────────

function updateDigitDisplay() {
  if (!digitDisplayEl) return;
  const slots = (digitBuffer + '___').slice(0, 3).split('');
  digitDisplayEl.innerHTML = slots
    .map((ch, i) => {
      const empty = ch === '_';
      return `<span class="cf-digit${empty ? ' cf-digit--empty' : ''}">${ch}</span>`;
    })
    .join('');
}

function clearDigitBuffer() {
  digitBuffer = '';
  if (digitTimer) { clearTimeout(digitTimer); digitTimer = null; }
  updateDigitDisplay();
}

function appendDigit(digit) {
  if (digitBuffer.length >= 3) digitBuffer = '';
  digitBuffer += digit;
  updateDigitDisplay();

  if (digitTimer) clearTimeout(digitTimer);

  if (digitBuffer.length === 3) {
    const target = parseInt(digitBuffer, 10);
    clearDigitBuffer();
    loadPage(target);
  } else {
    // Auto-clear if user stops typing
    digitTimer = setTimeout(clearDigitBuffer, DIGIT_TIMEOUT_MS);
  }
}

// ── Listen button ─────────────────────────────────────────────

/**
 * Sync the Listen button's label and aria-pressed state with
 * the current speech state.
 */
function updateListenButton() {
  if (!listenBtn) return;
  const active = isSpeechActive();
  listenBtn.setAttribute('aria-pressed', active ? 'true' : 'false');
  listenBtn.textContent = active ? '\u25A0 STOP' : '\u25BA LISTEN';
}

// ── Page loader ──────────────────────────────────────────────

/**
 * Fetch and display a page by number.
 * Falls back to 404.json if the number is not found.
 *
 * @param {number} pageNum
 * @param {{ fromSiteLoad?: boolean, fromCarousel?: boolean }} [opts]
 *   fromSiteLoad — the site opens straight onto this page (from the URL
 *   hash), not from a visitor action. fromCarousel — PLAY mode moved on;
 *   any other load is manual navigation and stops the carousel.
 */
async function loadPage(pageNum, { fromSiteLoad = false, fromCarousel = false } = {}) {
  if (!fromCarousel) stopCarousel();
  const token = ++loadToken;
  stopSpeech();
  updateListenButton();
  renderPlaceholder('loading', pageNum, frameEl, announceEl);
  // tickClock will fill the clock span that renderPlaceholder just created
  tickClock();

  // Update hash so back/forward works
  history.replaceState(null, '', '#' + String(pageNum).padStart(3, '0'));

  // Pages built in the browser: never fetch a JSON file for them
  if (DYNAMIC_PAGES.includes(pageNum)) {
    return loadLocalWeather(token, fromSiteLoad);
  }
  localIntroShown = false;

  let data;
  try {
    const url = DATA_ROOT + String(pageNum).padStart(3, '0') + '.json';
    const response = await fetch(url);

    if (!response.ok) {
      // Try the 404 page
      if (pageNum !== 404) {
        return loadPage(404);
      }
      throw new Error('404 page itself not found');
    }

    data = await response.json();
  } catch (err) {
    renderPlaceholder('error', pageNum, frameEl, announceEl);
    tickClock();
    return;
  }

  currentPage = data.page ?? pageNum;
  render(data, frameEl, announceEl);
  // World weather: mark the city in the visitor's time zone (display only)
  if (currentPage === WORLD_WEATHER_PAGE) {
    const city = cityForTimezone(visitorTimezone());
    if (city) markLocalCity(frameEl, city);
  }
  // Immediately stamp the clock into the freshly-rendered header
  tickClock();
  updateListenButton();
}

// ── Location-aware pages ──────────────────────────────────────

/** The visitor's IANA timezone, e.g. "Asia/Karachi"; '' if unknown. */
function visitorTimezone() {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || '';
  } catch {
    return '';
  }
}

/** Render a page built in the browser. Stops any speech of the old rows. */
function showBuiltPage(pageData) {
  stopSpeech();
  render(pageData, frameEl, announceEl);
  tickClock();
  updateListenButton();
}

/**
 * P311 YOUR WEATHER. Location is asked for only here, and only after
 * a visitor action: if the site opens straight onto P311, an intro
 * page waits for a tap first. Every failure ends on a fallback page.
 *
 * @param {number} token — this load's token; later loads cancel it
 * @param {boolean} fromSiteLoad
 */
async function loadLocalWeather(token, fromSiteLoad) {
  currentPage = LOCAL_PAGE;
  if (fromSiteLoad) {
    localIntroShown = true;
    showBuiltPage(introRows());
    return;
  }
  localIntroShown = false;

  const early = preflightReason({
    online: navigator.onLine,
    geoSupported: 'geolocation' in navigator,
  });
  if (early) {
    showBuiltPage(fallbackRows(early));
    return;
  }

  showBuiltPage(locatingRows());

  let position;
  try {
    position = await getPosition();
  } catch (reason) {
    if (token === loadToken) showBuiltPage(fallbackRows(reason));
    return;
  }
  if (token !== loadToken) return;            // visitor has moved on
  if (!navigator.onLine) {
    showBuiltPage(fallbackRows('offline'));
    return;
  }

  const fetchedAt = new Date();
  const weather = await fetchLocalWeather(position.coords.latitude, position.coords.longitude);
  if (token !== loadToken) return;
  if (!weather) {
    showBuiltPage(fallbackRows(navigator.onLine ? 'fetch' : 'offline'));
    return;
  }
  const place = placeFromTimezone(visitorTimezone()) ?? placeFromTimezone(weather.tz);
  showBuiltPage(weatherRows(weather, place, fetchedAt));
}

/**
 * One position fix. Resolves with the position, or rejects with a
 * fallback reason: 'denied', 'unavailable' or 'timeout'.
 */
function getPosition() {
  return new Promise((resolve, reject) => {
    let settled = false;
    const finish = fn => value => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      fn(value);
    };
    const timer = setTimeout(finish(reject), GEO_TIMEOUT_MS, 'timeout');
    try {
      navigator.geolocation.getCurrentPosition(
        finish(resolve),
        finish(err => reject(reasonForGeoError(err && err.code))),
        { enableHighAccuracy: false, timeout: GEO_TIMEOUT_MS - 1000, maximumAge: 10 * 60 * 1000 },
      );
    } catch {
      finish(reject)('unavailable');
    }
  });
}

/** Current weather for coordinates, or null on any failure. */
async function fetchLocalWeather(lat, lon) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), WEATHER_TIMEOUT_MS);
  try {
    const res = await fetch(weatherUrl(lat, lon), { signal: controller.signal, cache: 'no-store' });
    if (!res.ok) return null;
    return readWeather(await res.json());
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

// ── Navigation helpers ────────────────────────────────────────

function indexOfPage(num) {
  return PAGE_LIST.indexOf(num);
}

function prevPage() {
  const idx = indexOfPage(currentPage);
  if (idx > 0) {
    loadPage(PAGE_LIST[idx - 1]);
  } else {
    loadPage(PAGE_LIST[PAGE_LIST.length - 1]);
  }
}

function nextPage() {
  const idx = indexOfPage(currentPage);
  if (idx >= 0 && idx < PAGE_LIST.length - 1) {
    loadPage(PAGE_LIST[idx + 1]);
  } else {
    loadPage(PAGE_LIST[0]);
  }
}

// ── Online / offline indicator ────────────────────────────────

function syncOfflineState() {
  document.body.classList.toggle('cf-is-offline', !navigator.onLine);
}

// ── Reveal (concealed quiz answers) ───────────────────────────

/**
 * Show or hide the concealed rows on the current page, and tell
 * screen readers what changed. Does nothing on pages without them.
 */
function revealToggle() {
  if (!frameEl || !frameEl.classList.contains('cf-frame--has-conceal')) return;
  const revealed = toggleReveal(frameEl);
  if (announceEl) announceEl.textContent = revealed ? 'Answers shown' : 'Answers hidden';
}

// ── Keyboard handler ─────────────────────────────────────────

function onKeyDown(e) {
  // Typing in the search box: letters and digits are text, not commands.
  // The input handles its own Enter and Escape.
  if (e.target && e.target.closest && e.target.closest('input, textarea, [contenteditable]')) return;

  // R: reveal or hide concealed rows. Leave Ctrl+R / Cmd+R (reload) alone.
  if ((e.key === 'r' || e.key === 'R') && !e.ctrlKey && !e.metaKey && !e.altKey) {
    e.preventDefault();
    revealToggle();
    return;
  }

  // Digits 0–9: accumulate page number
  if (e.key >= '0' && e.key <= '9') {
    e.preventDefault();
    appendDigit(e.key);
    return;
  }

  switch (e.key) {
    case 'Escape':
      e.preventDefault();
      clearDigitBuffer();
      break;
    case 'ArrowLeft':
    case 'PageUp':
      e.preventDefault();
      clearDigitBuffer();
      prevPage();
      break;
    case 'ArrowRight':
    case 'PageDown':
      e.preventDefault();
      clearDigitBuffer();
      nextPage();
      break;
    case 'Home':
      e.preventDefault();
      clearDigitBuffer();
      loadPage(100);
      break;
  }
}

// ── Panels: keypad and search (only one open at a time) ───────

/**
 * Open one panel, or none. Opening one closes the other, and the body
 * class tells the fit formula which reserve to use.
 *
 * @param {'keypad'|'search'|null} which
 */
function setPanel(which) {
  const panels = {
    keypad: ['cf-keypad', 'cf-keypad-toggle', 'cf-keypad-open'],
    search: ['cf-search', 'cf-search-toggle', 'cf-search-open'],
  };
  for (const [name, [panelId, toggleId, bodyClass]] of Object.entries(panels)) {
    const panel  = document.getElementById(panelId);
    const toggle = document.getElementById(toggleId);
    const open   = name === which;
    if (panel) panel.hidden = !open;
    if (toggle) toggle.setAttribute('aria-expanded', open ? 'true' : 'false');
    document.body.classList.toggle(bodyClass, open);
  }
  if (which === 'search') openSearch();
}

function openPanel() {
  if (!document.getElementById('cf-keypad').hidden) return 'keypad';
  if (!document.getElementById('cf-search').hidden) return 'search';
  return null;
}

// ── Search ───────────────────────────────────────────────────

let searchIndex = null;   // built from cached page files each time the panel opens

/**
 * Load every page file from the cache (network only for a file not yet
 * cached), plus the browser-built P311, and build the search index.
 * Reading Cache Storage directly avoids the service worker's background
 * refresh, so opening search costs no data once pages are cached.
 * A cache read that has not answered within CACHE_READ_MS (this can
 * happen while the service worker is still installing) falls back to
 * an ordinary fetch, so search never waits forever.
 */
async function loadSearchIndex() {
  const files = PAGE_LIST.filter(n => !DYNAMIC_PAGES.includes(n));
  const fromCache = url => ('caches' in window)
    ? Promise.race([
        caches.match(url).catch(() => undefined),
        new Promise(resolve => setTimeout(resolve, CACHE_READ_MS, undefined)),
      ])
    : Promise.resolve(undefined);
  const pages = await Promise.all(files.map(async n => {
    const url = DATA_ROOT + String(n).padStart(3, '0') + '.json';
    try {
      let res = await fromCache(url);
      if (!res) res = await fetch(url);
      return res && res.ok ? await res.json() : null;
    } catch {
      return null;
    }
  }));
  pages.push(introRows());                  // P311: title and intro text
  return buildSearchIndex(pages.filter(Boolean));
}

function searchLimit() {
  const v = parseInt(getComputedStyle(document.documentElement).getPropertyValue('--cf-search-results'), 10);
  return Number.isInteger(v) && v > 0 ? v : 4;
}

/** Show results for the current input value. */
function runSearch() {
  const input    = document.getElementById('cf-search-input');
  const statusEl = document.getElementById('cf-search-status');
  const listEl   = document.getElementById('cf-search-results');
  if (!input || !statusEl || !listEl) return;
  if (!searchIndex) {
    statusEl.textContent = 'Loading pages...';
    listEl.textContent = '';
    return;
  }
  const all   = searchPages(searchIndex, input.value);
  const shown = all.slice(0, searchLimit());
  statusEl.textContent = searchStatus(input.value, all.length, shown.length);
  listEl.textContent = '';
  for (const r of shown) {
    const line = formatResult(r, RESULT_WIDTH);
    const li  = document.createElement('li');
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'cf-search__result';
    btn.dataset.page = String(r.page);
    const num = document.createElement('span');
    num.className = 'cf-search__page';
    num.textContent = line.slice(0, 4);     // "P302"
    btn.append(num, line.slice(4));
    li.appendChild(btn);
    listEl.appendChild(li);
  }
}

async function openSearch() {
  const input = document.getElementById('cf-search-input');
  if (input) input.focus();
  runSearch();
  try {
    searchIndex = await loadSearchIndex();
  } catch {
    searchIndex = searchIndex ?? [];
  }
  runSearch();
}

/** Close the panel and open a page picked from the results. */
function openResult(pageNum) {
  setPanel(null);
  clearDigitBuffer();
  loadPage(pageNum);
}

// ── Carousel (PLAY) ──────────────────────────────────────────

function updatePlayButton() {
  const btn = document.getElementById('cf-play');
  if (btn) btn.setAttribute('aria-pressed', carouselOn ? 'true' : 'false');
  document.body.classList.toggle('cf-carousel-on', carouselOn);
}

function scheduleCarousel() {
  clearTimeout(carouselTimer);
  if (!carouselOn) return;
  carouselTimer = setTimeout(async () => {
    if (!carouselOn) return;
    await loadPage(nextInPlaylist(PLAYLIST, currentPage), { fromCarousel: true });
    scheduleCarousel();
  }, CAROUSEL_INTERVAL_MS);
}

/** Start PLAY: jump to the playlist if off it, then step every 8s. */
async function startCarousel() {
  carouselOn = true;
  updatePlayButton();
  if (announceEl) announceEl.textContent = 'Auto play on';
  if (!PLAYLIST.includes(currentPage)) {
    await loadPage(PLAYLIST[0], { fromCarousel: true });
  }
  scheduleCarousel();
}

/** Stop PLAY at once. Safe to call when it is not running. */
function stopCarousel() {
  if (!carouselOn) return;
  carouselOn = false;
  clearTimeout(carouselTimer);
  carouselTimer = null;
  updatePlayButton();
  if (announceEl) announceEl.textContent = 'Auto play off';
}

// ── Hash navigation ──────────────────────────────────────────

/**
 * Load the page named in the URL hash.
 * @param {{ fromSiteLoad?: boolean }} [opts] — true only for the first load
 */
function handleHash(opts) {
  const hash = location.hash.replace('#', '');
  const num  = parseInt(hash, 10);
  if (!isNaN(num) && num >= 100 && num <= 799) {
    loadPage(num, opts);
  }
}

// ── Init ─────────────────────────────────────────────────────

/**
 * Initialise the router. Call once from index.html after the
 * DOM is ready.
 */
export function init() {
  frameEl        = document.getElementById('cf-frame');
  announceEl     = document.getElementById('cf-announce');
  digitDisplayEl = document.getElementById('cf-digit-display');
  listenBtn      = document.getElementById('cf-listen');

  // Prev / next buttons
  const prevBtn = document.getElementById('cf-prev');
  const nextBtn = document.getElementById('cf-next');
  if (prevBtn) prevBtn.addEventListener('click', () => { clearDigitBuffer(); prevPage(); });
  if (nextBtn) nextBtn.addEventListener('click', () => { clearDigitBuffer(); nextPage(); });

  // Tap or click the page to reveal or hide concealed rows (quiz answers)
  // On the P311 intro, the same tap asks for location (a visitor action).
  if (frameEl) frameEl.addEventListener('click', () => {
    if (localIntroShown && currentPage === LOCAL_PAGE) {
      loadPage(LOCAL_PAGE);
      return;
    }
    revealToggle();
  });

  // Index button
  const indexBtn = document.getElementById('cf-index');
  if (indexBtn) indexBtn.addEventListener('click', () => { clearDigitBuffer(); loadPage(100); });

  // Fastext colour buttons: each carries its target page in data-fastext
  document.querySelectorAll('[data-fastext]').forEach(btn => {
    btn.addEventListener('click', () => {
      clearDigitBuffer();
      loadPage(Number(btn.dataset.fastext));
    });
  });

  // On-screen keypad. Digits feed appendDigit(), the same path as the
  // physical keyboard; CLEAR does what Escape does. "click" fires for
  // mouse, touch and keyboard activation alike.
  const keypadEl     = document.getElementById('cf-keypad');
  const keypadToggle = document.getElementById('cf-keypad-toggle');
  if (keypadEl && keypadToggle) {
    keypadToggle.addEventListener('click', () => {
      setPanel(openPanel() === 'keypad' ? null : 'keypad');
    });
    keypadEl.addEventListener('click', e => {
      const key = e.target.closest('[data-key]');
      if (!key) return;
      if (key.dataset.key === 'clear') {
        clearDigitBuffer();
      } else {
        appendDigit(key.dataset.key);
      }
    });
  }

  // Search panel: toggle, live results, Enter opens the first result,
  // Escape closes. Picking a result closes the panel and opens the page.
  const searchToggle = document.getElementById('cf-search-toggle');
  const searchInput  = document.getElementById('cf-search-input');
  const searchList   = document.getElementById('cf-search-results');
  if (searchToggle && searchInput && searchList) {
    searchToggle.addEventListener('click', () => {
      setPanel(openPanel() === 'search' ? null : 'search');
    });
    searchInput.addEventListener('input', runSearch);
    searchInput.addEventListener('keydown', e => {
      if (e.key === 'Escape') {
        e.preventDefault();
        setPanel(null);
        searchToggle.focus();
      } else if (e.key === 'Enter') {
        e.preventDefault();
        const first = searchList.querySelector('[data-page]');
        if (first) openResult(Number(first.dataset.page));
      }
    });
    searchList.addEventListener('click', e => {
      const btn = e.target.closest('[data-page]');
      if (btn) openResult(Number(btn.dataset.page));
    });
  }

  // PLAY: carousel through the main pages. Any key press, tap or click
  // anywhere stops it at once (capture phase, before the target's own
  // handler); the PLAY button itself toggles it instead.
  const playBtn = document.getElementById('cf-play');
  if (playBtn) {
    playBtn.addEventListener('click', () => {
      if (carouselOn) stopCarousel();
      else startCarousel();
    });
  }
  document.addEventListener('pointerdown', e => {
    if (carouselOn && !(e.target.closest && e.target.closest('#cf-play'))) stopCarousel();
  }, true);
  document.addEventListener('keydown', e => {
    // Enter or Space on a focused PLAY button is its own toggle
    if (carouselOn && !(e.target === playBtn && (e.key === 'Enter' || e.key === ' '))) stopCarousel();
  }, true);

  // Listen / stop button
  if (listenBtn) {
    listenBtn.addEventListener('click', () => {
      const text = extractPlainText(frameEl);
      toggleSpeech(text);
      // Sync button state after a brief tick (SpeechSynthesis.speaking may lag)
      setTimeout(updateListenButton, 50);
    });
  }

  // Keyboard
  document.addEventListener('keydown', onKeyDown);

  // Online / offline
  window.addEventListener('online',  syncOfflineState);
  window.addEventListener('offline', syncOfflineState);
  syncOfflineState();

  // Clock
  tickClock();
  setInterval(tickClock, CLOCK_INTERVAL_MS);

  // Initial digit display
  updateDigitDisplay();

  // Hash or default to index
  if (location.hash && location.hash.length > 1) {
    handleHash({ fromSiteLoad: true });
  } else {
    loadPage(100);
  }

  window.addEventListener('hashchange', () => handleHash());
}
