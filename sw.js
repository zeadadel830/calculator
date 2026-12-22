/* الآلة الحاسبة بقت صفحة واحدة فيها كل حاجة. الـworker ده بيحفظ نسخة منها بس،
   فالتطبيق بيفتح من غير نت بعد أول فتح، والنسخة بتتحدث في الخلفية.

   - التنقل: النسخة المحفوظة بترد على طول (ده اللي بيخلي الفتح فوري على الموبايل)،
     وفي نفس الوقت بنجيب نسخة جديدة في الخلفية تتحفظ للمرة الجاية.
   - ?__fresh بيتخطى الكاش خالص، عشان زرار التحديث يجيب النسخة الجديدة على طول.
   - لو مفيش نسخة محفوظة، بنستخدم رد الشبكة ونحفظه.
   - مش بنختلق رد: لو مفيش كاش ومفيش نت، المتصفح بيوري صفحته هو — مش شاشة فاضية. */
var VERSION = 'v26';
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
  e.waitUntil(caches.open(CACHE).then(precache).then(function (c) {
    return caches.open(CACHE).then(function (cc) { markChecked(cc); });
  }));
});

self.addEventListener('activate', function (e) {
  e.waitUntil(
    caches.keys().then(function (keys) {
      return Promise.all(keys.filter(function (k) { return k !== CACHE; })
        .map(function (k) { return caches.delete(k); }));
    }).then(function () { return self.clients.claim(); })
  );
});

/* آخر مرة نزّلنا الصفحة من الشبكة — عشان مش نسحبها مع كل فتحة */
var CHECK_KEY = './__checked';
var RECHECK_MS = 30 * 60 * 1000;

function freshEnough(c) {
  return c.match(CHECK_KEY, { ignoreSearch: true }).then(function (hit) {
    if (!hit) return false;
    return hit.text().then(function (t) {
      var last = Number(t) || 0;
      return last > 0 && (Date.now() - last) < RECHECK_MS;
    });
  }).catch(function () { return false; });
}

function markChecked(c) {
  try { c.put(CHECK_KEY, new Response(String(Date.now()))).catch(function () {}); } catch (e) {}
}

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
        // من غير كاش: لازم نجيبها من الشبكة
        if (!hit) {
          return fetch(new Request(PAGE, { cache: 'no-cache', credentials: 'same-origin' }))
            .then(function (r) { store(r); markChecked(c); return r; })
            .catch(function () { return Response.error(); });
        }
        // معانا نسخة محفوظة: بنرد بيها على طول. مش بننزّل الصفحة كلها كل مرة —
        // كده كل فتحة كانت بتسحب ١٠٠ كيلو على الفاضي. بنراجع كل ٣٠ دقيقة بس،
        // وزرار التحديث (?__fresh) لسه بيجيب أحدث نسخة على طول.
        return freshEnough(c).then(function (ok) {
          if (ok) return hit;
          return fetch(new Request(PAGE, { cache: 'no-cache', credentials: 'same-origin' }))
            .then(function (r) { store(r); markChecked(c); return hit; })
            .catch(function () { return hit; });
        });
      });
    })
  );
});
