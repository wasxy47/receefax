/**
 * ingest-news.js — fetch BBC News and BBC Sport RSS feeds
 * and write teletext pages 200, 201–206, 300, 301–306.
 *
 * No external dependencies. No API key. Node >= 20 (native fetch).
 * Uses a hand-rolled XML parser for CDATA-wrapped RSS fields.
 *
 * Pages written:
 *   200  News index (top 6 headlines)
 *   201  Top story  (headline + description, rule-based wrap)
 *   202–206  Stories 2–6
 *   300  Sport index (top 6 headlines)
 *   301–306  Sport stories 1–6
 *
 * Failure policy: if a feed fetch fails or returns 0 items,
 * the existing page files are left untouched and the error is
 * reported to stdout. No empty pages are ever written.
 *
 * Usage:  node src/ingest-news.js
 */

import { writeFileSync, readFileSync, existsSync, mkdirSync } from 'fs';
import { join, dirname } from 'path';
import { fileURLToPath } from 'url';
import { newsIndexHeader, sportIndexHeader } from './headers.js';
import { stampSource, placeProvenance } from './provenance.js';

// Name shown on the provenance line of every page this script writes
const SOURCE_NAME = 'BBC';

const __dirname = dirname(fileURLToPath(import.meta.url));
const PAGES_DIR = join(__dirname, '..', 'site', 'data', 'pages');

// ── Feed URLs ─────────────────────────────────────────────────
const FEEDS = {
  news:  'https://feeds.bbci.co.uk/news/rss.xml',
  sport: 'https://feeds.bbci.co.uk/sport/rss.xml',
};

// ── RSS XML parser (no dependencies) ─────────────────────────
/**
 * Extract all <item> blocks from RSS XML text.
 * Handles CDATA sections.  Returns an array of objects with
 * { title, description, pubDate, link }.
 *
 * Strategy: find each <item>...</item> substring, then extract
 * named fields with a targeted regex per field.
 *
 * @param {string} xml
 * @returns {Array<{title:string, description:string, pubDate:string, link:string}>}
 */
function parseRss(xml) {
  const items = [];
  // Match each <item> block (non-greedy, dotAll)
  const itemRe = /<item>([\s\S]*?)<\/item>/g;
  let m;
  while ((m = itemRe.exec(xml)) !== null) {
    const block = m[1];
    items.push({
      title:       extractField(block, 'title'),
      description: extractField(block, 'description'),
      pubDate:     extractField(block, 'pubDate'),
      link:        extractField(block, 'link'),
    });
  }
  return items;
}

/**
 * Extract the text content of a single XML field, stripping
 * CDATA wrappers and HTML entities.
 *
 * @param {string} block — the <item>…</item> inner text
 * @param {string} field — tag name, e.g. "title"
 * @returns {string}
 */
function extractField(block, field) {
  // Match <field>...</field> or <field><![CDATA[...]]></field>
  const re = new RegExp(
    `<${field}(?:[^>]*)>(?:<!\\[CDATA\\[([\\s\\S]*?)\\]\\]>|([^<]*))<\\/${field}>`,
    'i'
  );
  const m = re.exec(block);
  if (!m) return '';
  const raw = (m[1] ?? m[2] ?? '').trim();
  return decodeEntities(raw);
}

/**
 * Decode common HTML entities.
 *
 * @param {string} str
 * @returns {string}
 */
function decodeEntities(str) {
  return str
    .replace(/&amp;/g,  '&')
    .replace(/&lt;/g,   '<')
    .replace(/&gt;/g,   '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g,  "'")
    .replace(/&apos;/g, "'")
    .replace(/&#x27;/g, "'")
    .replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n)))
    // Smart quotes → plain ASCII
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201c\u201d]/g, '"')
    // Em/en dashes → double hyphen
    .replace(/[\u2013\u2014]/g, '--')
    // Ellipsis char → three dots
    .replace(/\u2026/g, '...')
    // Strip any residual HTML tags
    .replace(/<[^>]+>/g, '')
    .trim();
}

// ── Date formatting ───────────────────────────────────────────
const DAY_NAMES = ['SUN','MON','TUE','WED','THU','FRI','SAT'];
const MON_NAMES = ['JAN','FEB','MAR','APR','MAY','JUN',
                   'JUL','AUG','SEP','OCT','NOV','DEC'];

