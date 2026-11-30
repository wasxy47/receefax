/**
 * search.test.js — search matching, carousel stepping and the A-Z index.
 *
 * All pure parts: search.js and carousel.js import nothing, and
 * gen-index.js only runs its main() when executed directly.
 */

import { describe, it, expect } from 'vitest';
import { readdirSync, readFileSync } from 'fs';
import { join, dirname } from 'path';
import { fileURLToPath } from 'url';
import {
  MIN_QUERY, normalizeText, buildSearchIndex, searchPages, formatResult, searchStatus,
} from '../../site/js/search.js';
import { PLAYLIST, CAROUSEL_INTERVAL_MS, nextInPlaylist } from '../../site/js/carousel.js';
import { buildIndexPage, readPageSummaries, pageList } from '../../src/gen-index.js';
import { normalizeForSpeech } from '../../site/js/speech.js';
import { speakableRows } from '../../site/js/renderer.js';

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT = join(__dirname, '..', '..');
const PAGES_DIR = join(ROOT, 'site', 'data', 'pages');

const row = t => ({ text: ' ' + t.padEnd(38) + ' ', fg: 'white', bg: 'black' });
const page = (n, title, body, extra = []) => ({
  page: n, title,
  rows: [row(`P${n} ${title} 00:00:00`), row('─── SECTION ───'), ...body.map(row), ...extra, row(`◄ P100   P100   P${n + 1} ►`)],
});
const SAMPLE = [
  page(302, 'WEATHER', ['KARACHI SAT 28 NOV', 'Clear sky. Feels 28C.']),
  page(100, 'RECEEFAX INDEX', ['P302 Weather today', 'Teletext reborn for everyone']),
  page(600, 'TELETEXT QUIZ', ['1. Which planet is closest to the Sun?'],
    [{ ...row('   ANSWER: B, Mercury'), conceal: true }]),
  page(501, 'TV TONIGHT', ['20:00 Coast']),
];
const index = buildSearchIndex(SAMPLE);
const pagesOf = q => searchPages(index, q).map(r => r.page);

describe('search index', () => {
  it('skips the header and footer rows and strips decorative glyphs', () => {
    const w = index.find(e => e.page === 302);
    expect(w.lines).toEqual(['─── SECTION ───'.replace(/─/g, '').trim() || 'SECTION', 'KARACHI SAT 28 NOV', 'Clear sky. Feels 28C.']
      .map(s => s.replace(/\s+/g, ' ').trim()).filter(Boolean));
    expect(w.lines.some(l => l.includes('00:00:00'))).toBe(false);
    expect(w.lines.some(l => l.includes('◄'))).toBe(false);
  });

  it('never indexes concealed rows, so answers stay hidden', () => {
    expect(index.find(e => e.page === 600).lines.join(' ')).not.toMatch(/Mercury/);
    expect(pagesOf('mercury')).toEqual([]);
  });
});

describe('search matching', () => {
  it('matches row text, ignoring case and extra spaces', () => {
    expect(pagesOf('karachi')).toEqual([302]);
    expect(pagesOf('  CLEAR   SKY ')).toEqual([302]);
  });

  it('matches titles, with an empty line when only the title matches', () => {
    expect(searchPages(index, 'tv tonight')).toEqual([{ page: 501, title: 'TV TONIGHT', line: '' }]);
  });

  it('gives one result per page, with the first matching line, sorted by page number', () => {
    const r = searchPages(index, 'weather');
    expect(r.map(x => x.page)).toEqual([100, 302]);
    expect(r[0].line).toBe('P302 Weather today');
  });

  it('needs at least 2 characters', () => {
    expect(MIN_QUERY).toBe(2);
    expect(searchPages(index, 'k')).toEqual([]);
    expect(searchPages(index, '   ')).toEqual([]);
  });

  it('normalizes text for matching', () => {
    expect(normalizeText('  ░░ KARACHI  ▲ ')).toBe('karachi');
  });

  it('drops A-Z dot leaders from result lines', () => {
    const idx = buildSearchIndex([page(102, 'A-Z INDEX', ['WEATHER ........................ P302'])]);
    expect(searchPages(idx, 'weather')[0].line).toBe('WEATHER P302');
  });
});

