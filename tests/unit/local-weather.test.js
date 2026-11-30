/**
 * local-weather.test.js — pure helpers behind P310's time-zone highlight
 * and the dynamic P311 YOUR WEATHER page.
 */

import { describe, it, expect } from 'vitest';
import { readFileSync } from 'fs';
import { join, dirname } from 'path';
import { fileURLToPath } from 'url';
import {
  LOCAL_PAGE, WORLD_CITIES, cityForTimezone, placeFromTimezone, weatherUrl, readWeather,
  shortCondition, preflightReason, reasonForGeoError, FALLBACK_REASONS,
  introRows, locatingRows, weatherRows, fallbackRows,
} from '../../site/js/local-weather.js';
import { speakableRows } from '../../site/js/renderer.js';
import { normalizeForSpeech } from '../../site/js/speech.js';

const __dirname = dirname(fileURLToPath(import.meta.url));
const PAGES_DIR = join(__dirname, '..', '..', 'site', 'data', 'pages');
const PALETTE = new Set(['black', 'white', 'red', 'green', 'yellow', 'blue', 'magenta', 'cyan']);

const SAMPLE = {
  timezone: 'Asia/Karachi',
  current: {
    time: '2026-11-30T18:15', temperature_2m: 27.4, relative_humidity_2m: 41.2,
    weather_code: 2, wind_speed_10m: 11.6, wind_direction_10m: 40,
  },
};

/** Check the teletext page invariants on a built page. */
function expectValidPage(page) {
  expect(page.page).toBe(LOCAL_PAGE);
  expect(page.rows).toHaveLength(25);
  for (const r of page.rows) {
    expect(r.text).toHaveLength(40);
    expect(r.text.slice(1).trimEnd().length).toBeLessThanOrEqual(38);
    expect(PALETTE.has(r.fg) && PALETTE.has(r.bg)).toBe(true);
    if (r.bg === 'black') expect(r.fg).not.toBe('blue');
    if (r.fg === 'black') expect(r.text.trim()).toBe('');
  }
  expect(page.rows[24].text).toContain('◄ P310');
  expect(page.rows[24].text).toContain('P400 ►');
}

const spoken = page => normalizeForSpeech(speakableRows(page.rows.map(r => ({ text: r.text })), false));

describe('time zone to P310 city', () => {
  it('matches each listed city by its time zone', () => {
    expect(cityForTimezone('Asia/Karachi')).toBe('Karachi');
    expect(cityForTimezone('America/Los_Angeles')).toBe('Seattle');
    expect(cityForTimezone('Europe/London')).toBe('London');
    expect(cityForTimezone('America/New_York')).toBe('New York');
    expect(cityForTimezone('Asia/Dubai')).toBe('Dubai');
    expect(cityForTimezone('Asia/Tokyo')).toBe('Tokyo');
  });

  it('matches legacy aliases of the same zones', () => {
    expect(cityForTimezone('US/Eastern')).toBe('New York');
    expect(cityForTimezone('GB')).toBe('London');
  });

  it('matches nothing for other zones or bad input', () => {
    for (const tz of ['Europe/Paris', 'America/Chicago', 'UTC', '', undefined, null, 'toString', '__proto__']) {
      expect(cityForTimezone(tz)).toBeNull();
    }
  });

  it('every city it can return is a row on the committed P310', () => {
    const page = JSON.parse(readFileSync(join(PAGES_DIR, '310.json'), 'utf8'));
    const firstWords = page.rows.map(r => r.text.slice(1));
    for (const city of WORLD_CITIES) {
      expect(firstWords.some(t => t.startsWith(city + ' ')), `${city} row on P310`).toBe(true);
    }
  });
});

describe('place name from a time zone', () => {
  it('takes the last part, with spaces for underscores', () => {
    expect(placeFromTimezone('Asia/Karachi')).toBe('Karachi');
    expect(placeFromTimezone('America/New_York')).toBe('New York');
    expect(placeFromTimezone('America/Argentina/Buenos_Aires')).toBe('Buenos Aires');
  });

  it('gives null for zones with no city', () => {
    for (const tz of ['UTC', 'Etc/GMT+5', 'EST', '', null]) {
      expect(placeFromTimezone(tz)).toBeNull();
    }
  });
});

