/* App shell only. Cross-origin requests (Google sign-in, Drive, analytics) are not touched. */
var CACHE = 'kanji-learning-v1';
var SHELL = [
  './',
  './index.html',
  './favicon.svg',
  './manifest.webmanifest',
  './icon-192.png',
  './icon-512.png',
  './icon-maskable-192.png',
  './icon-maskable-512.png',
  './apple-touch-icon.png',
  './data/kanji.json'
];

self.addEventListener('install', function (event) {
  event.waitUntil(caches.open(CACHE).then(function (cache) { return cache.addAll(SHELL); }).then(function () { return self.skipWaiting(); }));
});

self.addEventListener('activate', function (event) {
  event.waitUntil(caches.keys().then(function (keys) {
    return Promise.all(keys.filter(function (k) { return k !== CACHE; }).map(function (k) { return caches.delete(k); }));
  }).then(function () { return self.clients.claim(); }));
});

function isShell(url) {
  var p = url.pathname;
  if (p.endsWith('/') || p.endsWith('/index.html')) return true;
  if (/\/data\/kanji\.json$/.test(p)) return true;
  return /\.(?:js|css|svg|png|webmanifest)$/.test(p);
}

function fromCache(req) {
  return caches.match(req).then(function (hit) {
    if (hit) return hit;
    if (req.mode === 'navigate') return caches.match('./index.html');
    return new Response('', { status: 504, statusText: 'Offline' });
  });
}

function networkFirst(req) {
  var timed = new Promise(function (_, reject) { setTimeout(function () { reject(new Error('timeout')); }, 4000); });
  return Promise.race([fetch(req), timed]).then(function (res) {
    if (res && res.status === 200 && res.type === 'basic') {
      var copy = res.clone();
      caches.open(CACHE).then(function (cache) { cache.put(req, copy); });
    }
    return res;
  }).catch(function () { return fromCache(req); });
}

self.addEventListener('fetch', function (event) {
  var req = event.request;
  if (req.method !== 'GET') return;
  var url;
  try { url = new URL(req.url); } catch (e) { return; }
  if (url.origin !== self.location.origin) return;
  if (req.mode !== 'navigate' && !isShell(url)) return;
  event.respondWith(networkFirst(req));
});
