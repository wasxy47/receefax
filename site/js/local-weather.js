/**
 * local-weather.js — pure helpers for location-aware pages.
 *
 *  - Timezone → world-city matching, for the P310 highlight.
 *  - Place name from a timezone string ("Asia/Karachi" → "Karachi").
 *  - Teletext rows for P311 YOUR WEATHER: intro, locating, result,
 *    and one fallback page per failure reason.
 *  - The Open-Meteo request URL for given coordinates.
 *
 * No DOM, no fetch, no geolocation here: router.js does the I/O and
 * passes plain values in. Every row builder returns exactly 25 rows,
 * each 40 chars, using mosaic palette names only.
 *
 * Module boundary: imports nothing.
 */

export const LOCAL_PAGE = 311;

// ── World cities on P310, keyed by IANA timezone ─────────────
// Legacy aliases map to the same city. Matching is by timezone, so a
// visitor in Los Angeles sees Seattle marked as their time zone.
const CITY_BY_TZ = {
  'Asia/Karachi': 'Karachi',
  'America/Los_Angeles': 'Seattle', 'US/Pacific': 'Seattle',
  'Europe/London': 'London', 'GB': 'London', 'Europe/Belfast': 'London',
  'America/New_York': 'New York', 'US/Eastern': 'New York', 'EST5EDT': 'New York',
  'Asia/Dubai': 'Dubai',
  'Asia/Tokyo': 'Tokyo', 'Japan': 'Tokyo',
};

/** City names as they appear on P310, in table order. */
export const WORLD_CITIES = ['Karachi', 'Seattle', 'London', 'New York', 'Dubai', 'Tokyo'];

/**
 * The P310 city that shares the visitor's timezone, or null.
 *
 * @param {string} tz — e.g. "Asia/Karachi"
 * @returns {string|null}
 */
export function cityForTimezone(tz) {
  return (typeof tz === 'string' && Object.hasOwn(CITY_BY_TZ, tz)) ? CITY_BY_TZ[tz] : null;
}

/**
 * Place name from a timezone: the last part, underscores as spaces.
 * "Asia/Karachi" → "Karachi",
 * "America/Argentina/Buenos_Aires" → "Buenos Aires".
 * Zones without a city ("UTC", "Etc/GMT+5", "EST") give null.
 *
 * @param {string} tz
 * @returns {string|null}
 */
