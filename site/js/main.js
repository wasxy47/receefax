/**
 * main.js — ReCeefax entry point
 *
 * Single external module loaded by index.html.
 * Initialises the router when the DOM is ready.
 */

import { init } from './router.js';

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', init);
} else {
  init();
}
