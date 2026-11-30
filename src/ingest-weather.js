/**
 * ingest-weather.js — fetch Karachi weather from Open-Meteo
 * and write site/data/pages/302.json (today) and 303.json (3-day).
 *
 * No API key required. No secrets. Node >= 20 (native fetch).
 *
 * Usage:
 *   node src/ingest-weather.js
 *
 * Open-Meteo docs: https://open-meteo.com/en/docs
 */

import { writeFileSync, mkdirSync } from 'fs';
import { join, dirname } from 'path';
import { fileURLToPath } from 'url';
import { weatherHeader } from './headers.js';

const __dirname = dirname(fileURLToPath(import.meta.url));
const PAGES_DIR = join(__dirname, '..', 'site', 'data', 'pages');

// ── Karachi coordinates ───────────────────────────────────────
const LAT = 24.8608;
const LON = 67.0011;

// ── Open-Meteo request ────────────────────────────────────────
// hourly: temperature, apparent temperature, precipitation probability,
//         wind speed, wind direction, weather code
// daily:  weather code, max/min temp, precip probability max, wind speed max
const API_URL =
  `https://api.open-meteo.com/v1/forecast` +
  `?latitude=${LAT}&longitude=${LON}` +
  `&hourly=temperature_2m,apparent_temperature,precipitation_probability,` +
  `windspeed_10m,winddirection_10m,weathercode` +
  `&daily=weathercode,temperature_2m_max,temperature_2m_min,` +
  `precipitation_probability_max,windspeed_10m_max` +
  `&timezone=Asia%2FKarachi` +
  `&forecast_days=4`;

// ── Weather code → plain description mapping ─────────────────
// WMO Weather interpretation codes (WW)
function weatherDesc(code) {
  const map = {
    0:  'Clear sky',
    1:  'Mainly clear',
    2:  'Partly cloudy',
    3:  'Overcast',
    45: 'Foggy',
    48: 'Icy fog',
    51: 'Light drizzle',
    53: 'Drizzle',
    55: 'Heavy drizzle',
    61: 'Light rain',
    63: 'Rain',
    65: 'Heavy rain',
    71: 'Light snow',
    73: 'Snow',
    75: 'Heavy snow',
    80: 'Rain showers',
    81: 'Rain showers',
    82: 'Heavy showers',
    95: 'Thunderstorm',
    96: 'Thunderstorm',
    99: 'Heavy thunderstorm',
  };
  return map[code] ?? 'Unknown';
}

// ── Mosaic weather icon rows ──────────────────────────────────
// Returns up to 2 text rows of block-art for a weather code.
// Each string is at most 20 chars (placed starting at col 2).
function weatherIcon(code) {
  if (code === 0 || code === 1) {
    return ['  \\  |  /  ', '   \\.|./   ', ' --( O )-- ', '   /|.\\   '];
  }
  if (code === 2) {
    return ['   _  .--. ', '  ( )(    )', '   --(  )--'];
  }
  if (code === 3) {
    return ['  .---.    ', ' (     )   ', '  -----    '];
  }
  if (code >= 51 && code <= 67) {
    return ['  .---.    ', ' (     )   ', '  . . . .  '];
  }
  if (code >= 71 && code <= 77) {
    return ['  .---.    ', ' (     )   ', '  * * * *  '];
  }
  if (code >= 80 && code <= 82) {
    return ['  .---.    ', ' (     )   ', '  ,`,`,`,  '];
  }
  if (code >= 95) {
    return ['  .---.    ', ' (     )   ', '  /\\ /\\    '];
  }
  return ['  ~~~      ', '  ~~~      '];
}

// ── Wind direction code → compass string ─────────────────────
function windCompass(degrees) {
  const dirs = ['N','NE','E','SE','S','SW','W','NW'];
  return dirs[Math.round(degrees / 45) % 8];
}

// ── Date formatting ───────────────────────────────────────────
const DAY_NAMES  = ['SUN','MON','TUE','WED','THU','FRI','SAT'];
const MON_NAMES  = ['JAN','FEB','MAR','APR','MAY','JUN',
                    'JUL','AUG','SEP','OCT','NOV','DEC'];

