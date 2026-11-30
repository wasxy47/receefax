/**
 * provenance.js — source and update-time line for generated data pages.
 *
 * The ingest scripts stamp each page with where its data came from and
 * when it was fetched:
 *
 *   page.source = { name: "BBC", fetched: "2026-11-30T09:19:42.123Z" }
 *
 * and put one quiet magenta line, built from that stamp, on row 22:
 *
 *   Source: BBC, updated 09:19 UTC
 *
 * The editor keeps the stamp and rebuilds the line from it, so the line
 * is never typed by hand and stays correct after every regeneration.
 * Times are 24-hour UTC, as on the rest of the service.
 *
 * Used by: src/ingest-news.js, src/ingest-weather.js, src/editor.js
 */

export const PROVENANCE_ROW = 22;   // row 23 stays blank, row 24 is the footer

/**
 * Record the data source and fetch time on a page.
 *
 * @param {object} page
 * @param {string} name     — e.g. "BBC", "Open-Meteo"
 * @param {Date}   fetched  — when the data was fetched
 * @returns {object} the same page
 */
export function stampSource(page, name, fetched) {
  page.source = { name, fetched: fetched.toISOString() };
  return page;
}

/**
 * "Source: BBC, updated 09:19 UTC" from a page.source stamp.
 *
 * @param {{ name: string, fetched: string }} source
 * @returns {string} at most 38 characters
 */
export function provenanceText(source) {
  const hhmm = String(source.fetched).slice(11, 16);
  if (!/^\d{2}:\d{2}$/.test(hhmm)) throw new Error(`bad fetch time: ${source.fetched}`);
  const text = `Source: ${source.name}, updated ${hhmm} UTC`;
  if (text.length > 38) throw new Error(`provenance line over 38 chars: "${text}"`);
  return text;
}

/** The 40-char row for a stamp, flagged so tools can find it. */
export function provenanceRow(source) {
  return {
    text: ' ' + provenanceText(source).padEnd(38) + ' ',
    fg: 'magenta',
    bg: 'black',
    provenance: true,
  };
}

/**
 * Put the provenance row on row 22 of a 25-row page and make row 23
 * blank. Throws if rows 22 or 23 already hold other content, so a
 * layout change can never silently overwrite text.
 *
 * @param {object} page — must have page.source and 25 rows
 * @returns {object} the same page
 */
export function placeProvenance(page) {
  if (!page.source) throw new Error(`P${page.page}: no source stamp`);
  if (page.rows.length !== 25) throw new Error(`P${page.page}: ${page.rows.length} rows, expected 25`);
  for (const i of [PROVENANCE_ROW, PROVENANCE_ROW + 1]) {
    const r = page.rows[i];
    if (!r.provenance && r.text.trim() !== '') {
      throw new Error(`P${page.page}: row ${i} is not free: "${r.text.trim()}"`);
    }
  }
  page.rows[PROVENANCE_ROW] = provenanceRow(page.source);
  page.rows[PROVENANCE_ROW + 1] = { text: ' '.repeat(40), fg: 'black', bg: 'black' };
  return page;
}
