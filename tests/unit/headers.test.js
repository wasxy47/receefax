/**
 * headers.test.js — mosaic art header rows used by the ingest scripts.
 *
 * Every row must be 40 chars (38 content + 2 border spaces) and use
 * only mosaic palette names, never black text on a black background
 * unless the row is blank.
 */

import { describe, it, expect } from 'vitest';
import { newsIndexHeader, sportIndexHeader, weatherHeader } from '../../src/headers.js';

const PALETTE = new Set(['black', 'white', 'red', 'green', 'yellow', 'blue', 'magenta', 'cyan']);

const cases = [
  ['newsIndexHeader', newsIndexHeader, 7],
  ['sportIndexHeader', sportIndexHeader, 8],
  ['weatherHeader', weatherHeader, 6],
];

describe.each(cases)('%s', (_name, build, expectedRows) => {
  const rows = build();

  it(`returns ${expectedRows} rows`, () => {
    expect(rows).toHaveLength(expectedRows);
  });

  it('keeps every row at 40 chars with blank border columns', () => {
    for (const r of rows) {
      expect(r.text).toHaveLength(40);
      expect(r.text[0]).toBe(' ');
      expect(r.text[39]).toBe(' ');
    }
  });

  it('uses only mosaic palette colours', () => {
    for (const r of rows) {
      expect(PALETTE.has(r.fg)).toBe(true);
      expect(PALETTE.has(r.bg)).toBe(true);
      if (r.fg === 'black') expect(r.text.trim()).toBe('');
    }
  });

  it('returns fresh row objects on each call', () => {
    expect(build()[0]).not.toBe(rows[0]);
  });
});
