/**
 * sw.js — ReCeefax service worker
 *
 * Two-strategy caching:
 *   App shell (HTML, CSS, JS, manifest, icons) → cache-first
 *   Page JSON (data/pages/*.json)              → stale-while-revalidate
 *
 * On install  : pre-cache everything listed in SHELL_ASSETS + PAGE_ASSETS.
 * On activate : delete any cache whose name doesn't match CACHE_NAME.
 * On fetch    : serve from cache strategy; fall back to network, then cache.
 *
 * No external libraries. No ES module syntax (broadest SW support).
 */

var CACHE_NAME = 'receefax-v13';

// All asset paths are relative to this script's location, so the site works
// at the domain root and under a subpath such as /receefax/.

// App shell — served cache-first, never stale
var SHELL_ASSETS = [
  './',
  './index.html',
  './manifest.json',
  './css/teletext.css',
  './js/main.js',
  './js/router.js',
  './js/renderer.js',
  './js/speech.js',
  './js/local-weather.js',
  './js/search.js',
  './js/carousel.js',
  './icons/icon-192.png',
  './icons/icon-512.png',
];

// Page data — stale-while-revalidate.
// P311 (your weather) is built in the browser and has no JSON file,
// so it is deliberately not listed. Its live Open-Meteo request is
// cross-origin, which the fetch handler below never caches.
var PAGE_ASSETS = [
  './data/pages/100.json',
  './data/pages/101.json',
  './data/pages/102.json',
  './data/pages/200.json',
  './data/pages/201.json',
  './data/pages/202.json',
  './data/pages/203.json',
  './data/pages/204.json',
  './data/pages/205.json',
  './data/pages/206.json',
  './data/pages/300.json',
  './data/pages/301.json',
  './data/pages/302.json',
  './data/pages/303.json',
  './data/pages/304.json',
  './data/pages/305.json',
  './data/pages/306.json',
  './data/pages/307.json',
  './data/pages/308.json',
  './data/pages/310.json',
  './data/pages/400.json',
  './data/pages/401.json',
  './data/pages/402.json',
  './data/pages/403.json',
  './data/pages/404.json',
  './data/pages/500.json',
  './data/pages/501.json',
  './data/pages/502.json',
  './data/pages/600.json',
];

var ALL_PRECACHE = SHELL_ASSETS.concat(PAGE_ASSETS);

// ── Install ───────────────────────────────────────────────────

self.addEventListener('install', function (event) {
  event.waitUntil(
    caches.open(CACHE_NAME).then(function (cache) {
      // Cache all assets; ignore individual failures so a missing
      // icon doesn't abort the entire install.
      return Promise.allSettled(
        ALL_PRECACHE.map(function (url) {
          return cache.add(url).catch(function (err) {
            console.warn('[SW] Failed to cache ' + url + ': ' + err.message);
          });
        })
      );
    }).then(function () {
      // Skip waiting so the new SW activates immediately on first install.
      return self.skipWaiting();
    })
  );
});

// ── Activate ──────────────────────────────────────────────────

self.addEventListener('activate', function (event) {
  event.waitUntil(
    caches.keys().then(function (keys) {
      return Promise.all(
        keys.filter(function (key) {
          return key !== CACHE_NAME;
        }).map(function (key) {
          console.log('[SW] Deleting old cache: ' + key);
          return caches.delete(key);
        })
      );
    }).then(function () {
      // Claim all existing clients so they use this SW immediately.
      return self.clients.claim();
    })
  );
});

// ── Fetch ─────────────────────────────────────────────────────

self.addEventListener('fetch', function (event) {
  var url = new URL(event.request.url);

  // Only handle same-origin GET requests
  if (event.request.method !== 'GET' || url.origin !== self.location.origin) {
    return;
  }

  var pagesPath = new URL('data/pages/', self.registration.scope).pathname;
  var isPageJson = url.pathname.startsWith(pagesPath) &&
                   url.pathname.endsWith('.json');

  if (isPageJson) {
    // Stale-while-revalidate for page data
    event.respondWith(staleWhileRevalidate(event.request));
  } else {
    // Cache-first for app shell
    event.respondWith(cacheFirst(event.request));
  }
});

// ── Strategies ────────────────────────────────────────────────

/**
 * Cache-first: return cached response immediately if available,
 * otherwise fetch from network and cache the result.
 */
function cacheFirst(request) {
  return caches.open(CACHE_NAME).then(function (cache) {
    return cache.match(request).then(function (cached) {
      if (cached) return cached;
      return fetch(request).then(function (response) {
        if (response && response.ok) {
          cache.put(request, response.clone());
        }
        return response;
      }).catch(function () {
        // Network failed and nothing cached — return a simple offline page
        // for navigation requests, nothing for sub-resources.
        if (request.mode === 'navigate') {
          return cache.match('./index.html');
        }
        return new Response('', { status: 503, statusText: 'Offline' });
      });
    });
  });
}

/**
 * Stale-while-revalidate: return cached response immediately,
 * and in the background fetch a fresh copy and update the cache.
 * Falls back to network if nothing is cached.
 */
function staleWhileRevalidate(request) {
  return caches.open(CACHE_NAME).then(function (cache) {
    return cache.match(request).then(function (cached) {
      var networkFetch = fetch(request).then(function (response) {
        if (response && response.ok) {
          cache.put(request, response.clone());
        }
        return response;
      }).catch(function () {
        // Network failed — cached response (if any) already returned
        return null;
      });

      // Return cached immediately, or wait for network if nothing cached
      return cached || networkFetch;
    });
  });
}
