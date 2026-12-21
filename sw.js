/* Prayer Times service worker — offline app shell (v1) */
const CACHE = 'pt-cache-20261221062620';
const SHELL = ["index.html","styles/app.css","styles/motion.css","styles/fonts.css","styles/companion.css","styles/atlas.css","styles/web.css","styles/contact.css","js/early-locale.js","js/web-alerts.js","js/cache-clear.js","js/app.js","js/motion.js","js/pages.js","js/pages3.js","js/reader.js","js/store3.js","js/data.js","js/search-utils.js","js/vendor/hls.min.js","js/platform.js","js/adhan-bundle.js","js/pt-engine.js","js/recitation-core.js","js/tilawa-feedback.js","js/recitation.js","js/tajweed.js","js/tajweed-core.js","js/tajweed-mel.js","js/tafsir.js","js/words.js","js/mushaf.js","js/compass.js","js/stats.js","js/extras.js","js/atlas.js","js/contact-config.js","js/contact.js","data/quran.json","manifest.webmanifest","assets/salahnest-mark.png","assets/social-preview.png","adhans/classic.mp3","adhans/default.mp3","adhans/dubai.mp3","adhans/nafees.mp3","adhans/turkey.mp3","adhans/zahrani.mp3","fonts/amiri-bold.woff2","fonts/amiri-quran-regular.woff2","fonts/cairo-arabic-400.woff2","fonts/cairo-arabic-500.woff2","fonts/cairo-arabic-600.woff2","fonts/cairo-arabic-700.woff2","fonts/cairo-latin-400.woff2","fonts/cairo-latin-500.woff2","fonts/cairo-latin-600.woff2","fonts/cairo-latin-700.woff2","fonts/notonaskharabic-arabic-400.woff2","fonts/notonaskharabic-arabic-700.woff2","fonts/notonaskharabic-latin-400.woff2","fonts/notonaskharabic-latin-700.woff2","fonts/sora-latin-var.woff2","icons/icon-128.png","icons/icon-16.png","icons/icon-192.png","icons/icon-256.png","icons/icon-32.png","icons/icon-48.png","icons/icon-512.png","icons/icon-64.png"];
self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting()).catch((error) => {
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
  if (url.origin !== location.origin) return; // remote model is cached explicitly by Tilawa
  e.respondWith(
    caches.match(e.request).then((hit) => hit || fetch(e.request).then((res) => {
      if (!res.ok) return res;
      const copy = res.clone();
      caches.open(CACHE).then((c) => c.put(e.request, copy)).catch(() => {});
      return res;
    }).catch(() => caches.match('./index.html')))
  );
});
