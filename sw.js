/* 카드스튜디오 서비스 워커 — 네트워크 우선(캐시 무시), 실패 시 캐시 (앱 셸만) */
const CACHE = 'cardstudio-v4';
const ASSETS = [
  './',
  './index.html',
  './assets/app.css',
  './assets/store.js',
  './assets/engine.js',
  './assets/render.js',
  './assets/scrape.js',
  './assets/ai.js',
  './assets/app.js',
  './assets/vendor/html2canvas.min.js',
  './manifest.webmanifest',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/apple-touch-icon.png',
];

self.addEventListener('install', event => {
  event.waitUntil(
    caches.open(CACHE).then(c => c.addAll(ASSETS)).then(() => self.skipWaiting()).catch(() => self.skipWaiting())
  );
});

self.addEventListener('activate', event => {
  event.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', event => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return; // 외부 CDN·API 는 그대로 통과

  event.respondWith(
    // cache:'no-store' 로 HTTP 캐시까지 건너뛰고 항상 최신 파일을 받아온다 (배포 직후 즉시 반영)
    fetch(req, { cache: 'no-store' })
      .then(res => {
        const copy = res.clone();
        caches.open(CACHE).then(c => c.put(req, copy)).catch(() => {});
        return res;
      })
      .catch(() => caches.match(req, { ignoreSearch: true }).then(hit => hit || caches.match('./index.html')))
  );
});
