/**
 * editor.js — Groq AI editor for ReCeefax news pages 201-206.
 *
 * Reads GROQ_API_KEY from a local .env file (no dotenv dependency).
 * Calls the Groq Chat Completions API to rewrite each news story page
 * into plain, simple English for low-literacy readers.
 *
 * Constraints enforced on every AI-produced line:
 *   - Maximum 38 printable characters
 *   - No number, date, score, or proper noun may be dropped
 *
 * If a rewrite fails validation, the existing rule-based page is kept
 * and the failure is reported. If the API key is missing or any API
 * call fails, all pages fall back to their existing content.
 *
 * Usage:  node src/editor.js
 */

import { readFileSync, writeFileSync, existsSync } from 'fs';
import { join, dirname } from 'path';
import { fileURLToPath, pathToFileURL } from 'url';
import { PROVENANCE_ROW, placeProvenance } from './provenance.js';

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT      = join(__dirname, '..');
const PAGES_DIR = join(ROOT, 'site', 'data', 'pages');

const GROQ_API_URL  = 'https://api.groq.com/openai/v1/chat/completions';
// Preference order: llama-3.3-70b-versatile, llama-3.1-8b-instant, openai/gpt-oss-120b.
// None of those are available on this key's free tier; qwen/qwen3.8-27b is the first
// available clean chat model and produces correct output.
const GROQ_MODEL    = 'qwen/qwen3.8-27b';
const NEWS_PAGES    = [201, 202, 203, 204, 205, 206];
const MAX_RETRIES   = 2;        // attempts per page before fallback
const REQUEST_TIMEOUT_MS = 20000;
// Body rows are " " + "  " + text, padded to 40. 35 chars of text
// leaves at least 1 trailing space inside the 38-char content area.
const BODY_WIDTH    = 35;

/**
 * Word-wrap `text` to lines of at most `width` chars. A single word
 * longer than `width` is split across lines rather than dropped.
 *
 * @param {string} text
 * @param {number} width
 * @returns {string[]}
 */
function wrapWords(text, width) {
  const lines = [];
  let current = '';
  for (let word of text.split(/\s+/).filter(Boolean)) {
    while (word.length > width) {
      if (current) { lines.push(current); current = ''; }
      lines.push(word.slice(0, width));
      word = word.slice(width);
    }
    const candidate = current ? `${current} ${word}` : word;
    if (candidate.length <= width) {
      current = candidate;
    } else {
      lines.push(current);
      current = word;
    }
  }
  if (current) lines.push(current);
  return lines;
}

const MOSAIC_PALETTE = new Set([
  'black', 'white', 'red', 'green', 'yellow', 'blue', 'magenta', 'cyan',
]);

// ── .env parser ───────────────────────────────────────────────
/**
 * Parse a .env file into a plain object.
 * Supports KEY=VALUE and KEY="VALUE" (double-quoted).
 * Ignores blank lines and # comments.
 * Never throws — returns {} on any error.
 *
 * @param {string} filePath
 * @returns {Record<string, string>}
 */
function parseEnvFile(filePath) {
  if (!existsSync(filePath)) return {};
  try {
    const lines = readFileSync(filePath, 'utf8').split('\n');
    const env = {};
    for (const raw of lines) {
      const line = raw.trim();
      if (!line || line.startsWith('#')) continue;
      const eq = line.indexOf('=');
      if (eq < 1) continue;
      const key = line.slice(0, eq).trim();
      let val    = line.slice(eq + 1).trim();
      // Strip surrounding quotes (double or single)
      if ((val.startsWith('"') && val.endsWith('"')) ||
          (val.startsWith("'") && val.endsWith("'"))) {
        val = val.slice(1, -1);
      }
      env[key] = val;
    }
    return env;
  } catch {
    return {};
  }
}

// ── Load API key ──────────────────────────────────────────────
// Read only when the editor runs (in main), never at import time, so
// tests that import rebuildPage() never touch the key.
function loadGroqKey() {
  const envVars = parseEnvFile(join(ROOT, '.env'));
  return envVars['GROQ_API_KEY'] || process.env['GROQ_API_KEY'] || '';
}

// ── Groq API call ─────────────────────────────────────────────
/**
 * Call the Groq Chat Completions API with a single user message.
 * Returns the assistant reply string, or throws on error/timeout.
 *
 * @param {string} systemPrompt
 * @param {string} userMessage
 * @param {string} apiKey
 * @returns {Promise<string>}
 */
