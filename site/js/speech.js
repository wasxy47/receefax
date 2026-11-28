/**
 * speech.js — ReCeefax read-aloud wrapper
 *
 * Wraps window.SpeechSynthesis. No third-party library.
 * Exports: speak(text), stop(), toggle(frameEl), isActive()
 *
 * Module boundary: imports nothing.
 */

// ── State ────────────────────────────────────────────────────

let _active = false;

// ── Feature detection ────────────────────────────────────────

function supported() {
  return 'speechSynthesis' in window;
}

// ── Public API ───────────────────────────────────────────────

/**
 * Read `text` aloud from the beginning.
 * Cancels any in-progress utterance first.
 *
 * @param {string} text — newline-separated rows
 */
export function speak(text) {
  if (!supported()) return;
  window.speechSynthesis.cancel();

  const lines = text
    .split('\n')
    .map(l => l.trim())
    .filter(Boolean);

  lines.forEach(line => {
    const utterance = new SpeechSynthesisUtterance(line);
    utterance.lang = 'en-GB';
    utterance.rate = 0.95;
    window.speechSynthesis.speak(utterance);
  });

  _active = true;
}

/**
 * Stop any in-progress speech.
 */
export function stop() {
  if (!supported()) return;
  window.speechSynthesis.cancel();
  _active = false;
}

/**
 * Toggle read-aloud. If currently speaking, stop.
 * If stopped, extract text from frameEl and speak.
 *
 * @param {string} text — plain text from extractPlainText()
 */
export function toggle(text) {
  if (!supported()) return;
  if (_active) {
    stop();
  } else {
    speak(text);
  }
}

/**
 * Returns true if speech is currently active.
 *
 * @returns {boolean}
 */
export function isActive() {
  return _active && supported() && window.speechSynthesis.speaking;
}
