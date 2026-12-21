'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const root = path.join(__dirname, '..');
const read = (file) => fs.readFileSync(path.join(root, file), 'utf8');
const app = read('js/app.js');
const dataSource = read('js/data.js');
const pages = read('js/pages.js');
const pages3 = read('js/pages3.js');
const reader = read('js/reader.js');
const compass = read('js/compass.js');
const store3Source = read('js/store3.js');
const html = read('prayer-times.html');
const css = read('styles/app.css');
const companionCss = read('styles/companion.css');
let checks = 0;
function test(name, fn) { fn(); checks++; console.log('PASS', name); }

const dataContext = vm.createContext({});
vm.runInContext(`${dataSource}\nglobalThis.__i18n = { THEMES, T };`, dataContext, { filename: 'data.js' });
const { THEMES, T } = dataContext.__i18n;

function functionSource(source, name) {
  const re = new RegExp(`(?:function|const) ${name}[^\\n]*[\\s\\S]*?^}`, 'm');
  const match = source.match(re);
  assert.ok(match, `function ${name} exists`);
  return match[0];
}

test('theme swatches use one main color while preserving each complete built-in palette', () => {
  assert.equal(THEMES.length, 8);
  for (const theme of THEMES) assert.equal(theme.preview.length, 4, `${theme.id} has four preview colors`);
  const oled = THEMES.find((theme) => theme.id === 'oled');
  assert.equal(oled.preview[0], '#000000');
  assert.notEqual(oled.preview[0], oled.color);
  const previewSource = functionSource(app, 'themePreview');
  const context = vm.createContext({});
  vm.runInContext(`${previewSource}\nglobalThis.preview = themePreview;`, context);
  for (const theme of THEMES) {
    assert.equal(context.preview(theme), theme.color, `${theme.id} swatch uses its main color`);
    assert.equal(theme.preview.length, 4, `${theme.id} retains all four palette preview colors`);
  }
});

test('swatch marks are circular and the active theme uses a ring around the color mark', () => {
  assert.match(css, /\.sw-dot\{[^}]*border-radius:50%/);
  assert.match(css, /\.sw\.active \.sw-dot\{[^}]*0 0 0 4px var\(--primary\)/);
  assert.match(companionCss, /\.msheet-theme \.swatches\{[^}]*display:grid/);
  assert.match(css, /\.ms \.sw\{[^}]*min-width:44px;min-height:44px/);
  assert.match(css, /\.history-undo\[hidden\]\{display:none!important\}/);
  assert.match(app, /aria-pressed', String\(th\.id === S\.cfg\.theme\)/);
});

test('Theme Builder seeds all color controls from current built-in or custom tokens', () => {
  assert.match(pages3, /value="\$\{tbDraft\[k\]\}"/);
  assert.match(pages3, /function activeThemeTokens\(\)/);
  assert.match(pages3, /getPropertyValue\(cssVar\)/);
  assert.doesNotMatch(pages3, /tbDraft && tbDraft\[k\]\) \|\| '#1a6e4f'/);
  const tokenRows = [
    ['bg', 'Background', '--bg'], ['surface', 'Surface', '--surface'], ['primary', 'Primary', '--primary'], ['text', 'Text', '--text'],
    ['border', 'Border', '--border'], ['accent', 'Accent', '--gold'], ['hFajr', 'Fajr', '--h-fajr'], ['hDhuhr', 'Dhuhr', '--h-dhuhr'],
    ['hAsr', 'Asr', '--h-asr'], ['hMaghrib', 'Maghrib', '--h-maghrib'], ['hIsha', 'Isha', '--h-isha'],
  ];
  const themeFn = functionSource(pages3, 'activeThemeTokens');
  const colors = Object.fromEntries(tokenRows.map(([, , cssVar], i) => [cssVar, `#${(i + 1).toString(16).padStart(6, '0')}`]));
  const context = vm.createContext({
    TB_TOKENS: tokenRows.map(([key, , cssVar]) => [key, '', cssVar]),
    DB3: { customThemes: [] }, S: { cfg: { theme: 'oled' } }, document: { body: {} },
    getComputedStyle: () => ({ getPropertyValue: (key) => colors[key] }),
  });
  vm.runInContext(`${themeFn}\nglobalThis.seeded = activeThemeTokens();`, context);
  for (const [key, , cssVar] of tokenRows) assert.equal(context.seeded[key], colors[cssVar]);
});