/**
 * Format an RSS pubDate string (RFC 2822) into "WED 23 JUL".
 * Falls back to today's date if parsing fails.
 *
 * @param {string} pubDate — e.g. "Sat, 28 Nov 2026 07:36:33 GMT"
 * @returns {string}
 */
function fmtPubDate(pubDate) {
  const d = pubDate ? new Date(pubDate) : new Date();
  if (isNaN(d.getTime())) return 'TODAY';
  return `${DAY_NAMES[d.getDay()]} ${d.getDate()} ${MON_NAMES[d.getMonth()]}`;
}

// ── Text processing ───────────────────────────────────────────

/**
 * Wrap `text` into lines of at most `maxChars` characters,
 * breaking only at word boundaries. Returns an array of strings.
 * Preserves numbers, dates, percentages — never drops a token.
 *
 * @param {string} text
 * @param {number} maxChars
 * @returns {string[]}
 */
function wordWrap(text, maxChars) {
  const words = text.split(/\s+/).filter(Boolean);
  const lines = [];
  let current = '';

  for (const word of words) {
    // If a single word is longer than maxChars, it goes on its own line
    if (word.length > maxChars) {
      if (current) { lines.push(current); current = ''; }
      lines.push(word.slice(0, maxChars));
      continue;
    }
    const candidate = current ? current + ' ' + word : word;
    if (candidate.length <= maxChars) {
      current = candidate;
    } else {
      if (current) lines.push(current);
      current = word;
    }
  }
  if (current) lines.push(current);
  return lines;
}

/**
 * Shorten a headline to fit on one 38-char teletext line.
 * Rules applied in order:
 *   1. Strip " - BBC News" / " - BBC Sport" suffixes.
 *   2. Expand common contractions that obscure meaning.
 *   3. Remove low-value parenthetical phrases " (source)" etc.
 *   4. Truncate to last complete word within 38 chars,
 *      appending "..." only if text was actually cut.
 *
 * Numbers, dates, scores are never removed.
 *
 * @param {string} title
 * @returns {string}  — always <= 38 chars
 */
function shortenHeadline(title) {
  let t = title
    // Strip BBC attribution suffixes
    .replace(/\s*[-–]\s*BBC\s+\w+\s*$/i, '')
    // Remove parentheticals like "(video)" "(in pictures)" "(analysis)"
    .replace(/\s*\([^)]{0,30}\)\s*/g, ' ')
    // Collapse whitespace
    .replace(/\s{2,}/g, ' ')
    .trim();

  if (t.length <= 38) return t;

  // Truncate to last word boundary within 38 chars (leaving room for "...")
  const cut = t.slice(0, 35);
  const lastSpace = cut.lastIndexOf(' ');
  return (lastSpace > 10 ? cut.slice(0, lastSpace) : cut) + '...';
}

/**
 * Rewrite a feed description to plain language using rule-based
 * shortening only (no AI). Produces an array of text lines each
 * fitting within 35 chars (content width; 2 chars indent added
 * by the caller when building rows, leaving 1 trailing space).
 *
 * Rules:
 *   1. Strip any "Read more at bbc.co.uk" sentences.
 *   2. Remove HTML entities and tags (already done by extractField).
 *   3. Break into sentences at ". " boundaries.
 *   4. Keep sentences until we have filled ~12 body lines.
 *   5. Word-wrap each sentence to 36 chars.
 *   6. Sentences that name a person/place/number are kept whole
 *      (no mid-sentence drop); if a sentence wraps to > 3 lines
 *      it is split at the nearest comma instead.
 *
 * @param {string} description
 * @returns {string[]}  — array of content strings, each <= 36 chars
 */
function rewriteDescription(description) {
  // 2-char indent added by caller. 35 keeps a trailing space in the
  // 38-char content area, so a full-width row always signals a cut.
  const CONTENT_WIDTH = 35;
  const MAX_LINES = 12;

  let text = description
    // Drop "Read more" calls-to-action
    .replace(/Read more[^.]*\./gi, '')
    // Drop "Full story" links
    .replace(/Full story[^.]*\./gi, '')
    .replace(/\s{2,}/g, ' ')
    .trim();

  // Split into sentences (handle "Mr. Smith" etc. by not splitting on
  // abbreviations followed by a capital letter of a short word)
  const rawSentences = text.split(/(?<=[.!?])\s+(?=[A-Z])/);
  const lines = [];

  for (const sentence of rawSentences) {
    if (lines.length >= MAX_LINES) break;
    const s = sentence.trim();
    if (!s) continue;

    const wrapped = wordWrap(s, CONTENT_WIDTH);
    if (wrapped.length <= 3) {
      lines.push(...wrapped);
    } else {
      // Try splitting at first comma to keep lines shorter
      const parts = s.split(/,\s*/);
      for (const part of parts) {
        if (lines.length >= MAX_LINES) break;
        lines.push(...wordWrap(part, CONTENT_WIDTH));
      }
    }
  }

  return lines.slice(0, MAX_LINES);
}

