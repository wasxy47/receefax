/**
 * ingest-weather.js — fetch Karachi weather from Open-Meteo
 * and write site/data/pages/302.json (today) and 303.json (3-day),
 * then fetch current weather for 6 world cities, each in its own
 * timezone, and write 310.json (world weather). Every page is stamped
 * with its source and fetch time (see provenance.js). If the world
 * fetch fails, 302 and 303 are still written and 310 is left as is.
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
import { stampSource, placeProvenance } from './provenance.js';

// Name shown on the provenance line of every page this script writes
const SOURCE_NAME = 'Open-Meteo';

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

  // Rows 20-23. Row 22 is filled by placeProvenance() in main().
  const bottom = [
    row(' 3-day forecast: P303  World: P310', 'cyan'),
    row(' Your own weather: P311', 'cyan'),
    blankRow(),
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
    // 21: today link
    row(' For today in detail see P302', 'cyan'),
    // 22: provenance line (placeProvenance in main), 23: blank
    blankRow(),
    blankRow(),
    // 24: footer
    row('◄ P302         P100         P310 ►', 'cyan'),
  ];

  return {
    page: 303,
    title: '3-DAY FORECAST',
    updated: nowStamp(),
    rows,
  };
}

// ── World weather (page 310) ─────────────────────────────────
// Each city is fetched with its own timezone, so current.time is the
// city's local time of the reading.
const CITIES = [
  { name: 'Karachi',  lat: 24.8608, lon:   67.0011, tz: 'Asia/Karachi' },
  { name: 'Seattle',  lat: 47.6062, lon: -122.3321, tz: 'America/Los_Angeles' },
  { name: 'London',   lat: 51.5072, lon:   -0.1276, tz: 'Europe/London' },
  { name: 'New York', lat: 40.7128, lon:  -74.0060, tz: 'America/New_York' },
  { name: 'Dubai',    lat: 25.2048, lon:   55.2708, tz: 'Asia/Dubai' },
  { name: 'Tokyo',    lat: 35.6762, lon:  139.6503, tz: 'Asia/Tokyo' },
];

function cityUrl(c) {
  return `https://api.open-meteo.com/v1/forecast` +
    `?latitude=${c.lat}&longitude=${c.lon}` +
    `&current=temperature_2m,weather_code` +
    `&timezone=${encodeURIComponent(c.tz)}`;
}

/** Short condition (13 chars or fewer) for the P310 table. */
function shortDesc(code) {
  if (code === 0) return 'Clear';
  if (code === 1) return 'Mainly clear';
  if (code === 2) return 'Some cloud';
  if (code === 3) return 'Cloudy';
  if (code === 45 || code === 48) return 'Fog';
  if (code >= 51 && code <= 57) return 'Drizzle';
  if (code >= 61 && code <= 67) return 'Rain';
  if (code >= 71 && code <= 77) return 'Snow';
  if (code >= 80 && code <= 82) return 'Showers';
  if (code === 85 || code === 86) return 'Snow showers';
  if (code >= 95 && code <= 99) return 'Thunderstorm';
  return 'Unknown';
}

async function fetchWorld() {
  return Promise.all(CITIES.map(async c => {
    const res = await fetch(cityUrl(c));
    if (!res.ok) throw new Error(`${c.name}: HTTP ${res.status}`);
    const json = await res.json();
    const cur = json.current;
    if (!cur || typeof cur.time !== 'string' || typeof cur.temperature_2m !== 'number') {
      throw new Error(`${c.name}: unexpected response`);
    }
    return {
      name: c.name,
      local: cur.time.slice(11, 16),            // "2026-11-30T14:15" → "14:15"
      temp: Math.round(cur.temperature_2m),
      cond: shortDesc(cur.weather_code),
    };
  }));
}

