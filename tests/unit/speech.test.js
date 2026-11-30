/**
 * speech.test.js — spoken-form normalizer and voice choice.
 *
 * normalizeForSpeech() runs after speakableText() and before speech.
 * It changes only what is spoken, never what is displayed.
 */

import { describe, it, expect } from 'vitest';
import { readdirSync, readFileSync } from 'fs';
import { join, dirname } from 'path';
import { fileURLToPath } from 'url';
import { normalizeForSpeech, pickVoice } from '../../site/js/speech.js';
import { speakableText } from '../../site/js/renderer.js';

const __dirname = dirname(fileURLToPath(import.meta.url));
const PAGES_DIR = join(__dirname, '..', '..', 'site', 'data', 'pages');

const say = text => normalizeForSpeech(text);

describe('normalizeForSpeech: times', () => {
  it('reads 24-hour times in 12-hour spoken form', () => {
    expect(say('Starts 14:30')).toBe('Starts 2:30 PM');
    expect(say('Opens 08:00')).toBe('Opens 8 AM');
    expect(say('Last bus 23:45')).toBe('Last bus 11:45 PM');
    expect(say('Doors 09:30')).toBe('Doors 9:30 AM');
  });

  it('handles noon, midnight and the header clock seconds', () => {
    expect(say('At 12:00')).toBe('At 12 PM');
    expect(say('At 00:15')).toBe('At 12:15 AM');
    expect(say('Clock 14:03:21')).toBe('Clock 2:03 PM');
  });

  it('reads time ranges with "to"', () => {
    expect(say('Works 08:00-12:00.')).toBe('Works 8 AM to 12 PM.');
    expect(say('08:00 to 22:00')).toBe('8 AM to 10 PM');
  });
});

describe('normalizeForSpeech: dates', () => {
  it('expands day and month abbreviations in dates', () => {
    expect(say('MON 7 DEC')).toBe('Monday 7 December');
    expect(say('KARACHI          SAT 28 NOV')).toBe('Karachi Saturday 28 November');
    expect(say('Mon 28 Jul as normal.')).toBe('Monday 28 July as normal.');
  });

  it('expands day ranges and pairs', () => {
    expect(say('MON to FRI')).toBe('Monday to Friday');
    expect(say('SAT and SUN')).toBe('Saturday and Sunday');
    expect(say('Open Mon-Fri')).toBe('Open Monday to Friday');
  });

  it('leaves ordinary words that look like abbreviations alone', () => {
    expect(say('You may sit in the sun.')).toBe('You may sit in the sun.');
    expect(say('YOU MAY TALK')).toBe('You may talk');
  });
});

describe('normalizeForSpeech: page references', () => {
  it('reads PNNN as "page NNN"', () => {
    expect(say('See P302 for weather')).toBe('See page 302 for weather');
    expect(say('P401  Notices')).toBe('Page 401 Notices');
  });

  it('reads the footer arrows as previous and next', () => {
    expect(say('Body\n◄ P300         P100         P303 ►'))
      .toBe('Body\nPrevious, page 300. Page 100. Next, page 303.');
  });

  it('drops arrows outside the footer row', () => {
    expect(say('► LISTEN\nEnd')).toBe('Listen\nEnd');
    expect(say('▲')).toBe('');
  });
});

describe('normalizeForSpeech: units and symbols', () => {
  it('expands KB, temperatures, percent and speeds', () => {
    expect(say('About 3 KB')).toBe('About 3 kilobytes');
    expect(say('1 KB')).toBe('1 kilobyte');
    expect(say('1 web page: about 2,000 KB')).toBe('1 web page: about two thousand kilobytes');
    expect(say('TEMP: 30C')).toBe('Temperature: 30 degrees Celsius');
    expect(say('Low 21°C')).toBe('Low 21 degrees Celsius');
    expect(say('RAIN CHANCE: 40%')).toBe('Rain chance: 40 percent');
    expect(say('WIND: NE 12 km/h')).toBe('Wind: north east 12 kilometres per hour');
  });

  it('reads -- as a pause and & as "and"', () => {
    expect(say('PAGE NOT FOUND -- SIGNAL LOST')).toBe('Page not found, signal lost');
    expect(say('Notices & announcements')).toBe('Notices and announcements');
  });
});

