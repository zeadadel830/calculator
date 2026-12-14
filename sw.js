/* The app is a handful of static files with no server behind it, so it must open and
   calculate with the network completely gone. Every deploy gets a new cache name, so the
   previous build is dropped on activate.

   - Navigation: the network is tried first (a new build is picked up as soon as it is
     deployed), but only for 2.5s; after that, or if it fails, the cached page is served.
   - Everything else: the cache answers instantly and the network refreshes it in the
     background, so the second open is instant and offline is the same as online. */
var VERSION = 'v12';
var V = VERSION.replace(/^v/, '');
var CACHE = 'calc-' + VERSION;
var ASSETS = [
  './',
  './index.html',
  './app.js?v=' + V,
  './parser.js?v=' + V,
  './manifest.webmanifest?v=' + V
];

self.addEventListener('install', function (e) {
  e.waitUntil(
    caches.open(CACHE).then(function (c) {
      // one missing file must never leave the whole app uncached
      return Promise.all(ASSETS.map(function (url) {
        return fetch(new Request(url, { cache: 'reload' })).then(function (r) {
          if (r && (r.ok || r.type === 'opaque')) return c.put(url, r);
        }).catch(function () {});
      }));
    }).then(function () { return self.skipWaiting(); })
  );
});

self.addEventListener('activate', function (e) {
  e.waitUntil(
    caches.keys().then(function (keys) {
      return Promise.all(keys.filter(function (k) { return k !== CACHE; }).map(function (k) { return caches.delete(k); }));
    }).then(function () { return self.clients.claim(); })
  );
});

function cached(request) {
  return caches.open(CACHE).then(function (c) {
    return c.match(request, { ignoreSearch: true });
  });
}

function shell() {
  return caches.open(CACHE).then(function (c) {
    return c.match('./index.html', { ignoreSearch: true }).then(function (m) {
      return m || c.match('./', { ignoreSearch: true });
    });
  });
}

function put(request, response) {
  try {
    var copy = response.clone();
    caches.open(CACHE).then(function (c) { c.put(request, copy); }).catch(function () {});
  } catch (e) {}
}

self.addEventListener('fetch', function (e) {
  var req = e.request;
  if (req.method !== 'GET') return;
  var url;
  try { url = new URL(req.url); } catch (err) { return; }
  if (url.origin !== self.location.origin) return;

  // فحص النسخة الجديدة لازم يروح للنت على طول، مش للكاش
  if (url.searchParams.has('__fresh')) {
    e.respondWith(
      fetch(new Request(req.url, { cache: 'no-store', credentials: 'same-origin' })).catch(function () {
        return cached(req).then(function (m) { return m || Response.error(); });
      })
    );
    return;
  }

  if (req.mode === 'navigate') {
    var fresh;
    try { fresh = new Request(req.url, { cache: 'no-store', credentials: 'same-origin' }); } catch (err) { fresh = req; }
    e.respondWith(new Promise(function (resolve) {
      var settled = false;
      function fromCache() {
        if (settled) return;
        settled = true;
        cached(req).then(function (m) { return m || shell(); }).then(function (m) {
          resolve(m || Response.error());
        });
      }
      var timer = setTimeout(fromCache, 2500);
      fetch(fresh).then(function (r) {
        if (settled) { put(req, r); return; }
        settled = true;
        clearTimeout(timer);
        put(req, r);
        resolve(r);
      }).catch(function () {
        clearTimeout(timer);
        fromCache();
      });
    }));
    return;
  }

  e.respondWith(
    cached(req).then(function (hit) {
      var net = fetch(req).then(function (r) {
        if (r && r.ok) put(req, r);
        return r;
      });
      if (hit) { net.catch(function () {}); return hit; }
      return net.catch(function () { return Response.error(); });
    })
  );
});
