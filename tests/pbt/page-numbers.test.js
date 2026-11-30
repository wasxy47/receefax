/**
 * PBT-003 — Every page number referenced by any page exists as a file.
 *
 * Scans all page JSON files for cross-references of the form P{NNN}
 * (in text rows) and verifies that site/data/pages/{NNN}.json exists.
 *
 * Also checks:
 *   a) Every page number is in the range 100–799.
 *   b) No two files declare the same page number.
 *   c) The router's PAGE_LIST only references page numbers that have files.
 *
 * These are exhaustive checks over the real data, not random generation,
 * because the invariant is a global consistency constraint.  We still use
 * the runProperty wrapper and report case counts for parity with the
 * other PBT files.
 */

import { describe, it, expect } from 'vitest';
import { readdirSync, readFileSync, existsSync } from 'fs';
import { join, dirname } from 'path';
import { fileURLToPath } from 'url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const PAGES_DIR = join(__dirname, '..', '..', 'site', 'data', 'pages');
const ROUTER_PATH = join(__dirname, '..', '..', 'site', 'js', 'router.js');

// ── Load all page files once ───────────────────���──────────────────────────

function loadAllPages() {
  const files = readdirSync(PAGES_DIR).filter(f => /^\d{3}\.json$/.test(f));
  return files.map(file => {
    const raw = readFileSync(join(PAGES_DIR, file), 'utf8');
    const data = JSON.parse(raw);
    return { file, data };
  });
}

/** Extract all Pxxx references from the text rows of a page. */
function extractPageRefs(pageData) {
  const refs = new Set();
  const pattern = /\bP(\d{3})\b/g;
  for (const row of (pageData.rows ?? [])) {
    for (const match of (row.text ?? '').matchAll(pattern)) {
      refs.add(Number(match[1]));
    }
  }
  return refs;
}

/** Extract the PAGE_LIST array literal from router.js without importing it. */
function extractRouterPageList() {
  const src = readFileSync(ROUTER_PATH, 'utf8');
  // Match `const PAGE_LIST = [ ... ];`
  const listMatch = src.match(/const\s+PAGE_LIST\s*=\s*\[([\s\S]*?)\];/);
  if (!listMatch) return [];
  const inner = listMatch[1];
  const nums = [];
  for (const m of inner.matchAll(/\b(\d{3})\b/g)) {
    nums.push(Number(m[1]));
  }
  return nums;
}

/**
 * Pages built in the browser (router.js DYNAMIC_PAGES). They are real pages
 * for navigation and links, but by design have no JSON file.
 */
function extractDynamicPages() {
  const src = readFileSync(ROUTER_PATH, 'utf8');
  const m = src.match(/const\s+DYNAMIC_PAGES\s*=\s*\[([\s\S]*?)\];/);
  return m ? [...m[1].matchAll(/\b(\d{3})\b/g)].map(x => Number(x[1])) : [];
}

// ── Tests ─────────────────────────────────────────────────────────────────

describe('PBT-003: page-numbers', () => {
  it('every page number is in the range 100–799', () => {
    const pages = loadAllPages();
    let cases = 0;
    for (const { file, data } of pages) {
      cases++;
      const num = data.page;
      expect(typeof num, `${file}: page field must be a number`).toBe('number');
      expect(num, `${file}: page ${num} is outside 100–799`).toBeGreaterThanOrEqual(100);
      expect(num, `${file}: page ${num} is outside 100–799`).toBeLessThanOrEqual(799);
    }
    console.log(`  PBT-003a: page number range 100–799: ${cases} cases — PASS`);
  });

  it('no two files declare the same page number', () => {
    const pages = loadAllPages();
    const seen = new Map();
    let cases = 0;
    for (const { file, data } of pages) {
      cases++;
      const num = data.page;
      if (seen.has(num)) {
        throw new Error(
          `Duplicate page number ${num} in files "${seen.get(num)}" and "${file}"`
        );
      }
      seen.set(num, file);
    }
    console.log(`  PBT-003b: no duplicate page numbers: ${cases} cases — PASS`);
  });

  it('every P{NNN} cross-reference in page text points to an existing file', () => {
    const pages = loadAllPages();
    // Build a set of known page numbers from actual files
    const knownNums = new Set(pages.map(({ data }) => data.page));
    const dynamic = new Set(extractDynamicPages());
    let caseCount = 0;
    let refCount = 0;

    for (const { file, data } of pages) {
      caseCount++;
      const refs = extractPageRefs(data);
      for (const ref of refs) {
        refCount++;
        if (dynamic.has(ref)) continue;   // built in the browser, no file
        const refFile = join(PAGES_DIR, String(ref).padStart(3, '0') + '.json');
        if (!existsSync(refFile)) {
          throw new Error(
            `Page ${data.page} (${file}) references P${ref} but ` +
            `site/data/pages/${String(ref).padStart(3,'0')}.json does not exist`
          );
        }
      }
    }

    console.log(
      `  PBT-003c: cross-references resolve: ${caseCount} pages, ${refCount} refs checked — PASS`
    );
  });

  it('every page number in the router PAGE_LIST has a corresponding JSON file', () => {
    const routerList = extractRouterPageList();
    const dynamic = new Set(extractDynamicPages());
    let cases = 0;
    for (const num of routerList) {
      cases++;
      if (dynamic.has(num)) continue;   // checked in the next test
      const filePath = join(PAGES_DIR, String(num).padStart(3, '0') + '.json');
      expect(
        existsSync(filePath),
        `Router PAGE_LIST includes page ${num} but ${num}.json does not exist`
      ).toBe(true);
    }
    console.log(`  PBT-003d: router PAGE_LIST file existence: ${cases} cases — PASS`);
  });

  it('every dynamic page is in PAGE_LIST, has no JSON file and is not precached', () => {
    const routerList = extractRouterPageList();
    const sw = readFileSync(join(__dirname, '..', '..', 'site', 'sw.js'), 'utf8');
    const dynamic = extractDynamicPages();
    expect(dynamic.length).toBeGreaterThan(0);
    for (const num of dynamic) {
      const name = String(num).padStart(3, '0') + '.json';
      expect(routerList, `PAGE_LIST must include dynamic page ${num}`).toContain(num);
      expect(existsSync(join(PAGES_DIR, name)), `dynamic page ${num} must not have ${name}`).toBe(false);
      expect(sw.includes(name), `sw.js must not precache ${name}`).toBe(false);
    }
    console.log(`  PBT-003e: dynamic pages ${dynamic.join(', ')} have no file and no cache entry — PASS`);
  });
});
