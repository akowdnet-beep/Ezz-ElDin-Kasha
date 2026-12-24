/* تطبيق الشيخ عزالدين كشة — Service Worker
   - المحاضرات المحفوظة (Cache Storage) تُقدَّم من الكاش لتعمل دون إنترنت،
     بما فيها ملفات GitHub Releases المحفوظة كاستجابات معتمة (بلا CORS).
   - الصور (الأغلفة والأيقونة وشاشة البداية): تُحفظ مسبقًا من الكتالوج والإعدادات،
     وتُحدَّث في الخلفية عند توفر الشبكة. صورة غير محفوظة ودون إنترنت
     تُستبدل بصورة بديلة مرسومة حتى لا تظهر أيقونة صورة مكسورة أبدًا.
   - واجهة التطبيق والكتالوج: الشبكة أولًا، والكاش عند انقطاع الإنترنت. */
const AUDIO_CACHE = 'kasha-audio-v1';
const SHELL_CACHE = 'kasha-shell-v5';
const IMAGE_CACHE = 'kasha-images-v1';
const IMAGE_LIMIT = 250;
const IMAGE_RE = /\.(?:png|jpe?g|gif|webp|avif|svg|ico)(?:\?|#|$)/i;

/* صورة بديلة (SVG) بهوية التطبيق — تُقدَّم بدل أي صورة تعذّر جلبها،
   فلا يرى المستخدم أيقونة «صورة مكسورة» في أي حال. */
function placeholderImage() {
  const svg =
    '<svg xmlns="http://www.w3.org/2000/svg" width="400" height="400" viewBox="0 0 400 400">' +
    '<defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1">' +
    '<stop offset="0" stop-color="#0d3b2e"/><stop offset=".6" stop-color="#14532d"/>' +
    '<stop offset="1" stop-color="#b8860b"/></linearGradient></defs>' +
    '<rect width="400" height="400" fill="url(#g)"/>' +
    '<text x="200" y="225" font-size="110" text-anchor="middle">🎙️</text></svg>';
  return new Response(svg, {
    headers: { 'Content-Type': 'image/svg+xml;charset=utf-8', 'Cache-Control': 'no-store' }
  });
}

function isImageRequest(req, url) {
  return req.destination === 'image' || IMAGE_RE.test(url.pathname);
}

/* استجابة صالحة للحفظ: ناجحة، أو معتمة (صور خارجية بلا CORS كـ Dropbox). */
function cacheable(res) {
  return res && (res.ok || res.type === 'opaque');
}

async function trimImageCache(cache) {
  const keys = await cache.keys();
  await Promise.all(keys.slice(0, Math.max(0, keys.length - IMAGE_LIMIT)).map(k => cache.delete(k)));
}

async function fetchAndCacheImage(cache, req) {
  const res = await fetch(req);
  if (cacheable(res)) {
    await cache.put(req, res.clone()).catch(() => {});
    trimImageCache(cache).catch(() => {});
  }
  return res;
}

/* كاش أولًا مع تحديث في الخلفية؛ وإن لم تكن محفوظة فالشبكة،
   وإن تعذّرت الشبكة أو ردّت بخطأ فالصورة البديلة — لا صورة مكسورة. */
async function handleImage(req, event) {
  const cache = await caches.open(IMAGE_CACHE);
  const hit = await cache.match(req, { ignoreVary: true });
  if (hit) {
    event.waitUntil(fetchAndCacheImage(cache, req).catch(() => {}));
    return hit;
  }
  try {
    const res = await fetchAndCacheImage(cache, req);
    return cacheable(res) ? res : placeholderImage();
  } catch (_) {
    return placeholderImage();
  }
}

/* جمع روابط الصور من الكتالوج والإعدادات لحفظها عند التثبيت،
   فتعمل الأغلفة والأيقونة دون إنترنت من أول زيارة. */
function collectImageUrls(value, out) {
  if (typeof value === 'string') {
    if (IMAGE_RE.test(value) && !value.startsWith('data:')) {
      try { out.add(new URL(value, self.registration.scope).href); } catch (_) {}
    }
  } else if (Array.isArray(value)) {
    value.forEach(v => collectImageUrls(v, out));
  } else if (value && typeof value === 'object') {
    Object.values(value).forEach(v => collectImageUrls(v, out));
  }
}

async function precacheImages() {
  const urls = new Set();
  await Promise.allSettled(['./data/catalog.json', './data/settings.json'].map(async path => {
    const res = await fetch(path, { cache: 'no-store' });
    if (res.ok) collectImageUrls(await res.json(), urls);
  }));
  const cache = await caches.open(IMAGE_CACHE);
  const list = [...urls].slice(0, IMAGE_LIMIT);
  for (let i = 0; i < list.length; i += 6) {
    await Promise.allSettled(list.slice(i, i + 6).map(async url => {
      if (await cache.match(url, { ignoreVary: true })) return;
      const sameOrigin = new URL(url).origin === self.location.origin;
      const req = new Request(url, {
        mode: sameOrigin ? 'cors' : 'no-cors',
        credentials: 'omit',
        referrerPolicy: 'no-referrer'
      });
      const res = await fetch(req);
      if (cacheable(res)) await cache.put(req, res);
    }));
  }
  await trimImageCache(cache).catch(() => {});
}

self.addEventListener('install', e => {
  e.waitUntil(
    caches.open(SHELL_CACHE)
      .then(c => c.addAll(['./', './index.html', './data/catalog.json']).catch(() => {}))
      .then(() => precacheImages().catch(() => {}))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', e => {
  e.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys
        .filter(k => k !== AUDIO_CACHE && k !== SHELL_CACHE && k !== IMAGE_CACHE)
        .map(k => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);

  /* 1) صورة؟ من كاش الصور، أو الشبكة، أو البديلة — أبدًا ليست مكسورة */
  if (isImageRequest(req, url)) {
    e.respondWith(handleImage(req, e));
    return;
  }

  e.respondWith((async () => {
    /* 2) محاضرة محفوظة؟ قدّمها من الكاش (نتجاهل ترويسة Range ونعيد الملف كاملًا) */
    const audioCache = await caches.open(AUDIO_CACHE);
    const saved = await audioCache.match(req.url, { ignoreSearch: true });
    if (saved) return saved;

    /* 3) واجهة التطبيق والكتالوج: الشبكة أولًا (دائمًا أحدث نسخة)، والكاش دون إنترنت */
    const isShell = req.mode === 'navigate' ||
      (url.origin === self.location.origin &&
        (url.pathname.endsWith('/') || url.pathname.endsWith('/index.html') ||
         url.pathname.endsWith('/data/catalog.json')));
    if (isShell) {
      try {
        const fresh = await fetch(req, { cache: 'no-store' });
        if (fresh.ok) {
          const shell = await caches.open(SHELL_CACHE);
          shell.put(req.mode === 'navigate' ? './index.html' : req, fresh.clone()).catch(() => {});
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

    /* 4) غير ذلك: الشبكة كما هي */
    return fetch(req);
  })());
});
