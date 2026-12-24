/* تطبيق الشيخ عزالدين كشة — Service Worker
   - المحاضرات المحفوظة (Cache Storage) تُقدَّم من الكاش لتعمل دون إنترنت،
     بما فيها ملفات GitHub Releases المحفوظة كاستجابات معتمة (بلا CORS).
   - واجهة التطبيق والكتالوج: الشبكة أولًا، والكاش عند انقطاع الإنترنت. */
const AUDIO_CACHE = 'kasha-audio-v1';
const SHELL_CACHE = 'kasha-shell-v4';

self.addEventListener('install', e => {
  e.waitUntil(
    caches.open(SHELL_CACHE)
      .then(c => c.addAll(['./', './index.html']).catch(() => {}))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', e => {
  e.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys
        .filter(k => k !== AUDIO_CACHE && k !== SHELL_CACHE)
        .map(k => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);

  /* 1) محاضرة محفوظة؟ قدّمها من الكاش (نتجاهل ترويسة Range ونعيد الملف كاملًا) */
  e.respondWith((async () => {
    const audioCache = await caches.open(AUDIO_CACHE);
    const saved = await audioCache.match(req.url, { ignoreSearch: true });
    if (saved) return saved;

    /* 2) التنقل وواجهة التطبيق والكتالوج: شبكة أولًا ثم كاش */
    const isShell = req.mode === 'navigate' ||
      (url.origin === self.location.origin &&
        (url.pathname.endsWith('/') || url.pathname.endsWith('/index.html') ||
         url.pathname.endsWith('/data/catalog.json')));
    if (isShell) {
      try {
        const fresh = await fetch(req, { cache: 'no-store' });
        if (fresh && fresh.ok) {
          const shell = await caches.open(SHELL_CACHE);
          shell.put(req.mode === 'navigate' ? './index.html' : req, fresh.clone());
        }
        return fresh;
      } catch (err) {
        const shell = await caches.open(SHELL_CACHE);
        const cached = await shell.match(req.mode === 'navigate' ? './index.html' : req,
          { ignoreSearch: true });
        if (cached) return cached;
        throw err;
      }
    }

    /* 3) الباقي (بث مباشر، أغلفة…): الشبكة كما هي */
    return fetch(req);
  })());
});