describe('normalizeForSpeech: comma numbers', () => {
  it('turns comma numbers into words', () => {
    expect(say('About 2,000 KB')).toBe('About two thousand kilobytes');
    expect(say('2,164 people')).toBe('Two thousand one hundred and sixty-four people');
    expect(say('2,005 votes')).toBe('Two thousand and five votes');
    expect(say('1,000,000 views')).toBe('One million views');
  });

  it('leaves plain numbers for the speech engine', () => {
    expect(say('Floor 1 has 40 computers')).toBe('Floor 1 has 40 computers');
  });
});

describe('normalizeForSpeech: capitals', () => {
  it('lowers ALL-CAPS words and capitalises sentence starts', () => {
    expect(say('TYPE A PAGE NUMBER TO OPEN A PAGE'))
      .toBe('Type a page number to open a page');
    expect(say('LIBRARY CLOSED. OPENS LATER')).toBe('Library closed. Opens later');
  });

  it('keeps short forms and the service name', () => {
    expect(say('BBC and NHS news in the UK')).toBe('BBC and NHS news in the UK');
    expect(say('HOW TO USE RECEEFAX')).toBe('How to use ReCeefax');
    expect(say('Hall A')).toBe('Hall A');
  });

  it('does not capitalise a row that continues the previous sentence', () => {
    expect(say('Press the button to hear\nthe page read out loud.'))
      .toBe('Press the button to hear\nthe page read out loud.');
  });
});

describe('normalizeForSpeech: short words and ISO dates', () => {
  it('expands Temp and Avg', () => {
    expect(say('TEMP: 30C')).toBe('Temperature: 30 degrees Celsius');
    expect(say('Temp 12C')).toBe('Temperature 12 degrees Celsius');
    expect(say('Clear sky. Avg 31C.')).toBe('Clear sky. Average 31 degrees Celsius.');
    expect(say('Avg 25C. Rain chance 0%.')).toBe('Average 25 degrees Celsius. Rain chance 0 percent.');
  });

  it('leaves words that only contain temp or avg alone', () => {
    expect(say('Temple and tempo')).toBe('Temple and tempo');
  });

  it('reads ISO dates as day, month and year', () => {
    expect(say('2026-11-30')).toBe('30 November 2026');
    expect(say('Updated: 2026-11-30 09:17 UTC')).toBe('Updated: 30 November 2026 9:17 AM UTC');
    expect(say('Due 2027-01-05')).toBe('Due 5 January 2027');
  });

  it('leaves impossible ISO-like dates unchanged', () => {
    expect(say('Code 2026-13-40')).toBe('Code 2026-13-40');
  });
});

describe('normalizeForSpeech: committed pages', () => {
  it('leaves no arrows, P-references or 24-hour times in any page', () => {
    const files = readdirSync(PAGES_DIR).filter(f => f.endsWith('.json'));
    for (const f of files) {
      const page = JSON.parse(readFileSync(join(PAGES_DIR, f), 'utf8'));
      const text = page.rows.map(r => speakableText(r.text)).filter(Boolean).join('\n');
      const spoken = say(text);
      expect(spoken, f).not.toMatch(/[◄►▲▼]/);
      expect(spoken, f).not.toMatch(/\bP\d{3}\b/);
      expect(spoken, f).not.toMatch(/\b\d{1,2}:\d{2}(?!\s[AP]M\b)/);
    }
  });
});