describe('search display', () => {
  it('formats "PNNN TITLE: line" and cuts long lines with "..."', () => {
    expect(formatResult({ page: 302, title: 'Weather', line: 'Clear sky.' }, 48)).toBe('P302 WEATHER: Clear sky.');
    expect(formatResult({ page: 501, title: 'TV TONIGHT', line: '' }, 48)).toBe('P501 TV TONIGHT');
    const cut = formatResult({ page: 200, title: 'NATIONAL NEWS', line: 'x'.repeat(80) }, 48);
    expect(cut).toHaveLength(48);
    expect(cut.endsWith('...')).toBe(true);
  });

  it('says how many matched and how many are shown', () => {
    expect(searchStatus('k', 0, 0)).toBe('Type 2 or more letters.');
    expect(searchStatus('zzz', 0, 0)).toBe('No pages match.');
    expect(searchStatus('karachi', 1, 1)).toBe('1 page found.');
    expect(searchStatus('weather', 3, 3)).toBe('3 pages found.');
    expect(searchStatus('the', 12, 4)).toBe('Showing 4 of 12. Type more to narrow.');
  });

  it('finds real committed pages offline-style, from their JSON', () => {
    const real = buildSearchIndex(readdirSync(PAGES_DIR).filter(f => /^\d{3}\.json$/.test(f))
      .map(f => JSON.parse(readFileSync(join(PAGES_DIR, f), 'utf8'))));
    expect(searchPages(real, 'exam timetable').map(r => r.page)).toContain(402);
    // Quiz answer rows ("ANSWER: B, Mercury") are concealed, so never found
    expect(searchPages(real, 'answer:').map(r => r.page)).not.toContain(600);
    expect(searchPages(real, 'the pacific').map(r => r.page)).not.toContain(600);
    const pages = searchPages(real, 'weather').map(r => r.page);
    expect(pages).toEqual([...pages].sort((a, b) => a - b));
  });
});

describe('carousel playlist', () => {
  it('is the main pages in order, every 8 seconds', () => {
    expect(PLAYLIST).toEqual([100, 200, 302, 310, 300, 401, 501, 600]);
    expect(CAROUSEL_INTERVAL_MS).toBe(8000);
  });

  it('steps to the next page and wraps from the last to the first', () => {
    expect(nextInPlaylist(PLAYLIST, 100)).toBe(200);
    expect(nextInPlaylist(PLAYLIST, 310)).toBe(300);
    expect(nextInPlaylist(PLAYLIST, 600)).toBe(100);
  });

  it('starts at the first page from a page that is not in the playlist', () => {
    expect(nextInPlaylist(PLAYLIST, 404)).toBe(100);
    expect(nextInPlaylist(PLAYLIST, 311)).toBe(100);
  });

  it('visits every page once per round', () => {
    const seen = [];
    let p = PLAYLIST[0];
    for (let i = 0; i < PLAYLIST.length; i++) { seen.push(p); p = nextInPlaylist(PLAYLIST, p); }
    expect(seen).toEqual(PLAYLIST);
    expect(p).toBe(PLAYLIST[0]);
  });

  it('rejects an empty playlist', () => {
    expect(() => nextInPlaylist([], 100)).toThrow();
  });

  it('only lists pages that exist', () => {
    for (const n of PLAYLIST) {
      expect(() => readFileSync(join(PAGES_DIR, `${n}.json`))).not.toThrow();
    }
  });
});

describe('A-Z index page 102', () => {
  it('writes page-number runs as ranges', () => {
    expect(pageList([201, 202, 203, 204, 205, 206])).toBe('P201-P206');
    expect(pageList([300, 301, 304, 305, 306, 307, 308])).toBe('P300 P301 P304-P308');
    expect(pageList([302])).toBe('P302');
  });

  it('the committed 102.json matches what gen-index.js builds now', () => {
    const committed = JSON.parse(readFileSync(join(PAGES_DIR, '102.json'), 'utf8'));
    expect(committed.rows).toEqual(buildIndexPage(readPageSummaries()).rows);
  });

  it('lists titles alphabetically, leaves out 404, and includes P311', () => {
    const rows = buildIndexPage(readPageSummaries()).rows.slice(4, 22).map(r => r.text.trim()).filter(Boolean);
    const titles = rows.map(t => t.replace(/ \.{4,} .*$/, ''));
    expect(titles).toEqual([...titles].sort((a, b) => a.localeCompare(b, 'en')));
    expect(rows.join('\n')).not.toMatch(/NOT FOUND|P404/);
    expect(rows.some(t => t.startsWith('YOUR WEATHER') && t.endsWith('P311'))).toBe(true);
  });

  it('reads aloud without the dot leaders', () => {
    const p = buildIndexPage(readPageSummaries());
    const spoken = normalizeForSpeech(speakableRows(p.rows.map(r => ({ text: r.text })), false));
    expect(spoken).toContain('3-day forecast, page 303');
    expect(spoken).toContain('A to Z index, page 102');
    expect(spoken).not.toMatch(/\.{2,}/);
  });
});
