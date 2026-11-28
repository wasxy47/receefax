/**
 * PBT-002 — The word-wrap function never splits a word across lines
 * and never produces a line over 38 characters.
 *
 * We re-import wrapText from line-length.test.js (the canonical
 * implementation under test) and exercise two distinct properties:
 *
 *   a) No word that appears in the input is split across the output lines.
 *   b) Every output line is ≤38 chars (orthogonal check to PBT-001).
 *
 * 1 000 cases each.
 */

import { describe, it, expect } from 'vitest';
import { Rng, genArbitraryText, genSentence, genWord, runProperty } from './helpers.js';
import { wrapText } from './line-length.test.js';

const MAX_LINE = 38;

describe('PBT-002: word-wrap', () => {
  it('no word from the input is split across output lines', () => {
    // This property applies to inputs where every whitespace-delimited token
    // is ≤38 chars.  When a token is longer than MAX_LINE, wrapText correctly
    // force-splits it (the only way to honour the line limit), so force-split
    // is not a violation of this property.  We use genSentence, which only
    // produces alphabetic words of 1–12 chars, to stay in the well-defined
    // regime where no force-splitting should occur.
    const result = runProperty({
      name: 'PBT-002a: no word split across lines',
      cases: 1000,
      seed: 0xBEEF2001,
      property(rng) {
        // Build input from words that are all ≤12 chars (well within MAX_LINE)
        const wordCount = rng.range(1, 20);
        const words = Array.from({ length: wordCount }, () => genWord(rng));
        const text = words.join(' ');
        const inputWordSet = new Set(words);
        const lines = wrapText(text);

        // Every space-delimited token in the output must be a word from the input.
        const outputTokens = lines.flatMap(l => l.split(' ').filter(w => w.length > 0));
        for (const token of outputTokens) {
          if (!inputWordSet.has(token)) {
            throw new Error(
              `Output token "${token}" is not a word from the input. ` +
              `Input words: [${words.slice(0, 10).join(', ')}]`
            );
          }
        }
      },
    });

    console.log(`  ${result.name}: ${result.cases} cases — ${result.passed ? 'PASS' : 'FAIL: ' + result.error}`);
    expect(result.passed, result.error).toBe(true);
  });

  it('every output line is ≤38 chars (word-wrap specific sentences)', () => {
    const result = runProperty({
      name: 'PBT-002b: sentence wrapping, all lines ≤38 chars',
      cases: 1000,
      seed: 0xBEEF2002,
      property(rng) {
        // Use generated sentences (more realistic than purely random chars)
        const sentenceCount = rng.range(1, 5);
        const text = Array.from({ length: sentenceCount }, () => genSentence(rng)).join(' ');
        const lines = wrapText(text);
        for (const line of lines) {
          if (line.length > MAX_LINE) {
            throw new Error(`Line too long (${line.length}): "${line}"`);
          }
        }
      },
    });

    console.log(`  ${result.name}: ${result.cases} cases — ${result.passed ? 'PASS' : 'FAIL: ' + result.error}`);
    expect(result.passed, result.error).toBe(true);
  });

  it('wrapping is idempotent: wrapping already-wrapped output produces the same lines', () => {
    const result = runProperty({
      name: 'PBT-002c: wrap(wrap(x)) === wrap(x)',
      cases: 1000,
      seed: 0xBEEF2003,
      property(rng) {
        const text = genArbitraryText(rng);
        const once = wrapText(text);
        const twice = wrapText(once.join(' '));
        // The two passes must produce the same line set.
        if (once.length !== twice.length) {
          throw new Error(
            `Idempotency broken: once=${once.length} lines, twice=${twice.length} lines. ` +
            `Input: "${text.slice(0, 60)}"`
          );
        }
        for (let i = 0; i < once.length; i++) {
          if (once[i] !== twice[i]) {
            throw new Error(
              `Line ${i} differs after second wrap:\n  once:  "${once[i]}"\n  twice: "${twice[i]}"`
            );
          }
        }
      },
    });

    console.log(`  ${result.name}: ${result.cases} cases — ${result.passed ? 'PASS' : 'FAIL: ' + result.error}`);
    expect(result.passed, result.error).toBe(true);
  });
});