describe('pickVoice', () => {
  const v = (name, lang, isDefault = false) => ({ name, lang, default: isDefault });

  // Real names, as Chrome and Edge report them on Windows
  const GOOGLE_MALE   = v('Google UK English Male', 'en-GB');
  const GOOGLE_FEMALE = v('Google UK English Female', 'en-GB');
  const RYAN          = v('Microsoft Ryan Online (Natural) - English (United Kingdom)', 'en-GB');
  const CHRISTOPHER   = v('Microsoft Christopher Online (Natural) - English (United States)', 'en-US');
  const SONIA         = v('Microsoft Sonia Online (Natural) - English (United Kingdom)', 'en-GB');
  const OTHER_MALE    = v('Acme Natural Male Voice', 'en-AU');
  const name = list => pickVoice(list)?.name;

  describe('fixed priority', () => {
    it('1. picks "Google UK English Male" over everything else', () => {
      expect(name([SONIA, CHRISTOPHER, RYAN, GOOGLE_FEMALE, OTHER_MALE, GOOGLE_MALE])).toBe(GOOGLE_MALE.name);
    });

    it('2. then Ryan Natural (en-GB male)', () => {
      expect(name([SONIA, CHRISTOPHER, GOOGLE_FEMALE, OTHER_MALE, RYAN])).toBe(RYAN.name);
    });

    it('3. then Christopher Natural (en-US male), when only later voices exist', () => {
      expect(name([SONIA, GOOGLE_FEMALE, OTHER_MALE, CHRISTOPHER])).toBe(CHRISTOPHER.name);
    });

    it('4. then any voice with both "Natural" and "Male" in its name', () => {
      expect(name([SONIA, GOOGLE_FEMALE, OTHER_MALE])).toBe(OTHER_MALE.name);
    });

    it('does not treat "Female" as "Male"', () => {
      expect(name([v('Acme Natural Female Voice', 'en-GB'), GOOGLE_FEMALE])).toBe(GOOGLE_FEMALE.name);
    });

    it('needs both words: Ryan without Natural is not step 2', () => {
      expect(name([v('Ryan Classic', 'en-GB'), SONIA])).toBe(SONIA.name);
    });

    it('steps 2-4 use English voices only', () => {
      expect(name([v('Microsoft Ryan Online (Natural) - Deutsch', 'de-DE'), GOOGLE_FEMALE])).toBe(GOOGLE_FEMALE.name);
    });

    it('5. with none of the four, falls back to the previous order', () => {
      expect(name([SONIA, v('Google US English', 'en-US'), GOOGLE_FEMALE])).toBe(GOOGLE_FEMALE.name);
    });
  });

  describe('previous order (step 5)', () => {
    it('prefers a Google UK English voice', () => {
      const voices = [
        v('Microsoft Libby Online (Natural)', 'en-GB'),
        v('Google US English', 'en-US'),
        v('Google UK English Female', 'en-GB'),
      ];
      expect(pickVoice(voices).name).toBe('Google UK English Female');
    });

    it('then any Google English voice, then a Natural voice', () => {
      expect(pickVoice([v('Natural X', 'en-GB'), v('Google US English', 'en-US')]).name)
        .toBe('Google US English');
      expect(pickVoice([v('Basic', 'en-GB'), v('Microsoft Sonia Online (Natural)', 'en-GB')]).name)
        .toBe('Microsoft Sonia Online (Natural)');
    });

    it('prefers British English within a tier', () => {
      expect(pickVoice([
        v('Microsoft William Online (Natural) - English (Australia)', 'en-AU'),
        v('Microsoft Sonia Online (Natural) - English (United Kingdom)', 'en-GB'),
      ]).lang).toBe('en-GB');
    });

    it('ignores non-English Google voices', () => {
      expect(pickVoice([v('Google Deutsch', 'de-DE'), v('Default', 'en-US', true)]).name)
        .toBe('Default');
    });

    it('falls back to the browser default, or null when no voices loaded', () => {
      expect(pickVoice([v('A', 'fr-FR'), v('B', 'en-US', true)]).name).toBe('B');
      expect(pickVoice([])).toBeNull();
    });
  });
});