test('browser/PWA hides all desktop-only controls while Electron keeps them available', () => {
  assert.match(app, /if \(!IS_DESKTOP\) document\.querySelectorAll\('\.only-desktop'\)\.forEach\(\(el\) => \{ el\.hidden = true; \}\)/);
  assert.match(app, /const IS_DESKTOP\s*=\s*!!PT/);
  assert.match(html, /id="tgSww"/);
  assert.match(html, /class="card set-card only-desktop"/);
  assert.match(html, /id="tgWidget"|id="tgMini"/);
});

test('Arabic settings and Theme Builder text are complete and Asr wording is universal', () => {
  for (const key of ['data', 'export', 'import', 'backupNote', 'themeBuilder', 'shortcuts', 'widgetTitle', 'widget', 'widgetS', 'mini', 'miniS', 'tbYourThemes', 'tbBackground', 'tbSurface', 'tbPrimary', 'tbText', 'tbBorder', 'tbAccent', 'tbFajr', 'tbDhuhr', 'tbAsr', 'tbMaghrib', 'tbIsha', 'tbPreview', 'tbSave', 'tbDelete', 'tbReset', 'tbImmutable']) {
    assert.ok(T.en.set[key], `English setting ${key}`);
    assert.ok(T.ar.set[key], `Arabic setting ${key}`);
  }
  assert.match(T.en.set.madhabS, /every method/);
  assert.match(T.ar.set.madhabS, /جميع طرق الحساب/);
  assert.ok(T.en.set.localData && T.ar.set.localData);
  for (const id of ['shData', 'slExport', 'slImport', 'backupNote', 'shThemeBuilder', 'shKeys', 'shWidget', 'slWidget', 'slWidgetS', 'slMini', 'slMiniS']) assert.match(app, new RegExp(`\\$\\('${id}'\\)\\.textContent`));
  assert.match(app, /renderThemeBuilder\(\)/);
});

test('mobile prayer history has date navigation and a reversible last state update', () => {
  for (const id of ['histPrevM', 'histDateM', 'histNextM', 'histTodayBtnM', 'histUndoM', 'histChipsM']) {
    const occurrences = html.match(new RegExp(`id="${id}"`, 'g')) || [];
    assert.equal(occurrences.length, 1, `${id} is unique`);
  }
  for (const id of ['histPrev', 'histDate', 'histNext', 'histTodayBtn', 'histUndo', 'histChips']) assert.equal((html.match(new RegExp(`id="${id}"`, 'g')) || []).length, 1, `${id} is unique`);
  assert.match(pages3, /\['histChips', 'histChipsM'\]/);
  assert.match(pages3, /Store3\.historySet\(DB3, action\.date, action\.prayer, action\.before\)/);
  assert.match(pages3, /focusRef\.focus\(\{ preventScroll: true \}\)/);
  assert.match(pages3, /\['histPrev', 'histPrevM'\]/);
  assert.match(pages3, /\['histDate', 'histDateM'\]/);
  const storeContext = vm.createContext({
    window: {}, console,
    localStorage: { getItem: () => null, setItem: () => {} },
  });
  vm.runInContext(store3Source, storeContext, { filename: 'store3.js' });
  const store = storeContext.window.Store3;
  const db = store.load();
  const date = '2026-10-28';
  assert.equal(store.historySet(db, date, 'Fajr', 'missed'), true);
  assert.equal(store.historyGet(db, date).Fajr, 'missed');
  assert.equal(store.historySet(db, date, 'Fajr', ''), true);
  assert.equal(db.history[date], undefined, 'undoing the only status removes the empty date record');
  assert.equal(store.historySet(db, date, 'NoPrayer', 'done'), false);
  assert.equal(store.historySet(db, 'not-a-date', 'Fajr', 'done'), false);
});