export function placeFromTimezone(tz) {
  if (typeof tz !== 'string' || !tz.includes('/')) return null;
  const [region] = tz.split('/');
  if (region === 'Etc' || region === 'SystemV') return null;
  const last = tz.split('/').pop().replace(/_/g, ' ').trim();
  if (!/^[A-Za-z][A-Za-z .'-]*$/.test(last)) return null;
  return last.length > 30 ? last.slice(0, 30).trimEnd() : last;
}

// ── Open-Meteo request ───────────────────────────────────────

/**
 * Current-weather URL for coordinates. Coordinates are rounded to
 * 2 decimal places (about 1 km), which is plenty for weather and
 * shares less than the exact position.
 *
 * @param {number} lat
 * @param {number} lon
 * @returns {string}
 */
export function weatherUrl(lat, lon) {
  const r = n => (Math.round(n * 100) / 100).toFixed(2);
  return 'https://api.open-meteo.com/v1/forecast' +
    `?latitude=${r(lat)}&longitude=${r(lon)}` +
    '&current=temperature_2m,relative_humidity_2m,weather_code,wind_speed_10m,wind_direction_10m' +
    '&timezone=auto';
}

/**
 * Pick the readings out of an Open-Meteo response, or null if any
 * are missing, so a bad response leads to a fallback page.
 *
 * @param {object} json
 * @returns {{ localTime: string, tz: string, temp: number, code: number,
 *             wind: number, windDir: number, humidity: number }|null}
 */
export function readWeather(json) {
  const c = json && json.current;
  if (!c || typeof c.time !== 'string') return null;
  const nums = [c.temperature_2m, c.weather_code, c.wind_speed_10m,
    c.wind_direction_10m, c.relative_humidity_2m];
  if (!nums.every(n => typeof n === 'number' && Number.isFinite(n))) return null;
  const localTime = c.time.slice(11, 16);
  if (!/^\d{2}:\d{2}$/.test(localTime)) return null;
  return {
    localTime,
    tz: typeof json.timezone === 'string' ? json.timezone : '',
    temp: Math.round(c.temperature_2m),
    code: c.weather_code,
    wind: Math.round(c.wind_speed_10m),
    windDir: c.wind_direction_10m,
    humidity: Math.round(c.relative_humidity_2m),
  };
}

/** Short condition, same wording as the P310 table. */
export function shortCondition(code) {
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

function compass(deg) {
  const dirs = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
  return dirs[Math.round((((deg % 360) + 360) % 360) / 45) % 8];
}

// ── Fallback selection ───────────────────────────────────────

/** Every reason P311 can fall back, with its explanation and retry tip. */
const FALLBACKS = {
  offline: {
    title: 'LOCATION IS OFF WHILE OFFLINE',
    why: ['You are offline. This page needs', 'the internet to get your weather.'],
    retry: ['Go online, then type 3 1 1.'],
  },
  denied: {
    title: 'LOCATION IS OFF',
    why: ['You did not allow location for', 'this site, so ReCeefax cannot', 'show the weather where you are.'],
    retry: ['Allow location for this site in', 'your browser, then type 3 1 1.'],
  },
  unavailable: {
    title: 'LOCATION NOT FOUND',
    why: ['Your device could not work out', 'where you are.'],
    retry: ['Type 3 1 1 to try again.'],
  },
  timeout: {
    title: 'LOCATION NOT FOUND',
    why: ['Finding your location took too', 'long.'],
    retry: ['Type 3 1 1 to try again.'],
  },
  unsupported: {
    title: 'LOCATION IS OFF',
    why: ['This browser cannot share your', 'location.'],
    retry: ['Try another browser, or use the', 'pages below.'],
  },
  fetch: {
    title: 'YOUR WEATHER IS NOT AVAILABLE',
    why: ['The weather service did not', 'answer.'],
    retry: ['Type 3 1 1 to try again later.'],
  },
};

export const FALLBACK_REASONS = Object.keys(FALLBACKS);

/**
 * Reason to fall back before asking for location, or null to go on.
 * Offline comes first, so nobody is asked for location in vain.
 *
 * @param {{ online: boolean, geoSupported: boolean }} env
 * @returns {'offline'|'unsupported'|null}
 */
export function preflightReason({ online, geoSupported }) {
  if (!online) return 'offline';
  if (!geoSupported) return 'unsupported';
  return null;
}

/**
 * Fallback reason for a GeolocationPositionError code:
 * 1 PERMISSION_DENIED, 2 POSITION_UNAVAILABLE, 3 TIMEOUT.
 *
 * @param {number} code
 * @returns {'denied'|'unavailable'|'timeout'}
 */
export function reasonForGeoError(code) {
  if (code === 1) return 'denied';
  if (code === 3) return 'timeout';
  return 'unavailable';
}

// ── Row builders ─────────────────────────────────────────────

function row(text, fg = 'white', bold = false) {
  const s = String(text);
  if (s.length > 38) throw new Error(`line over 38 chars: "${s}"`);
  const r = { text: ' ' + s.padEnd(38) + ' ', fg, bg: 'black' };
  if (bold) r.bold = true;
  return r;
}
const blank = () => ({ text: ' '.repeat(40), fg: 'black', bg: 'black' });
const divider = label => row(('─── ' + label + ' ').padEnd(37, '─'), 'cyan');
const header = () => ({ text: ' P311     YOUR WEATHER      00:00:00    ', fg: 'white', bg: 'blue' });
const footer = () => row('◄ P310         P100         P400 ►', 'cyan');

/** Assemble a 25-row page: header, spacer, content, blanks, footer. */
function page(content, tailRow) {
  const rows = [header(), blank(), ...content];
  if (rows.length > 22) throw new Error(`P311 content too long: ${rows.length} rows`);
  while (rows.length < 22) rows.push(blank());
  rows.push(tailRow ?? blank(), blank(), footer());
  return { page: LOCAL_PAGE, title: 'YOUR WEATHER', rows };
}

const OTHER_PAGES = [
  row('P310  World weather. If your time', 'cyan'),
  row('      zone is listed, its city is', 'cyan'),
  row('      highlighted there.', 'cyan'),
  row('P302  Weather in Karachi today', 'cyan'),
];

/** Shown when P311 opens with the site (no prompt without a tap). */
export function introRows() {
  return page([
    divider('YOUR WEATHER'),
    blank(),
    row('SHARE YOUR LOCATION?', 'yellow', true),
    blank(),
    row('This page shows the weather where'),
    row('you are. It needs your location.'),
    blank(),
    row('Tap the page, or type 3 1 1, and'),
    row('your browser will ask you.'),
    blank(),
    row('Your location is used once, for this'),
    row('page only, and is never stored.'),
    blank(),
    row('OR SEE', 'yellow', true),
    ...OTHER_PAGES,
  ]);
}

/** Shown while the browser finds the position and the fetch runs. */
export function locatingRows() {
  return page([
    divider('YOUR WEATHER'),
    blank(),
    row('FINDING YOUR WEATHER...', 'yellow', true),
    blank(),
    row('Your browser may ask to share your'),
    row('location. Choose Allow to see the'),
    row('weather where you are.'),
    blank(),
    row('If nothing happens, see:'),
    ...OTHER_PAGES,
  ]);
}

/**
 * Rows for the visitor's weather.
 *
 * @param {object} w — from readWeather()
 * @param {string} place — from placeFromTimezone(), or null
 * @param {Date} fetchedAt
 */
export function weatherRows(w, place, fetchedAt) {
  const name = (place ?? 'Your area').toUpperCase();
  const utc = fetchedAt.toISOString().slice(11, 16);
  return page([
    divider('YOUR WEATHER NOW'),
    blank(),
    row(name, 'yellow', true),
    row(`Local time ${w.localTime}`, 'cyan'),
    blank(),
    row(`  TEMP: ${w.temp}C`, 'yellow'),
    row(`  ${shortCondition(w.code)}`),
    row(`  WIND: ${compass(w.windDir)} ${w.wind} km/h`),
    row(`  HUMIDITY: ${w.humidity}%`),
    blank(),
    row('Your location was sent to Open-Meteo'),
    row('once to get this weather. ReCeefax'),
    row('does not store it.'),
    blank(),
    row('World weather: P310', 'cyan'),
    row('Weather in Karachi: P302', 'cyan'),
  ], row(`Source: Open-Meteo, updated ${utc} UTC`, 'magenta'));
}

/**
 * Rows explaining why there is no local weather, with other pages.
 *
 * @param {string} reason — one of FALLBACK_REASONS
 */
export function fallbackRows(reason) {
  const f = FALLBACKS[reason] ?? FALLBACKS.unavailable;
  return page([
    divider('YOUR WEATHER'),
    blank(),
    row(f.title, 'yellow', true),
    blank(),
    ...f.why.map(l => row(l)),
    blank(),
    row('TRY THESE PAGES', 'yellow', true),
    ...OTHER_PAGES,
    blank(),
    row('TO TRY AGAIN', 'yellow', true),
    ...f.retry.map(l => row(l)),
  ]);
}
