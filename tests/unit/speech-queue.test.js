/**
 * speech-queue.test.js — read-aloud chunks and the utterance queue.
 *
 * buildSpeechChunks() is pure. speak() and stop() are tested against a
 * fake window.speechSynthesis, installed before speech.js is imported
 * (Vitest gives each test file its own module graph).
 */

import { describe, it, expect, beforeAll, beforeEach } from 'vitest';
import { readFileSync } from 'fs';
import { join, dirname } from 'path';
import { fileURLToPath } from 'url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const PAGES_DIR = join(__dirname, '..', '..', 'site', 'data', 'pages');

// ── Fake speech engine ───────────────────────────────────────
const engine = {
  queue: [],          // utterances handed to speak(), in order
  cancels: 0,
  speaking: false,
  pending: false,
  speak(u) { this.queue.push(u); },
  cancel() { this.cancels++; },
  getVoices() { return [{ name: 'Google UK English Female', lang: 'en-GB' }]; },
  addEventListener() {},
};
class FakeUtterance { constructor(text) { this.text = text; } }

let speech, renderer;
beforeAll(async () => {
  globalThis.window = { speechSynthesis: engine };
  globalThis.SpeechSynthesisUtterance = FakeUtterance;
  speech   = await import('../../site/js/speech.js');
  renderer = await import('../../site/js/renderer.js');
});
beforeEach(() => { engine.queue = []; engine.cancels = 0; });

/** Finish the most recent utterance, as the engine would. */
const finishLast = () => engine.queue[engine.queue.length - 1].onend();

const PAGE_TEXT = [
  'P302     WEATHER           14:03:21',
  '',
  'TODAY',
  '',
  'KARACHI          MON 30 NOV',
  'TEMP: 28C',
  '',
  'Source: Open-Meteo, updated 13:34 UTC',
  '',
  '◄ P300         P100         P303 ►',
].join('\n');

describe('buildSpeechChunks', () => {
  it('speaks the header on its own: page number and title, no clock', () => {
    const chunks = speech.buildSpeechChunks(PAGE_TEXT);
    expect(chunks[0]).toBe('Page 302 weather');
  });

  it('splits the rest into one chunk per block of rows between blank rows', () => {
    expect(speech.buildSpeechChunks(PAGE_TEXT)).toEqual([
      'Page 302 weather',
      'Today',
      'Karachi Monday 30 November. Temperature: 28 degrees Celsius',
      'Source: Open-Meteo, updated 1:34 PM UTC',
      'Previous, page 300. Page 100. Next, page 303.',
    ]);
  });

  it('gives no chunks for an empty page', () => {
    expect(speech.buildSpeechChunks('')).toEqual([]);
    expect(speech.buildSpeechChunks('\n\n\n')).toEqual([]);
    expect(speech.buildSpeechChunks(undefined)).toEqual([]);
  });

  it('treats several blank rows in a row as one break', () => {
    expect(speech.buildSpeechChunks('P100 INDEX\n\n\n\nOne\n\n\nTwo')).toEqual(['Page 100 index', 'One', 'Two']);
  });

  it('joins a sentence that wraps onto the next row with a space', () => {
    expect(speech.buildSpeechChunks('P101 HELP\n\nPress the button to hear\nthe page read out loud.'))
      .toEqual(['Page 101 help', 'Press the button to hear the page read out loud.']);
  });

  it('builds the chunks from real rendered rows, with art and blanks as breaks', () => {
    const page = JSON.parse(readFileSync(join(PAGES_DIR, '310.json'), 'utf8'));
    const rows = [{ text: ' P310  WORLD WEATHER  14:03:21' }, ...page.rows.slice(1).map(r => ({ text: r.text }))];
    const chunks = speech.buildSpeechChunks(renderer.speakableRows(rows, false));
    expect(chunks[0]).toBe('Page 310 world weather');
    expect(chunks.length).toBeGreaterThan(5);
    expect(chunks[chunks.length - 1]).toMatch(/^Previous, page 303\. Page 100\. Next, page 311\.$/);
    expect(chunks.some(c => /[─█▓▒░◄►]/.test(c))).toBe(false);
  });
});

describe('speakableRows keeps block breaks', () => {
  it('turns blank and art-only rows into one empty line, trimmed at the ends', () => {
    const rows = ['', ' P100 INDEX', '', ' ░░██░░ ', '', ' Hello', ' World', '', ''].map(text => ({ text }));
    expect(renderer.speakableRows(rows, false)).toBe('P100 INDEX\n\nHello\nWorld');
  });
});

describe('speak() queue', () => {
  it('hands the engine one chunk at a time, at rate 0.92', () => {
    speech.speak(PAGE_TEXT);
    expect(engine.queue.map(u => u.text)).toEqual(['Page 302 weather']);
    expect(engine.queue[0].rate).toBe(0.92);
    expect(speech.SPEECH_RATE).toBe(0.92);
    finishLast();
    expect(engine.queue.map(u => u.text)).toEqual(['Page 302 weather', 'Today']);
  });

  it('speaks every chunk in order, then is no longer active', () => {
    speech.speak(PAGE_TEXT);
    for (let i = 0; i < 4; i++) finishLast();
    expect(engine.queue.map(u => u.text)).toEqual(speech.buildSpeechChunks(PAGE_TEXT));
    expect(speech.isActive()).toBe(true);
    finishLast();
    expect(speech.isActive()).toBe(false);
  });

  it('stop() cancels the engine and drops the rest of the queue', () => {
    speech.speak(PAGE_TEXT);
    const first = engine.queue[0];
    speech.stop();
    expect(engine.cancels).toBeGreaterThan(0);
    expect(speech.isActive()).toBe(false);
    first.onend();                       // a late "end" from the cancelled chunk
    expect(engine.queue).toHaveLength(1);
  });

  it('a new page never leaves old chunks queued', () => {
    speech.speak(PAGE_TEXT);
    const old = engine.queue[0];
    speech.speak('P100 INDEX\n\nNew page text');
    old.onend();                         // the old run must not continue
    expect(engine.queue.map(u => u.text)).toEqual(['Page 302 weather', 'Page 100 index']);
    finishLast();
    expect(engine.queue.map(u => u.text)).toEqual(['Page 302 weather', 'Page 100 index', 'New page text']);
  });

  it('a cancel error ends the run; another error moves on to the next chunk', () => {
    speech.speak(PAGE_TEXT);
    engine.queue[0].onerror({ error: 'synthesis-failed' });
    expect(engine.queue).toHaveLength(2);
    engine.queue[1].onerror({ error: 'interrupted' });
    expect(engine.queue).toHaveLength(2);
  });

  it('an empty page speaks nothing and is not active', () => {
    speech.speak('');
    expect(engine.queue).toHaveLength(0);
    expect(speech.isActive()).toBe(false);
  });
});
