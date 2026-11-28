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

import { render, renderPlaceholder, extractPlainText } from './renderer.js';
import { stop as stopSpeech } from './speech.js';

// ── Configuration ────────────────────────────────────────────

/**
 * Ordered list of all pages the site knows about.
 * The build pipeline will regenerate this from data/pages/
 * in the future; for now it is hand-maintained.
 */
const PAGE_LIST = [100, 101, 200, 201, 300, 302, 303, 400, 401, 500];

const DATA_ROOT = '../data/pages/';
const CLOCK_INTERVAL_MS = 1000;
const DIGIT_TIMEOUT_MS  = 3000;  // reset buffer if idle

// ── State ────────────────────────────────────────────────────

let currentPage   = 100;
let digitBuffer   = '';
let digitTimer    = null;
let frameEl       = null;
let announceEl    = null;
let headerPageEl  = null;
let headerTitleEl = null;
let digitDisplayEl = null;

// ── Clock ────────────────────────────────────────────────────

function padTwo(n) {
  return String(n).padStart(2, '0');
}

function tickClock() {
  const clockEl = document.getElementById('cf-clock');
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

// ── Page loader ──────────────────────────────────────────────

/**
 * Update the header row (row 0) with the current page number
 * and title. The header is part of the frame and is rendered
 * by the full render() call, but we also re-stamp it after
 * the clock or online-state changes without re-fetching.
 */
function stampHeader(pageNum, title) {
  if (!headerPageEl || !headerTitleEl) return;
  headerPageEl.textContent  = 'P' + String(pageNum).padStart(3, '0');
  headerTitleEl.textContent = (title ?? '').toUpperCase().slice(0, 20);
}

/**
 * Fetch and display a page by number.
 * Falls back to 404.json if the number is not found.
 *
 * @param {number} pageNum
 */
async function loadPage(pageNum) {
  stopSpeech();
  renderPlaceholder('loading', pageNum, frameEl, announceEl);
  stampHeader(pageNum, 'LOADING...');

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
    stampHeader(pageNum, 'ERROR');
    return;
  }

  currentPage = data.page ?? pageNum;
  render(data, frameEl, announceEl);
  stampHeader(currentPage, data.title);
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

// ── Keyboard handler ─────────────────────────────────────────

function onKeyDown(e) {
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
  headerPageEl   = document.getElementById('cf-header-page');
  headerTitleEl  = document.getElementById('cf-header-title');
  digitDisplayEl = document.getElementById('cf-digit-display');

  // Prev / next buttons
  const prevBtn = document.getElementById('cf-prev');
  const nextBtn = document.getElementById('cf-next');
  if (prevBtn) prevBtn.addEventListener('click', () => { clearDigitBuffer(); prevPage(); });
  if (nextBtn) nextBtn.addEventListener('click', () => { clearDigitBuffer(); nextPage(); });

  // Index button
  const indexBtn = document.getElementById('cf-index');
  if (indexBtn) indexBtn.addEventListener('click', () => { clearDigitBuffer(); loadPage(100); });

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
