// Bump C on every release. New build, new C. (Release checklist item.)
var C = "mb-v28-2";
self.addEventListener("install", function () { self.skipWaiting(); });
self.addEventListener("activate", function (e) {
  e.waitUntil(caches.keys().then(function (ks) {
    return Promise.all(ks.filter(function (k) { return k !== C; }).map(function (k) { return caches.delete(k); }));
  }).then(function () { return self.clients.claim(); }));
});
function put(req, res) { var c = res.clone(); caches.open(C).then(function (k) { k.put(req, c); }); return res; }
self.addEventListener("fetch", function (e) {
  var req = e.request, u = new URL(req.url);
  if (req.method !== "GET" || u.origin !== location.origin) return;
  if (req.mode === "navigate" || /\.html$/.test(u.pathname) || u.pathname === "/") {
    e.respondWith(fetch(req).then(function (r) { return put(req, r); }).catch(function () { return caches.match(req); }));
    return;
  }
  if (/voices\.js$|\.png$|\.webp$/.test(u.pathname)) {
    e.respondWith(caches.match(req).then(function (m) {
      var net = fetch(req).then(function (r) { return put(req, r); }).catch(function () { return m; });
      return m || net;
    }));
  }
});
