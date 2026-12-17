/* الآلة الحاسبة بقت صفحة واحدة فيها كل حاجة. الـworker ده بيحفظ نسخة منها بس،
   فالتطبيق بيفتح من غير نت بعد أول فتح، والنسخة بتتحدث في الخلفية.

   - التنقل: النسخة المحفوظة بترد على طول (ده اللي بيخلي الفتح فوري على الموبايل)،
     وفي نفس الوقت بنجيب نسخة جديدة في الخلفية تتحفظ للمرة الجاية.
   - ?__fresh بيتخطى الكاش خالص، عشان زرار التحديث يجيب النسخة الجديدة على طول.
   - لو مفيش نسخة محفوظة، بنستخدم رد الشبكة ونحفظه.
   - مش بنختلق رد: لو مفيش كاش ومفيش نت، المتصفح بيوري صفحته هو — مش شاشة فاضية. */
var VERSION = 'v18';
var CACHE = 'calc-' + VERSION;
var PAGE = './';
var PAGE2 = './index.html';

function precache(c) {
  return Promise.all([PAGE, PAGE2].map(function (u) {
    return fetch(new Request(u, { cache: 'no-cache' })).then(function (r) {
      if (r && r.ok) return c.put(u, r);
    }).catch(function () {});
  }));
}

self.addEventListener('install', function (e) {
  self.skipWaiting();
  e.waitUntil(caches.open(CACHE).then(precache));
});

self.addEventListener('activate', function (e) {
  e.waitUntil(
    caches.keys().then(function (keys) {
      return Promise.all(keys.filter(function (k) { return k !== CACHE; })
        .map(function (k) { return caches.delete(k); }));
    }).then(function () { return self.clients.claim(); })
  );
});

function store(response) {
  try {
    if (!response || !response.ok) return;
    var copy = response.clone();
    caches.open(CACHE).then(function (c) {
      c.put(PAGE, copy.clone()).catch(function () {});
      c.put(PAGE2, copy).catch(function () {});
    }).catch(function () {});
  } catch (err) {}
}

/* النسخة المحفوظة ممكن تكون متسجلة على './' أو على './index.html' حسب اللينك اللي فتحه */
function fromCache(c) {
  return c.match(PAGE, { ignoreSearch: true }).then(function (hit) {
    return hit || c.match(PAGE2, { ignoreSearch: true });
  });
}

self.addEventListener('fetch', function (e) {
  var req = e.request;
  if (req.method !== 'GET') return;
  var url;
  try { url = new URL(req.url); } catch (err) { return; }
  if (url.origin !== self.location.origin) return;
  if (req.mode !== 'navigate') return;   // صفحة واحدة، مفيش أصول تانية تتحفظ

  if (url.searchParams.has('__fresh')) {
    e.respondWith(
      fetch(new Request(PAGE, { cache: 'no-store', credentials: 'same-origin' }))
        .then(function (r) { store(r); return r; })
    );
    return;
  }

  e.respondWith(
    caches.open(CACHE).then(function (c) {
      return fromCache(c).then(function (hit) {
        var net = fetch(new Request(PAGE, { cache: 'no-cache', credentials: 'same-origin' }))
          .then(function (r) { store(r); return r; })
          .catch(function () { return null; });
        if (hit) { net.catch(function () {}); return hit; }
        return net.then(function (r) { return r || Response.error(); });
      });
    })
  );
});