test('selecting a surah opens reading; audio remains on the explicit Listen control', () => {
  const block = pages.slice(pages.indexOf('window.renderSurahList ='), pages.indexOf('function qrSetPlayerVisibility'));
  assert.match(block, /<button type="button" class="surah-open"[^>]*aria-label=/);
  assert.match(block, /window\.quranOpenReader\(surah\.n\)/);
  assert.match(block, /window\.switchQTab\('read'\)/);
  assert.match(block, /querySelector\('\.surah-open'\)\.onclick = openForReading/);
  assert.doesNotMatch(block, /qrLoadAndPlay/);
  assert.match(reader, /mshPlay[\s\S]*?qrLoadAndPlay\(surahN - 1\)/);
});

test('static Qibla guidance never says rotation will move a static needle', () => {
  assert.match(compass, /state\.unsupported \? 'qibla\.static' : 'qibla\.noSensor'/);
  assert.match(compass, /function renderGuidance\(\)[\s\S]*?qibla\.howStatic/);
  assert.match(compass, /mode: state\.heading != null \? 'live'/);
  assert.match(T.en.qibla.howStatic, /does not react when you rotate/);
  assert.match(T.ar.qibla.howStatic, /لا يتفاعل مع تدوير الجهاز/);
  assert.match(T.en.qibla.howLive, /turn the device/);
  assert.match(T.ar.qibla.howLive, /أدر الجهاز/);
});

test('responsive mode changes preserve every page except the prayers/mobile-home alias', () => {
  const fn = functionSource(app, 'applyMMode');
  function transition(initialPage, initialMobile, nextMobile) {
    let mobile = initialMobile;
    let active = `page-${initialPage}`;
    const context = vm.createContext({
      document: {
        body: { classList: {
          contains: () => mobile,
          toggle: (_name, value) => { mobile = value; },
        } },
        querySelector: () => ({ id: active }),
      },
      buildMSwatches: () => {},
      moreSheetOpen: () => false,
      gotoPage: (page) => { active = `page-${mobile && page === 'prayers' ? 'mhome' : page}`; },
    });
    vm.runInContext(`${fn}\napplyMMode(${nextMobile});`, context);
    return active;
  }
  for (const page of ['calendar', 'qibla', 'quran', 'names', 'dhikr', 'stats', 'downloads', 'settings']) {
    assert.equal(transition(page, false, true), `page-${page}`, `desktop → mobile keeps ${page}`);
    assert.equal(transition(page, true, false), `page-${page}`, `mobile → desktop keeps ${page}`);
  }
  assert.equal(transition('prayers', false, true), 'page-mhome');
  assert.equal(transition('mhome', true, false), 'page-prayers');
});

test('GPS rejects stale, invalid and coarse positions, and animates only successful explicit updates', () => {
  const events = [];
  const S = { lat: 24.7, lon: 46.7, lang: 'en' };
  const context = vm.createContext({
    S, _locationRequestSeq: 7, GPS_POOR_ACCURACY_M: 5000,
    isFiniteLat: (n) => Number.isFinite(n) && Math.abs(n) <= 90,
    isFiniteLon: (n) => Number.isFinite(n) && Math.abs(n) <= 180,
    ...Object.fromEntries(['showToast', 'updateLocNames', 'closeLocModal', 'makkahFallback',
      'clearActiveSavedLocation', 'saveLoc', 'revGeo', 'fetchTimes', 'refreshTodaySchedule',
      'animateLocationArrival'].map((name) => [name, () => events.push(name)])),
  });
  const apply = vm.runInContext(`${functionSource(app, 'applyGPSPosition')}\napplyGPSPosition`, context);
  const fix = (latitude, accuracy) => ({ coords: { latitude, longitude: 139.6917, accuracy } });
  assert.equal(apply(fix(35.6895, 50), 6, true), false);
  assert.equal(events.length, 0, 'stale response does nothing');
  assert.equal(apply(fix(100, 50), 7, true), false);
  assert.equal(apply(fix(35.6895, 6000), 7, true), false);
  assert.equal(S.lat, 24.7, 'invalid coordinates or poor accuracy preserve the prior location');
  assert.ok(!events.includes('animateLocationArrival'));
  events.length = 0;
  assert.equal(apply(fix(35.6895, 50), 7, false), true);
  assert.equal(S.lat, 35.6895);
  assert.ok(!events.includes('animateLocationArrival'), 'automatic updates have no arrival animation');
  events.length = 0;
  assert.equal(apply(fix(35.7, 50), 7, true), true);
  assert.ok(events.indexOf('animateLocationArrival') > events.indexOf('closeLocModal'));
  assert.ok(events.includes('refreshTodaySchedule'));
});