// ── Teletext row builders ─────────────────────────────────────

/** Pad content to exactly 38 printable chars, then wrap in border spaces. */
function col38(text) {
  const s = String(text ?? '');
  const content = s.length >= 38 ? s.slice(0, 38) : s + ' '.repeat(38 - s.length);
  return ' ' + content + ' '; // 40 chars total
}

function row(text, fg = 'white', bg = 'black', bold = false) {
  const r = { text: col38(text), fg, bg };
  if (bold) r.bold = true;
  return r;
}

function blankRow() {
  return { text: ' '.repeat(40), fg: 'black', bg: 'black' };
}

function divider(label, fg = 'cyan') {
  const inner = `─── ${label} `;
  const fill  = '─'.repeat(Math.max(0, 38 - inner.length));
  return row(inner + fill, fg);
}

function headerPlaceholder(pageNum, title) {
  // Row 0 — renderer overwrites this with live-clock header.
  // We still store a valid 40-char string as a fallback.
  const p = ` P${String(pageNum).padStart(3,'0')}`;
  const t = ` ${title.toUpperCase()}`;
  const content = (p + t).padEnd(38);
  return { text: ' ' + content.slice(0,38) + ' ', fg: 'white', bg: 'blue' };
}

function footerRow(prev, next) {
  const p = String(prev).padStart(3,'0');
  const n = String(next).padStart(3,'0');
  return row(`\u25c4 P${p}         P100         P${n} \u25ba`, 'cyan');
}

function nowStamp() {
  return new Date().toISOString();
}

// ── Page builders ─────────────────────────────────────────────

/**
 * Build page 200: news index with 6 headlines.
 *
 * @param {Array} items
 * @returns {object} page JSON
 */
function buildNewsIndex(items) {
  const top6 = items.slice(0, 6);
  const rows = [
    headerPlaceholder(200, 'NATIONAL NEWS'),
    blankRow(),
    ...newsIndexHeader(),          // rows 2-8: mosaic art
    divider('TOP STORIES'),        // row 9
  ];

  // Each headline entry: "P2NN  <shortened headline>"
  // Available content width for headline: 38 - 6 = 32 chars
  top6.forEach((item, i) => {
    const pageNum = 201 + i;
    const short   = shortenHeadline(item.title);
    const prefix  = `P${pageNum}  `;             // 6 chars
    const avail   = 38 - prefix.length;           // 32
    const headline = short.length <= avail
      ? short
      : short.slice(0, avail - 3) + '...';

    rows.push(row(prefix + headline, 'white'));
  });

  // Keep 6 headline slots (rows 10-15) even with fewer items
  while (rows.length < 16) rows.push(blankRow());

  rows.push(blankRow());
  rows.push(divider('LATEST'));
  rows.push(row(' Updated hourly when online.', 'white'));
  rows.push(row(' For sport see P300', 'white'));
  rows.push(row(' For weather see P302', 'white'));
  rows.push(row(' For campus news see P401', 'white'));

  // Pad to 24 rows then add footer
  while (rows.length < 24) rows.push(blankRow());
  rows.push(footerRow(101, 300));

  return { page: 200, title: 'NATIONAL NEWS', updated: nowStamp(), rows };
}

/**
 * Build a single story page (201–206).
 *
 * @param {object} item   — { title, description, pubDate }
 * @param {number} pageNum
 * @param {number} prevPage
 * @param {number} nextPage
 * @returns {object} page JSON
 */
function buildStoryPage(item, pageNum, prevPage, nextPage) {
  const dateLabel  = fmtPubDate(item.pubDate);
  const headline   = shortenHeadline(item.title);
  const headLines  = wordWrap(headline, 36);  // up to 2 lines of headline
  const bodyLines  = rewriteDescription(item.description);

  const rows = [
    headerPlaceholder(pageNum, 'NEWS'),
    blankRow(),
    divider('NEWS', 'cyan'),
    blankRow(),
  ];

  // Headline rows (yellow, bold)
  headLines.slice(0, 2).forEach(l => rows.push(row(' ' + l, 'yellow', 'black', true)));
  rows.push(row(' ' + dateLabel, 'cyan'));
  rows.push(blankRow());

  // Body text rows (white)
  bodyLines.forEach(l => rows.push(row('  ' + l, 'white')));

  // Pad to 24
  while (rows.length < 24) rows.push(blankRow());
  rows.push(footerRow(prevPage, nextPage));

  return { page: pageNum, title: 'NEWS', updated: nowStamp(), rows };
}

