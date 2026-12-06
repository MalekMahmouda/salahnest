'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.join(__dirname, '..');
const read = (file) => fs.readFileSync(path.join(root, file), 'utf8');
const pkg = JSON.parse(read('package.json'));
const lock = JSON.parse(read('package-lock.json'));
const capacitor = JSON.parse(read('capacitor.config.json'));
let tests = 0;
function test(name, fn) { fn(); tests++; console.log('PASS', name); }

test('visible desktop branding changes without renaming package or Android identity', () => {
  assert.equal(pkg.productName, 'SalahNest');
  assert.equal(pkg.build.productName, 'SalahNest');
  assert.equal(pkg.name, 'prayertimes');
  assert.equal(lock.name, 'prayertimes');
  assert.equal(pkg.version, '1.7.0');
  assert.equal(pkg.build.appId, 'com.malek.prayertimes');
  assert.equal(pkg.build.win.artifactName, 'SalahNest-Setup-${version}.${ext}');
  assert.equal(pkg.build.nsis.shortcutName, 'SalahNest');
  assert.equal(pkg.build.nsis.uninstallDisplayName, 'SalahNest ${version}');
});

test('Capacitor visible app name changes while ID and Android URL scheme stay fixed', () => {
  assert.equal(capacitor.appName, 'SalahNest');
  assert.equal(capacitor.appId, 'com.malek.prayertimes');
  assert.equal(capacitor.server.androidScheme, 'https');
});

test('English and Arabic Android launcher/activity labels use SalahNest and retain package strings', () => {
  const en = read('android/app/src/main/res/values/strings.xml');
  const ar = read('android/app/src/main/res/values-ar/strings.xml');
  for (const xml of [en, ar]) {
    assert.match(xml, /name="app_name">SalahNest</);
    assert.match(xml, /name="title_activity_main">SalahNest</);
  }
  assert.match(en, /name="package_name">com\.malek\.prayertimes</);
  assert.match(en, /name="custom_url_scheme">com\.malek\.prayertimes</);
});

test('HTML shell title, sidebar, download heading, and About labels use SalahNest', () => {
  const html = read('prayer-times.html');
  assert.match(html, /<title>SalahNest \| Prayer Times/);
  assert.match(html, /id="sbTitle">SalahNest</);
  assert.match(html, /id="dlTitle"[^>]*>Get SalahNest</);
  assert.match(html, /id="aboutLine">SalahNest</);
  assert.match(html, /id="aboutVersion">SalahNest</);
});

test('English and Arabic app dictionaries use the same approved brand', () => {
  const data = read('js/data.js');
  assert.match(data, /appName: 'SalahNest', sub: 'Islamic Companion'/);
  assert.match(data, /appName: 'SalahNest', sub: 'رفيق إسلامي'/);
  assert.match(data, /title: 'Get SalahNest'/);
  assert.match(data, /title: 'حمّل تطبيق SalahNest'/);
});

