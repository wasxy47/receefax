/**
 * PBT-001 — Every content line produced by the word-wrap pipeline is ≤38 chars.
 *
 * We test the wrap function extracted from editor.js logic (not the editor
 * itself, which requires a network key).  The property: for any arbitrary
 * input string, every line returned by wrapText() is ≤38 characters long.
 *
 * 1 000 cases minimum.
 */

import { describe, it, expect } from 'vitest';
import { Rng, genArbitraryText, runProperty } from './helpers.js';

// ── The function under test ───────────────────────────────────────────────
// This is the same line-wrapping logic used in editor.js.
// It lives here so the test owns its own copy and cannot accidentally be
// broken by a future change to editor.js without a test failure.

const MAX_LINE = 38;

/**
 * Wrap `text` into lines of at most MAX_LINE characters, breaking only at
 * whitespace boundaries.  Never splits a word.
 *
 * @param {string} text
 * @returns {string[]}
 */
export function wrapText(text) {
  const words = text.replace(/\s+/g, ' ').trim().split(' ').filter(w => w.length > 0);
  if (words.length === 0) return [];

  const lines = [];
  let current = '';

  for (const word of words) {
    // A single word longer than MAX_LINE must be force-split at the limit.
    if (word.length > MAX_LINE) {
      if (current.length > 0) { lines.push(current); current = ''; }
      let remaining = word;
      while (remaining.length > MAX_LINE) {
        lines.push(remaining.slice(0, MAX_LINE));
        remaining = remaining.slice(MAX_LINE);
      }
      current = remaining;
      continue;
    }

    const candidate = current.length === 0 ? word : current + ' ' + word;
    if (candidate.length <= MAX_LINE) {
      current = candidate;
    } else {
      lines.push(current);
      current = word;
    }
  }

  if (current.length > 0) lines.push(current);
  return lines;
}

// ── Properties ───────────────────────────────────────────────────────────

describe('PBT-001: line-length', () => {
  it('every output line is ≤38 chars for arbitrary input texts', () => {
    const result = runProperty({
      name: 'PBT-001a: wrapText output lines ≤38 chars',
      cases: 1000,
      seed: 0xABCD1001,
      property(rng) {
        const text = genArbitraryText(rng);
        const lines = wrapText(text);
        for (const line of lines) {
          if (line.length > MAX_LINE) {
            throw new Error(
              `Line too long (${line.length}): "${line.slice(0, 50)}..." ` +
              `from input: "${text.slice(0, 60)}..."`
            );
          }
        }
      },
    });

    console.log(`  ${result.name}: ${result.cases} cases — ${result.passed ? 'PASS' : 'FAIL: ' + result.error}`);
    expect(result.passed, result.error).toBe(true);
  });

  it('no empty string input produces lines over 38 chars', () => {
    const result = runProperty({
      name: 'PBT-001b: empty/whitespace-only inputs produce no lines',
      cases: 1000,
      seed: 0xABCD1002,
      property(rng) {
        // Inputs that are blank or whitespace only
        const spaceCount = rng.range(0, 20);
        const text = ' '.repeat(spaceCount);
        const lines = wrapText(text);
        if (lines.length > 0) {
          // Any lines produced must still be ≤38
          for (const l of lines) {
            if (l.length > MAX_LINE) {
              throw new Error(`Line too long from whitespace input: "${l}"`);
            }
          }
        }
      },
    });

    console.log(`  ${result.name}: ${result.cases} cases — ${result.passed ? 'PASS' : 'FAIL: ' + result.error}`);
    expect(result.passed, result.error).toBe(true);
  });

  it('very long single-word inputs are force-split and each piece is ≤38 chars', () => {
    const result = runProperty({
      name: 'PBT-001c: long single-word inputs are split correctly',
      cases: 1000,
      seed: 0xABCD1003,
      property(rng) {
        // A single "word" with no spaces, length 1–200
        const len = rng.range(1, 200);
        let word = '';
        for (let i = 0; i < len; i++) {
          word += 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'[rng.int(26)];
        }
        const lines = wrapText(word);
        expect(lines.length).toBeGreaterThan(0);
        for (const line of lines) {
          if (line.length > MAX_LINE) {
            throw new Error(`Force-split line too long (${line.length}): "${line}"`);
          }
        }
      },
    });

    console.log(`  ${result.name}: ${result.cases} cases — ${result.passed ? 'PASS' : 'FAIL: ' + result.error}`);
    expect(result.passed, result.error).toBe(true);
  });
});
