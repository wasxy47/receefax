/**
 * gen-index.js — build page 102, the A-Z index, from the page files.
 *
 * Reads every site/data/pages/NNN.json, adds the browser-built page
 * P311 (its title comes from site/js/local-weather.js) and P102 itself,
 * and lists every title alphabetically with its page number:
 *
 *   3-DAY FORECAST ..................... P303
 *   NEWS ........................... P201-P206
 *
 * Pages that share a title are grouped on one line, with runs of
 * numbers written as ranges. 404 (not found) is left out: it is not a
 * page anyone visits on purpose.
 *
 * Run after adding, removing or renaming pages:  npm run gen:index
 */

import { readdirSync, readFileSync, writeFileSync } from 'fs';
import { join, dirname } from 'path';
import { fileURLToPath, pathToFileURL } from 'url';
import { LOCAL_PAGE, introRows } from '../site/js/local-weather.js';

const __dirname = dirname(fileURLToPath(import.meta.url));
const PAGES_DIR = join(__dirname, '..', 'site', 'data', 'pages');

export const INDEX_PAGE  = 102;
export const INDEX_TITLE = 'A-Z INDEX';
const SKIP = new Set([404, INDEX_PAGE]);
const FIRST_ENTRY_ROW = 4;
const LAST_ENTRY_ROW  = 21;   // row 22 holds the search hint

/** "P300 P301 P304-P308" from a sorted list of page numbers. */
export function pageList(nums) {
  const sorted = [...nums].sort((a, b) => a - b);
  const parts = [];
  for (let i = 0; i < sorted.length; i++) {
    let j = i;
    while (j + 1 < sorted.length && sorted[j + 1] === sorted[j] + 1) j++;
    parts.push(j - i >= 2 ? `P${sorted[i]}-P${sorted[j]}` : `P${sorted[i]}`);
    if (j - i === 1) parts.push(`P${sorted[j]}`);
    i = j;
  }
  return parts.join(' ');
}

/** Title, dot leader, page numbers: exactly 38 characters. */
function entryLine(title, nums) {
  const right = pageList(nums);
  const dots = 38 - title.length - right.length - 2;
  if (dots < 4) throw new Error(`A-Z entry too long: "${title}" ${right}`);
  return `${title} ${'.'.repeat(dots)} ${right}`;
}

/**
 * Build the page 102 JSON from page summaries.
 *
 * @param {Array<{ page: number, title: string }>} pages
 * @returns {object}
 */
export function buildIndexPage(pages) {
  const byTitle = new Map();
  for (const { page, title } of [...pages, { page: INDEX_PAGE, title: INDEX_TITLE }]) {
    if (SKIP.has(page) && page !== INDEX_PAGE) continue;
    const t = String(title).trim().toUpperCase();
    if (!byTitle.has(t)) byTitle.set(t, new Set());
    byTitle.get(t).add(page);
  }
  const entries = [...byTitle.entries()]
    .sort(([a], [b]) => a.localeCompare(b, 'en'))
    .map(([title, nums]) => entryLine(title, nums));

  const room = LAST_ENTRY_ROW - FIRST_ENTRY_ROW + 1;
  if (entries.length > room) {
    throw new Error(`A-Z index has ${entries.length} entries; only ${room} fit on one page`);
  }

  const row = (text, fg = 'white') => ({ text: ' ' + text.padEnd(38) + ' ', fg, bg: 'black' });
  const blank = () => ({ text: ' '.repeat(40), fg: 'black', bg: 'black' });
  const rows = [
    { text: ` P${INDEX_PAGE}     ${INDEX_TITLE.padEnd(18)}00:00:00`.padEnd(40), fg: 'white', bg: 'blue' },
    blank(),
    row(('─── PAGES FROM A TO Z ').padEnd(37, '─'), 'cyan'),
    blank(),
    ...entries.map(e => row(e)),
  ];
  while (rows.length < 22) rows.push(blank());
  rows.push(row('Or press SEARCH to find any word.', 'cyan'));
  rows.push(blank());
  rows.push(row('◄ P101         P100         P200 ►', 'cyan'));
  if (rows.length !== 25) throw new Error(`P102 has ${rows.length} rows`);

  return { page: INDEX_PAGE, title: INDEX_TITLE, rows };
}

/** Page summaries from the page files, plus the browser-built P311. */
export function readPageSummaries(dir = PAGES_DIR) {
  const summaries = readdirSync(dir)
    .filter(f => /^\d{3}\.json$/.test(f))
    .map(f => JSON.parse(readFileSync(join(dir, f), 'utf8')))
    .map(p => ({ page: p.page, title: p.title }));
  summaries.push({ page: LOCAL_PAGE, title: introRows().title });
  return summaries;
}

function main() {
  const page = buildIndexPage(readPageSummaries());
  page.updated = new Date().toISOString();
  const json = JSON.stringify({ page: page.page, title: page.title, updated: page.updated, rows: page.rows }, null, 2) + '\n';
  const path = join(PAGES_DIR, `${INDEX_PAGE}.json`);
  writeFileSync(path, json, 'utf8');
  console.log(`Wrote ${path} (${Buffer.byteLength(json)} bytes)`);
  page.rows.slice(FIRST_ENTRY_ROW, 22).forEach(r => r.text.trim() && console.log('  ' + r.text.trim()));
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main();
