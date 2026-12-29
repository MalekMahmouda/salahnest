'use strict';

/**
 * Builds the installable Web app into dist-web/:
 *   1. runs the www pipeline (renderer + fonts + adhan bundle)
 *   2. adds PWA layer: manifest.webmanifest, sw.js (offline app shell),
 *      web.css polish, meta tags.
 * Serve dist-web/ with any static server; installable + fully offline after
 * the first visit.
 */

const fs = require('fs');
const path = require('path');
const { execSync } = require('child_process');

// Canonical public URL — every SEO hint below points at it. Keep in sync with
// the gh-pages remote (scripts/build-web.js is the ONLY deploy pipeline).
const SITE_URL = 'https://malekmahmouda.github.io';
const SITE_PATH = '/salahnest/';
const SITE = SITE_URL + SITE_PATH;
const SITE_TITLE = 'SalahNest | Prayer Times — أوقات الصلاة، مسبحة، قرآن، قبلة، تقويم هجري';
const SITE_DESC = 'Free offline prayer times app: accurate Muslim prayer times with adhan notifications, Qibla compass, full Quran reader with mushaf verses, electronic tasbih (dhikr counter), Hijri calendar, and 99 Names of Allah. Works with no account — install or use right in the browser.';
const ROOT = path.join(__dirname, '..');
const DIST = path.join(ROOT, 'dist-web');
const BUILD = new Date().toISOString().replace(/[^0-9]/g, '');

// ── 1. Reuse the www pipeline, but into dist-web/ ──
// build-www.js hardcodes www/, so build there and copy, then add PWA files.
execSync('npm run www', { stdio: 'inherit', cwd: ROOT });
fs.rmSync(DIST, { recursive: true, force: true });
fs.cpSync(path.join(ROOT, 'www'), DIST, { recursive: true });
for (const [src, dest] of [
  ['js/contact.js', 'js/contact.js'],
  ['js/contact-config.js', 'js/contact-config.js'],
  ['styles/contact.css', 'styles/contact.css'],
]) {
  fs.copyFileSync(path.join(ROOT, src), path.join(DIST, dest));
}
// ── 2. index.html: PWA wiring ──
let html = fs.readFileSync(path.join(DIST, 'index.html'), 'utf8');
html = html.replace(
  '<link rel="stylesheet" href="styles/fonts.css">',
  `<link rel="stylesheet" href="styles/fonts.css">
<link rel="stylesheet" href="styles/web.css">
<meta name="description" content="${SITE_DESC}">
<meta name="robots" content="index,follow">
<link rel="canonical" href="${SITE}">
<meta property="og:type" content="website">
<meta property="og:url" content="${SITE}">
<meta property="og:title" content="${SITE_TITLE}">
<meta property="og:description" content="${SITE_DESC}">
<meta property="og:image" content="${SITE}assets/social-preview.png">
<meta property="og:locale" content="en_US">
<meta property="og:locale:alternate" content="ar_AR">
<meta property="og:site_name" content="SalahNest">
<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:title" content="${SITE_TITLE}">
<meta name="twitter:description" content="${SITE_DESC}">
<meta name="twitter:image" content="${SITE}assets/social-preview.png">
<link rel="manifest" href="manifest.webmanifest">
<meta name="theme-color" content="#f7f6f0">
<meta name="mobile-web-app-capable" content="yes">
<meta name="apple-mobile-web-app-capable" content="yes">
<meta name="apple-mobile-web-app-status-bar-style" content="black-translucent">
<link rel="apple-touch-icon" href="icons/icon-256.png">
<link rel="icon" type="image/png" href="icons/icon-256.png">`
);
html = html.replace('</body>', '  <script src="sw-reg.js"></script>\n</body>');
html = html.replace(/<title>[^<]*<\/title>/, `<title>${SITE_TITLE}</title>`);
// ── 2b. Web-only Help & Feedback page ──
const contactNav = '<button class="nav-item" data-page="contact"><span class="ni" data-icon="mail"></span><span class="t">Help &amp; Feedback</span></button>';
const settingsNav = '<button class="nav-item" data-page="settings"><span class="ni" data-icon="sliders"></span><span class="t">Settings</span></button>';
const moreContactNav = '<button class="msq" data-page="contact"><span class="msi" data-icon="mail"></span><span class="mst">Help &amp; Feedback</span></button>';
const moreSettingsNav = '<button class="msq" data-page="settings"><span class="msi" data-icon="sliders"></span><span class="mst">Settings</span></button>';
const contactPage = `
      <section class="page" id="page-contact" aria-labelledby="contactTitle">
        <div class="contact-wrap">
          <header class="contact-head">
            <p class="contact-eyebrow" id="contactEyebrow">HELP &amp; FEEDBACK</p>
            <div class="contact-title-row"><span class="contact-mark" data-icon="mail"></span><h1 id="contactTitle">Help &amp; Feedback</h1></div>
            <p class="contact-lead" id="contactLead">Questions, a problem, or an idea? Send a note to the SalahNest team.</p>
          </header>
          <div class="contact-grid">
            <div class="contact-card">
              <form id="contactForm" method="POST" novalidate>
                <div class="contact-form-grid">
                  <div class="contact-field">
                    <label id="contactNameLabel" for="contactName">Your name (optional)</label>
                    <input class="inp" id="contactName" name="name" type="text" autocomplete="name" maxlength="80">
                  </div>
                  <div class="contact-field">
                    <label id="contactEmailLabel" for="contactEmail">Email address</label>
                    <input class="inp" id="contactEmail" name="email" type="email" autocomplete="email" maxlength="254" required>
                  </div>
                  <div class="contact-field contact-field-wide">
                    <label id="contactTopicLabel" for="contactTopic">What is this about?</label>
                    <select class="inp" id="contactTopic" name="topic" required>
                      <option value="" selected disabled>Choose a topic</option>
                      <option value="help">App help</option>
                      <option value="bug">Report a problem</option>
                      <option value="feedback">Feedback</option>
                      <option value="idea">Feature idea</option>
                    </select>
                  </div>
                  <div class="contact-field contact-field-wide">
                    <label id="contactMessageLabel" for="contactMessage">Message</label>
                    <textarea class="inp" id="contactMessage" name="message" maxlength="4000" required></textarea>
                    <p class="contact-char-hint" id="contactCharHint">Up to 4,000 characters</p>
                  </div>
                </div>
                <div class="contact-honeypot" aria-hidden="true"><label for="contactWebsite">Leave this field empty</label><input id="contactWebsite" name="_gotcha" type="text" tabindex="-1" autocomplete="off"></div>
                <div class="contact-form-footer">
                  <button class="btn primary" id="contactSubmit" type="submit" disabled><span id="contactSubmitLabel">Send message</span></button>
                  <p class="contact-status is-note" id="contactStatus" role="status" aria-live="polite"></p>
                </div>
                <p class="contact-privacy"><span id="contactPrivacy">Your name, email, topic, and message are sent through Formspree so the SalahNest team can reply. On Formspree Free, submissions are kept for 30 days. Please do not include sensitive personal information.</span> <a id="contactPrivacyLink" href="https://formspree.io/legal/privacy-policy/" target="_blank" rel="noopener noreferrer">Formspree privacy policy</a></p>
              </form>
            </div>
            <aside class="contact-aside" aria-labelledby="contactAsideTitle">
              <span class="contact-aside-icon" data-icon="info"></span>
              <h2 id="contactAsideTitle">A little context helps</h2>
              <p id="contactAsideText">For a problem report, mention what you expected and what happened. Please leave out passwords, precise location details, and other sensitive information.</p>
              <div class="contact-aside-rule"></div>
              <p class="contact-aside-foot" id="contactAsideFoot">Your email is used to reply to this message.</p>
            </aside>
          </div>
        </div>
      </section>`;