function fmtDate(isoDateStr) {
  // isoDateStr = "2025-07-23"
  const d = new Date(isoDateStr + 'T00:00:00');
  return `${DAY_NAMES[d.getDay()]} ${d.getDate()} ${MON_NAMES[d.getMonth()]}`;
}

// ── Pad / truncate to exactly N chars ────────────────────────
function col(text, width) {
  const s = String(text ?? '');
  if (s.length >= width) return s.slice(0, width);
  return s + ' '.repeat(width - s.length);
}

// ── Row builder: at most 38 printable chars ───────────────────
// col 0 = border space, cols 1-38 = content, col 39 = border space
function row(text, fg = 'white', bg = 'black', bold = false) {
  // Ensure the full padded row is exactly 40 chars
  const padded = ' ' + col(text, 38) + ' ';
  const r = { text: padded, fg, bg };
  if (bold) r.bold = true;
  return r;
}

function blankRow() {
  return { text: ' '.repeat(40), fg: 'black', bg: 'black' };
}

function divider(label, fg = 'cyan') {
  // e.g. " ─── TODAY ─────────────────────── "
  // total printable content = 38 chars (cols 1-38)
  const inner = `─── ${label} `;
  const remaining = 38 - inner.length;
  const line = inner + '─'.repeat(Math.max(0, remaining));
  return row(line, fg);
}

// ── Now stamp ────────────────────────────────────────────────
function nowStamp() {
  return new Date().toISOString();
}