test('PWA reports service-worker registration and offline-shell installation failures', () => {
  const buildWeb = read('scripts/build-web.js');
  const readme = read('README.md'), readmeAr = read('README.ar.md');
  assert.match(buildWeb, /console\.warn\('SalahNest service worker registration failed/);
  assert.match(buildWeb, /console\.error\('SalahNest offline shell installation failed/);
  assert.doesNotMatch(buildWeb, /serviceWorker\.register\('\.\/sw\.js'\)\.catch\(\(\) => \{\}\)/);
  assert.match(readme, /work offline only after the service worker installs successfully/);
  assert.match(readme, /Browser notifications depend on browser support/);
  assert.match(readmeAr, /بعد نجاح تثبيت Service Worker فقط/);
});

test('renderer registers one consumer-close state listener', () => {
  assert.equal((app.match(/PT\.onConsumerState\(/g) || []).length, 1);
  assert.match(app, /for \(const key of \['widget', 'mini'\]\)/);
});

test('all location saves restart the location-aware midnight timer', () => {
  const saveLoc = app.match(/^const saveLoc = \(\) => \{[\s\S]*?^\};/m);
  assert.ok(saveLoc, 'shared saveLoc helper exists');
  const calls = [];
  const context = vm.createContext({
    S: { lat: 35.6762, lon: 139.6503, city: 'Tokyo', country: 'Japan' },
    localStorage: { getItem: () => null, setItem: () => {} },
    roundKey: () => '35.68,139.65', pushCfg: () => calls.push('pushCfg'),
    scheduleMidnight: () => calls.push('midnight'),
  });
  vm.runInContext(`${saveLoc[0]}\nsaveLoc();`, context);
  assert.deepEqual(calls, ['pushCfg', 'midnight']);
});

test('editing the active saved location refreshes its timezone-dependent schedule and midnight timer', () => {
  const editLocation = functionSource(pages3, 'editLocation');
  const dialogs = [], calls = [];
  const context = vm.createContext({
    DB3: {
      locations: [{ id: 'tokyo', latitude: 35.6762, longitude: 139.6503, city: 'Tokyo', country: 'Japan', name: 'Tokyo', timezone: 'Asia/Tokyo' }],
      prefs: { activeLoc: 'tokyo' },
    },
    S: { lang: 'en' },
    COMMON_TIMEZONES: ['UTC', 'Asia/Riyadh', 'Asia/Dubai', 'Asia/Qatar'],
    openTextModal: (options) => dialogs.push(options),
    isValidTimezone: (value) => value === 'America/New_York',
    save3: () => calls.push('save3'), invalidateLocationRequests: () => calls.push('invalidate'),
    saveLoc: () => { calls.push('saveLoc'); calls.push('midnight'); }, fetchTimes: (lat, lon) => calls.push(`fetchTimes:${lat},${lon}`),
    refreshTodaySchedule: () => calls.push('refresh'), updateLocNames: () => calls.push('labels'),
    scheduleMidnight: () => calls.push('midnight'), renderLocations: () => calls.push('render'),
    showToast: () => calls.push('toast'),
  });
  vm.runInContext(`${editLocation}\nglobalThis.testEditLocation = editLocation;`, context);
  context.testEditLocation('tokyo');
  dialogs.shift().onOK('Tokyo');
  dialogs.shift().onOK('America/New_York');
  assert.equal(context.DB3.locations[0].timezone, 'America/New_York');
  assert.deepEqual(calls, ['save3', 'invalidate', 'saveLoc', 'midnight', 'fetchTimes:35.6762,139.6503', 'refresh', 'labels', 'render']);
});

console.log(`${checks} publication-readiness regression groups passed.`);
