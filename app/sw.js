/* عامل الخدمة: التطبيق والمنيو بيفتحوا من غير نت، والطلبات محتاجة نت. */
var V = "lokma-v11";
var SHELL = [
  "./",
  "./index.html",
  "./app.css",
  "./app.js",
  "./qrcode.js",
  "./manifest.webmanifest",
  "./icons/icon-192.png",
  "./icons/icon-512.png",
  "../data.json"
];

self.addEventListener("install", function (e) {
  e.waitUntil(
    caches.open(V).then(function (c) {
      return c.addAll(SHELL).catch(function () {});
    }).then(function () { return self.skipWaiting(); })
  );
});

self.addEventListener("activate", function (e) {
  e.waitUntil(
    caches.keys().then(function (keys) {
      return Promise.all(keys.map(function (k) { return k === V ? null : caches.delete(k); }));
    }).then(function () { return self.clients.claim(); })
  );
});

function isStatic(url) {
  return /\.(css|js|png|jpg|jpeg|webp|svg|woff2|json|webmanifest)$/.test(url.pathname);
}

self.addEventListener("fetch", function (e) {
  var req = e.request;
  if (req.method !== "GET") return;
  var url = new URL(req.url);

  /* الداتابيز: نت بس */
  if (url.hostname.indexOf("supabase") >= 0) return;

  if (url.origin !== location.origin) return;

  /* المنيو: أحدث نسخة من الشبكة، ولو النت وقع نرجع للمخزّن */
  if (url.pathname.indexOf("data.json") >= 0) {
    e.respondWith(
      fetch(req).then(function (r) {
        var copy = r.clone();
        caches.open(V).then(function (c) { c.put(req, copy); });
        return r;
      }).catch(function () {
        return caches.match(req).then(function (m) { return m || caches.match("../data.json"); });
      })
    );
    return;
  }

  /* ملفات التطبيق: أحدث نسخة من الشبكة الأول، ولو النت وقع من الكاش */
  if (/\.(css|js|webmanifest)$/.test(url.pathname) || url.pathname.endsWith("/app/")) {
    e.respondWith(
      fetch(req).then(function (r) {
        var copy = r.clone();
        caches.open(V).then(function (c) { c.put(req, copy); });
        return r;
      }).catch(function () {
        return caches.match(req).then(function (m) { return m || caches.match("./index.html"); });
      })
    );
    return;
  }

  if (isStatic(url)) {
    e.respondWith(
      caches.match(req).then(function (hit) {
        if (hit) {
          fetch(req).then(function (r) {
            if (r && r.ok) caches.open(V).then(function (c) { c.put(req, r); });
          }).catch(function () {});
          return hit;
        }
        return fetch(req).then(function (r) {
          if (r && r.ok) {
            var copy = r.clone();
            caches.open(V).then(function (c) { c.put(req, copy); });
          }
          return r;
        }).catch(function () { return caches.match("./index.html"); });
      })
    );
    return;
  }

  /* صفحات: من الكاش ولو مش موجودة من الشبكة */
  e.respondWith(
    fetch(req).catch(function () { return caches.match("./index.html"); })
  );
});