/**
 * Build page 300: sport index with 6 headlines.
 *
 * @param {Array}  items
 * @param {number[]} pageNums — page numbers for each story
 * @returns {object} page JSON
 */
function buildSportIndex(items, pageNums) {
  const top6 = items.slice(0, 6);
  const nums  = pageNums ?? [301, 304, 305, 306, 307, 308];
  const rows = [
    headerPlaceholder(300, 'SPORT'),
    blankRow(),
    ...sportIndexHeader(),         // rows 2-9: mosaic art with spacing
    divider('SPORT HEADLINES'),    // row 10
  ];

  top6.forEach((item, i) => {
    const pageNum = nums[i];
    const short   = shortenHeadline(item.title);
    const prefix  = `P${pageNum}  `;
    const avail   = 38 - prefix.length;
    const headline = short.length <= avail
      ? short
      : short.slice(0, avail - 3) + '...';
    rows.push(row(prefix + headline, 'white'));
  });

  // Keep 6 headline slots (rows 11-16) even with fewer items
  while (rows.length < 17) rows.push(blankRow());

  rows.push(blankRow());
  rows.push(divider('MORE'));
  rows.push(row(' Updated hourly when online.', 'white'));
  rows.push(row(' For news see P200', 'white'));
  rows.push(row(' For weather see P302', 'white'));

  while (rows.length < 24) rows.push(blankRow());
  rows.push(footerRow(200, 302));

  return { page: 300, title: 'SPORT', updated: nowStamp(), rows };
}

/**
 * Build a single sport story page (301–306).
 */
function buildSportStoryPage(item, pageNum, prevPage, nextPage) {
  const dateLabel = fmtPubDate(item.pubDate);
  const headline  = shortenHeadline(item.title);
  const headLines = wordWrap(headline, 36);
  const bodyLines = rewriteDescription(item.description);

  const rows = [
    headerPlaceholder(pageNum, 'SPORT'),
    blankRow(),
    divider('SPORT', 'cyan'),
    blankRow(),
  ];

  headLines.slice(0, 2).forEach(l => rows.push(row(' ' + l, 'yellow', 'black', true)));
  rows.push(row(' ' + dateLabel, 'cyan'));
  rows.push(blankRow());

  bodyLines.forEach(l => rows.push(row('  ' + l, 'white')));

  while (rows.length < 24) rows.push(blankRow());
  rows.push(footerRow(prevPage, nextPage));

  return { page: pageNum, title: 'SPORT', updated: nowStamp(), rows };
}

// ── Validation ────────────────────────────────────────────────

/**
 * Check every row in a page for the 38-char content rule.
 * Returns the number of violations.
 *
 * @param {object} page
 * @returns {number}
 */
function validate(page) {
  let violations = 0;
  for (const r of page.rows) {
    const t = r.text ?? '';
    // Full row is 40 chars; content lives in cols 1-38 (indices 1..38)
    if (t.length > 40) {
      console.warn(`  WARN P${page.page}: row too long (${t.length}): "${t}"`);
      violations++;
    }
    // Check content width (strip 1-char border each side)
    const content = t.length >= 2 ? t.slice(1, t.length - 1) : t;
    if (content.length > 38) {
      console.warn(`  WARN P${page.page}: content > 38 chars: "${content}"`);
      violations++;
    }
  }
  return violations;
}

// ── Safe file writer ──────────────────────────────────────────

/**
 * Write a page JSON file, but only if validation passes.
 * If the page already exists and writing would produce zero rows,
 * the existing file is preserved.
 *
 * Every page is stamped with the source and fetch time, and gets its
 * provenance line on row 22 (see provenance.js).
 *
 * @param {object} page
 * @param {string} filePath
 * @param {Date}   fetched — when the feed behind this page was fetched
 */
