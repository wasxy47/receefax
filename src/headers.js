/**
 * headers.js — mosaic art header rows for generated section pages.
 *
 * The ingest scripts rebuild pages 200, 300 and 302 from scratch on
 * every run, so the art lives here rather than in the page JSON.
 * Each function returns the rows that sit between row 1 (spacer)
 * and the first section divider, including their own spacing.
 *
 * Every row is 40 chars: 1 border space, 38 content, 1 border space.
 * Colours are mosaic palette names only.
 *
 * Used by: src/ingest-news.js (P200, P300), src/ingest-weather.js (P302)
 */

/** Build one 40-char row from up to 38 chars of content. */
function artRow(content, fg) {
  if (content.length > 38) {
    throw new Error(`header art line over 38 chars (${content.length}): "${content}"`);
  }
  return { text: ' ' + content.padEnd(38) + ' ', fg, bg: 'black' };
}

function blank() {
  return { text: ' '.repeat(40), fg: 'black', bg: 'black' };
}

/** P200 news index: globe and "NEWS", cyan. 7 rows (rows 2-8). */
export function newsIndexHeader() {
  return [
    '    ░██░░',
    '  ░████░░██     █  █ ███ █   █ ███',
    ' ░░░███░████    ██ █ █   █   █ █',
    ' ░░░░██░░██░    █ ██ ██  █ █ █ ███',
    ' ░░░░░█░░█░░    █  █ █   ██ ██   █',
    '  ░░░░█░░░░     █  █ ███ █   █ ███',
    '    ░░░░░',
  ].map(line => artRow(line, 'cyan'));
}

/** P300 sport index: ball and "SPORT", green. 8 rows (rows 2-9). */
export function sportIndexHeader() {
  return [
    blank(),
    ...[
      '   ▓███▓     ███ ███ ███ ██  ███',
      '  ██ █ ██    █   █ █ █ █ █ █  █',
      '  █ ███ █    ███ ███ █ █ ██   █',
      '  ██ █ ██      █ █   █ █ █ █  █',
      '   ▓███▓     ███ █   ███ █ █  █',
    ].map(line => artRow(line, 'green')),
    blank(),
    blank(),
  ];
}

/** P302 weather today: yellow sun over a white cloud. 6 rows (rows 2-7). */
export function weatherHeader() {
  return [
    artRow(' ▒    ▓█████▓    ▒       TODAY', 'yellow'),
    artRow('    ███████████', 'yellow'),
    artRow(' ▒▒ ███████████ ▒▒', 'yellow'),
    artRow('          ██████     █████', 'white'),
    artRow('     ████████████████████████', 'white'),
    artRow('      ██████████████████████', 'white'),
  ];
}
