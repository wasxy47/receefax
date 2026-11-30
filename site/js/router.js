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

import { render, renderPlaceholder, extractPlainText, toggleReveal } from './renderer.js';
import { stop as stopSpeech, toggle as toggleSpeech, isActive as isSpeechActive } from './speech.js';

// ── Configuration ────────────────────────────────────────────

/**
 * Ordered list of all pages the site knows about.
 * The build pipeline will regenerate this from data/pages/
 * in the future; for now it is hand-maintained.
 */
const PAGE_LIST = [
  100, 101,
  200, 201, 202, 203, 204, 205, 206,
  300, 301, 302, 303, 304, 305, 306, 307, 308, 310,
  400, 401, 402, 403,
  500, 501, 502,
  600,
];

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
 */
async function loadPage(pageNum) {
  stopSpeech();
  updateListenButton();
  renderPlaceholder('loading', pageNum, frameEl, announceEl);
  // tickClock will fill the clock span that renderPlaceholder just created
  tickClock();

  // Update hash so back/forward works
  history.replaceState(null, '', '#' + String(pageNum).padStart(3, '0'));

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
  // Immediately stamp the clock into the freshly-rendered header
  tickClock();
  updateListenButton();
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

// ── Hash navigation ──────────────────────────────────────────

function handleHash() {
  const hash = location.hash.replace('#', '');
  const num  = parseInt(hash, 10);
  if (!isNaN(num) && num >= 100 && num <= 799) {
    loadPage(num);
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
  if (frameEl) frameEl.addEventListener('click', revealToggle);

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
      const open = keypadEl.hidden;           // hidden now → opening
      keypadEl.hidden = !open;
      keypadToggle.setAttribute('aria-expanded', open ? 'true' : 'false');
      document.body.classList.toggle('cf-keypad-open', open);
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
    handleHash();
  } else {
    loadPage(100);
  }

  window.addEventListener('hashchange', handleHash);
}
