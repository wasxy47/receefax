/**
 * PBT-004 — No page JSON file exceeds the 10 KB size budget.
 *
 * Also checks:
 *   a) Every file is valid JSON.
 *   b) Every file has the required fields (page, title, rows).
 *   c) The rows array has exactly 25 entries.
 *   d) Every row has fg, bg, and text fields.
 *   e) text is a string.
 *
 * These are structural invariants, not random-generation tests, because
 * they apply to the real committed files.  We report case counts for
 * parity with the rest of the PBT suite.
 */

import { describe, it, expect } from 'vitest';
import { readdirSync, readFileSync, statSync } from 'fs';
import { join, dirname } from 'path';
import { fileURLToPath } from 'url';
import { Rng, genPageJson, runProperty } from './helpers.js';

const __dirname = dirname(fileURLToPath(import.meta.url));
const PAGES_DIR = join(__dirname, '..', '..', 'site', 'data', 'pages');
const SIZE_BUDGET_BYTES = 10 * 1024; // 10 KB

// ── Tests on real committed files ─────────────────────────────────────────

describe('PBT-004: page-size', () => {
  it('every committed page JSON is under 10 KB', () => {
    const files = readdirSync(PAGES_DIR).filter(f => /^\d{3}\.json$/.test(f));
    let cases = 0;
    for (const file of files) {
      cases++;
      const { size } = statSync(join(PAGES_DIR, file));
      expect(
        size,
        `${file} is ${size} bytes — exceeds the 10 KB budget`
      ).toBeLessThanOrEqual(SIZE_BUDGET_BYTES);
    }
    console.log(`  PBT-004a: committed files under 10 KB: ${cases} cases — PASS`);
  });

  it('every committed page JSON is valid and has the required structure', () => {
    const files = readdirSync(PAGES_DIR).filter(f => /^\d{3}\.json$/.test(f));
    let cases = 0;
    for (const file of files) {
      cases++;
      let data;
      try {
        data = JSON.parse(readFileSync(join(PAGES_DIR, file), 'utf8'));
      } catch (err) {
        throw new Error(`${file}: invalid JSON — ${err.message}`);
      }

      expect(typeof data.page,  `${file}: missing or non-numeric "page" field`).toBe('number');
      expect(typeof data.title, `${file}: missing or non-string "title" field`).toBe('string');
      expect(Array.isArray(data.rows), `${file}: "rows" must be an array`).toBe(true);
      expect(
        data.rows.length,
        `${file}: "rows" must have exactly 25 entries, got ${data.rows.length}`
      ).toBe(25);

      for (let i = 0; i < data.rows.length; i++) {
        const row = data.rows[i];
        expect(typeof row.text, `${file} row ${i}: "text" must be a string`).toBe('string');
        expect(typeof row.fg,   `${file} row ${i}: "fg" must be a string`).toBe('string');
        expect(typeof row.bg,   `${file} row ${i}: "bg" must be a string`).toBe('string');
      }
    }
    console.log(`  PBT-004b: structural validity: ${cases} cases — PASS`);
  });

  it('randomly generated page JSON serialises under 10 KB', () => {
    // This property checks that our data shape does not accidentally produce
    // bloated JSON.  Randomly generated pages must also be under budget.
    const result = runProperty({
      name: 'PBT-004c: generated page JSON under 10 KB',
      cases: 1000,
      seed: 0xC0DE4004,
      property(rng, i) {
        const pageNum = 100 + (i % 700);
        const page = genPageJson(rng, pageNum);
        const serialised = JSON.stringify(page, null, 2);
        const bytes = Buffer.byteLength(serialised, 'utf8');
        if (bytes > SIZE_BUDGET_BYTES) {
          throw new Error(
            `Generated page ${pageNum} is ${bytes} bytes — exceeds 10 KB. ` +
            `Title: "${page.title}", rows: ${page.rows.length}`
          );
        }
      },
    });

    console.log(`  ${result.name}: ${result.cases} cases — ${result.passed ? 'PASS' : 'FAIL: ' + result.error}`);
    expect(result.passed, result.error).toBe(true);
  });
});