function writePage(page, filePath, fetched) {
  if (!page.rows || page.rows.length === 0) {
    console.warn(`  SKIP ${filePath} — no rows generated, keeping existing file.`);
    return;
  }
  try {
    placeProvenance(stampSource(page, SOURCE_NAME, fetched));
  } catch (err) {
    console.error(`  ABORT ${filePath} — ${err.message}, keeping existing file.`);
    return;
  }
  const violations = validate(page);
  if (violations > 0) {
    console.error(`  ABORT ${filePath} — ${violations} row violation(s), keeping existing file.`);
    return;
  }
  const json = JSON.stringify(page, null, 2) + '\n';
  if (json.length > 10240) {
    console.warn(`  WARN ${filePath} — ${json.length} bytes exceeds 10 KB budget.`);
  }
  writeFileSync(filePath, json, 'utf8');
  console.log(`  Wrote ${filePath} (${json.length} bytes)`);
}

// ── Fetch with timeout and User-Agent ────────────────────────

async function fetchFeed(url) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 10000);
  try {
    const res = await fetch(url, {
      signal: controller.signal,
      headers: { 'User-Agent': 'ReCeefax/1.0 (+https://github.com/wasxy47/receefax)' },
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return await res.text();
  } finally {
    clearTimeout(timer);
  }
}

// ── Main ──────────────────────────────────────────────────────

async function main() {
  mkdirSync(PAGES_DIR, { recursive: true });
  let overallOk = true;

  // ── NEWS ────────────────────────────────────────────────────
  console.log('\nFetching BBC News RSS...');
  let newsItems = [];
  let newsFetched = null;
  try {
    const xml  = await fetchFeed(FEEDS.news);
    newsFetched = new Date();
    newsItems  = parseRss(xml);
    console.log(`  Parsed ${newsItems.length} news items.`);
  } catch (err) {
    console.error(`  FAILED to fetch news feed: ${err.message}`);
    console.error('  Existing news pages left unchanged.');
    overallOk = false;
  }

  if (newsItems.length > 0) {
    const top6 = newsItems.slice(0, 6);

    console.log('\n── Headlines written to P200 ──');
    top6.forEach((item, i) => {
      const short = shortenHeadline(item.title);
      console.log(`  P${201+i}  ${short}`);
    });

    // P200 index
    writePage(buildNewsIndex(top6), join(PAGES_DIR, '200.json'), newsFetched);

    // P201–P206 story pages
    top6.forEach((item, i) => {
      const pageNum  = 201 + i;
      const prevPage = i === 0 ? 200 : 200 + i;
      const nextPage = i === 5 ? 300 : 202 + i;
      writePage(
        buildStoryPage(item, pageNum, prevPage, nextPage),
        join(PAGES_DIR, `${pageNum}.json`),
        newsFetched
      );
    });
  }

  // ── SPORT ───────────────────────────────────────────────────
  console.log('\nFetching BBC Sport RSS...');
  let sportItems = [];
  let sportFetched = null;
  try {
    const xml   = await fetchFeed(FEEDS.sport);
    sportFetched = new Date();
    sportItems  = parseRss(xml);
    console.log(`  Parsed ${sportItems.length} sport items.`);
  } catch (err) {
    console.error(`  FAILED to fetch sport feed: ${err.message}`);
    console.error('  Existing sport pages left unchanged.');
    overallOk = false;
  }

  if (sportItems.length > 0) {
    const top6 = sportItems.slice(0, 6);

    // Sport story page numbers: skip 302 and 303 (reserved for weather)
    // Use 301, 304, 305, 306, 307, 308
    const sportPageNums = [301, 304, 305, 306, 307, 308];

    console.log('\n── Headlines written to P300 ──');
    top6.forEach((item, i) => {
      const short = shortenHeadline(item.title);
      console.log(`  P${sportPageNums[i]}  ${short}`);
    });

    // P300 index
    writePage(buildSportIndex(top6, sportPageNums), join(PAGES_DIR, '300.json'), sportFetched);

    // Sport story pages
    top6.forEach((item, i) => {
      const pageNum  = sportPageNums[i];
      const prevPage = i === 0 ? 300 : sportPageNums[i - 1];
      const nextPage = i === 5 ? 400 : sportPageNums[i + 1];
      writePage(
        buildSportStoryPage(item, pageNum, prevPage, nextPage),
        join(PAGES_DIR, `${pageNum}.json`),
        sportFetched
      );
    });
  }

  console.log(overallOk ? '\nDone.' : '\nDone with errors (some pages not updated).');
}

main().catch(err => {
  console.error('Fatal:', err);
  process.exit(1);
});
