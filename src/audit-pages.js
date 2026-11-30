/**
 * audit-pages.js — read-only page auditor for ReCeefax.
 *
 * Checks every page JSON in site/data/pages/ for:
 *   1. Content lines over 38 chars
 *   2. Page numbers referenced in footers that have no matching file
 *   3. Pages over the 10 KB size budget
 *   4. Cut-off lines (a word fragment where the sentence continues on the next row)
 *   5. Invalid mosaic-palette colour values
 *
 * Never writes or modifies any file.
 * Exit code 0 = clean, 1 = findings reported.
 *
 * Usage: node src/audit-pages.js
 */

import { readdirSync, readFileSync } from 'fs';
import { join, dirname } from 'path';
import { fileURLToPath } from 'url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const PAGES_DIR = join(__dirname, '..', 'site', 'data', 'pages');
const SIZE_BUDGET = 10240; // 10 KB

const VALID_COLOURS = new Set([
  'black', 'white', 'red', 'green', 'yellow', 'blue', 'magenta', 'cyan',
]);

/**
 * Pages built in the browser with no JSON file (router.js DYNAMIC_PAGES).
 * Links to them are valid even though no file exists.
 */
function dynamicPages() {
  try {
    const src = readFileSync(join(__dirname, '..', 'site', 'js', 'router.js'), 'utf8');
    const m = src.match(/const\s+DYNAMIC_PAGES\s*=\s*\[([\s\S]*?)\];/);
    return new Set(m ? [...m[1].matchAll(/\b(\d{3})\b/g)].map(x => Number(x[1])) : []);
  } catch {
    return new Set();
  }
}

// ── helpers ───────────────────────────────────────────────────

/** Extract the printable content from a 40-char row string (strip 1-char borders). */
function contentOf(text) {
  if (typeof text !== 'string') return '';
  if (text.length < 2) return text;
  return text.slice(1, text.length - 1);
}

/**
 * Detect a cut-off line.
 * A line is cut-off when:
 *   - Its content fills to exactly 38 printable chars (no trailing space), AND
 *   - The last token is not a complete English word (ends in a letter, not punctuation), AND
 *   - The next non-blank row's content starts with a lowercase letter
 *     (meaning the sentence continues).
 */
function isCutOff(rowText, nextRowText) {
  const content = contentOf(rowText);
  const trimmed = content.trimEnd();
  if (trimmed.length < 38) return false; // line has trailing space → word ended cleanly

  const lastWord = trimmed.split(/\s+/).pop() ?? '';
  // A word ending in punctuation is complete
  if (/[.!?,;:'")\]]$/.test(lastWord)) return false;
  // Must end in a letter (incomplete word)
  if (!/[a-zA-Z]$/.test(lastWord)) return false;

  // Next row must continue the sentence (starts lowercase after indent)
  const nextContent = contentOf(nextRowText ?? '').trimStart();
  return nextContent.length > 0 && /^[a-z]/.test(nextContent);
}

// ── main audit ────────────────────────────────────────────────

function audit() {
  let files;
  try {
    files = readdirSync(PAGES_DIR).filter(f => f.endsWith('.json')).sort();
  } catch (err) {
    console.error(`Cannot read pages dir: ${err.message}`);
    process.exit(1);
  }

  const existingNums = new Set(files.map(f => parseInt(f, 10)));
  for (const n of dynamicPages()) existingNums.add(n);
  const allFindings = [];

  for (const filename of files) {
    const filepath = join(PAGES_DIR, filename);
    const findings = [];

    let raw, page;
    try {
      raw  = readFileSync(filepath, 'utf8');
      page = JSON.parse(raw);
    } catch (err) {
      allFindings.push({ file: filename, findings: [`PARSE ERROR: ${err.message}`] });
      continue;
    }

    const size = Buffer.byteLength(raw, 'utf8');
    if (size > SIZE_BUDGET) {
      findings.push(`SIZE: ${size} bytes exceeds 10 KB budget (${size - SIZE_BUDGET} bytes over)`);
    }

    if (!Array.isArray(page.rows)) {
      findings.push('SCHEMA: missing rows array');
      allFindings.push({ file: filename, page: page.page, findings });
      continue;
    }

    if (page.rows.length !== 25) {
      findings.push(`SCHEMA: rows.length = ${page.rows.length}, expected 25`);
    }

    for (let i = 0; i < page.rows.length; i++) {
      const row     = page.rows[i];
      const text    = row.text ?? '';
      const content = contentOf(text);
      const printableLen = content.trimEnd().length;

      // 1. Line length
      if (printableLen > 38) {
        findings.push(
          `ROW ${String(i).padStart(2)}: content ${printableLen} chars (over by ${printableLen - 38}) — "${content.trimEnd().slice(0, 42)}"`
        );
      }

      // 2. Cut-off word
      const nextText = i + 1 < page.rows.length ? (page.rows[i + 1].text ?? '') : '';
      if (isCutOff(text, nextText)) {
        const content38 = contentOf(text).trimEnd();
        const lastWord  = content38.split(/\s+/).pop() ?? '';
        findings.push(
          `ROW ${String(i).padStart(2)}: CUT-OFF word fragment "${lastWord}" — line fills 38 chars, sentence continues on row ${i + 1}`
        );
      }

      // 3. Invalid colours
      if (!VALID_COLOURS.has(row.fg)) {
        findings.push(`ROW ${String(i).padStart(2)}: invalid fg colour "${row.fg}"`);
      }
      if (!VALID_COLOURS.has(row.bg)) {
        findings.push(`ROW ${String(i).padStart(2)}: invalid bg colour "${row.bg}"`);
      }
    }

    // 4. Missing page references
    const refsSeen = new Set();
    for (const row of page.rows) {
      for (const m of (row.text ?? '').matchAll(/\bP(\d{3})\b/g)) {
        const ref = parseInt(m[1], 10);
        if (ref >= 100 && ref <= 799 && ref !== page.page && !existingNums.has(ref) && !refsSeen.has(ref)) {
          findings.push(`REF: footer references P${ref} but ${ref}.json does not exist`);
          refsSeen.add(ref);
        }
      }
    }

    if (findings.length) {
      allFindings.push({ file: filename, page: page.page, findings });
    }
  }

  // ── Report ────────────────────────────────────────────────

  console.log('ReCeefax Page Auditor');
  console.log(`Scanned ${files.length} page(s) in ${PAGES_DIR}`);
  console.log('');

  if (allFindings.length === 0) {
    console.log('CLEAN — no findings.');
    process.exit(0);
  }

  let totalFindings = 0;
  for (const { file, page, findings } of allFindings) {
    console.log(`┌─ ${file}${page !== undefined ? ` (page ${page})` : ''}`);
    for (const f of findings) {
      console.log(`│  ${f}`);
      totalFindings++;
    }
    console.log('│');
  }

  console.log(`└─ ${totalFindings} finding(s) across ${allFindings.length} file(s).`);
  process.exit(1);
}

audit();