test('PWA metadata uses SalahNest at the approved new Pages hostname and path', () => {
  const build = read('scripts/build-web.js');
  assert.match(build, /const SITE_URL = 'https:\/\/malekmahmouda\.github\.io'/);
  assert.match(build, /const SITE_PATH = '\/salahnest\/'/);
  assert.match(build, /const SITE_TITLE = 'SalahNest \| Prayer Times/);
  assert.match(build, /og:site_name" content="SalahNest/);
  assert.match(build, /assets\/social-preview\.png/);
  assert.match(build, /name: 'SalahNest — Islamic Companion'/);
  assert.match(build, /short_name: 'SalahNest'/);
});

test('shared app brand surface and current GitHub links use the new mark and repository slug', () => {
  const html = read('prayer-times.html');
  assert.match(html, /assets\/salahnest-mark\.png/);
  assert.match(html, /https:\/\/github\.com\/MalekMahmouda\/salahnest/);
  assert.match(read('js/extras.js'), /https:\/\/github\.com\/MalekMahmouda\/salahnest/);
  assert.match(read('README.md'), /malekmahmouda\.github\.io\/salahnest\//);
  assert.match(read('README.ar.md'), /malekmahmouda\.github\.io\/salahnest\//);
});

test('Electron pins existing user data before opening the JSON store', () => {
  const main = read('main/main.js');
  const pin = main.indexOf("app.setPath('userData', legacyUserDataDir)");
  const store = main.indexOf('store = new JsonStore');
  assert.ok(pin >= 0 && pin < store, 'setPath must happen before any store reads userData');
  assert.match(main, /path\.join\(app\.getPath\('appData'\), 'Prayer Times'\)/);
  assert.match(main, /fs\.mkdirSync\(legacyUserDataDir, \{ recursive: true \}\)/);
});

test('desktop, widget, Android, web-test, and media-session labels use SalahNest', () => {
  for (const file of [
    'main/tray.js', 'main/main.js', 'js/widget.js', 'js/pages.js',
    'www-build/mobile-scheduler.js', 'js/extras.js', 'js/pages3.js',
  ]) assert.match(read(file), /SalahNest/, file);
});

test('published Android release has localized metadata and the verified APK link', () => {
  const extras = read('js/extras.js');
  const data = read('js/data.js');
  const html = read('prayer-times.html');
  const V = (extras.match(/version: '([^']+)'/) || [])[1];
  const VR = V.replace(/\./g, '\\.');
  assert.match(extras, /version: '[0-9]+\.[0-9]+\.[0-9]+'/);
  assert.match(extras, new RegExp("apk: 'SalahNest-Android-" + VR + "-production-signed\\.apk'"));
  assert.match(extras, /mb: '[0-9]+\.[0-9]{2}'/);
  assert.match(extras, /available: true/);
  assert.match(extras, /elBtn\.href = PT_REPO \+ '\/releases\/download\/v' \+ PT_RELEASE\.version \+ '\/' \+ PT_RELEASE\.apk/);
  assert.match(extras, /androidHelp\.hidden = !PT_RELEASE\.available/);
  assert.match(data, /androidBtn: 'Download APK for Android'/);
  assert.match(data, /androidBtn: 'تحميل ملف APK لأندرويد'/);
  assert.match(data, /sizePending: 'APK size unavailable'/);
  assert.match(data, /sizePending: 'حجم ملف APK غير متاح'/);
  assert.match(html, new RegExp('id="dlAndroidMeta">Version ' + VR + ' · [0-9]+\\.[0-9]{2} MB · Android 7\\.0\\+<'));
  assert.match(html, new RegExp('id="dlAndroidBtn" href="https://github\\.com/MalekMahmouda/salahnest/releases/download/v' + VR + '/SalahNest-Android-' + VR + '-production-signed\\.apk"'));
  assert.match(html, /id="dlAndroidBtnT">Download APK for Android</);
  assert.doesNotMatch(html, /id="dlAndroidBtn"[^>]*(?:aria-disabled="true"|tabindex="-1")/);
  assert.match(html, /id="dlWindowsMeta">Version 1\.7\.0/);
  assert.match(html, new RegExp('id="dlWindowsBtn" href="https://github\\.com/MalekMahmouda/salahnest/releases/download/v\\d+\\.\\d+\\.\\d+/SalahNest-Setup-1\\.7\\.0\\.exe"'));
  assert.doesNotMatch(html, /build pending|Final APK size pending/i);
  assert.doesNotMatch(data, /Android build pending|لم يكتمل بناء تطبيق أندرويد|Final APK size pending|سيُحدَّد حجم APK بعد اكتمال البناء/);
});

test('Setup Hub pre-release has a direct installer, release details, and the published SHA-256', () => {
  const html = read('prayer-times.html');
  const data = read('js/data.js');
  const extras = read('js/extras.js');
  const installer = 'https://github.com/MalekMahmouda/salahnest/releases/download/setup-hub-v1.2.3/SalahNest-Dhikr-Capsule-Setup-Hub-Native-Candidate-1.2.3.exe';
  const checksum = 'https://github.com/MalekMahmouda/salahnest/releases/download/setup-hub-v1.2.3/SalahNest-Dhikr-Capsule-Setup-Hub-Native-Candidate-1.2.3.exe.sha256';
  const release = 'https://github.com/MalekMahmouda/salahnest/releases/tag/setup-hub-v1.2.3';
  const hash = '514cd88f39bc849518f35621802986b334b53f021b5e3bbef2269fee2de521b2';
  assert.ok(html.includes(`id="dlSetupHubBtn" href="${installer}"`));
  assert.ok(html.includes(`id="dlSetupHubReleaseT" href="${release}"`));
  assert.ok(html.includes(`id="dlSetupHubChecksumT" href="${checksum}"`));
  assert.ok(html.includes(`<code class="dlb-hash" dir="ltr">${hash}</code>`));
  assert.match(html, /id="dlSetupHubMeta" dir="auto">Windows · Unsigned pre-release candidate 1\.2\.3/);
  assert.match(data, /setupHubT: 'SalahNest \+ Dhikr Capsule Setup Hub'/);
  assert.match(data, /setupHubT: 'مركز تثبيت SalahNest وكبسولة الذكر'/);
  assert.match(data, /setupHubMeta: 'Windows · نسخة مرشّحة غير موقّعة قبل الإصدار 1\.2\.3'/);
  assert.match(extras, /set\('dlSetupHubT', 'dl\.setupHubT'\)/);
  assert.match(extras, /set\('dlSetupHubMeta', 'dl\.setupHubMeta'\)/);
  assert.match(extras, /set\('dlSetupHubChecksumT', 'dl\.setupHubChecksum'\)/);

  const homeCards = [...html.matchAll(/<section class="setup-hub-feature">[\s\S]*?<\/section>/g)].map((match) => match[0]);
  assert.equal(homeCards.length, 2, 'desktop and mobile prayer dashboards each have one compact feature card');
  for (const card of homeCards) {
    assert.ok(card.includes(`href="${installer}"`), 'home card links directly to the installer');
    assert.ok(card.includes(`href="${release}"`), 'home card links to release details');
    assert.match(card, /data-setup-hub-copy="eyebrow"/);
  }
  assert.match(html, /<div class="mquick">[\s\S]*?<\/div>\s*<section class="setup-hub-feature">/);
  assert.match(html, /id="prayerCards" role="list"><\/div>\s*<section class="setup-hub-feature">/);
  assert.match(data, /setupHubHomeEyebrow: 'WINDOWS · PRE-RELEASE · UNSIGNED'/);
  assert.match(data, /setupHubHomeEyebrow: 'Windows · نسخة ما قبل الإصدار · غير موقّعة'/);
  assert.match(data, /setupHubHomeDescription: 'ثبّت أو حدّث SalahNest وكبسولة الذكر من مكان واحد\.'/);
  assert.match(extras, /setHomeHub\('eyebrow', 'dl\.setupHubHomeEyebrow'\)/);
  assert.match(extras, /setHomeHub\('release', 'dl\.setupHubHomeRelease'\)/);
});

test('Dhikr Capsule has a separate localized review card linking to its own release', () => {
  const html = read('prayer-times.html');
  const data = read('js/data.js');
  const extras = read('js/extras.js');
  const releaseUrl = 'https://github.com/MalekMahmouda/dhikr-capsule/releases/tag/v2026.11.18-review';
  assert.ok(html.includes(`id="dlCapsuleBtn" href="${releaseUrl}"`));
  assert.match(html, /id="dlCapsuleT">Dhikr Capsule · separate app</);
  assert.match(data, /capsuleT: 'Dhikr Capsule · separate app'/);
  assert.match(data, /capsuleT: 'كبسولة الذكر · تطبيق مستقل'/);
  assert.match(data, /capsuleMeta: 'Standalone Windows review build · 2026\.11\.18'/);
  assert.match(data, /capsuleMeta: 'نسخة مراجعة مستقلة لـ Windows · 2026\.11\.18'/);
  assert.match(extras, /set\('dlCapsuleT', 'dl\.capsuleT'\)/);
  assert.match(extras, /set\('dlCapsuleMeta', 'dl\.capsuleMeta'\)/);
  assert.match(extras, /set\('dlCapsuleBtnT', 'dl\.capsuleBtn'\)/);
});

test('release helper and readmes use the new product name without moving stored data', () => {
  const release = read('scripts/make-release.js');
  assert.match(release, /productName\.replace/);
  assert.match(release, /Manual Test Checklist — \$\{productName\}/);
  assert.match(read('README.md'), /# SalahNest/);
  assert.match(read('README.md'), /dist\/SalahNest-Setup-1\.7\.0\.exe/);
  assert.match(read('README.md'), /%APPDATA%\\Prayer Times/);
  assert.match(read('README.ar.md'), /# SalahNest/);
  assert.match(read('README.ar.md'), /%APPDATA%\\Prayer Times/);
});

console.log(`${tests} product-brand regression checks passed.`);
