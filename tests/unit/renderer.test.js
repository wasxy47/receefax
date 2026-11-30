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
import { speakableText, speakableRows } from '../../site/js/renderer.js';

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

describe('concealed rows (quiz answers)', () => {
  const ROOT = join(__dirname, '..', '..');
  const rows = [
    { text: ' 1. Which planet is closest to the Sun?', concealed: false },
    { text: '    ANSWER: B, Mercury', concealed: true },
    { text: ' ░░░░', concealed: false },
  ];

  it('skips concealed rows in read-aloud while hidden', () => {
    expect(speakableRows(rows, false)).toBe('1. Which planet is closest to the Sun?');
  });

  it('reads concealed rows once revealed', () => {
    expect(speakableRows(rows, true))
      .toBe('1. Which planet is closest to the Sun?\nANSWER: B, Mercury');
  });

  it('P600 has 5 concealed answers with real colours in the page data', () => {
    const page = JSON.parse(readFileSync(join(PAGES_DIR, '600.json'), 'utf8'));
    const hidden = page.rows.filter(r => r.conceal);
    expect(hidden).toHaveLength(5);
    for (const r of hidden) {
      expect(r.text.trim()).toMatch(/^ANSWER: [ABC], /);
      expect(r.fg).not.toBe('black');     // black-on-black is applied at render time only
    }
  });

  it('CSS draws concealed rows black on black until the frame is revealed', () => {
    const css = readFileSync(join(ROOT, 'site', 'css', 'teletext.css'), 'utf8');
    expect(css).toMatch(
      /\.cf-frame:not\(\.cf-frame--revealed\) \.cf-row\[data-conceal="true"\]\s*\{[^}]*color: var\(--cf-black\);[^}]*background: var\(--cf-black\);/,
    );
  });

  it('the router reveals on R (not Ctrl+R) and on a tap or click of the frame', () => {
    const router = readFileSync(join(ROOT, 'site', 'js', 'router.js'), 'utf8');
    expect(router).toMatch(/e\.key === 'r' \|\| e\.key === 'R'\) && !e\.ctrlKey && !e\.metaKey && !e\.altKey/);
    expect(router).toMatch(/frameEl\.addEventListener\('click', \(\) => \{[\s\S]*?revealToggle\(\);/);
  });
});
