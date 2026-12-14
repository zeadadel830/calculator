/* الآلة الحاسبة بقت صفحة واحدة فيها كل حاجة. الـworker ده بيحفظ نسخة منها بس،
   فالتطبيق بيفتح من غير نت بعد أول فتح، والنسخة بتتحدث في الخلفية.

   - التنقل: النسخة المحفوظة بترد على طول (ده اللي بيخلي الفتح فوري على الموبايل)،
     وفي نفس الوقت بنجيب نسخة جديدة في الخلفية تتحفظ للمرة الجاية.
   - ?__fresh بيتخطى الكاش خالص، عشان زرار التحديث يجيب النسخة الجديدة على طول.
   - لو مفيش نسخة محفوظة، بنستخدم رد الشبكة ونحفظه.
   - مش بنختلق رد: لو مفيش كاش ومفيش نت، المتصفح بيوري صفحته هو — مش شاشة فاضية. */
var VERSION = 'v14';
var CACHE = 'calc-' + VERSION;
var PAGE = './';

self.addEventListener('install', function (e) {
  self.skipWaiting();
  e.waitUntil(
    caches.open(CACHE).then(function (c) {
      // revalidate: عادةً 304 بحجم ~200 بايت، مش تحميل الصفحة تاني
      return fetch(new Request(PAGE, { cache: 'no-cache' })).then(function (r) {
        if (r && r.ok) return c.put(PAGE, r);
      }).catch(function () {});
    })
  );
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
    caches.open(CACHE).then(function (c) { c.put(PAGE, copy); }).catch(function () {});
  } catch (err) {}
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
      return c.match(PAGE).then(function (hit) {
        var net = fetch(new Request(PAGE, { cache: 'no-cache', credentials: 'same-origin' }))
          .then(function (r) { store(r); return r; })
          .catch(function () { return null; });
        if (hit) { net.catch(function () {}); return hit; }
        return net.then(function (r) { return r || Response.error(); });
      });
    })
  );
});
