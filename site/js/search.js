/**
 * search.js — pure page search for the SEARCH panel.
 *
 * The router loads page JSON from the cache and passes it in; this
 * module only builds a text index, matches a query and formats result
 * lines. No DOM, no fetch.
 *
 * What is searched: each page's title and its body rows. Row 0 (the
 * header) and the last row (the footer) are skipped, since every page
 * has them. Concealed rows (quiz answers) are skipped, so searching
 * never gives away an answer. Decorative block and box-drawing glyphs
 * are removed before matching.
 *
 * Module boundary: imports nothing.
 */

export const MIN_QUERY = 2;

const DECORATIVE = /[\u2500-\u259F\u25B2\u25BA\u25BC\u25C4]/g;   // box, block, ▲ ► ▼ ◄

/** Lower case, decorative glyphs removed, spaces collapsed. */
export function normalizeText(s) {
  return String(s ?? '').replace(DECORATIVE, ' ').replace(/\s+/g, ' ').trim().toLowerCase();
}

/** Display form of a row: glyphs and A-Z dot leaders removed, spaces collapsed, case kept. */
function cleanLine(s) {
  return String(s ?? '').replace(DECORATIVE, ' ').replace(/\.{4,}/g, ' ').replace(/\s+/g, ' ').trim();
}

/**
 * Build the search index from page JSON objects.
 *
 * @param {Array<{ page: number, title: string, rows: object[] }>} pages
 * @returns {Array<{ page: number, title: string, lines: string[] }>}
 */
export function buildSearchIndex(pages) {
  return pages
    .filter(p => p && Number.isInteger(p.page) && Array.isArray(p.rows))
    .map(p => ({
      page: p.page,
      title: String(p.title ?? ''),
      lines: p.rows
        .slice(1, p.rows.length - 1)          // skip header and footer
        .filter(r => r && !r.conceal)
        .map(r => cleanLine(r.text))
        .filter(Boolean),
    }));
}

/**
 * Pages matching a query: the query, as typed (case and extra spaces
 * ignored), must appear in the title or in a body line. One result per
 * page, sorted by page number. The line is the first matching body
 * line, or '' when only the title matches.
 *
 * @param {ReturnType<typeof buildSearchIndex>} index
 * @param {string} query
 * @returns {Array<{ page: number, title: string, line: string }>}
 */
export function searchPages(index, query) {
  const q = normalizeText(query);
  if (q.length < MIN_QUERY) return [];
  const results = [];
  for (const entry of index) {
    const line = entry.lines.find(l => normalizeText(l).includes(q));
    if (line !== undefined || normalizeText(entry.title).includes(q)) {
      results.push({ page: entry.page, title: entry.title, line: line ?? '' });
    }
  }
  return results.sort((a, b) => a.page - b.page);
}

/**
 * One result as a single line of at most `width` characters:
 * "P302 WEATHER: Karachi Monday 30 November". Cut lines end in "...".
 *
 * @param {{ page: number, title: string, line: string }} r
 * @param {number} width
 * @returns {string}
 */
export function formatResult(r, width) {
  const head = `P${String(r.page).padStart(3, '0')} ${r.title.toUpperCase()}`;
  const full = r.line ? `${head}: ${r.line}` : head;
  if (full.length <= width) return full;
  return full.slice(0, Math.max(0, width - 3)).trimEnd() + '...';
}

/**
 * The status line above the results.
 *
 * @param {string} query
 * @param {number} total — all matches
 * @param {number} shown — matches on screen
 * @returns {string}
 */
export function searchStatus(query, total, shown) {
  if (normalizeText(query).length < MIN_QUERY) return `Type ${MIN_QUERY} or more letters.`;
  if (total === 0) return 'No pages match.';
  if (total === shown) return total === 1 ? '1 page found.' : `${total} pages found.`;
  return `Showing ${shown} of ${total}. Type more to narrow.`;
}
