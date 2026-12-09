/* Zhú service worker: the app shell and lessons work offline.
   Bump CACHE when you change any file below so phones pick up the new version. */
var CACHE = 'zhu-v14';
var SHELL = [
  './', 'index.html', 'manifest.webmanifest', 'icons/icon.svg',
  'css/app.css',
  'js/config.js', 'js/pinyin.js', 'js/speech.js', 'js/store.js', 'js/app.js', 'js/lesson.js',
  'data/course.json'
];

self.addEventListener('install', function (e) {
  e.waitUntil(caches.open(CACHE).then(function (c) { return c.addAll(SHELL); }).then(function () { return self.skipWaiting(); }));
});

self.addEventListener('activate', function (e) {
  e.waitUntil(caches.keys().then(function (keys) {
    return Promise.all(keys.filter(function (k) { return k !== CACHE; }).map(function (k) { return caches.delete(k); }));
  }).then(function () { return self.clients.claim(); }));
});

self.addEventListener('fetch', function (e) {
  var req = e.request;
  if (req.method !== 'GET') return;
  var url = new URL(req.url);
  // Never cache the Apps Script API: the app keeps its own copy of the lessons.
  if (/script\.google(usercontent)?\.com/.test(url.host)) return;

  // Fonts, stroke data and the stroke library: cache first, they never change.
  if (/fonts\.(googleapis|gstatic)\.com|cdn\.jsdelivr\.net/.test(url.host)) {
    e.respondWith(caches.open(CACHE + '-ext').then(function (c) {
      return c.match(req).then(function (hit) {
        return hit || fetch(req).then(function (res) { if (res.ok || res.type === 'opaque') c.put(req, res.clone()); return res; });
      });
    }));
    return;
  }

  // App files: network first so updates show up, cache when offline.
  if (url.origin === location.origin) {
    e.respondWith(fetch(req).then(function (res) {
      if (res.ok) { var copy = res.clone(); caches.open(CACHE).then(function (c) { c.put(req, copy); }); }
      return res;
    }).catch(function () {
      return caches.match(req).then(function (hit) { return hit || caches.match('index.html'); });
    }));
  }
});
