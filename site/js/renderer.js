/**
 * renderer.js — ReCeefax page renderer
 *
 * Pure module: given a page JSON object it builds DOM rows
 * inside #cf-frame. No fetch, no side-effects beyond DOM writes.
 *
 * Clock integration:
 *   Row 0 (header) is split into three named spans so the
 *   router can update only the clock portion each second
 *   without re-rendering the whole frame:
 *     #cf-header-page   — left   e.g. " P302"
 *     #cf-header-title  — centre e.g. "   WEATHER        "
 *     #cf-header-clock  — right  e.g. "14:03:21"
 *
 * Module boundary: imports nothing.
 */

// ── Constants ────────────────────────────────────────────────

const FRAME_COLS = 40;
const FRAME_ROWS = 25;

// Header column widths — must sum to FRAME_COLS (40)
// " P302" = 5 chars, then spaces, title, spaces, clock "HH:MM:SS" = 8 chars
const HDR_LEFT_W   = 5;   // " PNNN"
const HDR_CLOCK_W  = 8;   // "HH:MM:SS"
const HDR_TITLE_W  = FRAME_COLS - HDR_LEFT_W - HDR_CLOCK_W; // 27

const MOSAIC_PALETTE = new Set([
  'black', 'white', 'red', 'green',
  'yellow', 'blue', 'magenta', 'cyan',
]);

// ── Helpers ──────────────────────────────────────────────────

/**
 * Pad or truncate `text` to exactly `width` characters.
 *
 * @param {string} text
 * @param {number} width
 * @returns {string}
 */
function padTo(text, width) {
  if (text.length >= width) return text.slice(0, width);
  return text + ' '.repeat(width - text.length);
}

/**
 * Validate a colour name against the mosaic palette.
 * Falls back gracefully so a bad JSON doesn't blank the screen.
 *
 * @param {string} colour
 * @param {'fg'|'bg'} role
 * @returns {string}
 */
function safeColour(colour, role) {
  if (MOSAIC_PALETTE.has(colour)) return colour;
  return role === 'bg' ? 'black' : 'white';
}

/**
 * Build a plain <div class="cf-row"> for rows 1–24.
 *
 * @param {{ text: string, fg: string, bg: string, bold?: boolean }} rowData
 * @param {number} rowIndex
 * @returns {HTMLDivElement}
 */
function buildBodyRow(rowData, rowIndex) {
  const el = document.createElement('div');
  el.className = 'cf-row';
  if (rowIndex === FRAME_ROWS - 1) el.classList.add('cf-row--footer');

  el.dataset.fg = safeColour(rowData.fg ?? 'white', 'fg');
  el.dataset.bg = safeColour(rowData.bg ?? 'black', 'bg');
  if (rowData.bold) el.dataset.bold = 'true';
  // Concealed rows (quiz answers) are drawn black on black by CSS until
  // the frame is revealed; hidden from screen readers until then too.
  if (rowData.conceal) {
    el.dataset.conceal = 'true';
    el.setAttribute('aria-hidden', 'true');
  }

  fillRowText(el, padTo(rowData.text ?? '', FRAME_COLS));
  return el;
}

// Mosaic graphics. Full blocks are drawn by a background fill (exact,
// no seams); other block, shade and box-drawing runs are stretched.
const GRAPHIC_RUN = /\u2588+|[\u2500-\u2587\u2589-\u259F]+/g;

/**
 * Put a row's text into its element. Text characters get the row's
 * letter-spacing. Mosaic graphics must stay solid across that spacing:
 *  - runs of full blocks (█) get a background in the text colour, which
 *    fills each cell including its spacing, with nothing stretched;
 *  - other graphic runs (shades, rules) are laid out with no spacing
 *    and stretched sideways to fill exactly the same cells (.cf-gfx).
 * Text is never stretched, every character keeps its grid column, and
 * textContent is unchanged.
 *
 * @param {HTMLElement} el
 * @param {string} text — already padded to FRAME_COLS
 */
function fillRowText(el, text) {
  let last = 0;
  for (const m of text.matchAll(GRAPHIC_RUN)) {
    if (m.index > last) el.appendChild(document.createTextNode(text.slice(last, m.index)));
    const span = document.createElement('span');
    if (m[0][0] === '\u2588') {
      span.className = 'cf-block';
    } else {
      span.className = 'cf-gfx';
      span.style.setProperty('--cf-gfx-n', String(m[0].length));
    }
    span.textContent = m[0];
    el.appendChild(span);
    last = m.index + m[0].length;
  }
  if (last < text.length) el.appendChild(document.createTextNode(text.slice(last)));
}

/**
 * Build row 0 as three named <span> elements so the clock
 * can be updated each second without touching the other text.
 *
 * Layout (40 chars total):
 *   " PNNN"  (5)  +  " title + spaces " (27)  +  "HH:MM:SS" (8)
 *
 * The page JSON row 0 text is intentionally ignored here —
 * we extract page/title from the page data object itself,
 * which is cleaner than parsing the pre-formatted string.
 *
 * @param {number} pageNum
 * @param {string} title
 * @returns {HTMLDivElement}
 */
