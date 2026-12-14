/* Notesino service worker: makes the app installable and usable offline.
   The app is index.html plus styles.css and the scripts in js/ (no build
   step); their links carry ?v=<cache number>, so a new release never mixes a
   new page with old cached code. The "app shell" is those files plus the
   manifest and icons. The app page itself is network-first (see the fetch
   handler); everything else is stale-while-revalidate: served from cache
   immediately when available, while a fresh copy is fetched in the
   background and cached for next time. Bump CACHE_NAME whenever the shell list below
   changes, so old caches get cleaned up on activate. */
var CACHE_NAME = 'notesino-cache-v76';
var SHELL_URL = 'index.html';
var ASSET_V = '76';
var APP_SHELL = [
  SHELL_URL,
  'styles.css?v=' + ASSET_V,
  'js/01-language.js?v=' + ASSET_V, 'js/02-clean-start.js?v=' + ASSET_V, 'js/03-theme-boot.js?v=' + ASSET_V, 'js/04-icons.js?v=' + ASSET_V,
  'js/05-date-parser.js?v=' + ASSET_V, 'js/06-error-banner.js?v=' + ASSET_V, 'js/06-calculator.js?v=' + ASSET_V, 'js/07-app.js?v=' + ASSET_V, 'js/08-reminders.js?v=' + ASSET_V,
  'js/09-colour-picker.js?v=' + ASSET_V, 'js/10-i18n-sk.js?v=' + ASSET_V,
  'manifest.json',
  'privacy.html',
  'icons/icon-192.png',
  'icons/icon-512.png',
  'icons/icon-maskable-512.png',
  'icons/apple-touch-icon.png'
];

self.addEventListener('install', function(event) {
  event.waitUntil(
    caches.open(CACHE_NAME).then(function(cache) {
      /* Fetched one at a time (not Promise.all/cache.addAll) with the
         HTTP cache bypassed -- a burst of simultaneous requests has been
         observed to hand back a truncated body from at least one simple
         static server, which would otherwise get baked into the cache
         and served on every future load. Sequential + no-cache avoids
         that regardless of which server ends up hosting this. */
      return APP_SHELL.reduce(function(chain, url) {
        return chain.then(function() {
          return fetch(url, { cache: 'reload' })
            .then(function(response) { if (response && response.ok) return cache.put(url, response); })
            .catch(function() {});
        });
      }, Promise.resolve());
    }).then(function() { return self.skipWaiting(); })
  );
});

self.addEventListener('activate', function(event) {
  event.waitUntil(
    caches.keys()
      .then(function(keys) {
        return Promise.all(keys.filter(function(k) { return k !== CACHE_NAME; }).map(function(k) { return caches.delete(k); }));
      })
      .then(function() { return self.clients.claim(); })
  );
});

/* Real push notifications (see edupage-relay/'s push endpoints). The
   payload is plain JSON: { title, body }. Falls back to a generic title if
   the push arrives with no readable body (shouldn't normally happen, but a
   silently-dropped push is worse than a vague one). */
self.addEventListener('push', function(event) {
  var data = { title: 'Orbit', body: 'You have a new notification.' };
  try { if (event.data) data = event.data.json(); } catch (e) {}
  event.waitUntil(
    self.registration.showNotification(data.title || 'Orbit', {
      body: data.body || '',
      icon: 'icons/icon-192.png',
      badge: 'icons/icon-192.png',
      tag: data.tag || data.id || undefined
    })
  );
});

self.addEventListener('notificationclick', function(event) {
  event.notification.close();
  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(function(clients) {
      for (var i = 0; i < clients.length; i++) {
        if ('focus' in clients[i]) return clients[i].focus();
      }
      if (self.clients.openWindow) return self.clients.openWindow(SHELL_URL);
    })
  );
});

self.addEventListener('fetch', function(event) {
  if (event.request.method !== 'GET') return;
  /* Authenticated API reads (the relay's /timetable etc.) must always go to
     the network: caching them would hand back stale private data and, since
     the Cache API ignores request headers, could serve one account's
     response for another. */
  if (event.request.headers.has('Authorization')) return;
  /* Navigations may arrive as "/" or "/index.html" depending on how the
     app was launched (typed URL, home-screen icon, a bookmark) -- treat
     both as the same single shell cache entry instead of double-caching
     identical content under two keys. */
  var isNavigation = event.request.mode === 'navigate';
  var cacheKey = isNavigation ? SHELL_URL : event.request;

  /* The app itself (navigations and index.html) is network-first: a new
     release is used at once, and the cached copy is only for when there is
     no network (or it takes longer than a few seconds). Serving the cached
     page first meant a broken old release kept coming back after a fix. */
  var isShell = isNavigation || /\/index\.html$/.test(new URL(event.request.url).pathname);
  if (isShell) {
    event.respondWith(new Promise(function(resolve) {
      var done = false;
      var fallback = function() { caches.match(SHELL_URL).then(function(c) { if (!done) { done = true; resolve(c || fetch(event.request)); } }); };
      var timer = setTimeout(fallback, 4000);
      fetch(event.request, { cache: 'no-store' }).then(function(response) {
        if (response && response.ok) {
          var copy = response.clone();
          caches.open(CACHE_NAME).then(function(cache) { cache.put(SHELL_URL, copy); });
          clearTimeout(timer);
          if (!done) { done = true; resolve(response); }
        } else { clearTimeout(timer); fallback(); }
      }).catch(function() { clearTimeout(timer); fallback(); });
    }));
    return;
  }

  event.respondWith(
    caches.match(cacheKey).then(function(cached) {
      var networkFetch = fetch(event.request).then(function(response) {
        if (response && response.ok) {
          var copy = response.clone();
          caches.open(CACHE_NAME).then(function(cache) { cache.put(cacheKey, copy); });
        }
        return response;
      }).catch(function() { return cached; });
      return cached || networkFetch;
    })
  );
});
