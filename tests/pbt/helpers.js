/**
 * helpers.js — shared utilities for ReCeefax property-based tests.
 *
 * Provides a seeded PRNG and generators that produce arbitrary inputs
 * without any external dependencies.  Every exported generator is a
 * function that takes a Rng instance and returns one sample value.
 */

// ── Seeded PRNG (xorshift32) ──────────────────────────────────────────────
/**
 * A tiny, deterministic 32-bit xorshift PRNG.
 *
 * @param {number} seed — 32-bit unsigned integer (0 becomes 1)
 */
export class Rng {
  constructor(seed) {
    this._state = (seed >>> 0) || 1;
  }

  /** Returns a 32-bit unsigned integer. */
  next() {
    let x = this._state;
    x ^= x << 13;
    x ^= x >>> 17;
    x ^= x << 5;
    this._state = x >>> 0;
    return this._state;
  }

  /** Returns a float in [0, 1). */
  float() {
    return this.next() / 0x100000000;
  }

  /** Returns an integer in [0, max). */
  int(max) {
    return Math.floor(this.float() * max);
  }

  /** Returns an integer in [min, max]. */
  range(min, max) {
    return min + this.int(max - min + 1);
  }

  /** Picks a random element from an array. */
  pick(arr) {
    return arr[this.int(arr.length)];
  }
}

// ── Alphabet pools ────────────────────────────────────────────────────────
const ALPHA      = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz';
const ALPHANUM   = ALPHA + '0123456789';
const PRINTABLE  = ALPHANUM + ' .,;:!?-()\'"%';
const DIGITS     = '0123456789';
const MONTHS     = ['JAN','FEB','MAR','APR','MAY','JUN',
                    'JUL','AUG','SEP','OCT','NOV','DEC'];
const WEEKDAYS   = ['MON','TUE','WED','THU','FRI','SAT','SUN'];
const MOSAIC_COLOURS = ['black','white','red','green','yellow','blue','magenta','cyan'];

// ── Primitive generators ──────────────────────────────────────────────────

/** Generate a random string from a character pool of a given length. */
function genStringFrom(rng, pool, len) {
  let s = '';
  for (let i = 0; i < len; i++) s += pool[rng.int(pool.length)];
  return s;
}

/** Generate a word (1–12 chars from ALPHA). */
export function genWord(rng) {
  return genStringFrom(rng, ALPHA, rng.range(1, 12));
}

/** Generate a number token like "42", "3.14", "99%". */
export function genNumberToken(rng) {
  const n = rng.range(10, 9999);  // multi-digit so validation picks it up
  const kind = rng.int(3);
  if (kind === 0) return String(n) + '%';
  if (kind === 1) return String(n) + '.' + rng.range(1, 99);
  return String(n);
}

/** Generate a date token like "WED 23 JUL" or "23 JUL 2025". */
export function genDateToken(rng) {
  const day  = rng.range(1, 28);
  const mon  = rng.pick(MONTHS);
  const year = rng.range(2020, 2030);
  const kind = rng.int(3);
  if (kind === 0) return rng.pick(WEEKDAYS) + ' ' + day + ' ' + mon;
  if (kind === 1) return day + ' ' + mon + ' ' + year;
  return mon + ' ' + year;
}

/** Generate a score token like "3-1" or "42-38". */
export function genScoreToken(rng) {
  return rng.range(0, 20) + '-' + rng.range(0, 20);
}

/** Generate a sentence made of random words, with optional numeric tokens. */
export function genSentence(rng, withNumbers = false) {
  const wordCount = rng.range(2, 10);
  const parts = [];
  for (let i = 0; i < wordCount; i++) {
    if (withNumbers && rng.float() < 0.3) {
      parts.push(genNumberToken(rng));
    } else {
      parts.push(genWord(rng));
    }
  }
  return parts.join(' ');
}

/** Generate a string of arbitrary length (0–200 printable chars). */
export function genArbitraryText(rng) {
  const len = rng.range(0, 200);
  return genStringFrom(rng, PRINTABLE, len);
}

/**
 * Generate a text that deliberately contains numbers, dates, and scores
 * embedded among regular words.
 */
export function genTextWithTokens(rng) {
  const sentenceCount = rng.range(1, 5);
  const sentences = [];
  for (let i = 0; i < sentenceCount; i++) {
    sentences.push(genSentence(rng, true));
  }
  // Sprinkle in explicit date and score tokens
  if (rng.float() < 0.7) sentences.push(genDateToken(rng));
  if (rng.float() < 0.5) sentences.push(genScoreToken(rng));
  return sentences.join(' ');
}

/** Generate a valid mosaic palette colour name. */
export function genColour(rng) {
  return rng.pick(MOSAIC_COLOURS);
}

/**
 * Generate a minimal valid page JSON object with random content.
 * All text rows are guaranteed ≤40 chars (the full frame width).
 */
export function genPageJson(rng, pageNum) {
  const num = pageNum ?? rng.range(100, 799);
  const title = genStringFrom(rng, ALPHA, rng.range(3, 20)).toUpperCase();

  const rows = [];
  // Row 0: header
  rows.push({ text: ' P' + num + ' ' + title.padEnd(35).slice(0, 35) + ' ', fg: 'white', bg: 'blue' });

  // Rows 1–24: content
  for (let i = 1; i < 25; i++) {
    const fg = i === 24 ? 'cyan' : rng.pick(['white', 'white', 'white', 'yellow', 'cyan', 'green']);
    const bg = 'black';
    // Generate a text that is at most 40 chars, padded
    const rawLen = rng.range(0, 38);
    const rawText = genStringFrom(rng, PRINTABLE, rawLen);
    // Pad to exactly 40 and slice to 40
    const text = rawText.padEnd(40).slice(0, 40);
    rows.push({ text, fg, bg });
  }

  return { page: num, title, updated: '2025-01-01T00:00:00Z', rows };
}

// ── Runner ────────────────────────────────────────────────────────────────

/**
 * Run a property test with a seeded PRNG.
 *
 * @param {object} opts
 * @param {number}   opts.cases    — number of random cases to run (default 1000)
 * @param {number}   opts.seed     — base seed (default 0xDEADBEEF)
 * @param {string}   opts.name     — property name for reporting
 * @param {function} opts.property — (rng, caseIndex) => void  throws on failure
 * @returns {{ name: string, cases: number, passed: boolean, error?: string }}
 */
export function runProperty({ cases = 1000, seed = 0xDEADBEEF, name, property }) {
  for (let i = 0; i < cases; i++) {
    // Each case gets its own independently-seeded rng so the sequence is
    // deterministic regardless of how many calls the previous case made.
    const rng = new Rng(seed ^ (i * 0x9e3779b9));
    try {
      property(rng, i);
    } catch (err) {
      return {
        name,
        cases: i + 1,
        passed: false,
        error: `Case ${i}: ${err.message}`,
      };
    }
  }
  return { name, cases, passed: true };
}

/** Expose the mosaic colour list for use in palette tests. */
export { MOSAIC_COLOURS };
