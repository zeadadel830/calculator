/* Every deploy gets a new cache name, so the old cache is dropped on activate.
   The page shell is always fetched from the network with cache:no-store, so a
   phone that has the app on its home screen still picks up a new build. */
var CACHE = 'calc-v5';
var ASSETS = ['./', './index.html', './app.js?v=5', './parser.js?v=5', './manifest.webmanifest?v=5'];

self.addEventListener('install', function (e) {
  self.skipWaiting();
  e.waitUntil(caches.open(CACHE).then(function (c) { return c.addAll(ASSETS); }).catch(function () {}));
});

self.addEventListener('activate', function (e) {
  e.waitUntil(
    caches.keys().then(function (keys) {
      return Promise.all(keys.filter(function (k) { return k !== CACHE; }).map(function (k) { return caches.delete(k); }));
    }).then(function () { return self.clients.claim(); })
  );
});

self.addEventListener('fetch', function (e) {
  if (e.request.method !== 'GET') return;
  var isNav = e.request.mode === 'navigate';
  var req = e.request;
  if (isNav) {
    try { req = new Request(e.request.url, { cache: 'no-store', credentials: 'same-origin' }); } catch (err) { req = e.request; }
  }
  e.respondWith(
    fetch(req).then(function (r) {
      var copy = r.clone();
      caches.open(CACHE).then(function (c) { c.put(e.request, copy); }).catch(function () {});
      return r;
    }).catch(function () {
      return caches.match(e.request).then(function (m) {
        return m || caches.match('./index.html');
      });
    })
  );
});
