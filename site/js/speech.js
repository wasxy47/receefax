/**
 * speech.js — ReCeefax read-aloud wrapper
 *
 * Wraps window.SpeechSynthesis. No third-party library.
 * Exports: speak(text), stop(), toggle(text), isActive(),
 *          normalizeForSpeech(text), pickVoice(voices)
 *
 * Text flow: renderer.extractPlainText() strips decorative block and
 * box-drawing glyphs, then normalizeForSpeech() rewrites the text into
 * spoken form (times, dates, page numbers, units, capitals). Only the
 * spoken text changes; the displayed frame is never touched.
 *
 * Module boundary: imports nothing.
 */

// ── State ────────────────────────────────────────────────────

let _active = false;
let _voice  = null;   // best English voice found so far, or null

// ── Feature detection ────────────────────────────────────────

function supported() {
  return typeof window !== 'undefined' && 'speechSynthesis' in window;
}

// ── Spoken-form text ─────────────────────────────────────────

const DAYS = {
  MON: 'Monday', TUE: 'Tuesday', WED: 'Wednesday', THU: 'Thursday',
  FRI: 'Friday', SAT: 'Saturday', SUN: 'Sunday',
};
const MONTHS = {
  JAN: 'January', FEB: 'February', MAR: 'March', APR: 'April',
  MAY: 'May', JUN: 'June', JUL: 'July', AUG: 'August',
  SEP: 'September', OCT: 'October', NOV: 'November', DEC: 'December',
};
const MONTH_NAMES = Object.values(MONTHS);   // January ... December, in order
const COMPASS = {
  N: 'north', NE: 'north east', E: 'east', SE: 'south east',
  S: 'south', SW: 'south west', W: 'west', NW: 'north west',
};

// Capitalised words that are read as letters or are proper short forms.
// Everything else in capitals is lowered so engines do not spell it out.
const KEEP_CAPS = new Set([
  'AM', 'PM', 'BBC', 'ITV', 'NHS', 'UK', 'USA', 'EU', 'UN', 'TV', 'MP',
  'VAR', 'UTC', 'RSS',
]);

// Day and month names in capitals (MON) or title case (Mon) only,
// so ordinary words such as "may", "sat" or "sun" are left alone.
const DAY_RE   = '(MON|TUE|WED|THU|FRI|SAT|SUN|Mon|Tue|Wed|Thu|Fri|Sat|Sun)';
const MONTH_RE = '(JAN|FEB|MAR|APR|MAY|JUN|JUL|AUG|SEP|OCT|NOV|DEC|' +
                 'Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)';

const ARROWS = /[\u25B2\u25B6\u25BA\u25BC\u25C0\u25C4]/g;   // ▲ ▶ ► ▼ ◀ ◄

const ONES = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven',
  'eight', 'nine', 'ten', 'eleven', 'twelve', 'thirteen', 'fourteen',
  'fifteen', 'sixteen', 'seventeen', 'eighteen', 'nineteen'];
const TENS = ['', '', 'twenty', 'thirty', 'forty', 'fifty', 'sixty',
  'seventy', 'eighty', 'ninety'];
const SCALES = ['', ' thousand', ' million', ' billion'];

/** 0-99 in words, e.g. 64 → "sixty-four". */
function underHundred(n) {
  if (n < 20) return ONES[n];
  return TENS[Math.floor(n / 10)] + (n % 10 ? '-' + ONES[n % 10] : '');
}

/** 0-999 in words, British style: 164 → "one hundred and sixty-four". */
function underThousand(n) {
  const h = Math.floor(n / 100), rest = n % 100;
  if (!h) return underHundred(rest);
  return ONES[h] + ' hundred' + (rest ? ' and ' + underHundred(rest) : '');
}

/**
 * Whole number in words, British style.
 * 2000 → "two thousand", 2164 → "two thousand one hundred and sixty-four",
 * 2005 → "two thousand and five".
 *
 * @param {number} n — integer, 0 <= n < 1e12
 * @returns {string}
 */
