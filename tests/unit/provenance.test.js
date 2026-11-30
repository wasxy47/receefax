/**
 * provenance.test.js — source and update-time stamping on data pages.
 *
 * The ingest scripts stamp page.source and put a generated line on
 * row 22; the editor keeps the stamp and the line when it rewrites
 * story bodies. These tests cover the helpers, the editor rebuild and
 * the committed pages.
 */

import { describe, it, expect } from 'vitest';
import { readFileSync } from 'fs';
import { join, dirname } from 'path';
import { fileURLToPath } from 'url';
import {
  PROVENANCE_ROW, stampSource, provenanceText, provenanceRow, placeProvenance,
} from '../../src/provenance.js';
import { rebuildPage } from '../../src/editor.js';

const __dirname = dirname(fileURLToPath(import.meta.url));
const PAGES_DIR = join(__dirname, '..', '..', 'site', 'data', 'pages');

const blank = () => ({ text: ' '.repeat(40), fg: 'black', bg: 'black' });
const row = (t, fg = 'white') => ({ text: ' ' + t.padEnd(38) + ' ', fg, bg: 'black' });

/** A minimal 25-row story page: header, headline, body, footer. */
function storyPage(bodyLines) {
  const rows = [
    { text: ' P201 NEWS'.padEnd(40), fg: 'white', bg: 'blue' },
    blank(),
    row('─── NEWS ───', 'cyan'),
    blank(),
    row('Headline', 'yellow'),
    row('MON 30 NOV', 'cyan'),
    blank(),
    ...bodyLines.map(l => row('  ' + l)),
  ];
  while (rows.length < 24) rows.push(blank());
  rows.push(row('◄ P200         P100         P202 ►', 'cyan'));
  return { page: 201, title: 'NEWS', rows };
}

describe('provenance helpers', () => {
  it('stamps the source name and ISO fetch time', () => {
    const page = stampSource({}, 'BBC', new Date('2026-11-30T09:19:42.123Z'));
    expect(page.source).toEqual({ name: 'BBC', fetched: '2026-11-30T09:19:42.123Z' });
  });

  it('builds the line from the stamp, 24-hour UTC', () => {
    expect(provenanceText({ name: 'BBC', fetched: '2026-11-30T09:19:42.123Z' }))
      .toBe('Source: BBC, updated 09:19 UTC');
    expect(provenanceText({ name: 'Open-Meteo', fetched: '2026-11-30T21:05:00.000Z' }))
      .toBe('Source: Open-Meteo, updated 21:05 UTC');
  });

  it('rejects a bad time or a line over 38 characters', () => {
    expect(() => provenanceText({ name: 'BBC', fetched: 'yesterday' })).toThrow();
    expect(() => provenanceText({ name: 'A very long source name here', fetched: '2026-11-30T09:19:00Z' }))
      .toThrow(/over 38/);
  });

  it('makes a flagged 40-char magenta row', () => {
    const r = provenanceRow({ name: 'BBC', fetched: '2026-11-30T09:19:00Z' });
    expect(r.text).toHaveLength(40);
    expect(r.fg).toBe('magenta');
    expect(r.provenance).toBe(true);
  });

  it('places the line on row 22 and keeps row 23 blank', () => {
    const page = stampSource(storyPage(['One line.']), 'BBC', new Date('2026-11-30T09:19:00Z'));
    placeProvenance(page);
    expect(page.rows).toHaveLength(25);
    expect(page.rows[PROVENANCE_ROW].text.trim()).toBe('Source: BBC, updated 09:19 UTC');
    expect(page.rows[23].text.trim()).toBe('');
  });

  it('refuses to overwrite content on rows 22 or 23', () => {
    const page = stampSource(storyPage(Array(16).fill('Body')), 'BBC', new Date());
    expect(page.rows).toHaveLength(25);
    expect(() => placeProvenance(page)).toThrow(/row 22 is not free/);
  });
});

describe('editor rebuild keeps the provenance line', () => {
  const stamped = () => placeProvenance(
    stampSource(storyPage(['Original body.']), 'BBC', new Date('2026-11-30T09:19:00Z')),
  );

  it('keeps the stamp, the line and the footer for a normal rewrite', () => {
    const page = rebuildPage(stamped(), ['New line one.', 'New line two.']);
    expect(page.rows).toHaveLength(25);
    expect(page.source.fetched).toBe('2026-11-30T09:19:00.000Z');
    expect(page.rows[7].text.trim()).toBe('New line one.');
    expect(page.rows[22].text.trim()).toBe('Source: BBC, updated 09:19 UTC');
    expect(page.rows[24].text).toContain('P202');
  });

  it('trims an over-long rewrite above the tail, never the tail itself', () => {
    const page = rebuildPage(stamped(), Array.from({ length: 30 }, (_, i) => `Line ${i}.`));
    expect(page.rows).toHaveLength(25);
    expect(page.rows[21].text.trim()).toBe('Line 14.');
    expect(page.rows[22].provenance).toBe(true);
    expect(page.rows[23].text.trim()).toBe('');
    expect(page.rows[24].text).toContain('P202');
  });

  it('rebuilds a hand-edited line from the stamp', () => {
    const page = stamped();
    page.rows[22] = { ...page.rows[22], text: ' Source: someone, updated never'.padEnd(40) };
    expect(rebuildPage(page, ['Body.']).rows[22].text.trim()).toBe('Source: BBC, updated 09:19 UTC');
  });
});

describe('committed data pages carry a generated provenance line', () => {
  const SOURCES = {
    BBC: [200, 201, 202, 203, 204, 205, 206, 300, 301, 304, 305, 306, 307, 308],
    'Open-Meteo': [302, 303, 310],
  };
  for (const [name, pages] of Object.entries(SOURCES)) {
    for (const n of pages) {
      it(`P${n} is stamped "${name}" and row 22 matches the stamp`, () => {
        const page = JSON.parse(readFileSync(join(PAGES_DIR, `${n}.json`), 'utf8'));
        expect(page.source.name).toBe(name);
        expect(Number.isNaN(Date.parse(page.source.fetched))).toBe(false);
        expect(page.rows[22].provenance).toBe(true);
        expect(page.rows[22].text.trim()).toBe(provenanceText(page.source));
        expect(page.rows[23].text.trim()).toBe('');
      });
    }
  }
});
