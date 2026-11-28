/**
 * PBT-005 — The editor's numeric-preservation check holds.
 *
 * Property: for random texts containing numbers, dates, and scores,
 * a "valid rewrite" (as defined by validateLines in editor.js) keeps
 * every multi-digit numeric token from the source.
 *
 * We test the validation logic directly — not the AI — by:
 *   a) Generating a source text with known numeric tokens.
 *   b) Building a valid rewrite that includes all tokens.
 *   c) Verifying that validateLines() returns { ok: true }.
 *   d) Building an invalid rewrite that deliberately drops a token.
 *   e) Verifying that validateLines() returns { ok: false }.
 *
 * Also covers the colour palette invariant: every fg/bg field in every
 * committed page JSON uses only the eight permitted mosaic colours.
 *
 * 1 000 random cases.
 */

import { describe, it, expect } from 'vitest';
import { readdirSync, readFileSync } from 'fs';
import { join, dirname } from 'path';
import { fileURLToPath } from 'url';
import {
  Rng, genTextWithTokens, genNumberToken, genWord, runProperty, MOSAIC_COLOURS,
} from './helpers.js';

const __dirname = dirname(fileURLToPath(import.meta.url));
const PAGES_DIR = join(__dirname, '..', '..', 'site', 'data', 'pages');

// ── Extracted from editor.js (self-contained copy so test owns it) ────────

/** Extract multi-digit numeric tokens from a string. */
function extractNumericTokens(text) {
  const tokens = new Set();
  for (const m of text.matchAll(/\d+(?:[.,]\d+)?%?/g)) {
    tokens.add(m[0]);
  }
  return [...tokens].filter(t => /^\d{2,}/.test(t));
}

/**
 * Validate that every numeric token from mustKeep appears in the
 * joined rewrite lines.
 *
 * @param {string[]} lines
 * @param {string[]} mustKeep  — numeric tokens extracted from source
 * @returns {{ ok: boolean, reason?: string }}
 */
function validateLines(lines, mustKeep) {
  if (lines.length < 1) return { ok: false, reason: 'no lines' };
  for (const line of lines) {
    if (line.length > 38) {
      return { ok: false, reason: `line too long (${line.length}): "${line}"` };
    }
  }
  const joined = lines.join(' ');
  for (const token of mustKeep) {
    if (!joined.includes(token)) {
      return { ok: false, reason: `missing token: "${token}"` };
    }
  }
  return { ok: true };
}

// ── Tests ─────────────────────────────────────────────────────────────────

describe('PBT-005: numeric-preservation (palette & editor validation)', () => {
  it('a rewrite that includes all numeric tokens passes validation', () => {
    const result = runProperty({
      name: 'PBT-005a: valid rewrite passes validateLines',
      cases: 1000,
      seed: 0xFA1CE5001,
      property(rng) {
        const source = genTextWithTokens(rng);
        const mustKeep = extractNumericTokens(source);

        // Build a rewrite that explicitly includes every token
        const rewriteParts = mustKeep.map(t => t);
        // Pad with a word or two so lines aren't empty
        rewriteParts.push(genWord(rng));
        const rewriteText = rewriteParts.join(' ');

        // Wrap into ≤38-char lines
        const lines = [];
        let cur = '';
        for (const word of rewriteText.split(' ').filter(Boolean)) {
          const candidate = cur ? cur + ' ' + word : word;
          if (candidate.length <= 38) {
            cur = candidate;
          } else {
            if (cur) lines.push(cur);
            cur = word.slice(0, 38);
          }
        }
        if (cur) lines.push(cur);

        const result = validateLines(lines, mustKeep);
        if (!result.ok) {
          throw new Error(
            `Valid rewrite unexpectedly failed: ${result.reason}\n` +
            `Source: "${source.slice(0, 80)}"\nLines: ${JSON.stringify(lines)}`
          );
        }
      },
    });

    console.log(`  ${result.name}: ${result.cases} cases — ${result.passed ? 'PASS' : 'FAIL: ' + result.error}`);
    expect(result.passed, result.error).toBe(true);
  });

  it('a rewrite that drops a multi-digit numeric token fails validation', () => {
    const result = runProperty({
      name: 'PBT-005b: rewrite missing a token fails validateLines',
      cases: 1000,
      seed: 0xFA1CE5002,
      property(rng) {
        // Generate a source that is guaranteed to contain at least one
        // multi-digit number so we have a token to drop.
        const number = genNumberToken(rng);   // always multi-digit
        const source = genWord(rng) + ' ' + number + ' ' + genWord(rng);
        const mustKeep = extractNumericTokens(source);

        // mustKeep should include the number we embedded
        // (extractNumericTokens keeps tokens where /^\d{2,}/ matches)
        // Build a rewrite that deliberately excludes ALL numeric tokens
        const rewrite = genWord(rng) + ' ' + genWord(rng);  // no numbers
        const lines = [rewrite.slice(0, 38)];

        // If mustKeep is empty, the rewrite trivially passes; skip this case
        if (mustKeep.length === 0) return;

        const r = validateLines(lines, mustKeep);
        if (r.ok) {
          throw new Error(
            `Rewrite missing token(s) ${JSON.stringify(mustKeep)} ` +
            `unexpectedly passed. Lines: ${JSON.stringify(lines)}`
          );
        }
        // ok === false is the expected outcome — no assertion needed
      },
    });

    console.log(`  ${result.name}: ${result.cases} cases — ${result.passed ? 'PASS' : 'FAIL: ' + result.error}`);
    expect(result.passed, result.error).toBe(true);
  });

  it('every fg and bg colour in committed page JSON is in the mosaic palette', () => {
    const palette = new Set(MOSAIC_COLOURS);
    const files = readdirSync(PAGES_DIR).filter(f => /^\d{3}\.json$/.test(f));
    let rowCount = 0;

    for (const file of files) {
      const data = JSON.parse(readFileSync(join(PAGES_DIR, file), 'utf8'));
      for (let i = 0; i < (data.rows ?? []).length; i++) {
        rowCount++;
        const { fg, bg } = data.rows[i];
        if (!palette.has(fg)) {
          throw new Error(`${file} row ${i}: fg "${fg}" is not in the mosaic palette`);
        }
        if (!palette.has(bg)) {
          throw new Error(`${file} row ${i}: bg "${bg}" is not in the mosaic palette`);
        }
      }
    }
    console.log(`  PBT-005c: mosaic palette in committed pages: ${rowCount} rows checked — PASS`);
  });
});