function numberToWords(n) {
  if (n === 0) return 'zero';
  const groups = [];
  for (let x = n; x > 0; x = Math.floor(x / 1000)) groups.push(x % 1000);
  const parts = [];
  for (let i = groups.length - 1; i >= 0; i--) {
    const g = groups[i];
    if (!g) continue;
    const words = underThousand(g) + SCALES[i];
    // "two thousand and five": a final group under 100 after larger groups
    parts.push(i === 0 && g < 100 && groups.length > 1 ? 'and ' + words : words);
  }
  return parts.join(' ');
}

/** 24-hour "14:30" → "2:30 PM", "08:00" → "8 AM", "00:15" → "12:15 AM". */
function spokenTime(hh, mm) {
  const h = Number(hh);
  const suffix = h < 12 ? 'AM' : 'PM';
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return mm === '00' ? `${h12} ${suffix}` : `${h12}:${mm} ${suffix}`;
}

/**
 * Footer navigation row "◄ P300  P100  P303 ►" →
 * "Previous, P300. P100. Next, P303." (page numbers expanded later).
 * Other arrow layouts read each arrow in place as "previous" / "next".
 */
function footerToWords(line) {
  const m = line.match(/^◄\s*(P\d{3})\s+(P\d{3})\s+(P\d{3})\s*►$/);
  if (m) return `Previous, ${m[1]}. ${m[2]}. Next, ${m[3]}.`;
  return line.replace(/◄/g, ' previous ').replace(/►/g, ' next ');
}