// ── Build 302.json (today) ────────────────────────────────────
function build302(data) {
  const h = data.hourly;

  // Find the index for the current hour in Karachi time
  // The API returns times like "2025-07-23T14:00"
  const nowKarachi = new Date(
    new Date().toLocaleString('en-US', { timeZone: 'Asia/Karachi' })
  );
  const currentHour = nowKarachi.getHours();
  const todayStr = data.daily.time[0]; // "2025-07-23"

  // Find hourly index matching today + current hour
  const hourIdx = h.time.findIndex(t =>
    t.startsWith(todayStr) && parseInt(t.slice(11, 13), 10) === currentHour
  );
  const safeIdx = hourIdx >= 0 ? hourIdx : 0;

  // Current conditions
  const temp    = Math.round(h.temperature_2m[safeIdx]);
  const feels   = Math.round(h.apparent_temperature[safeIdx]);
  const wind    = Math.round(h.windspeed_10m[safeIdx]);
  const windDir = windCompass(h.winddirection_10m[safeIdx]);
  const rain    = h.precipitation_probability[safeIdx];
  const wcode   = h.weathercode[safeIdx];
  const desc    = weatherDesc(wcode);

  // Afternoon: average of hours 12-17
  const afternoonIdxs = h.time
    .map((t, i) => ({ t, i }))
    .filter(({ t }) => t.startsWith(todayStr) &&
      parseInt(t.slice(11, 13), 10) >= 12 &&
      parseInt(t.slice(11, 13), 10) <= 17
    )
    .map(({ i }) => i);

  const afTemp = afternoonIdxs.length
    ? Math.round(afternoonIdxs.reduce((s, i) => s + h.temperature_2m[i], 0) / afternoonIdxs.length)
    : temp;
  const afRain = afternoonIdxs.length
    ? Math.round(afternoonIdxs.reduce((s, i) => s + h.precipitation_probability[i], 0) / afternoonIdxs.length)
    : rain;
  const afWcode = afternoonIdxs.length ? h.weathercode[afternoonIdxs[0]] : wcode;

  // Evening: average of hours 18-23
  const eveningIdxs = h.time
    .map((t, i) => ({ t, i }))
    .filter(({ t }) => t.startsWith(todayStr) &&
      parseInt(t.slice(11, 13), 10) >= 18 &&
      parseInt(t.slice(11, 13), 10) <= 23
    )
    .map(({ i }) => i);

  const evTemp = eveningIdxs.length
    ? Math.round(eveningIdxs.reduce((s, i) => s + h.temperature_2m[i], 0) / eveningIdxs.length)
    : temp - 3;
  const evRain = eveningIdxs.length
    ? Math.round(eveningIdxs.reduce((s, i) => s + h.precipitation_probability[i], 0) / eveningIdxs.length)
    : rain;

  // Daily max/min
  const dayMax = Math.round(data.daily.temperature_2m_max[0]);
  const dayMin = Math.round(data.daily.temperature_2m_min[0]);

  const dateLabel = fmtDate(todayStr);

  // Log fetched values
  console.log('\n── 302.json (TODAY) ──────────────────────');
  console.log(`  Date      : ${dateLabel}`);
  console.log(`  Condition : ${desc} (code ${wcode})`);
  console.log(`  Temp now  : ${temp}C  Feels like: ${feels}C`);
  console.log(`  High/Low  : ${dayMax}C / ${dayMin}C`);
  console.log(`  Wind      : ${windDir} ${wind} km/h`);
  console.log(`  Rain%     : ${rain}%`);
  console.log(`  Afternoon : ${afTemp}C, ${weatherDesc(afWcode)}, rain ${afRain}%`);
  console.log(`  Evening   : ${evTemp}C, rain ${evRain}%`);

  // ── Compose rows (25 total) ───────────────────────────────
  // Afternoon summary on one line when it fits, else two lines.
  const afDesc = `  ${weatherDesc(afWcode)}. Avg ${afTemp}C.`;
  const afRainText = `Rain chance: ${afRain}%.`;
  const afternoonRows = (afDesc.length + 1 + afRainText.length) <= 38
    ? [row(`${afDesc} ${afRainText}`, 'white')]
    : [row(afDesc, 'white'), row(`  ${afRainText}`, 'white')];

  const top = [
    // 0: header placeholder (renderer rebuilds from page+title)
    { text: col(' P302     WEATHER           00:00:00', 40), fg: 'white', bg: 'blue' },
    // 1: spacer
    blankRow(),
    // 2-7: mosaic sun and cloud art with "TODAY" label
    ...weatherHeader(),
    // 8: city + date
    row(`KARACHI          ${dateLabel}`, 'yellow', 'black', true),
    // 9: condition
    row(`  ${desc}. Feels ${feels}C.`, 'white'),
    // 10: temperature
    row(`  TEMP: ${temp}C   HIGH: ${dayMax}C  LOW: ${dayMin}C`, 'yellow'),
    // 11: wind
    row(`  WIND: ${windDir} ${wind} km/h`, 'white'),
    // 12: rain
    row(`  RAIN CHANCE: ${rain}%`, 'white'),
    // 13: blank
    blankRow(),
    // 14: afternoon header, then 1 or 2 summary rows
    divider('THIS AFTERNOON', 'cyan'),
    ...afternoonRows,
    blankRow(),
    divider('THIS EVENING', 'cyan'),
    row(`  Avg ${evTemp}C. Rain chance ${evRain}%.`, 'white'),
  ];

  const bottom = [
    row(' Weather: Open-Meteo (open-meteo.com)', 'white'),
    row(` Updated: ${nowStamp().slice(0, 16).replace('T', ' ')} UTC`, 'white'),
    row(' For 3-day forecast see P303', 'cyan'),
    blankRow(),
  ];

  const footer = row('◄ P300         P100         P303 ►', 'cyan');

  // Blank filler between the two blocks keeps the page at 25 rows
  const filler = Array.from(
    { length: Math.max(0, 24 - top.length - bottom.length) },
    blankRow
  );
  const rows = [...top, ...filler, ...bottom, footer];
  if (rows.length !== 25) {
    throw new Error(`P302 has ${rows.length} rows, expected 25`);
  }

  return {
    page: 302,
    title: 'WEATHER',
    updated: nowStamp(),
    rows,
  };
}

