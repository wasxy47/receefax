/**
 * renderer.test.js — read-aloud text filter.
 *
 * speakableText() is the per-row step of extractPlainText(): it must
 * drop decorative block, shade and box-drawing glyphs so speech never
 * reads them, while keeping every word, number and arrow.
 */

import { describe, it, expect } from 'vitest';
import { readdirSync, readFileSync } from 'fs';
import { join, dirname } from 'path';
import { fileURLToPath } from 'url';
import { speakableText } from '../../site/js/renderer.js';

const __dirname = dirname(fileURLToPath(import.meta.url));
const PAGES_DIR = join(__dirname, '..', '..', 'site', 'data', 'pages');
const DECORATIVE = /[\u2500-\u259F]/;

describe('speakableText', () => {
  it('returns an empty string for rows that are only mosaic art', () => {
    expect(speakableText('  ░████░░██     █  █ ███ █   █ ███     ')).toBe('');
    expect(speakableText('    ▓███▓     ███ ███ ███ ██  ███       ')).toBe('');
  });

  it('keeps words next to art and divider rules', () => {
    expect(speakableText('  ▒    ▓█████▓    ▒       TODAY         ')).toBe('TODAY');
    expect(speakableText(' ─── TOP STORIES ────────────────────── ')).toBe('TOP STORIES');
  });

  it('leaves ordinary text, numbers and arrows unchanged', () => {
    expect(speakableText('   TEMP: 30C   HIGH: 31C  LOW: 20C      '))
      .toBe('TEMP: 30C HIGH: 31C LOW: 20C');
    expect(speakableText(' ◄ P300         P100         P303 ►     '))
      .toBe('◄ P300 P100 P303 ►');
  });

  it('strips every decorative glyph from every committed page', () => {
    const files = readdirSync(PAGES_DIR).filter(f => f.endsWith('.json'));
    for (const f of files) {
      const page = JSON.parse(readFileSync(join(PAGES_DIR, f), 'utf8'));
      for (const row of page.rows) {
        expect(DECORATIVE.test(speakableText(row.text))).toBe(false);
      }
    }
  });
});