const replaceOnce = (source, before, after, label) => {
  if (source.split(before).length !== 2) throw new Error(`Could not uniquely insert ${label}`);
  return source.replace(before, after);
};
html = replaceOnce(html, settingsNav, `${contactNav}\n      ${settingsNav}`, 'sidebar contact navigation');
html = replaceOnce(html, moreSettingsNav, `${moreContactNav}\n      ${moreSettingsNav}`, 'mobile contact navigation');
html = replaceOnce(html, '    </main>', `${contactPage}\n    </main>`, 'contact page');
html = replaceOnce(html, '<link rel="stylesheet" href="styles/web.css">', '<link rel="stylesheet" href="styles/web.css">\n<link rel="stylesheet" href="styles/contact.css">', 'contact stylesheet');
html = replaceOnce(html, 'https://nominatim.openstreetmap.org https://service.webvideocore.net https://cdnvideo.webvideocore.net;', 'https://nominatim.openstreetmap.org https://service.webvideocore.net https://cdnvideo.webvideocore.net https://formspree.io;', 'Formspree CSP permission');
html = replaceOnce(html, '  <script src="sw-reg.js"></script>', '  <script src="js/contact-config.js"></script>\n  <script src="js/contact.js"></script>\n  <script src="sw-reg.js"></script>', 'contact form scripts');
// Give each entry stylesheet and script a build-specific URL. An earlier
// service worker or the browser's HTTP cache must not pair new HTML with old UI assets.
const entryAssets = [];
html = html.replace(/\b(href|src)="((?:styles\/[^"?]+\.css)|(?:(?:js\/)?[^"?:]+\.js))"/g, (_, attr, file) => {
  const url = `${file}?v=${BUILD}`;
  entryAssets.push(url);
  return `${attr}="${url}"`;
});
html = html.replace('</head>', `<meta name="salahnest-build" content="${BUILD}">\n</head>`);
fs.writeFileSync(path.join(DIST, 'index.html'), html);

// ── 3. web.css — polish layer on top of the app's own tokens ──
fs.writeFileSync(path.join(DIST, 'styles', 'web.css'), `/* ── Web build polish layer (loaded only in the PWA build) ── */
body.web-mode .app{max-width:1560px;margin:0 auto;border-inline:1px solid var(--border)}
body.web-mode .topbar{padding-top:max(0px,env(safe-area-inset-top))}
body.web-mode .card{border-radius:16px}
body.web-mode .btn{border-radius:13px}
body.web-mode .bnav{max-width:560px;margin:0 auto;border-radius:16px 16px 0 0;border:1px solid var(--border);border-bottom:none}
@media(min-width:769px){body.web-mode .mushaf-wrap{max-width:900px}}
body.web-mode .mushaf{box-shadow:0 18px 44px rgba(80,58,12,.16),var(--shadow)}
@media(display-mode:standalone){body.web-mode .topbar{padding-top:env(safe-area-inset-top)}}
`);

// ── 4. manifest.webmanifest (icons from assets) ──
const icons = [192, 256, 512].filter((s) => fs.existsSync(path.join(ROOT, 'assets', `icon-${s}.png`)))
  .map((s) => ({ src: `icons/icon-${s}.png`, sizes: `${s}x${s}`, type: 'image/png', purpose: 'any maskable' }));
fs.writeFileSync(path.join(DIST, 'manifest.webmanifest'), JSON.stringify({
  name: 'SalahNest — Islamic Companion',
  short_name: 'SalahNest',
  description: 'SalahNest: prayer times, Quran, Qibla, Dhikr and more — offline, private, no account.',
  lang: 'en',
  dir: 'ltr',
  start_url: './index.html',
  scope: './',
  display: 'standalone',
  orientation: 'any',
  background_color: '#f7f6f0',
  theme_color: '#f7f6f0',
  icons,
}, null, 2));

// ── 4b. SEO files: robots.txt + sitemap.xml (canonical URL is the gh-pages site) ──
fs.writeFileSync(path.join(DIST, 'robots.txt'),
`User-agent: *
Allow: /

Sitemap: ${SITE}sitemap.xml
`);
const today = new Date().toISOString().slice(0, 10);
// A sitemap of ONE url, because there is one url. The app is a single document
// whose "pages" are hash routes (#/prayers, #/downloads …); fragments are not
// part of a URL for crawlers, so listing them here would be noise Google has to
// throw away — it finds those states by crawling the document itself. The old
// list also carried data/, fonts/*.txt, robots.txt and the manifest, i.e. exactly
// the assets that add no discovery value and spend crawl budget.
// Generated, never hand-edited in the gh-pages checkout, so a redeploy cannot
// silently shrink it back to whatever someone committed last.
const SITEMAP_URLS = [
  { path: '', changefreq: 'weekly', priority: '1.0' },
];
fs.writeFileSync(path.join(DIST, 'sitemap.xml'),
`<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
  <!-- Prayer Times — the whole app is this one URL (#/… routes are fragments) -->
${
  SITEMAP_URLS.map((u) => `  <url>\n    <loc>${SITE}${u.path}</loc>\n    <lastmod>${today}</lastmod>\n    <changefreq>${u.changefreq}</changefreq>\n    <priority>${u.priority}</priority>\n  </url>`).join('\n')
}
</urlset>
`);

// ── 4c. Branded Pages error document ──
// GitHub Pages serves this file with HTTP 404 for missing paths. Keep it
// standalone so broken routes remain helpful even when app assets are absent.
const notFoundHtml = `<!doctype html>
<html lang="en" dir="ltr">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <meta name="robots" content="noindex,follow">
  <meta name="description" content="That SalahNest page could not be found. Return to the prayer times app.">
  <link rel="icon" type="image/png" href="${SITE}icons/icon-256.png">
  <title>Page not found | SalahNest</title>
  <style>
    :root{color-scheme:light; font-family:system-ui,-apple-system,"Segoe UI",sans-serif; color:#243e35; background:#f7f6f0}
    *{box-sizing:border-box}
    body{min-height:100vh; margin:0; display:grid; place-items:center; padding:24px}
    main{width:min(100%,520px); padding:clamp(28px,7vw,52px); border:1px solid #dedfd4; border-radius:24px; background:#fffefa; box-shadow:0 12px 30px rgba(29,55,43,.07)}
    .brand{margin:0 0 24px; color:#245d4d; font-size:.82rem; font-weight:750; letter-spacing:.12em; text-transform:uppercase}
    .code{margin:0; color:#8f6208; font-size:.8rem; font-weight:700; letter-spacing:.14em}
    h1{margin:10px 0 12px; font-size:clamp(2rem,7vw,3rem); line-height:1.08; letter-spacing:-.04em}
    p{color:#606d64; line-height:1.65}
    a{display:inline-flex; margin-top:12px; padding:12px 18px; border-radius:12px; background:#245d4d; color:#fff; font-weight:700; text-decoration:none}
    a:focus-visible{outline:3px solid #8f6208; outline-offset:3px}
    a:hover{background:#1b493c}
  </style>
</head>
<body>
  <main aria-labelledby="error-title">
    <p class="brand">SalahNest</p>
    <p class="code">404 · PAGE NOT FOUND</p>
    <h1 id="error-title">We couldn’t find that page.</h1>
    <p>The address may be incorrect, or the page may have moved. Your prayer times and app data are unchanged.</p>
    <a href="${SITE}">Return to SalahNest</a>
  </main>
</body>
</html>
`;
fs.writeFileSync(path.join(DIST, '404.html'), notFoundHtml);

// ── 5. sw.js — keep the offline document and its assets in one build cache ──
const CACHE = 'pt-cache-' + BUILD;
const SHELL = [
  'index.html', 'sw-reg.js', 'styles/app.css', 'styles/motion.css', 'styles/fonts.css',
  'styles/companion.css', 'styles/atlas.css', 'styles/ramadan-planner.css', 'styles/tv-mode.css', 'styles/north.css', 'styles/web.css', 'styles/contact.css', 'js/early-locale.js',
  'js/web-alerts.js', 'js/cache-clear.js', 'js/app.js', 'js/motion.js', 'js/pages.js', 'js/pages3.js',
  'js/reader.js', 'js/store3.js', 'js/data.js', 'js/search-utils.js', 'js/vendor/hls.min.js', 'js/platform.js', 'js/adhan-bundle.js',
  'js/pt-engine.js', 'js/recitation-core.js', 'js/tilawa-feedback.js', 'js/recitation.js', 'js/tajweed.js', 'js/tajweed-core.js', 'js/tajweed-mel.js', 'js/tafsir.js', 'js/translations.js', 'js/north.js', 'js/words.js', 'js/mushaf.js', 'js/compass.js', 'js/stats.js', 'js/extras.js', 'js/atlas.js', 'js/ramadan-planner.js', 'js/tv-mode.js', 'js/contact-config.js', 'js/contact.js',
  'data/quran.json', 'manifest.webmanifest',
  'assets/salahnest-mark.png', 'assets/social-preview.png',
  ...fs.readdirSync(path.join(ROOT, 'assets', 'adhans')).filter((f) => f.endsWith('.mp3')).map((f) => `adhans/${f}`),
  ...fs.readdirSync(path.join(ROOT, 'fonts')).filter((f) => (f.endsWith('.woff2') || f.endsWith('.woff'))).map((f) => `fonts/${f}`),
  ...fs.readdirSync(path.join(ROOT, 'assets')).filter((f) => /^icon-(16|32|48|64|128|192|256|512)\.png$/.test(f)).map((f) => `icons/${f}`),
];
const versioned = new Map(entryAssets.map((url) => [url.split('?')[0], url]));
const indexUrl = `index.html?v=${BUILD}`;
versioned.set('index.html', indexUrl);
if (entryAssets.some((url) => !SHELL.includes(url.split('?')[0]))) {
  throw new Error('An entry stylesheet or script is missing from the offline shell');
}
const PRECACHE = SHELL.map((file) => versioned.get(file) || file);
fs.writeFileSync(path.join(DIST, 'sw.js'), `/* Prayer Times service worker — offline app shell (v1) */
const CACHE = '${CACHE}';
const INDEX = '${indexUrl}';
const SHELL = ${JSON.stringify(SHELL)};
const PRECACHE = ${JSON.stringify(PRECACHE)};
self.addEventListener('install', (e) => {
  e.waitUntil((async () => {
    const cache = await caches.open(CACHE);
    await cache.addAll(PRECACHE.map((url) => new Request(new URL(url, self.registration.scope), { cache: 'reload' })));
    const index = await cache.match(INDEX);
    if (!(await index.text()).includes('<meta name="salahnest-build" content="${BUILD}">')) {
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
`);

// ── 6. sw-reg.js — registration + web-mode class ──
fs.writeFileSync(path.join(DIST, 'sw-reg.js'), `/* PWA registration (web build only) */
document.body.classList.add('web-mode');
if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('./sw.js', { updateViaCache: 'none' }).catch((error) => {
      console.warn('SalahNest service worker registration failed; offline support is unavailable for this visit:', error);
    });
  });
}
`);

console.log('dist-web/ built:', fs.readdirSync(DIST).join(', '));