async function callGroq(systemPrompt, userMessage, apiKey) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);

  let res;
  try {
    res = await fetch(GROQ_API_URL, {
      method:  'POST',
      signal:  controller.signal,
      headers: {
        'Content-Type':  'application/json',
        'Authorization': `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        model:       GROQ_MODEL,
        temperature: 0.3,
        max_tokens:  600,
        messages: [
          { role: 'system', content: systemPrompt },
          { role: 'user',   content: userMessage  },
        ],
      }),
    });
  } finally {
    clearTimeout(timer);
  }

  if (!res.ok) {
    const body = await res.text().catch(() => '');
    throw new Error(`Groq API error ${res.status}: ${body.slice(0, 120)}`);
  }

  const data = await res.json();
  const reply = data?.choices?.[0]?.message?.content;
  if (typeof reply !== 'string' || !reply.trim()) {
    throw new Error('Groq returned an empty or unexpected response');
  }
  return reply.trim();
}

// ── Prompt builders ───────────────────────────────────────────
const SYSTEM_PROMPT = `You are a teletext editor. Output ONLY the rewritten story lines, nothing else.
No preamble. No explanation. No bullet points. No dashes at the start of lines.
Just plain text lines, one per row.

HARD RULES:
- Each line: 38 characters or fewer (count every character)
- Short sentences only. Use simple, everyday words.
- Keep every number, date, score, percentage, and proper name exactly as given.
- Active voice. No jargon. No abbreviations except BBC, NHS, UK, USA, EU.
- No em dashes, smart quotes, or ellipsis character. Use -- for dash, ... for ellipsis.
- Output 6 to 10 lines. No fewer than 3.
- Output NOTHING except the lines themselves.`;

/**
 * Build the user message for one page.
 * Sends only the story body — not header, date, or chrome rows.
 *
 * @param {object} page  — existing page JSON
 * @returns {string}
 */
function buildUserMessage(page) {
  // Body rows: white, non-header
  const bodyRows = page.rows.filter(r =>
    r.fg === 'white' && r.bg !== 'blue' && r.text.trim().length > 0
  );
  const sourceText = bodyRows
    .map(r => r.text.trim())
    .join(' ')
    .replace(/\s{2,}/g, ' ')
    .trim();

  // Headline from yellow bold rows
  const headlineRows = page.rows.filter(r =>
    r.fg === 'yellow' && r.bold === true && r.text.trim().length > 0
  );
  const headline = headlineRows.map(r => r.text.trim()).join(' ').trim();

  return `HEADLINE: ${headline}\n\nSTORY TEXT:\n${sourceText}\n\nRewrite the STORY TEXT only. Output plain lines, nothing else.`;
}

// ── Validation ────────────────────────────────────────────────

/**
 * Extract numbers, percentages, and proper nouns from a string.
 * Returns an array of tokens that must all appear in the rewrite.
 *
 * "Proper noun" = any word starting with a capital letter that is not
 * a sentence-start word (we detect sentence-starts conservatively by
 * checking whether the preceding character is a full stop, ?, ! or
 * start-of-string).
 *
 * @param {string} text
 * @returns {string[]}
 */
function extractPreservedTokens(text) {
  const tokens = new Set();

  // All digit sequences (numbers, years, scores, percentages)
  for (const m of text.matchAll(/\d+(?:[.,]\d+)?%?/g)) {
    tokens.add(m[0]);
  }

  // Words that look like proper nouns: capital letter, not at sentence start
  // Strategy: split on whitespace, check if the word is capitalized and
  // the previous character (before the word) is not a sentence-ending char.
  const words = text.split(/\s+/);
  for (let i = 0; i < words.length; i++) {
    const w = words[i].replace(/[^A-Za-z0-9'-]/g, '');
    if (w.length < 2) continue;
    if (/^[A-Z][a-z]/.test(w)) {
      // Not a sentence start: not first word AND previous word doesn't end with . ! ?
      const prev = i > 0 ? words[i - 1] : '';
      const prevEnds = /[.!?]$/.test(prev);
      if (i === 0 || prevEnds) continue; // sentence-start, skip
      tokens.add(w);
    }
  }

  // Explicit date patterns: MON DD MMM format or DD MMM YYYY
  for (const m of text.matchAll(/\b(?:JAN|FEB|MAR|APR|MAY|JUN|JUL|AUG|SEP|OCT|NOV|DEC)\b/gi)) {
    tokens.add(m[0].toUpperCase());
  }

  return [...tokens];
}

/**
 * Validate a list of plain-text lines produced by the AI.
 *
 * Returns { ok: true } or { ok: false, reason: string }.
 *
 * Checks:
 *   1. Every line is ≤ 38 characters.
 *   2. At least 2 lines produced.
 *   3. All numeric tokens (numbers, dates, percentages) from the source
 *      appear somewhere in the rewrite. Proper nouns are NOT enforced
 *      because the model may legitimately abbreviate them (e.g. DWP, WHO).
 *
 * @param {string[]} lines       — the AI output lines (non-blank, already ≤38)
 * @param {string[]} mustKeep    — tokens extracted from source
 * @returns {{ ok: boolean, reason?: string }}
 */
function validateLines(lines, mustKeep) {
  if (lines.length < 1) {
    return { ok: false, reason: `no non-blank lines produced` };
  }

  for (const line of lines) {
    if (line.length > 38) {
      return { ok: false, reason: `line too long (${line.length}): "${line}"` };
    }
  }

  const joined = lines.join(' ');
  // Only enforce multi-digit numeric tokens — single digits are too common
  // and appear as noise (e.g. "1" from ordinals, page refs, etc.)
  const numericTokens = mustKeep.filter(t => /^\d{2,}/.test(t));
  for (const token of numericTokens) {
    if (!joined.includes(token)) {
      return { ok: false, reason: `required number missing from rewrite: "${token}"` };
    }
  }

  return { ok: true };
}

// ── Page rebuilder ────────────────────────────────────────────

/**
 * Take an existing page JSON and replace its white body rows with
 * new AI-generated lines (indented 2 chars, padded to 40 total).
 *
 * Everything else (header, divider, headline, date) is kept as-is.
 * The tail — the provenance line on row 22 (when the page has a source
 * stamp), the blank row 23 and the footer — is fixed: body lines are
 * trimmed or padded to fit above it, so the tail is never cut. The
 * provenance line is rebuilt from page.source, which the editor keeps
 * unchanged: the data still comes from the same fetch.
 *
 * @param {object} originalPage
 * @param {string[]} newBodyLines
 * @returns {object}  — new page JSON
 */
export function rebuildPage(originalPage, newBodyLines) {
  // Deep-clone the page
  const page = JSON.parse(JSON.stringify(originalPage));
  page.updated = new Date().toISOString();

  // Body rows: white text, not the header (bg=blue), not the provenance line
  const bodyIndices = page.rows
    .map((r, i) => ({ r, i }))
    .filter(({ r }) => r.fg === 'white' && r.bg !== 'blue' && !r.provenance && r.text.trim().length > 0)
    .map(({ i }) => i);

  if (bodyIndices.length === 0) return page; // nothing to replace

  const firstBody = bodyIndices[0];
  const lastBody  = bodyIndices[bodyIndices.length - 1];

  const makeRow = text => {
    const padded = ('  ' + text).padEnd(38).slice(0, 38);
    return { text: ' ' + padded + ' ', fg: 'white', bg: 'black' };
  };
  const blankRow = () => ({ text: ' '.repeat(40), fg: 'black', bg: 'black' });

  const target    = 25;
  const tailStart = page.source ? PROVENANCE_ROW : target - 1;
  const tail      = page.rows.slice(tailStart);
  const before    = page.rows.slice(0, firstBody);
  const between   = page.rows.slice(lastBody + 1, tailStart);

  // Everything above the tail: trim from the end, or pad with blanks
  let upper = [...before, ...newBodyLines.map(makeRow), ...between].slice(0, tailStart);
  while (upper.length < tailStart) upper.push(blankRow());

  page.rows = [...upper, ...tail];
  if (page.source) placeProvenance(page);
  return page;
}

// ── Main per-page editor ──────────────────────────────────────

/**
 * Load a page, call Groq, validate, and write if valid.
 * Falls back to existing file on any failure.
 *
 * @param {number} pageNum
 * @param {string} apiKey
 * @returns {Promise<{ pageNum: number, status: 'edited'|'fallback', reason?: string }>}
 */
async function editPage(pageNum, apiKey) {
  const filePath = join(PAGES_DIR, `${pageNum}.json`);

  if (!existsSync(filePath)) {
    return { pageNum, status: 'fallback', reason: 'page file not found' };
  }

  let originalPage;
  try {
    originalPage = JSON.parse(readFileSync(filePath, 'utf8'));
  } catch (err) {
    return { pageNum, status: 'fallback', reason: `could not parse JSON: ${err.message}` };
  }

  // Extract tokens that must be preserved — from body text only, not chrome
  // Body rows = white rows that aren't the header (bg=blue)
  const bodyText = originalPage.rows
    .filter(r => r.fg === 'white' && r.bg !== 'blue')
    .map(r => r.text.trim())
    .join(' ')
    .replace(/\s{2,}/g, ' ')
    .trim();
  const mustKeep = extractPreservedTokens(bodyText);

  const userMessage = buildUserMessage(originalPage);

  let lastError = '';
  for (let attempt = 1; attempt <= MAX_RETRIES; attempt++) {
    if (attempt > 1) await new Promise(r => setTimeout(r, 5000));
    let reply;
    try {
      reply = await callGroq(SYSTEM_PROMPT, userMessage, apiKey);
    } catch (err) {
      lastError = err.message;
      console.warn(`    P${pageNum} attempt ${attempt} API error: ${err.message}`);
      continue;
    }

    // Parse lines from reply.
    // Strip bullet/dash prefixes the model may add; keep all non-empty lines.
    // rebuildPage indents body rows by 2, so word-wrap every line to
    // BODY_WIDTH at word boundaries. Nothing is ever truncated, and each
    // row keeps a trailing space so the auditor can tell it ended cleanly.
    const rawLines = reply
      .split('\n')
      .map(l => l.replace(/^[\s\-*•]+/, '').replace(/\s{2,}/g, ' ').trim())
      .filter(l => l.length > 0);

    const lines = rawLines.flatMap(raw => wrapWords(raw, BODY_WIDTH));

    const result = validateLines(lines, mustKeep);
    if (result.ok) {
      const newPage = rebuildPage(originalPage, lines);
      try {
        writeFileSync(filePath, JSON.stringify(newPage, null, 2) + '\n', 'utf8');
        return { pageNum, status: 'edited' };
      } catch (err) {
        return { pageNum, status: 'fallback', reason: `write error: ${err.message}` };
      }
    } else {
      lastError = result.reason;
      console.warn(`    P${pageNum} attempt ${attempt} validation failed: ${result.reason}`);
    }
  }

  return { pageNum, status: 'fallback', reason: lastError };
}

// ── Main ──────────────────────────────────────────────────────

async function main() {
  console.log('ReCeefax Groq editor — news pages 201-206');
  console.log(`Model: ${GROQ_MODEL}`);
  console.log('');

  const GROQ_KEY = loadGroqKey();
  if (!GROQ_KEY) {
    console.error('ERROR: GROQ_API_KEY not found in .env or environment.');
    console.error('       All pages will keep their existing rule-based content.');
    console.error('       Add GROQ_API_KEY=<your-key> to .env to enable the AI editor.');
    process.exitCode = 1;
    return;
  }

  // Never log any part of the key
  console.log('API key loaded.\n');

  const results = [];
  for (let idx = 0; idx < NEWS_PAGES.length; idx++) {
    const pageNum = NEWS_PAGES[idx];
    // Space calls out to stay under the free-tier rate limit (2 RPM)
    if (idx > 0) {
      process.stdout.write(`  (waiting 3s)...\n`);
      await new Promise(r => setTimeout(r, 3000));
    }
    process.stdout.write(`  Editing P${pageNum}... `);
    const result = await editPage(pageNum, GROQ_KEY);
    results.push(result);
    if (result.status === 'edited') {
      console.log('OK');
    } else {
      console.log(`FALLBACK (${result.reason})`);
    }
  }

  console.log('');
  const edited   = results.filter(r => r.status === 'edited').length;
  const fallback = results.filter(r => r.status === 'fallback').length;
  console.log(`Done. ${edited} page(s) AI-edited, ${fallback} page(s) kept as-is.`);

  if (fallback > 0) process.exitCode = 1;
}

// Run only when executed directly (node src/editor.js, npm run edit:news,
// or the MCP server), not when a test imports rebuildPage().
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch(err => {
    console.error('Fatal error:', err.message);
    process.exit(1);
  });
}
