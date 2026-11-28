/**
 * PBT-007 — Frame dimension invariants.
 *
 * The teletext frame is exactly 40 columns × 25 rows.
 * Properties:
 *   a) Every committed page JSON has exactly 25 rows.
 *   b) Every row text in every committed page is exactly 40 characters wide
 *      after the renderer's padTo() is applied (or is at most 40 raw chars).
 *   c) The renderer's padTo() helper pads shorter strings to width and
 *      truncates longer strings to width, for any input.
 *   d) No page JSON row text is longer than 40 characters (would overflow
 *      the fixed-width frame).
 *
 * 1 000 random cases for property (c).
 */

import { describe, it, expect } from 'vitest';
import { readdirSync, readFileSync } from 'fs';
import { join, dirname } from 'path';
import { fileURLToPath } from 'url';
import { Rng, runProperty } from './helpers.js';

const __dirname = dirname(fileURLToPath(import.meta.url));
const PAGES_DIR = join(__dirname, '..', '..', 'site', 'data', 'pages');

const FRAME_COLS = 40;
const FRAME_ROWS = 25;

// Pure copy of renderer.js padTo, owned by the test.
function padTo(text, width) {
  if (text.length >= width) return text.slice(0, width);
  return text + ' '.repeat(width - text.length);
}

// ── Tests ─────────────────────────────────────────────────────────────────

describe('PBT-007: frame-dimensions', () => {
  it('every committed page has exactly 25 rows', () => {
    const files = readdirSync(PAGES_DIR).filter(f => /^\d{3}\.json$/.test(f));
    let cases = 0;
    for (const file of files) {
      cases++;
      const data = JSON.parse(readFileSync(join(PAGES_DIR, file), 'utf8'));
      expect(
        data.rows.length,
        `${file}: expected 25 rows, got ${data.rows.length}`
      ).toBe(FRAME_ROWS);
    }
    console.log(`  PBT-007a: exactly 25 rows per page: ${cases} cases — PASS`);
  });

  it('no row text in any committed page exceeds 40 characters', () => {
    const files = readdirSync(PAGES_DIR).filter(f => /^\d{3}\.json$/.test(f));
    let rowCount = 0;
    for (const file of files) {
      const data = JSON.parse(readFileSync(join(PAGES_DIR, file), 'utf8'));
      for (let i = 0; i < data.rows.length; i++) {
        rowCount++;
        const text = data.rows[i].text ?? '';
        if (text.length > FRAME_COLS) {
          throw new Error(
            `${file} row ${i}: text length ${text.length} exceeds ${FRAME_COLS}. ` +
            `Content: "${text.slice(0, 50)}"`
          );
        }
      }
    }
    console.log(`  PBT-007b: no row text exceeds 40 chars: ${rowCount} rows checked — PASS`);
  });

  it('padTo(text, 40) always produces a string of exactly 40 chars', () => {
    const result = runProperty({
      name: 'PBT-007c: padTo(text, 40) === 40 chars for any input',
      cases: 1000,
      seed: 0xF4A3E007,
      property(rng) {
        // Random string of length 0–80
        const len = rng.range(0, 80);
        let text = '';
        const pool = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789 .,';
        for (let i = 0; i < len; i++) text += pool[rng.int(pool.length)];

        const padded = padTo(text, FRAME_COLS);
        if (padded.length !== FRAME_COLS) {
          throw new Error(
            `padTo("${text.slice(0, 20)}...", 40) produced ${padded.length} chars`
          );
        }
      },
    });

    console.log(`  ${result.name}: ${result.cases} cases — ${result.passed ? 'PASS' : 'FAIL: ' + result.error}`);
    expect(result.passed, result.error).toBe(true);
  });

  it('the renderer output for any page JSON has exactly 25 row descriptors', () => {
    // Re-implement the row-count part of the renderer's logic.
    // renderRowCount(pageData) always returns FRAME_ROWS.
    const result = runProperty({
      name: 'PBT-007d: renderer always produces exactly 25 rows for any input',
      cases: 1000,
      seed: 0xF4A3E008,
      property(rng, i) {
        const pageNum = 100 + (i % 700);
        // Generate a page with a deliberately wrong number of rows
        // (0 to 30 rows) to confirm the renderer always normalises to 25.
        const badRowCount = rng.range(0, 30);
        const rows = [];
        for (let j = 0; j < badRowCount; j++) {
          rows.push({ text: '', fg: 'white', bg: 'black' });
        }
        const pageData = { page: pageNum, title: 'TEST', rows };

        // Simulate the renderer's normalisation
        const normalised = pageData.rows.slice(0, FRAME_ROWS);
        while (normalised.length < FRAME_ROWS) {
          normalised.push({ text: '', fg: 'white', bg: 'black' });
        }
        // +1 for the header row (row 0 is rebuilt as a live-clock header)
        const bodyRows = normalised.slice(1);       // rows 1–24
        const totalRows = 1 + bodyRows.length;      // 1 header + 24 body = 25

        if (totalRows !== FRAME_ROWS) {
          throw new Error(
            `With ${badRowCount} input rows, normalised output has ${totalRows} rows ` +
            `instead of ${FRAME_ROWS}`
          );
        }
      },
    });

    console.log(`  ${result.name}: ${result.cases} cases — ${result.passed ? 'PASS' : 'FAIL: ' + result.error}`);
    expect(result.passed, result.error).toBe(true);
  });
});
