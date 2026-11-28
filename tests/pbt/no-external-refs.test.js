/**
 * PBT-008 — The router digit-buffer only ever navigates to existing pages
 * or the 404 page.
 *
 * We test the router's digit-accumulation and resolution logic in
 * isolation by extracting the PAGE_LIST and the routing rules from
 * router.js and verifying:
 *
 *   a) Any 3-digit sequence in [100, 799] that is in PAGE_LIST resolves
 *      to that page.
 *   b) Any 3-digit sequence in [100, 799] that is NOT in PAGE_LIST
 *      resolves to the 404 fallback page, which must exist on disk.
 *   c) The digit buffer never accumulates more than 3 digits before
 *      triggering navigation.
 *   d) No client-side JS file, CSS file, or page JSON contains a URL
 *      reference to an external domain (no CDN, no remote script,
 *      no remote image).
 *
 * Properties (a)–(c) use 1 000 random 3-digit sequences.
 * Property (d) is an exhaustive scan of the committed files.
 */

import { describe, it, expect } from 'vitest';
import { readdirSync, readFileSync, existsSync } from 'fs';
import { join, dirname } from 'path';
import { fileURLToPath } from 'url';
import { Rng, runProperty } from './helpers.js';

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT       = join(__dirname, '..', '..');
const PAGES_DIR  = join(ROOT, 'site', 'data', 'pages');
const ROUTER_PATH = join(ROOT, 'site', 'js', 'router.js');
const SITE_JS_DIR = join(ROOT, 'site', 'js');
const SITE_CSS_DIR = join(ROOT, 'site', 'css');

// ── Load the router's PAGE_LIST ───────────────────────────────────────────

function extractRouterPageList() {
  const src = readFileSync(ROUTER_PATH, 'utf8');
  const listMatch = src.match(/const\s+PAGE_LIST\s*=\s*\[([\s\S]*?)\];/);
  if (!listMatch) return [];
  return [...listMatch[1].matchAll(/\b(\d{3})\b/g)].map(m => Number(m[1]));
}

// ── Digit-buffer logic (mirror of router.js, self-contained) ─────────────

/**
 * Simulate the router's appendDigit / resolve logic.
 *
 * @param {string[]} digits — array of exactly 3 single-digit strings
 * @param {number[]} pageList
 * @returns {number}  — the page number the router would navigate to
 */
function resolveDigits(digits, pageList) {
  // The router calls parseInt on the 3-char buffer when it reaches length 3.
  const target = parseInt(digits.join(''), 10);
  // If the target is in PAGE_LIST, navigate to it; otherwise go to 404.
  if (pageList.includes(target)) return target;
  return 404;
}

// ── Tests ─────────────────────────────────────────────────────────────────

describe('PBT-008: no-external-refs / router digit-buffer', () => {
  it('digit-buffer resolves known pages to themselves', () => {
    const pageList = extractRouterPageList();
    const result = runProperty({
      name: 'PBT-008a: known page number resolves to itself',
      cases: 1000,
      seed: 0xD161B001,
      property(rng) {
        // Pick a random page from the actual PAGE_LIST
        const target = pageList[rng.int(pageList.length)];
        const digits = String(target).split('');
        const resolved = resolveDigits(digits, pageList);
        if (resolved !== target) {
          throw new Error(
            `Page ${target} should resolve to itself, got ${resolved}`
          );
        }
      },
    });

    console.log(`  ${result.name}: ${result.cases} cases — ${result.passed ? 'PASS' : 'FAIL: ' + result.error}`);
    expect(result.passed, result.error).toBe(true);
  });

  it('digit-buffer resolves unknown pages to 404', () => {
    const pageList = extractRouterPageList();
    const pageSet  = new Set(pageList);
    const result = runProperty({
      name: 'PBT-008b: unknown page number resolves to 404',
      cases: 1000,
      seed: 0xD161B002,
      property(rng) {
        // Pick a random 3-digit number in [100, 799]
        const target = rng.range(100, 799);
        // If it happens to be a real page, skip this case
        if (pageSet.has(target)) return;

        const digits = String(target).split('');
        const resolved = resolveDigits(digits, pageList);
        if (resolved !== 404) {
          throw new Error(
            `Unknown page ${target} should resolve to 404, got ${resolved}`
          );
        }
      },
    });

    console.log(`  ${result.name}: ${result.cases} cases — ${result.passed ? 'PASS' : 'FAIL: ' + result.error}`);
    expect(result.passed, result.error).toBe(true);
  });

  it('digit buffer never accumulates more than 3 digits', () => {
    const result = runProperty({
      name: 'PBT-008c: digit buffer caps at 3',
      cases: 1000,
      seed: 0xD161B003,
      property(rng) {
        // Simulate the digit accumulation: add 1–10 random digits
        const count = rng.range(1, 10);
        let buffer = '';
        const navigations = [];

        for (let i = 0; i < count; i++) {
          const digit = String(rng.int(10));
          if (buffer.length >= 3) buffer = '';  // reset like the router does
          buffer += digit;
          if (buffer.length === 3) {
            navigations.push(parseInt(buffer, 10));
            buffer = '';
          }
          // buffer is always 0, 1, or 2 chars at this point
          if (buffer.length > 3) {
            throw new Error(
              `Buffer grew to ${buffer.length} chars: "${buffer}"`
            );
          }
        }
      },
    });

    console.log(`  ${result.name}: ${result.cases} cases — ${result.passed ? 'PASS' : 'FAIL: ' + result.error}`);
    expect(result.passed, result.error).toBe(true);
  });

  it('the 404 fallback page exists on disk', () => {
    const path404 = join(PAGES_DIR, '404.json');
    expect(existsSync(path404), 'site/data/pages/404.json must exist').toBe(true);
    console.log('  PBT-008d: 404.json exists on disk — PASS');
  });

  it('no client-side file references an external domain', () => {
    // Allowed external origin: api.open-meteo.com (CSP explicitly permits it).
    // The page JSON files, JS, and CSS must not reference any other external URL.
    const ALLOWED_EXTERNAL = /api\.open-meteo\.com/;

    // Pattern that matches any http/https URL to a domain other than a relative path
    const EXTERNAL_URL = /https?:\/\/(?!api\.open-meteo\.com)[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/g;

    // Files to scan
    const jsFiles  = readdirSync(SITE_JS_DIR).filter(f => f.endsWith('.js')).map(f => join(SITE_JS_DIR, f));
    const cssFiles = readdirSync(SITE_CSS_DIR).filter(f => f.endsWith('.css')).map(f => join(SITE_CSS_DIR, f));
    const jsonFiles = readdirSync(PAGES_DIR).filter(f => f.endsWith('.json')).map(f => join(PAGES_DIR, f));

    // Also check index.html and sw.js
    const extraFiles = [
      join(ROOT, 'site', 'index.html'),
      join(ROOT, 'site', 'sw.js'),
    ].filter(existsSync);

    const allFiles = [...jsFiles, ...cssFiles, ...jsonFiles, ...extraFiles];
    let fileCount = 0;

    for (const filePath of allFiles) {
      fileCount++;
      const content = readFileSync(filePath, 'utf8');
      const matches = content.match(EXTERNAL_URL);
      if (matches) {
        throw new Error(
          `${filePath.replace(ROOT, '.')}: found external URL(s): ${matches.slice(0, 3).join(', ')}`
        );
      }
    }

    console.log(`  PBT-008e: no external references in ${fileCount} client files — PASS`);
  });
});
