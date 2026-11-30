/**
 * voices-page.test.js — the developer voice test page stays a separate
 * tool: not a teletext page, not routed, linked or cached, and no voice
 * choice is stored anywhere.
 */

import { describe, it, expect } from 'vitest';
import { readdirSync, readFileSync, existsSync } from 'fs';
import { join, dirname } from 'path';
import { fileURLToPath } from 'url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const SITE = join(__dirname, '..', '..', 'site');
const read = p => readFileSync(join(SITE, p), 'utf8');

describe('developer voice test page', () => {
  const html = read('voices.html');
  const js = read('voices.js');

  it('exists, with the site CSP and no inline script', () => {
    expect(existsSync(join(SITE, 'voices.html'))).toBe(true);
    expect(html).toMatch(/Content-Security-Policy/);
    expect(html).toMatch(/<script type="module" src="voices\.js"><\/script>/);
    expect(html.match(/<script\b[^>]*>[^<]+<\/script>/)).toBeNull();
  });

  it('speaks the exact sample at rate 0.92 and waits for voiceschanged', () => {
    expect(js).toContain("'Page 302. Weather in Karachi. Temperature: 31 degrees Celsius. ' +\n  'Updated: 2:30 PM. Page 310, world weather.'");
    expect(js).toMatch(/RATE = 0\.92/);
    expect(js).toMatch(/addEventListener\('voiceschanged', render\)/);
    expect(js).toMatch(/\/\^en\(\[-_\]\|\$\)\/i/);     // English voices only
  });

  it('is not in the router, not linked from any page, not cached', () => {
    expect(read('js/router.js')).not.toMatch(/voices/);
    expect(read('index.html')).not.toMatch(/voices\.html/);
    expect(read('sw.js')).not.toMatch(/voices/);
    for (const f of readdirSync(join(SITE, 'data', 'pages'))) {
      expect(read(join('data', 'pages', f)), f).not.toMatch(/voices/i);
    }
  });

  it('nothing stores a voice choice', () => {
    for (const f of [...readdirSync(join(SITE, 'js')).map(f => join('js', f)), 'voices.js']) {
      expect(read(f), f).not.toMatch(/localStorage|sessionStorage|indexedDB/);
    }
  });
});
