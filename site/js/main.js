/**
 * main.js — ReCeefax entry point
 *
 * Single external module loaded by index.html.
 * Registers the service worker and initialises the router.
 */

import { init } from './router.js';

// ── Service worker registration ───────────────────────────────

if ('serviceWorker' in navigator) {
  // sw.js sits next to index.html. Relative URL + scope so the site works
  // from the domain root and from a subpath such as /receefax/.
  navigator.serviceWorker.register('./sw.js', { scope: './' })
    .then(function (reg) {
      // If a waiting SW is found (new version), tell it to activate immediately.
      if (reg.waiting) {
        reg.waiting.postMessage({ type: 'SKIP_WAITING' });
      }
      reg.addEventListener('updatefound', function () {
        var newWorker = reg.installing;
        if (newWorker) {
          newWorker.addEventListener('statechange', function () {
            if (newWorker.state === 'installed' && navigator.serviceWorker.controller) {
              // New content available — SW will serve it on next navigation.
              console.log('[SW] Update available; will serve on next load.');
            }
          });
        }
      });
    })
    .catch(function (err) {
      // Registration failure is non-fatal — site still works online.
      console.warn('[SW] Registration failed:', err);
    });
}

// ── App init ─────────────────────────────────────────────────

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', init);
} else {
  init();
}
