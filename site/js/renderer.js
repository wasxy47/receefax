/**
 * renderer.js — ReCeefax page renderer
 *
 * Pure module: given a page JSON object it builds DOM rows
 * inside #frame. No fetch, no side-effects beyond DOM writes.
 *
 * Module boundary: imports nothing.
 */

// ── Constants ────────────────────────────────────────────────

const FRAME_COLS = 40;
const FRAME_ROWS = 25;

const MOSAIC_PALETTE = new Set([
  'black', 'white', 'red', 'green',
  'yellow', 'blue', 'magenta', 'cyan',
]);

// ── Helpers ──────────────────────────────────────────────────

/**
 * Pad or truncate `text` to exactly `width` characters.
 * Uses space padding; never truncates silently in production
 * (the build pipeline must enforce ≤38 printable chars, but
 * the renderer still caps at FRAME_COLS for safety).
 *
 * @param {string} text
 * @param {number} width
 * @returns {string}
 */
function padRow(text, width) {
  if (text.length >= width) return text.slice(0, width);
  return text + ' '.repeat(width - text.length);
}

/**
 * Validate a colour name against the mosaic palette.
 * Falls back to 'white' (fg) or 'black' (bg) rather than
 * throwing, so a malformed JSON doesn't blank the screen.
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
 * Build a single <div class="cf-row"> element from a row
 * descriptor object.
 *
 * @param {{ text: string, fg: string, bg: string, bold?: boolean }} rowData
 * @param {number} rowIndex  0 = header, 24 = footer
 * @returns {HTMLDivElement}
 */
function buildRowElement(rowData, rowIndex) {
  const el = document.createElement('div');
  el.className = 'cf-row';

  if (rowIndex === 0) el.classList.add('cf-row--header');
  if (rowIndex === FRAME_ROWS - 1) el.classList.add('cf-row--footer');

  el.dataset.fg = safeColour(rowData.fg ?? 'white', 'fg');
  el.dataset.bg = safeColour(rowData.bg ?? 'black', 'bg');
  if (rowData.bold) el.dataset.bold = 'true';

  // Text content — padded to exactly FRAME_COLS characters.
  el.textContent = padRow(rowData.text ?? '', FRAME_COLS);

  return el;
}

/**
 * Generate a placeholder row array for a loading or error
 * state so the frame always contains exactly 25 rows.
 *
 * @param {'loading'|'error'|'notfound'} state
 * @param {number|string} pageNumber
 * @returns {Array}
 */
function placeholderRows(state, pageNumber) {
  const rows = [];
  const num = String(pageNumber).padStart(3, '0');

  // Row 0 — header
  rows.push({
    text: ` P${num}       RECEEFAX                `,
    fg: 'white', bg: 'blue',
  });

  // Row 1 — spacer
  rows.push({ text: '', fg: 'black', bg: 'black' });

  // Status message rows
  const messages = {
    loading:  ['cyan',  ' Loading page ' + num + '...'],
    error:    ['red',   ' Could not load page ' + num + '.'],
    notfound: ['yellow',' Page ' + num + ' does not exist.'],
  };
  const [colour, msg] = messages[state] ?? messages.notfound;

  for (let i = 2; i < FRAME_ROWS - 1; i++) {
    rows.push({
      text: i === 4 ? msg : '',
      fg: i === 4 ? colour : 'white',
      bg: 'black',
    });
  }

  // Row 24 — footer
  rows.push({ text: ' P100 INDEX', fg: 'cyan', bg: 'black' });

  return rows;
}

// ── Public API ───────────────────────────────────────────────

/**
 * Render a page JSON object into the #frame element.
 * Clears any previous content. Updates the ARIA live region.
 *
 * @param {object} pageData  — validated page JSON
 * @param {HTMLElement} frameEl — the #frame container
 * @param {HTMLElement} announceEl — the #page-announce live region
 */
export function render(pageData, frameEl, announceEl) {
  if (!frameEl) return;

  frameEl.classList.remove('cf-frame--loading', 'cf-frame--error');

  // Normalise rows — always produce exactly FRAME_ROWS rows.
  const rawRows = Array.isArray(pageData.rows) ? pageData.rows : [];
  const rows = rawRows.slice(0, FRAME_ROWS);

  // Pad to 25 rows with blank rows if the JSON is short.
  while (rows.length < FRAME_ROWS) {
    rows.push({ text: '', fg: 'white', bg: 'black' });
  }

  // Build a document fragment to minimise reflows.
  const fragment = document.createDocumentFragment();
  rows.forEach((rowData, i) => {
    fragment.appendChild(buildRowElement(rowData, i));
  });

  frameEl.textContent = '';
  frameEl.appendChild(fragment);

  // Announce page change to screen readers.
  if (announceEl) {
    const title = (pageData.title ?? '').trim();
    announceEl.textContent = `Page ${pageData.page}: ${title}`;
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

  const fakeData = {
    page: pageNumber,
    title: state.toUpperCase(),
    rows: placeholderRows(state, pageNumber),
  };

  render(fakeData, frameEl, announceEl);
}

/**
 * Extract the plain text of all 25 rows as a single string,
 * suitable for passing to SpeechSynthesis. Strips leading/
 * trailing spaces from each row and joins with newlines.
 *
 * @param {HTMLElement} frameEl
 * @returns {string}
 */
export function extractPlainText(frameEl) {
  if (!frameEl) return '';
  const rowEls = frameEl.querySelectorAll('.cf-row');
  return Array.from(rowEls)
    .map(el => el.textContent.trim())
    .filter(Boolean)
    .join('\n');
}