function buildHeaderRow(pageNum, title) {
  const el = document.createElement('div');
  el.className = 'cf-row cf-row--header';
  el.dataset.fg = 'white';
  el.dataset.bg = 'blue';

  // Left: " PNNN" — leading space is the border column
  const leftSpan = document.createElement('span');
  leftSpan.id = 'cf-header-page';
  leftSpan.textContent = padTo(' P' + String(pageNum).padStart(3, '0'), HDR_LEFT_W);

  // Centre: title padded to HDR_TITLE_W with a leading space for breathing room
  const titleSpan = document.createElement('span');
  titleSpan.id = 'cf-header-title';
  // Centre the title text within the available space
  const titleText = ' ' + (title ?? '').toUpperCase().slice(0, HDR_TITLE_W - 2);
  titleSpan.textContent = padTo(titleText, HDR_TITLE_W);

  // Right: live clock — initially blank, router fills it immediately
  const clockSpan = document.createElement('span');
  clockSpan.id = 'cf-header-clock';
  clockSpan.textContent = '        '; // 8 spaces until first tick

  el.appendChild(leftSpan);
  el.appendChild(titleSpan);
  el.appendChild(clockSpan);

  return el;
}

/**
 * Generate placeholder rows for loading/error states.
 * Always produces exactly FRAME_ROWS rows.
 *
 * @param {'loading'|'error'|'notfound'} state
 * @param {number|string} pageNumber
 * @returns {Array}
 */
function placeholderRows(state, pageNumber) {
  const rows = [];
  const num = String(pageNumber).padStart(3, '0');

  const messages = {
    loading:  ['cyan',   ' Loading page ' + num + '...'],
    error:    ['red',    ' Could not load page ' + num + '.'],
    notfound: ['yellow', ' Page ' + num + ' does not exist.'],
  };
  const [colour, msg] = messages[state] ?? messages.notfound;

  // Row 0 — built by buildHeaderRow, not here
  rows.push({ text: '', fg: 'black', bg: 'black' }); // placeholder, overridden
  // Row 1 — spacer
  rows.push({ text: '', fg: 'black', bg: 'black' });
  // Rows 2–23 — message on row 4
  for (let i = 2; i < FRAME_ROWS - 1; i++) {
    rows.push({
      text: i === 4 ? msg : '',
      fg:   i === 4 ? colour : 'white',
      bg:   'black',
    });
  }
  // Row 24 — footer
  rows.push({ text: ' P100 INDEX', fg: 'cyan', bg: 'black' });

  return rows;
}

// ── Public API ───────────────────────────────────────────────

/**
 * Render a page JSON object into the frame element.
 * Row 0 is always built as a live-clock header.
 * Updates the ARIA live region.
 *
 * @param {object}      pageData   — validated page JSON
 * @param {HTMLElement} frameEl    — the #cf-frame container
 * @param {HTMLElement} announceEl — the ARIA live region
 */
export function render(pageData, frameEl, announceEl) {
  if (!frameEl) return;

  frameEl.classList.remove('cf-frame--loading', 'cf-frame--error', 'cf-frame--revealed');

  const rawRows = Array.isArray(pageData.rows) ? pageData.rows : [];
  const rows    = rawRows.slice(0, FRAME_ROWS);
  while (rows.length < FRAME_ROWS) {
    rows.push({ text: '', fg: 'white', bg: 'black' });
  }
  // Pages with concealed rows can be revealed by tapping the frame
  frameEl.classList.toggle('cf-frame--has-conceal', rows.some(r => r && r.conceal));

  const fragment = document.createDocumentFragment();

  // Row 0 — live-clock header (ignores the JSON's row 0 text)
  fragment.appendChild(buildHeaderRow(pageData.page, pageData.title));

  // Rows 1–24 — plain body rows
  for (let i = 1; i < FRAME_ROWS; i++) {
    fragment.appendChild(buildBodyRow(rows[i], i));
  }

  frameEl.textContent = '';
  frameEl.appendChild(fragment);

  if (announceEl) {
    announceEl.textContent = `Page ${pageData.page}: ${(pageData.title ?? '').trim()}`;
  }
}

/**
 * Render a placeholder (loading / error / not-found) state.
 *
 * @param {'loading'|'error'|'notfound'} state
 * @param {number|string} pageNumber
 * @param {HTMLElement} frameEl
 * @param {HTMLElement} announceEl
 */