/** Apply every spoken-form rule to one line of text. */
function normalizeLine(line, isFooter) {
  let s = isFooter ? footerToWords(line) : line;
  s = s.replace(ARROWS, ' ');
  // A row that starts in lower case continues the sentence from the row
  // above, so only rows that start with a capital or a digit get a
  // capital in speech.
  const startsUpper = /^[^A-Za-z0-9]*[A-Z0-9]/.test(s);

  // Units and symbols (before comma numbers, so "2,000 KB" still matches)
  s = s
    .replace(/(\d[\d,]*)\s?KB\b/g, (_, n) => `${n} ${n === '1' ? 'kilobyte' : 'kilobytes'}`)
    .replace(/(\d[\d,]*)\s?MB\b/g, (_, n) => `${n} ${n === '1' ? 'megabyte' : 'megabytes'}`)
    .replace(/(\d)\s?°\s?C\b/g, '$1 degrees Celsius')
    .replace(/(\d)C\b/g, '$1 degrees Celsius')
    .replace(/\b(N|NE|E|SE|S|SW|W|NW)(?=\s+\d+\s*km\/h)/g, d => COMPASS[d])
    .replace(/(\d)\s?km\/h\b/g, '$1 kilometres per hour')
    .replace(/(\d)\s?%/g, '$1 percent')
    .replace(/\s&\s/g, ' and ')
    .replace(/\s*\.{4,}\s*/g, ', ')            // A-Z index dot leaders
    .replace(/\bA-Z\b/g, 'A to Z')
    .replace(/\s+--\s+/g, ', ');

  // ISO dates: 2026-11-30 → "30 November 2026"
  s = s.replace(/\b(\d{4})-(\d{2})-(\d{2})\b/g, (all, y, m, d) => {
    const month = MONTH_NAMES[Number(m) - 1];
    const day = Number(d);
    return month && day >= 1 && day <= 31 ? `${day} ${month} ${y}` : all;
  });

  // Short words: Temp → temperature, Avg → average
  s = s
    .replace(/\b(?:TEMP|Temp|temp)\b/g, 'temperature')
    .replace(/\b(?:AVG|Avg|avg)\b/g, 'average');

  // Comma numbers: 2,000 → "two thousand"
  s = s.replace(/\b\d{1,3}(?:,\d{3})+\b/g, n => numberToWords(Number(n.replace(/,/g, ''))));

  // 24-hour times, with optional seconds (the header clock) dropped.
  // "08:00-12:00" reads as "8 AM to 12 PM".
  s = s
    .replace(/\b([01]?\d|2[0-3]):([0-5]\d)(?::[0-5]\d)?\b/g, (_, h, m) => spokenTime(h, m))
    .replace(/\b(AM|PM)\s?-\s?(\d)/g, '$1 to $2');

  // Dates: day pairs ("SAT and SUN", "MON to FRI", "Mon-Fri"),
  // days before a number, and months next to a number.
  s = s
    .replace(new RegExp(`\\b${DAY_RE}(\\s+(?:to|and|TO|AND)\\s+|\\s?-\\s?)${DAY_RE}\\b`, 'g'),
      (_, a, sep, b) => `${DAYS[a.toUpperCase()]}${/-/.test(sep) ? ' to ' : sep}${DAYS[b.toUpperCase()]}`)
    .replace(new RegExp(`\\b${DAY_RE}(?=\\s+\\d)`, 'g'), d => DAYS[d.toUpperCase()])
    .replace(new RegExp(`\\b(\\d{1,2})\\s+${MONTH_RE}\\b`, 'g'), (_, d, m) => `${d} ${MONTHS[m.toUpperCase()]}`)
    .replace(new RegExp(`\\b${MONTH_RE}\\s+(\\d{1,2})\\b`, 'g'), (_, m, d) => `${MONTHS[m.toUpperCase()]} ${d}`);

  // Page references: P302 → "page 302"
  s = s.replace(/\bP(\d{3})\b/g, 'page $1');

  // ALL-CAPS words to lower case, except short forms in KEEP_CAPS.
  // The service name keeps its own spelling.
  s = s.replace(/\bRECEEFAX\b/g, 'ReCeefax');
  // A lone "A" before a capitals word is the article ("TYPE A PAGE"),
  // so lower it too; "Hall A" keeps its letter.
  const CAPS_WORD = /(?<![A-Za-z0-9])[A-Z][A-Z']*[A-Z](?![A-Za-z0-9])/g;
  s = s.replace(/(?<![A-Za-z0-9])A(?=\s+[A-Z][A-Z']*[A-Z](?![A-Za-z0-9]))/g, 'a');
  s = s.replace(CAPS_WORD, w => (KEEP_CAPS.has(w) ? w : w.toLowerCase()));

  // Tidy spaces, then capitalise sentence starts
  s = s.replace(/\s+/g, ' ').replace(/\s+([,.])/g, '$1').trim();
  s = s.replace(/([.!?]\s+)([a-z])/g, (_, pre, c) => pre + c.toUpperCase());
  if (startsUpper) s = s.replace(/^([^A-Za-z0-9]*)([a-z])/, (_, pre, c) => pre + c.toUpperCase());
  return s;
}

/**
 * Rewrite page text into a form that speech engines read naturally.
 * Input is newline-separated rows from extractPlainText(); the last
 * row is treated as the footer navigation row when it holds ◄ or ►.
 * Returns newline-separated spoken lines (empty lines removed).
 *
 * @param {string} text
 * @returns {string}
 */
export function normalizeForSpeech(text) {
  const lines = String(text ?? '').split('\n');
  const last = lines.length - 1;
  return lines
    .map((line, i) => normalizeLine(line, i === last && /[◄►]/.test(line)))
    .filter(Boolean)
    .join('\n');
}

// ── Voice choice ─────────────────────────────────────────────

/**
 * Pick the read-aloud voice. The developer has fixed this choice for
 * all users; there is no setting. Priority:
 *   1. the voice named exactly "Google UK English Male"
 *   2. Microsoft's en-GB natural male: name contains "Ryan" and "Natural"
 *   3. Microsoft's en-US natural male: name contains "Christopher" and "Natural"
 *   4. any voice whose name contains both "Natural" and "Male"
 *      ("Male" as a whole word, so "Female" does not match)
 *   5. the previous automatic order: a Google UK English voice, any
 *      Google English voice, any English "Natural" voice (en-GB first
 *      within these), then the browser default
 * Steps 2-5 consider English voices only, so a non-English voice never
 * reads the English pages. Returns null when no voices are known yet.
 *
 * @param {SpeechSynthesisVoice[]} voices
 * @returns {SpeechSynthesisVoice|null}
 */
export function pickVoice(voices) {
  const list = Array.from(voices ?? []);
  const named = (v, ...words) => words.every(w => new RegExp(`\\b${w}\\b`, 'i').test(v.name ?? ''));
  // British English first within each tier (the old en-GB default)
  const english = list
    .filter(v => /^en([-_]|$)/i.test(v.lang ?? ''))
    .sort((a, b) => Number(/^en[-_]GB$/i.test(b.lang)) - Number(/^en[-_]GB$/i.test(a.lang)));
  return list.find(v => v.name === 'Google UK English Male')
      ?? english.find(v => named(v, 'Ryan', 'Natural'))
      ?? english.find(v => named(v, 'Christopher', 'Natural'))
      ?? english.find(v => named(v, 'Natural', 'Male'))
      ?? english.find(v => /google uk english/i.test(v.name))
      ?? english.find(v => /google/i.test(v.name))
      ?? english.find(v => /natural/i.test(v.name))
      ?? list.find(v => v.default)
      ?? null;
}

/** Refresh the cached voice from the current voice list. */
function refreshVoice() {
  if (!supported()) return;
  _voice = pickVoice(window.speechSynthesis.getVoices());
}

// Voices load asynchronously in some browsers (getVoices() is empty
// at first). Pick now, and again whenever the list changes.
if (supported()) {
  refreshVoice();
  const synth = window.speechSynthesis;
  if (typeof synth.addEventListener === 'function') {
    synth.addEventListener('voiceschanged', refreshVoice);
  } else {
    synth.onvoiceschanged = refreshVoice;
  }
}

// ── Speech chunks ────────────────────────────────────────────

// The header clock ("14:03:21") at the end of row 0 is not spoken.
const HEADER_CLOCK = /\s*\b\d{1,2}:\d{2}(?::\d{2})?\s*$/;

/**
 * Join the spoken lines of one block into one utterance. A line that
 * starts in lower case continues the sentence above, so it joins with
 * a space; otherwise a line with no closing punctuation gets a full
 * stop, so list items ("Top stories", "Page 201 ...") are read as
 * separate phrases instead of one run-on sentence.
 */
function joinBlock(lines) {
  let out = '';
  lines.forEach((line, i) => {
    if (i === 0) { out = line; return; }
    const continues = /^[a-z]/.test(line);
    const closed = /[.!?:;,]$/.test(out);
    out += (continues || closed ? ' ' : '. ') + line;
  });
  return out;
}

// A spoken page reference: "page 302", "Page 302" or "pages 304 to 308"
const SPOKEN_REF = /\bpages? \d{3}\b/gi;
// A page range on screen: "P304-P308"
const PAGE_RANGE = /\bP(\d{3})-P(\d{3})\b/g;
// The footer navigation row: "◄ P300   P100   P303 ►"
const FOOTER_ROW = /[◄►]/;

/** Upper-case a leading letter ("page 302" → "Page 302"); "3-day" stays. */
function capitalise(s) {
  return s.replace(/^([^A-Za-z0-9]*)([a-z])/, (_, pre, c) => pre + c.toUpperCase());
}

/**
 * Split one block's spoken lines into sub-chunks so that every page
 * reference starts a new one: "Page 200 National news page 201 Top
 * story" becomes "Page 200 National news" | "Page 201 Top story", and
 * "For weather see page 302" becomes "For weather see" | "Page 302".
 * A line with a reference also ends its sub-chunk, so the next line
 * starts fresh. Lines without references are joined (see joinBlock).
 *
 * @param {string[]} lines — normalized spoken lines of one block
 * @returns {string[]}
 */
function splitAtPageRefs(lines) {
  const chunks = [];
  let current = [];
  const flush = () => {
    if (current.length) chunks.push(joinBlock(current));
    current = [];
  };
  for (const line of lines) {
    const starts = [...line.matchAll(SPOKEN_REF)].map(m => m.index);
    if (starts.length === 0) {
      current.push(line);
      continue;
    }
    const cuts = starts.filter(i => i > 0);
    const parts = [];
    let from = 0;
    for (const i of cuts) { parts.push(line.slice(from, i).trim()); from = i; }
    parts.push(line.slice(from).trim());
    parts.filter(Boolean).forEach((part, k) => {
      // Text before the first reference continues the current chunk;
      // a reference always starts a new one.
      if (k > 0 || starts[0] === 0) flush();
      current.push(part);
    });
    flush();
  }
  flush();
  return chunks;
}

/**
 * Split page text into the chunks read aloud, one utterance each, so
 * the voice pauses between them:
 *   1. the header: page number and title (the clock is dropped)
 *   2. one chunk per block of rows, where blank rows separate blocks,
 *      split again so every page reference starts its own chunk
 *   3. the footer navigation row, one chunk per part:
 *      "Previous, page 300." | "Page 100." | "Next, page 303."
 * Each chunk goes through normalizeForSpeech() unchanged; page ranges
 * ("P304-P308") are read as "pages 304 to 308" first.
 * Pure: no window, no speech engine.
 *
 * @param {string} text — from extractPlainText(): rows, '' between blocks
 * @returns {string[]} chunks in speaking order; [] for an empty page
 */
export function buildSpeechChunks(text) {
  const lines = String(text ?? '').split('\n').map(l => l.trim().replace(PAGE_RANGE, 'pages $1 to $2'));
  while (lines.length && lines[0] === '') lines.shift();
  if (lines.length === 0) return [];

  const header = lines.shift().replace(HEADER_CLOCK, '');
  const footer = lines.length && FOOTER_ROW.test(lines[lines.length - 1]) ? lines.pop() : null;

  const blocks = [];
  let current = [];
  for (const line of lines) {
    if (line === '') {
      if (current.length) blocks.push(current);
      current = [];
    } else {
      current.push(line);
    }
  }
  if (current.length) blocks.push(current);

  const spoken = block => normalizeForSpeech(block.join('\n')).split('\n').filter(Boolean);
  const headerLines = spoken([header]);
  const chunks = [
    ...(headerLines.length ? [joinBlock(headerLines)] : []),
    ...blocks.flatMap(block => splitAtPageRefs(spoken(block))),
  ];
  if (footer) {
    // Alone, the footer is the last line, so it reads as previous / next
    chunks.push(...normalizeForSpeech(footer).split(/(?<=\.)\s+/).filter(Boolean));
  }
  return chunks.filter(Boolean).map(capitalise);
}

// ── Public API ───────────────────────────────────────────────

export const SPEECH_RATE = 0.92;

// Bumped by every speak() and stop(); utterances from an older run
// never start the next chunk, so nothing old is ever left queued.
let _run = 0;

/**
 * Read `text` aloud from the beginning, as a queue of chunks (see
 * buildSpeechChunks). Only one chunk is handed to the engine at a time;
 * the next starts when it ends, which gives a natural pause between
 * blocks. Cancels any speech in progress first.
 *
 * @param {string} text — rows from extractPlainText(), '' between blocks
 */
export function speak(text) {
  if (!supported()) return;
  const run = ++_run;
  window.speechSynthesis.cancel();
  if (!_voice) refreshVoice();

  const chunks = buildSpeechChunks(text);
  if (chunks.length === 0) { _active = false; return; }
  _active = true;

  const next = i => {
    if (run !== _run) return;                 // stopped, or a newer page started
    if (i >= chunks.length) { _active = false; return; }
    const utterance = new SpeechSynthesisUtterance(chunks[i]);
    if (_voice) {
      utterance.voice = _voice;
      utterance.lang  = _voice.lang;
    } else {
      utterance.lang = 'en-GB';
    }
    utterance.rate = SPEECH_RATE;
    // Android Chrome can leave speech paused between utterances; resume()
    // as each chunk starts (and right after queueing it) un-sticks it.
    utterance.onstart = () => window.speechSynthesis.resume();
    utterance.onend = () => next(i + 1);
    utterance.onerror = e => {
      // cancel() reports "interrupted" / "canceled": that run is over
      if (e && (e.error === 'interrupted' || e.error === 'canceled')) return;
      next(i + 1);
    };
    window.speechSynthesis.speak(utterance);
    window.speechSynthesis.resume();
  };
  next(0);
}

/**
 * Stop any in-progress speech and drop the rest of the queue.
 */
export function stop() {
  if (!supported()) return;
  _run++;
  window.speechSynthesis.cancel();
  _active = false;
}

/**
 * Toggle read-aloud. If currently speaking, stop.
 * If stopped, speak the given text.
 *
 * @param {string} text — plain text from extractPlainText()
 */
export function toggle(text) {
  if (!supported()) return;
  if (_active) {
    stop();
  } else {
    speak(text);
  }
}

/**
 * Returns true if speech is currently active.
 *
 * @returns {boolean}
 */
export function isActive() {
  // _active is cleared when the last chunk ends or on stop(). The
  // engine's own "speaking" flag is false in the gaps between chunks,
  // so it is not used here.
  return _active && supported();
}
