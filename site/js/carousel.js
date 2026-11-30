/**
 * carousel.js — pure playlist stepping for PLAY (carousel mode).
 *
 * The router owns the timer and stops the carousel on any key press,
 * tap, click or manual navigation; this module only says which page
 * comes next.
 *
 * Module boundary: imports nothing.
 */

/** Main pages, in the order the carousel shows them. */
export const PLAYLIST = [100, 200, 302, 310, 300, 401, 501, 600];

/** Seconds on each page. */
export const CAROUSEL_INTERVAL_MS = 8000;

/**
 * The page after `current` in the playlist, wrapping round at the end.
 * A page that is not in the playlist leads to the first page.
 *
 * @param {number[]} playlist
 * @param {number} current
 * @returns {number}
 */
export function nextInPlaylist(playlist, current) {
  if (!Array.isArray(playlist) || playlist.length === 0) throw new Error('empty playlist');
  const i = playlist.indexOf(current);
  return i < 0 ? playlist[0] : playlist[(i + 1) % playlist.length];
}