export function renderPlaceholder(state, pageNumber, frameEl, announceEl) {
  if (!frameEl) return;

  frameEl.classList.remove('cf-frame--loading', 'cf-frame--error');
  if (state === 'loading') frameEl.classList.add('cf-frame--loading');
  if (state === 'error')   frameEl.classList.add('cf-frame--error');

  render(
    { page: pageNumber, title: state.toUpperCase(), rows: placeholderRows(state, pageNumber) },
    frameEl,
    announceEl,
  );
}

/**
 * Decorative glyphs that must never be spoken:
 *   U+2500–U+257F  box drawing (divider rules such as ───)
 *   U+2580–U+259F  block elements (mosaic art: █ ▓ ▒ ░ and half blocks)
 * Arrows (◄ ►) are kept; they mark prev/next in footers.
 */
const DECORATIVE_GLYPHS = /[\u2500-\u259F]/g;

/**
 * Turn one displayed row into text for speech: drop decorative
 * glyphs, collapse the gaps they leave, trim. Returns '' for rows
 * that held only art.
 *
 * @param {string} text
 * @returns {string}
 */
export function speakableText(text) {
  return String(text ?? '')
    .replace(DECORATIVE_GLYPHS, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Mark the visitor's time-zone city on the world weather page.
 * Display only: changes the drawn rows, never the page data. The
 * city's row turns black on yellow, and the blank row under it says
 * "▲ YOUR TIME ZONE" so the mark does not rely on colour alone.
 * Returns true if a row was marked.
 *
 * @param {HTMLElement} frameEl
 * @param {string} city — exactly as written on the page, e.g. "New York"
 * @returns {boolean}
 */
export function markLocalCity(frameEl, city) {
  if (!frameEl || !city) return false;
  const rows = Array.from(frameEl.querySelectorAll('.cf-row'));
  // Row 0 is the header; content starts after the 1-char border
  const i = rows.findIndex((el, idx) => {
    if (idx === 0) return false;
    const content = el.textContent.slice(1);
    return content.startsWith(city + ' ') || content.trimEnd() === city;
  });
  if (i < 1) return false;
  rows[i].dataset.fg = 'black';
  rows[i].dataset.bg = 'yellow';
  rows[i].classList.add('cf-row--local');
  const below = rows[i + 1];
  if (below && below.textContent.trim() === '' && i + 1 < FRAME_ROWS - 1) {
    below.textContent = padTo(' ▲ YOUR TIME ZONE', FRAME_COLS);
    below.dataset.fg = 'yellow';
    below.dataset.bg = 'black';
  }
  return true;
}

/**
 * Pick the rows to read aloud. Concealed rows are skipped while the
 * page is hidden and included once it is revealed. Rows that speak as
 * nothing (blank rows, mosaic art) become one empty line, which marks
 * a block boundary for speech pauses; runs of them collapse to one,
 * and none are kept at the start or end. Pure: takes plain
 * { text, concealed } objects, so it can be tested without a DOM.
 *
 * @param {Array<{ text: string, concealed?: boolean }>} rows
 * @param {boolean} revealed
 * @returns {string} newline-separated speakable rows, '' between blocks
 */
export function speakableRows(rows, revealed) {
  const out = [];
  for (const r of rows) {
    if (r.concealed && !revealed) continue;
    const t = speakableText(r.text);
    if (t) out.push(t);
    else if (out.length && out[out.length - 1] !== '') out.push('');
  }
  while (out.length && out[out.length - 1] === '') out.pop();
  return out.join('\n');
}

/**
 * Extract the plain text of all 25 rows, suitable for
 * SpeechSynthesis. Decorative block and box-drawing glyphs are
 * removed (see speakableText); rows left empty are skipped, and
 * concealed rows are skipped until the page is revealed.
 * The displayed frame is not changed.
 *
 * @param {HTMLElement} frameEl
 * @returns {string}
 */
export function extractPlainText(frameEl) {
  if (!frameEl) return '';
  const rows = Array.from(frameEl.querySelectorAll('.cf-row')).map(el => ({
    text: el.textContent,
    concealed: el.dataset.conceal === 'true',
  }));
  return speakableRows(rows, isRevealed(frameEl));
}

/**
 * True when the concealed rows on the current page are shown.
 *
 * @param {HTMLElement} frameEl
 * @returns {boolean}
 */
export function isRevealed(frameEl) {
  return !!frameEl && frameEl.classList.contains('cf-frame--revealed');
}

/**
 * Show or hide every concealed row on the current page. Does nothing
 * on pages without concealed rows. Returns the new revealed state.
 *
 * @param {HTMLElement} frameEl
 * @returns {boolean}
 */
export function toggleReveal(frameEl) {
  if (!frameEl || !frameEl.classList.contains('cf-frame--has-conceal')) return false;
  const revealed = frameEl.classList.toggle('cf-frame--revealed');
  frameEl.querySelectorAll('.cf-row[data-conceal="true"]').forEach(el => {
    if (revealed) el.removeAttribute('aria-hidden');
    else el.setAttribute('aria-hidden', 'true');
  });
  return revealed;
}