describe('Open-Meteo request and response', () => {
  it('rounds coordinates to 2 decimals and asks for local time', () => {
    const url = weatherUrl(24.860812, 67.001134);
    expect(url).toContain('latitude=24.86&longitude=67.00');
    expect(url).toContain('timezone=auto');
    expect(url).toMatch(/^https:\/\/api\.open-meteo\.com\//);
  });

  it('reads the current readings', () => {
    expect(readWeather(SAMPLE)).toEqual({
      localTime: '18:15', tz: 'Asia/Karachi', temp: 27, code: 2, wind: 12, windDir: 40, humidity: 41,
    });
  });

  it('returns null for a broken response, so a fallback is shown', () => {
    expect(readWeather(null)).toBeNull();
    expect(readWeather({})).toBeNull();
    expect(readWeather({ current: { ...SAMPLE.current, temperature_2m: null } })).toBeNull();
    expect(readWeather({ current: { ...SAMPLE.current, time: 'soon' } })).toBeNull();
  });

  it('uses the same short conditions as P310', () => {
    expect(shortCondition(0)).toBe('Clear');
    expect(shortCondition(63)).toBe('Rain');
    expect(shortCondition(99)).toBe('Thunderstorm');
    expect(shortCondition(1234)).toBe('Unknown');
  });
});

describe('fallback selection', () => {
  it('falls back to offline first, before asking for location', () => {
    expect(preflightReason({ online: false, geoSupported: true })).toBe('offline');
    expect(preflightReason({ online: false, geoSupported: false })).toBe('offline');
  });

  it('falls back when the browser has no geolocation', () => {
    expect(preflightReason({ online: true, geoSupported: false })).toBe('unsupported');
  });

  it('goes on when online with geolocation', () => {
    expect(preflightReason({ online: true, geoSupported: true })).toBeNull();
  });

  it('maps geolocation error codes to reasons', () => {
    expect(reasonForGeoError(1)).toBe('denied');
    expect(reasonForGeoError(2)).toBe('unavailable');
    expect(reasonForGeoError(3)).toBe('timeout');
    expect(reasonForGeoError(undefined)).toBe('unavailable');
  });
});

describe('P311 row building', () => {
  it('builds a valid weather page with place, time, temp, condition, wind and humidity', () => {
    const page = weatherRows(readWeather(SAMPLE), 'Karachi', new Date('2026-11-30T13:15:00Z'));
    expectValidPage(page);
    const text = page.rows.map(r => r.text).join('\n');
    expect(text).toContain('KARACHI');
    expect(text).toContain('Local time 18:15');
    expect(text).toContain('TEMP: 27C');
    expect(text).toContain('Some cloud');
    expect(text).toContain('WIND: NE 12 km/h');
    expect(text).toContain('HUMIDITY: 41%');
    expect(page.rows[22].text.trim()).toBe('Source: Open-Meteo, updated 13:15 UTC');
  });

  it('uses "Your area" when the time zone has no city', () => {
    const page = weatherRows(readWeather(SAMPLE), null, new Date());
    expect(page.rows.some(r => r.text.includes('YOUR AREA'))).toBe(true);
  });

  for (const reason of FALLBACK_REASONS) {
    it(`builds a valid "${reason}" fallback that points to P310 and P302`, () => {
      const page = fallbackRows(reason);
      expectValidPage(page);
      const text = page.rows.map(r => r.text).join('\n');
      expect(text).toContain('P310');
      expect(text).toContain('P302');
      expect(page.rows.filter(r => r.text.trim()).length).toBeGreaterThan(8);   // never blank
    });
  }

  it('says location is off when permission is denied', () => {
    expect(fallbackRows('denied').rows[4].text.trim()).toBe('LOCATION IS OFF');
  });

  it('gives an unknown reason the general fallback, never a blank page', () => {
    expectValidPage(fallbackRows('something-else'));
  });

  it('builds valid intro and locating pages', () => {
    expectValidPage(introRows());
    expectValidPage(locatingRows());
  });
});

describe('P311 read aloud', () => {
  it('reads the weather result in spoken form', () => {
    const s = spoken(weatherRows(readWeather(SAMPLE), 'Karachi', new Date('2026-11-30T13:15:00Z')));
    expect(s).toContain('Karachi');
    expect(s).toContain('Local time 6:15 PM');
    expect(s).toContain('Temperature: 27 degrees Celsius');
    expect(s).toContain('Wind: north east 12 kilometres per hour');
    expect(s).toContain('Humidity: 41 percent');
  });

  it('reads the fallback message and the pages to try', () => {
    const s = spoken(fallbackRows('denied'));
    expect(s).toContain('Location is off');
    expect(s).toContain('You did not allow location for');
    expect(s).toContain('Page 310 World weather');
    expect(s).toContain('Page 302 Weather in Karachi today');
    expect(s).toMatch(/Previous, page 310\. Page 100\. Next, page 400\./);
  });
});