// ── Build 310.json (world weather) ───────────────────────────
function build310(cities) {
  console.log('\n── 310.json (WORLD WEATHER) ──────────────');
  cities.forEach(c => console.log(`  ${c.name.padEnd(9)} ${c.local}  ${c.temp}C  ${c.cond}`));

  // CITY (10) + TIME (7) + TEMP (6) + WEATHER (up to 13) = 36 chars
  const line = (a, b, c, d) => `${a.padEnd(10)}${b.padEnd(7)}${c.padEnd(6)}${d}`;
  const cityRows = [];
  cities.forEach((c, i) => {
    if (i > 0) cityRows.push(blankRow());
    cityRows.push(row(line(c.name, c.local, `${c.temp}C`, c.cond), 'white'));
  });

  const rows = [
    { text: col(' P310     WORLD WEATHER     00:00:00', 40), fg: 'white', bg: 'blue' },
    blankRow(),
    divider('WORLD WEATHER NOW', 'cyan'),
    blankRow(),
    row(line('CITY', 'TIME', 'TEMP', 'WEATHER'), 'yellow', 'black', true),
    blankRow(),
    ...cityRows,                                     // rows 6-16
    blankRow(),
    row('Times are local, at the last update.', 'white'),
    row('Temperatures are in Celsius.', 'white'),
    row('Your own weather: P311', 'cyan'),
    row('Karachi in detail: P302', 'cyan'),
    blankRow(),                                      // 22: provenance line
    blankRow(),                                      // 23
    row('◄ P303         P100         P311 ►', 'cyan'),
  ];
  if (rows.length !== 25) throw new Error(`P310 has ${rows.length} rows, expected 25`);

  return { page: 310, title: 'WORLD WEATHER', updated: nowStamp(), rows };
}

/** Validate the 38-char rule and write a page. Returns false on failure. */
function writeChecked(page) {
  for (const r of page.rows) {
    if (r.text.length > 40 || r.text.slice(1, 39).trimEnd().length > 38) {
      console.error(`ABORT P${page.page}: row over 38 chars: "${r.text}"`);
      return false;
    }
  }
  const json = JSON.stringify(page, null, 2) + '\n';
  const path = join(PAGES_DIR, `${page.page}.json`);
  writeFileSync(path, json);
  console.log(`Wrote ${path} (${json.length} bytes)`);
  if (json.length > 10240) console.warn(`WARN: P${page.page} exceeds the 10 KB size budget.`);
  return true;
}

// ── Main ──────────────────────────────────────────────────────
async function main() {
  console.log('Fetching Karachi weather from Open-Meteo...');
  console.log(`URL: ${API_URL}\n`);

  let data;
  let fetched;
  try {
    const res = await fetch(API_URL);
    if (!res.ok) throw new Error(`HTTP ${res.status}: ${await res.text()}`);
    data = await res.json();
    fetched = new Date();
  } catch (err) {
    console.error('Fetch failed:', err.message);
    process.exit(1);
  }

  mkdirSync(PAGES_DIR, { recursive: true });

  // Today and 3-day pages: stamp the source and fetch time, then the
  // provenance line goes on row 22 of each.
  const page302 = placeProvenance(stampSource(build302(data), SOURCE_NAME, fetched));
  const page303 = placeProvenance(stampSource(build303(data), SOURCE_NAME, fetched));
  console.log('');
  if (!writeChecked(page302) || !writeChecked(page303)) process.exit(1);

  // World weather: a failure here leaves the existing P310 untouched
  console.log('\nFetching world weather from Open-Meteo...');
  try {
    const cities = await fetchWorld();
    const page310 = placeProvenance(stampSource(build310(cities), SOURCE_NAME, new Date()));
    console.log('');
    if (!writeChecked(page310)) process.exitCode = 1;
  } catch (err) {
    console.error(`World weather fetch failed: ${err.message}`);
    console.error('Existing P310 left unchanged.');
    process.exitCode = 1;
  }

  console.log('\nDone.');
}

main();