// ── Build 303.json (3-day forecast) ──────────────────────────
function build303(data) {
  // Skip today (index 0), use days 1–3
  const days = [1, 2, 3];

  console.log('\n── 303.json (3-DAY FORECAST) ─────────────');
  days.forEach(di => {
    const d = data.daily;
    console.log(
      `  ${fmtDate(d.time[di])}: ` +
      `${weatherDesc(d.weathercode[di])}, ` +
      `High ${Math.round(d.temperature_2m_max[di])}C, ` +
      `Low ${Math.round(d.temperature_2m_min[di])}C, ` +
      `Rain ${d.precipitation_probability_max[di]}%, ` +
      `Wind ${Math.round(d.windspeed_10m_max[di])} km/h`
    );
  });

  function dayBlock(di, startRowIdx) {
    const d = data.daily;
    const dateLabel  = fmtDate(d.time[di]);
    const desc       = weatherDesc(d.weathercode[di]);
    const maxT       = Math.round(d.temperature_2m_max[di]);
    const minT       = Math.round(d.temperature_2m_min[di]);
    const rainPct    = d.precipitation_probability_max[di];
    const windMax    = Math.round(d.windspeed_10m_max[di]);
    const icon       = weatherIcon(d.weathercode[di]);

    return [
      divider(dateLabel, 'cyan'),
      row(`  ${desc}`, 'white'),
      row(`  High: ${maxT}C  Low: ${minT}C`, 'yellow'),
      row(`  Wind max: ${windMax} km/h  Rain: ${rainPct}%`, 'white'),
    ];
  }

  const rows = [
    // 0: header placeholder
    { text: col(' P303     3-DAY FORECAST    00:00:00', 40), fg: 'white', bg: 'blue' },
    // 1: spacer
    blankRow(),
    // 2-5: day 1 (tomorrow)
    ...dayBlock(1),
    // 6: spacer
    blankRow(),
    // 7-10: day 2
    ...dayBlock(2),
    // 11: spacer
    blankRow(),
    // 12-15: day 3
    ...dayBlock(3),
    // 16: spacer
    blankRow(),
    // 17: outlook note
    divider('OUTLOOK', 'cyan'),
    // 18-19: brief outlook (derived from day 3 code)
    row(`  ${weatherDesc(data.daily.weathercode[3])} likely.`, 'white'),
    row(`  Karachi. Source: Open-Meteo.`, 'white'),
    // 20: blank
    blankRow(),
    // 21: blank
    blankRow(),
    // 22: updated
    row(` Updated: ${nowStamp().slice(0, 16).replace('T', ' ')} UTC`, 'white'),
    // 23: today link
    row(' For today in detail see P302', 'cyan'),
    // 24: footer
    row('◄ P302         P100         P400 ►', 'cyan'),
  ];

  return {
    page: 303,
    title: '3-DAY FORECAST',
    updated: nowStamp(),
    rows,
  };
}

// ── Main ──────────────────────────────────────────────────────
async function main() {
  console.log('Fetching Karachi weather from Open-Meteo...');
  console.log(`URL: ${API_URL}\n`);

  let data;
  try {
    const res = await fetch(API_URL);
    if (!res.ok) throw new Error(`HTTP ${res.status}: ${await res.text()}`);
    data = await res.json();
  } catch (err) {
    console.error('Fetch failed:', err.message);
    process.exit(1);
  }

  mkdirSync(PAGES_DIR, { recursive: true });

  const page302 = build302(data);
  const page303 = build303(data);

  // Validate 38-char rule before writing
  let violations = 0;
  for (const page of [page302, page303]) {
    for (const r of page.rows) {
      // text is 40 chars total; content in cols 1-38
      const content = r.text.slice(1, 39);
      if (content.length > 38) {
        console.warn(`WARN: row exceeds 38 chars in P${page.page}: "${r.text}"`);
        violations++;
      }
    }
  }
  if (violations > 0) {
    console.error(`\n${violations} line(s) exceeded 38 chars. Aborting.`);
    process.exit(1);
  }

  const path302 = join(PAGES_DIR, '302.json');
  const path303 = join(PAGES_DIR, '303.json');
  writeFileSync(path302, JSON.stringify(page302, null, 2) + '\n');
  writeFileSync(path303, JSON.stringify(page303, null, 2) + '\n');

  const size302 = JSON.stringify(page302).length;
  const size303 = JSON.stringify(page303).length;
  console.log(`\nWrote ${path302} (${size302} bytes)`);
  console.log(`Wrote ${path303} (${size303} bytes)`);

  if (size302 > 10240 || size303 > 10240) {
    console.warn('WARN: a page exceeds the 10 KB size budget.');
  }

  console.log('\nDone.');
}

main();
