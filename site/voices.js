/**
 * voices.js — developer voice test page (site/voices.html).
 *
 * Lists every English voice from speechSynthesis.getVoices(), with its
 * exact name and language, and a button that speaks one fixed sample
 * with that voice at the app's rate. Voices load asynchronously in most
 * browsers, so the list is rebuilt on every "voiceschanged" event and,
 * for browsers that never fire it, polled for a few seconds.
 *
 * Nothing is stored. The app keeps its own automatic choice (pickVoice
 * in js/speech.js), shown here for comparison.
 */

import { pickVoice } from './js/speech.js';

export const SAMPLE =
  'Page 302. Weather in Karachi. Temperature: 31 degrees Celsius. ' +
  'Updated: 2:30 PM. Page 310, world weather.';
export const RATE = 0.92;

const synth = 'speechSynthesis' in window ? window.speechSynthesis : null;
const $ = id => document.getElementById(id);

function englishVoices() {
  return (synth ? synth.getVoices() : [])
    .filter(v => /^en([-_]|$)/i.test(v.lang || ''))
    .sort((a, b) => a.lang.localeCompare(b.lang) || a.name.localeCompare(b.name));
}

function speakWith(voice) {
  synth.cancel();
  const u = new SpeechSynthesisUtterance(SAMPLE);
  u.voice = voice;
  u.lang = voice.lang;
  u.rate = RATE;
  u.onstart = () => synth.resume();       // same Android fix as the app
  synth.speak(u);
  synth.resume();
}

let shown = -1;
function render() {
  if (!synth) {
    $('status').textContent = 'This browser has no speech synthesis.';
    return;
  }
  const voices = englishVoices();
  if (voices.length === shown) return;     // nothing new
  shown = voices.length;

  const all = synth.getVoices().length;
  $('status').textContent = `${voices.length} English voices (of ${all} voices on this device).`;
  const chosen = pickVoice(synth.getVoices());
  $('app-choice').textContent = chosen
    ? `The app currently picks: ${chosen.name} (${chosen.lang})`
    : 'The app currently picks: the browser default (no voices loaded yet).';

  const body = $('voices');
  body.textContent = '';
  voices.forEach((v, i) => {
    const tr = document.createElement('tr');
    const cells = [String(i + 1), v.name, v.lang, v.localService ? 'yes' : 'no', v.default ? 'yes' : ''];
    for (const text of cells) {
      const td = document.createElement('td');
      td.textContent = text;
      tr.appendChild(td);
    }
    const td = document.createElement('td');
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.textContent = 'Speak sample';
    btn.setAttribute('aria-label', `Speak sample with ${v.name}`);
    btn.addEventListener('click', () => speakWith(v));
    td.appendChild(btn);
    tr.appendChild(td);
    body.appendChild(tr);
  });
}

$('sample').textContent = SAMPLE;
$('stop').addEventListener('click', () => synth && synth.cancel());
if (synth) {
  synth.addEventListener('voiceschanged', render);
  // Some browsers never fire voiceschanged: poll for 5 seconds as well
  let tries = 0;
  const poll = setInterval(() => { render(); if (++tries >= 10) clearInterval(poll); }, 500);
}
render();
