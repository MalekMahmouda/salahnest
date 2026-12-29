/* Prayer Times service worker — offline app shell (v1) */
const CACHE = 'pt-cache-20261229141616475';
const INDEX = 'index.html?v=20261229141616475';
const SHELL = ["index.html","sw-reg.js","styles/app.css","styles/motion.css","styles/fonts.css","styles/companion.css","styles/atlas.css","styles/ramadan-planner.css","styles/tv-mode.css","styles/north.css","styles/web.css","styles/contact.css","js/early-locale.js","js/web-alerts.js","js/cache-clear.js","js/app.js","js/motion.js","js/pages.js","js/pages3.js","js/reader.js","js/store3.js","js/data.js","js/search-utils.js","js/vendor/hls.min.js","js/platform.js","js/adhan-bundle.js","js/pt-engine.js","js/recitation-core.js","js/tilawa-feedback.js","js/recitation.js","js/tajweed.js","js/tajweed-core.js","js/tajweed-mel.js","js/tafsir.js","js/translations.js","js/north.js","js/words.js","js/mushaf.js","js/compass.js","js/stats.js","js/extras.js","js/atlas.js","js/ramadan-planner.js","js/tv-mode.js","js/contact-config.js","js/contact.js","data/quran.json","manifest.webmanifest","assets/salahnest-mark.png","assets/social-preview.png","adhans/classic.mp3","adhans/default.mp3","adhans/dubai.mp3","adhans/nafees.mp3","adhans/turkey.mp3","adhans/zahrani.mp3","fonts/amiri-bold.woff2","fonts/amiri-quran-regular.woff2","fonts/cairo-arabic-400.woff2","fonts/cairo-arabic-500.woff2","fonts/cairo-arabic-600.woff2","fonts/cairo-arabic-700.woff2","fonts/cairo-latin-400.woff2","fonts/cairo-latin-500.woff2","fonts/cairo-latin-600.woff2","fonts/cairo-latin-700.woff2","fonts/notonaskharabic-arabic-400.woff2","fonts/notonaskharabic-arabic-700.woff2","fonts/notonaskharabic-latin-400.woff2","fonts/notonaskharabic-latin-700.woff2","fonts/sora-latin-var.woff2","fonts/tv-amiri.woff","fonts/tv-aref.woff","fonts/tv-baskerville.woff","icons/icon-128.png","icons/icon-16.png","icons/icon-192.png","icons/icon-256.png","icons/icon-32.png","icons/icon-48.png","icons/icon-512.png","icons/icon-64.png"];
const PRECACHE = ["index.html?v=20261229141616475","sw-reg.js?v=20261229141616475","styles/app.css?v=20261229141616475","styles/motion.css?v=20261229141616475","styles/fonts.css?v=20261229141616475","styles/companion.css?v=20261229141616475","styles/atlas.css?v=20261229141616475","styles/ramadan-planner.css?v=20261229141616475","styles/tv-mode.css?v=20261229141616475","styles/north.css?v=20261229141616475","styles/web.css?v=20261229141616475","styles/contact.css?v=20261229141616475","js/early-locale.js?v=20261229141616475","js/web-alerts.js?v=20261229141616475","js/cache-clear.js?v=20261229141616475","js/app.js?v=20261229141616475","js/motion.js?v=20261229141616475","js/pages.js?v=20261229141616475","js/pages3.js?v=20261229141616475","js/reader.js?v=20261229141616475","js/store3.js?v=20261229141616475","js/data.js?v=20261229141616475","js/search-utils.js?v=20261229141616475","js/vendor/hls.min.js?v=20261229141616475","js/platform.js?v=20261229141616475","js/adhan-bundle.js?v=20261229141616475","js/pt-engine.js?v=20261229141616475","js/recitation-core.js?v=20261229141616475","js/tilawa-feedback.js?v=20261229141616475","js/recitation.js?v=20261229141616475","js/tajweed.js?v=20261229141616475","js/tajweed-core.js?v=20261229141616475","js/tajweed-mel.js?v=20261229141616475","js/tafsir.js?v=20261229141616475","js/translations.js?v=20261229141616475","js/north.js?v=20261229141616475","js/words.js?v=20261229141616475","js/mushaf.js?v=20261229141616475","js/compass.js?v=20261229141616475","js/stats.js?v=20261229141616475","js/extras.js?v=20261229141616475","js/atlas.js?v=20261229141616475","js/ramadan-planner.js?v=20261229141616475","js/tv-mode.js?v=20261229141616475","js/contact-config.js?v=20261229141616475","js/contact.js?v=20261229141616475","data/quran.json","manifest.webmanifest","assets/salahnest-mark.png","assets/social-preview.png","adhans/classic.mp3","adhans/default.mp3","adhans/dubai.mp3","adhans/nafees.mp3","adhans/turkey.mp3","adhans/zahrani.mp3","fonts/amiri-bold.woff2","fonts/amiri-quran-regular.woff2","fonts/cairo-arabic-400.woff2","fonts/cairo-arabic-500.woff2","fonts/cairo-arabic-600.woff2","fonts/cairo-arabic-700.woff2","fonts/cairo-latin-400.woff2","fonts/cairo-latin-500.woff2","fonts/cairo-latin-600.woff2","fonts/cairo-latin-700.woff2","fonts/notonaskharabic-arabic-400.woff2","fonts/notonaskharabic-arabic-700.woff2","fonts/notonaskharabic-latin-400.woff2","fonts/notonaskharabic-latin-700.woff2","fonts/sora-latin-var.woff2","fonts/tv-amiri.woff","fonts/tv-aref.woff","fonts/tv-baskerville.woff","icons/icon-128.png","icons/icon-16.png","icons/icon-192.png","icons/icon-256.png","icons/icon-32.png","icons/icon-48.png","icons/icon-512.png","icons/icon-64.png"];
self.addEventListener('install', (e) => {
  e.waitUntil((async () => {
    const cache = await caches.open(CACHE);
    await cache.addAll(PRECACHE.map((url) => new Request(new URL(url, self.registration.scope), { cache: 'reload' })));
    const index = await cache.match(INDEX);
    if (!(await index.text()).includes('<meta name="salahnest-build" content="20261229141616475">')) {
      throw new Error('The server returned HTML from a different build');
    }
    await self.skipWaiting();
  })().catch(async (error) => {
    await caches.delete(CACHE);
    console.error('SalahNest offline shell installation failed:', error);
    throw error;
  }));
});
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((k) => k.startsWith('pt-cache-') && k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  const target = new URL('./index.html#/prayers', self.registration.scope).href;
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(async (clients) => {
    const existing = clients.find((client) => client.url.startsWith(self.registration.scope));
    if (existing) { await existing.focus(); return existing.navigate(target); }
    return self.clients.openWindow(target);
  }));
});
self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET') return;
  const url = new URL(e.request.url);
  const scope = new URL(self.registration.scope);
  if (url.origin !== location.origin) return;
  if (!url.pathname.startsWith(scope.pathname)) return;
  const isAppNavigation = e.request.mode === 'navigate' &&
    (url.pathname === scope.pathname || url.pathname === scope.pathname + 'index.html');
  e.respondWith((async () => {
    const cache = await caches.open(CACHE);
    const hit = await cache.match(isAppNavigation ? INDEX : e.request);
    if (hit) return hit;
    const response = await fetch(e.request);
    if (response.ok && e.request.mode !== 'navigate') {
      await cache.put(e.request, response.clone()).catch(() => {});
    }
    return response;
  })());
});
