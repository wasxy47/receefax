/**
 * router.test.js — Fastext buttons and on-screen keypad markup.
 *
 * There is no DOM library in this project, so these are static checks
 * on site/index.html and site/js/router.js: every Fastext button points
 * at a real page in the router's PAGE_LIST, the keypad has all ten
 * digits plus CLEAR, and keypad digits use the same appendDigit() path
 * as the physical keyboard.
 */

import { describe, it, expect } from 'vitest';
import { readFileSync, existsSync } from 'fs';
import { join, dirname } from 'path';
import { fileURLToPath } from 'url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT = join(__dirname, '..', '..');
const html = readFileSync(join(ROOT, 'site', 'index.html'), 'utf8');
const router = readFileSync(join(ROOT, 'site', 'js', 'router.js'), 'utf8');

const pageList = (() => {
  const m = router.match(/const\s+PAGE_LIST\s*=\s*\[([\s\S]*?)\];/);
  return [...m[1].matchAll(/\b(\d{3})\b/g)].map(x => Number(x[1]));
})();

describe('Fastext colour buttons', () => {
  const buttons = [...html.matchAll(/cf-fastext__btn--(\w+)"[^>]*?data-fastext="(\d{3})"[^>]*>([^<]+)</g)]
    .map(m => ({ colour: m[1], page: Number(m[2]), label: m[3].trim() }));

  it('has red NEWS, green SPORT, yellow WEATHER and blue CAMPUS in order', () => {
    expect(buttons).toEqual([
      { colour: 'red',    page: 200, label: 'NEWS' },
      { colour: 'green',  page: 300, label: 'SPORT' },
      { colour: 'yellow', page: 302, label: 'WEATHER' },
      { colour: 'blue',   page: 400, label: 'CAMPUS' },
    ]);
  });

  it('points every button at a page in PAGE_LIST with a JSON file', () => {
    for (const { page } of buttons) {
      expect(pageList).toContain(page);
      expect(existsSync(join(ROOT, 'site', 'data', 'pages', `${page}.json`))).toBe(true);
    }
  });
});

describe('On-screen keypad', () => {
  const keys = [...html.matchAll(/data-key="([^"]+)"/g)].map(m => m[1]);

  it('has digits 1 to 9, then 0, then CLEAR', () => {
    expect(keys).toEqual(['1', '2', '3', '4', '5', '6', '7', '8', '9', '0', 'clear']);
  });

  it('starts hidden, with a KEYPAD toggle that controls it', () => {
    expect(html).toMatch(/id="cf-keypad"[^>]*\bhidden\b/);
    expect(html).toMatch(/id="cf-keypad-toggle"[^>]*aria-controls="cf-keypad"[^>]*aria-expanded="false"[^>]*>KEYPAD</);
  });

  it('feeds digits through appendDigit, the same path as the keyboard', () => {
    expect(router).toMatch(/onKeyDown[\s\S]*?appendDigit\(e\.key\)/);
    expect(router).toMatch(/appendDigit\(key\.dataset\.key\)/);
    expect(router).toMatch(/key\.dataset\.key === 'clear'[\s\S]*?clearDigitBuffer\(\)/);
  });
});
