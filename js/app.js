'use strict';

/* ════════════════════════════════════════════════════════════
   Prayer Times — app core: state, persistence, i18n, dashboard,
   countdown, sun times, location, desktop bridge, init.
   pages.js / pages3.js depend on: S, t(), fmt(), fmtAtLoc(), zonedNowHM(),
   showToast(), pushCfg(), PT.getDay(), applyLang().
   ════════════════════════════════════════════════════════════ */

/* ═══ ENGINE READY (calculation-contract load order) ═══
   The web/Android bundle (adhan-bundle.js) loads at the END of <body>, after
   app.js starts executing. init() waits (bounded) for the engine + shared
   contract; a late arrival resolves the promise and re-triggers the first
   calculation — degraded mode can never become permanent. On desktop the
   contract loads synchronously before app.js, so this resolves instantly. */
const engineReady = new Promise((resolve) => {
  if (typeof window !== 'undefined' && window.__ptAdhan && window.PT_ENGINE) return resolve(true);
  const t0 = Date.now();
  const iv = setInterval(() => {
    if (window.__ptAdhan && window.PT_ENGINE) { clearInterval(iv); resolve(true); }
    else if (Date.now() - t0 > 2000) { clearInterval(iv); resolve(false); }
  }, 50);
});

/* ═══ STATE ═══ */
const S = {
  lat: null, lon: null, city: '', country: '', locLabelKey: '',
  times: null, hijri: null,
  nextIdx: -1, lang: 'en',
  todaySchedule: null, // { timings, sun } from the shared prayer engine
  todayScheduleSettings: '',
  tomorrowFajr: null,
  cfg: {
    theme: 'islamic', method: '4', madhab: 'shafi',
    notif: false, adhanEnabled: false, beep: true, pulse: true, autoTheme: false, h24: false,
    notifMin: 10, iqamaMin: 0, autoSilent: false, autoSilentMin: 20, adhanType: 'alafasy', adhanVol: 1,
    reciter: 'ar.alafasy',
    adhanPerPrayer: { Fajr: true, Dhuhr: true, Asr: true, Maghrib: true, Isha: true },
    offsets: { Fajr: 0, Dhuhr: 0, Asr: 0, Maghrib: 0, Isha: 0 },
    desktop: { closeToTray: true, startWithWindows: false, overlay: true, silentPrayerToasts: false },
    widget: false, mini: false,
    preMin: { Fajr: 10, Dhuhr: 10, Asr: 10, Maghrib: 10, Isha: 10 },
    adhanProfiles: {},   // { Fajr: {reciter, vol}, ... } — falls back to adhanType/adhanVol
    dhikr: { preset: 'subhan', target: 33, count: 0, daily: {}, totals: {} },
  },
};

/* ═══ DESKTOP BRIDGE ═══ */
const PT = window.ptDesktop || null;
const IS_DESKTOP = !!PT;
let locationMidnightTimer = null;

/* v1.3.2 P9: dedup identical config pushes. init(), saveCfg() and saveLoc()
   can all fire within seconds; main only needs CHANGED configs. A real
   change (any field differs) always goes through. */
let lastPushedCfg = null;
function cfgFingerprint(cfg) {
  try { return JSON.stringify(cfg); } catch (e) { return null; }
}
function pushCfg() {
  if (!PT) { pushMobile(); pushWebAlerts(); return; }
  try {    // Active saved location's timezone (empty = system/unknown)
    if ((S.lat != null && !isFiniteLat(S.lat)) || (S.lon != null && !isFiniteLon(S.lon))) {
      showToast((S.lang === 'ar' ? 'إحداثيات غير صالحة — تحقق من الموقع' : 'Invalid coordinates — check your location'));
      return;
    }
    const adhanEnabled = S.cfg.adhanEnabled;
    const out = {
      lat: S.lat, lon: S.lon, method: S.cfg.method,
      madhab: S.cfg.madhab, offsets: S.cfg.offsets,
      notifMin: S.cfg.notifMin, notif: S.cfg.notif, beep: S.cfg.beep,
      iqamaMin: S.cfg.iqamaMin,
      silentPrayerToasts: S.cfg.desktop.silentPrayerToasts === true,
      adhanEnabled, adhanPerPrayer: S.cfg.adhanPerPrayer,
      adhanType: S.cfg.adhanType, adhanVol: S.cfg.adhanVol,
      lang: S.lang,
      tz: resolveTz(),
      preMin: S.cfg.preMin, adhanProfiles: S.cfg.adhanProfiles || {},
    };
    const fp = cfgFingerprint(out);
    if (fp && fp === lastPushedCfg) { pushMobile(); return; }
    lastPushedCfg = fp;
    // P9 diagnostics: every REAL push is visible in azan-debug.log with its
    // trigger, so a future "adhan:false" mystery can be traced from the log.
    try { if (PT.debug) PT.debug('config push', { adhanEnabled, adhanType: out.adhanType, trigger: String((new Error().stack || '').split('\n')[2] || '').trim() }); } catch (e) {}
    PT.updateConfig(out).catch(() => { /* desktop bridge rejected config — coords validated above; renderer UI already reflects the same state */ });
    PT.setCloseToTray(S.cfg.desktop.closeToTray);
    PT.setOverlayEnabled(S.cfg.desktop.overlay);
    PT.setTheme(S.cfg.theme, themeIsDark(S.cfg.theme));
    // startWithWindows is applied on toggle only (avoid re-registering each push)
  } catch (e) { /* never break the UI */ }
  pushMobile();
}

/* ═══ TIMEZONE RESOLUTION (Phase 3 fix) ═══ */
/* The active saved location's stored timezone — an explicitly chosen value
   ALWAYS wins. Callers layer computed lookups (e.g. tz-lookup from GPS
   coordinates) underneath, never over this. */
function activeLocTz() {
  const prefs = (typeof DB3 !== 'undefined' && DB3 && DB3.prefs) ? DB3.prefs : null;
  const actLoc = prefs ? DB3.locations.find((l) => l.id === prefs.activeLoc) : null;
  if (!actLoc || S.lat == null || S.lon == null) return null;
  const lat = Number(actLoc.latitude), lon = Number(actLoc.longitude);
  if (!Number.isFinite(lat) || !Number.isFinite(lon)
    || lat.toFixed(4) !== Number(S.lat).toFixed(4)
    || lon.toFixed(4) !== Number(S.lon).toFixed(4)) return null;
  return typeof actLoc.timezone === 'string' ? actLoc.timezone : '';
}

/* An explicit saved zone wins. Only cache valid coordinate lookups; do not
   pin a missed lookup during startup or make it depend on localStorage. */
let tzMemo = null;
let tzWarningKey = '';
function resolveTz() {
  const stored = activeLocTz();
  if (stored !== null) {
    if (stored && isValidTimezone(stored)) return stored;
    // Blank on a saved location explicitly means this device's timezone.
    if (stored === '') {
      try { return Intl.DateTimeFormat().resolvedOptions().timeZone || ''; } catch (e) { return ''; }
    }
  }
  if (S.lat == null || S.lon == null || !isFiniteLat(S.lat) || !isFiniteLon(S.lon)) return '';
  const loc = `${S.lat.toFixed(4)},${S.lon.toFixed(4)}`;
  const key = `${S.lat.toFixed(2)},${S.lon.toFixed(2)}`;
  if (tzMemo && tzMemo.loc === loc) return tzMemo.zone;
  try {
    const cache = JSON.parse(localStorage.getItem('pttz') || 'null');
    const zone = cache && cache._loc === loc && cache[key];
    if (isValidTimezone(zone)) {
      tzMemo = { loc, zone };
      return zone;
    }
  } catch (e) { /* storage not available: still use the bundled lookup */ }
  try {
    // Android and web expose the bundle as tzLookup; Electron loads the
    // same dependency as a classic script, without opening the sandbox.
    const lookup = window.tzLookup || window.tzlookup;
    if (typeof lookup === 'function') {
      const zone = lookup(S.lat, S.lon);
      if (isValidTimezone(zone)) {
        tzMemo = { loc, zone };
        try { localStorage.setItem('pttz', JSON.stringify({ _loc: loc, [key]: zone })); } catch (e) { /* in-memory cache is enough */ }
        return zone;
      }
    }
  } catch (e) { /* fall through to a device timezone */ }
  if (tzWarningKey !== loc && (IS_DESKTOP || typeof (window.tzLookup || window.tzlookup) === 'function')) {
    tzWarningKey = loc;
    console.warn('[SalahNest] Could not resolve the location timezone; using the device timezone.');
  }
  return '';
}

/* Absolute "now" for all next/past logic: when the active location lives in
   a different timezone, its wall clock differs from the device's — compute
   device-relative time via the location's UTC offset (DST-safe; Intl uses
   the tz database, no network). Falls back to plain now when no zone. */
/* The absolute current instant. All next/past/countdown logic compares
   ABSOLUTE instants, so "now" needs no timezone math: the active location's
   wall clock only matters when FORMATTING for display (fmtAtLoc) or picking
   the calendar day (Engine.zonedToday in refreshTodaySchedule). */
function instantNow() {
  return new Date();
}

/* Format an absolute instant as wall-clock in the ACTIVE LOCATION's timezone
   (device-local when no zone is known). Used for contract instants — HH:MM
   strings from the engine are already location-local, but instants need this
   to display correctly on a device in a different timezone. */
function fmtAtLoc(d, force24 = false) {
  const tz = resolveTz();
  if (!tz || typeof Intl === 'undefined') return fmt(d);
  try {
    return new Intl.DateTimeFormat('en-US', {
      timeZone: tz, hour: '2-digit', minute: '2-digit',
      hour12: force24 ? false : !S.cfg.h24,
    }).format(d);
  } catch (e) { return fmt(d); }
}

/* Current wall-clock minutes-since-midnight in `tz` (device-local when
   empty). Intl may render midnight's hour as "24" — +hour % 24 handles it.
   Comparisons against location-formatted HH:MM strings MUST use this, not
   the device's getHours(). */
function zonedNowHM(tz) {
  const deviceNow = () => { const n = new Date(); return n.getHours() * 60 + n.getMinutes(); };
  try {
    if (!tz || typeof Intl === 'undefined') return deviceNow();
    const parts = {};
    for (const x of new Intl.DateTimeFormat('en-US', { timeZone: tz, hour12: false,
      hour: '2-digit', minute: '2-digit' }).formatToParts(new Date())) parts[x.type] = x.value;
    return ((+parts.hour) % 24) * 60 + (+parts.minute);
  } catch (e) { return deviceNow(); }
}

/* Milliseconds until the next midnight IN THE LOCATION'S timezone (device
   midnight when tz is empty). The location day key from Engine.zonedToday is
   monotone in time, so a forward scan with bisection is exact and DST-safe
   by construction. Pure — takes (tz, now) and is unit-tested. */
function msToNextLocationMidnight(tz, now) {
  const n = (now instanceof Date) ? now : new Date(now == null ? Date.now() : now);
  const E = (typeof window !== 'undefined') ? window.PT_ENGINE : null;
  const deviceMidnight = () => {
    const d = new Date(n); d.setHours(24, 0, 0, 0); return d.getTime() - n.getTime();
  };
  if (!tz || !E || typeof E.zonedToday !== 'function') return deviceMidnight();
  try {
    const cur = E.zonedToday(tz, n).key;
    let t = n.getTime(), step = 30 * 60000; // coarse scan: 30m → up to 6h steps
    for (;;) {
      if (E.zonedToday(tz, new Date(t + step)).key !== cur) break;
      t += step;
      if (step < 6 * 3600000) step *= 2;
    }
    let lo = t, hi = t + step; // lo: still the current day, hi: the next day
    while (hi - lo > 1000) {
      const mid = Math.floor((lo + hi) / 2);
      if (E.zonedToday(tz, new Date(mid)).key === cur) lo = mid; else hi = mid;
    }
    return hi - n.getTime();
  } catch (e) { return deviceMidnight(); }
}

/* Coordinate validation (also enforced in the main process before scheduling). */
function isFiniteLat(v) { const n = Number(v); return Number.isFinite(n) && Math.abs(n) <= 90; }
function isFiniteLon(v) { const n = Number(v); return Number.isFinite(n) && Math.abs(n) <= 180; }

/* Dark flag for ANY theme (built-ins by .dark; customs by token luminance). */
function themeIsDark(id) {
  const th = THEMES.find((x) => x.id === id);
  if (th) return th.dark !== false;
  const custom = (typeof DB3 !== 'undefined' && DB3) ? DB3.customThemes.find((c) => c.id === id) : null;
  if (custom && custom.tokens) {
    const hex = (custom.tokens.bg || '#000').replace('#', '');
    const full = hex.length === 3 ? hex.split('').map((c) => c + c).join('') : hex;
    const r = parseInt(full.slice(0, 2), 16) || 0, g = parseInt(full.slice(2, 4), 16) || 0, b = parseInt(full.slice(4, 6), 16) || 0;
    return (0.299 * r + 0.587 * g + 0.114 * b) < 140; // relative luminance
  }
  return true;
}

/* Reusable in-app text-input modal — replaces window.prompt(), which is a
   silent no-op in packaged Electron. Usage: openTextModal({title, label,
   initial, ok, onOK}). Cancel/Esc/overlay-click → onOK never called. */
function openTextModal({ title, label, initial = '', ok, onOK }) {
  const ov = $('txtModal'), inp = $('txtModalInput');
  if (!ov || !inp) return;
  if (!ov.classList.contains('open')) _textModalOpener = document.activeElement;
  $('txtModalTitle').textContent = title || '';
  $('txtModalLabel').textContent = label || '';
  $('txtModalOk').textContent = ok || (S.lang === 'ar' ? 'موافق' : 'OK');
  inp.value = initial || '';
  setLayerOpen(ov, true);
  const done = (val) => {
    setLayerOpen(ov, false);
    inp.onkeydown = null; $('txtModalOk').onclick = null; $('txtModalCancel').onclick = null;
    ov.onclick = null;
    document.removeEventListener('keydown', esc, true);
    if (val != null && onOK) onOK(val);
    const opener = _textModalOpener; _textModalOpener = null;
    if (opener && opener !== document.body && opener.isConnected && typeof opener.focus === 'function') opener.focus();
  };
  const esc = (e) => { if (e.key === 'Escape') { e.stopPropagation(); done(null); } };
  $('txtModalOk').onclick = () => done(inp.value);
  $('txtModalCancel').onclick = () => done(null);
  ov.onclick = (e) => { if (e.target === ov) done(null); };
  inp.onkeydown = (e) => { if (e.key === 'Enter') { e.preventDefault(); done(inp.value); } };
  document.addEventListener('keydown', esc, true);
  setTimeout(() => { inp.focus(); inp.select(); }, 30);
}

/* ═══ MOBILE (Android/Capacitor): feed the local-notification scheduler ═══ */
function pushMobile() {
  if (typeof window === 'undefined' || !window.ptMobile) return;
  try {
    window.ptMobile.setConfig({
      lat: S.lat, lon: S.lon, method: S.cfg.method, madhab: S.cfg.madhab,
      offsets: S.cfg.offsets, preMin: S.cfg.preMin, notifMin: S.cfg.notifMin, iqamaMin: S.cfg.iqamaMin,
      adhanPerPrayer: S.cfg.adhanPerPrayer, notif: S.cfg.notif, lang: S.lang,
      tz: resolveTz(),
      // v1.4.0: the adhan switch + reciter pick the Android notification
      // channel (per-reciter adhan sound) — previously not sent at all.
      adhanEnabled: S.cfg.adhanEnabled, adhanType: S.cfg.adhanType, beep: S.cfg.beep,
    });
  } catch (e) { /* never break the UI */ }
}
function pushWebAlerts() {
  if (!window.PTWebAlerts || IS_DESKTOP || (window.Capacitor && window.Capacitor.isNativePlatform())) return;
  window.PTWebAlerts.configure({
    ...S.cfg, lat: S.lat, lon: S.lon, tz: resolveTz(), lang: S.lang,
  }, {
    onAdhan: (prayer) => { showAzanScreen(prayer); playAdhanBrowser(prayer); },
    onBeep: beep,
    onError: () => showToast(S.lang === 'ar' ? 'تعذر عرض الإشعار — تحقق من أذونات المتصفح' : 'Could not show notification — check browser permissions'),
  });
}
window.addEventListener('load', () => { pushMobile(); pushWebAlerts(); });

/* Iqama reminder exists on desktop and Android (native scheduler) only; the
   plain-web alert engine has no iqama, so hide the row there. */
window.addEventListener('DOMContentLoaded', () => {
  const native = !!(window.Capacitor && window.Capacitor.isNativePlatform && window.Capacitor.isNativePlatform());
  if (!IS_DESKTOP && !native) document.querySelectorAll('.only-iqama').forEach((el) => { el.hidden = true; });
  // Auto-silent needs the Android DND bridge; hide it on desktop and web.
  if (!native) document.querySelectorAll('.only-autosilent').forEach((el) => { el.hidden = true; });
});

/* ═══ ANDROID: mobile UI + hide desktop-only settings once DOM is up ═══ */
window.addEventListener('DOMContentLoaded', () => {
  if (!(window.Capacitor && window.Capacitor.isNativePlatform())) return;
  initMobileUI();
  // v1.4.0: Android adhan honesty — the overlay/volume rows carry the
  // .only-desktop class (hidden by initMobileUI); here we surface the
  // plain-language note and the per-prayer mute explanation.
  const note = document.getElementById('androidAzanNote');
  if (note) note.style.display = '';
  const perSub = document.getElementById('slPerPrayer');
  if (perSub && !document.getElementById('androidPerNote')) {
    const perNote = document.createElement('div');
    perNote.className = 'note'; perNote.id = 'androidPerNote';
    perSub.insertAdjacentElement('afterend', perNote);
  }
  applyAndroidAdhanNotesLang();
});

/* ═══ MOBILE UI (Android / narrow viewport): dedicated home + 5-tab nav + More sheet ═══ */
let mWired = false;
function initMobileUI() {
  if (!IS_DESKTOP) document.querySelectorAll('.only-desktop').forEach((el) => { el.hidden = true; });
  if (!mWired) {
    mWired = true;
    const wire = (id, fn) => { const el = $(id); if (el) el.onclick = fn; };
    wire('mMoreTab', openMoreSheet);
    wire('mMoreClose', () => closeMoreSheet());
    wire('mQiblaBtn', () => gotoPage('qibla'));
    wire('mLocChip', onLocChip);
    wire('mLoc', () => { closeMoreSheet(); openLocModal(); });
    wire('mLang', () => $('langBtn').click());
    const sheet = $('mMoreSheet');
    if (sheet) sheet.addEventListener('click', (e) => { if (e.target === sheet) closeMoreSheet(); });
    if (sheet) sheet.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); closeMoreSheet(); return; }
      if (e.key !== 'Tab') return;
      const buttons = [...sheet.querySelectorAll('button:not(:disabled)')].filter((b) => b.getClientRects().length);
      const first = buttons[0], last = buttons[buttons.length - 1];
      if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last?.focus(); }
      if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first?.focus(); }
    });
    buildMSwatches();
  }
}

/* m-mode tracks the viewport live: on (Android) or ≤768px wide; off above.
   Prevents an empty screen when a window is opened small then enlarged. */
function applyMMode(on) {
  const was = document.body.classList.contains('m-mode');
  if (on === was) return;
  const current = (document.querySelector('.page.active') || {}).id || 'page-prayers';
  let page = current.replace(/^page-/, '');
  document.body.classList.toggle('m-mode', on);
  if (!on && moreSheetOpen()) closeMoreSheet(false);
  if (on) buildMSwatches();
  if (on && page === 'prayers') page = 'mhome';
  else if (!on && page === 'mhome') page = 'prayers';
  gotoPage(page);
}

function moreSheetOpen() { const sh = $('mMoreSheet'); return !!(sh && sh.classList.contains('open')); }
function openMoreSheet() {
  const sh = $('mMoreSheet'); if (!sh) return;
  buildMSwatches();
  setLayerOpen(sh, true);
  $('mMoreTab').setAttribute('aria-expanded', 'true');
  $('mMoreClose').focus();
  $('appShell').inert = true;
  document.querySelector('.bnav').inert = true;
}
function closeMoreSheet(restoreFocus = true) {
  const sh = $('mMoreSheet'); if (!sh || !moreSheetOpen()) return;
  $('appShell').inert = false;
  document.querySelector('.bnav').inert = false;
  $('mMoreTab').setAttribute('aria-expanded', 'false');
  if (restoreFocus) $('mMoreTab').focus();
  else if (sh.contains(document.activeElement)) document.activeElement.blur();
  setLayerOpen(sh, false);
}

function buildMSwatches() {
  const wrap = $('mSwatches'); if (!wrap) return;
  wrap.innerHTML = '';
  wrap.setAttribute('role', 'group');
  wrap.setAttribute('aria-label', S.lang === 'ar' ? 'اختر المظهر' : 'Choose appearance');
  THEMES.forEach((th) => {
    const b = document.createElement('button');
    b.className = 'sw' + (th.id === S.cfg.theme ? ' active' : '');
    b.dataset.theme = th.id; b.title = S.lang === 'ar' ? th.ar : th.en;
    b.setAttribute('aria-label', b.title);
    b.setAttribute('aria-pressed', String(th.id === S.cfg.theme));
    const dot = document.createElement('span'); dot.className = 'sw-dot'; dot.style.background = themePreview(th);
    dot.setAttribute('aria-hidden', 'true'); b.appendChild(dot);
    b.onclick = (e) => { PTMotion.themeChange(() => { applyTheme(th.id); saveCfg(); buildSwatches(); buildMSwatches(); }, e); };
    wrap.appendChild(b);
  });
}

function themePreview(th) {
  // One clear circular marker per theme; the full palette remains in THEMES.
  return th.color;
}

/* ── mHome renderers (dedicated mobile home screen) ── */
function renderMHome() {
  if (!S.times) return;
  const info = nextPrayerInfo();
  if (!info) return;
  // Absolute instants from the contract when available — offsets are already
  // applied by the engine, so they must NOT be added again here, and display
  // must follow the location's wall clock (not the device's).
  const I = S.todaySchedule && S.todaySchedule.instants;
  const atOf = (p) => (I && Number.isFinite(I[p])) ? new Date(I[p]) : adjTime(p, S.times[p]);
  const showAt = (p) => (I && Number.isFinite(I[p])) ? fmtAtLoc(atOf(p)) : fmt(atOf(p));
  $('mLocName').textContent = S.city ? `${S.city}${S.country ? ', ' + S.country : ''}` : (S.lat != null ? `${S.lat.toFixed(2)}, ${S.lon.toFixed(2)}` : '—');
  if (typeof paintLocCta === 'function') paintLocCta();
  $('mHijri').textContent = S.hijri
    ? `${S.hijri.day} ${(S.lang === 'ar' ? HMA : HME)[parseInt(S.hijri.month.number) - 1]} ${S.hijri.year} ${S.lang === 'ar' ? 'هـ' : 'AH'}`
    : hijriOf(new Date());
  $('mNextLbl').textContent = t('nextPrayer');
  $('mName').textContent = S.lang === 'ar' ? AR_PRAYER[info.next.prayer] : info.next.prayer;
  $('mTime').textContent = ((I && Number.isFinite(I[info.next.prayer])) ? fmtAtLoc(info.next.at) : fmt(info.next.at)) + (info.isTomorrow ? ` · ${t('tomorrow')}` : '');
  $('mCdLbl').textContent = t('startsIn');
  const now = instantNow();
  $('mStrip').innerHTML = PRAYERS.map((p, i) => {
    const at = atOf(p);
    const isNext = info.idx === i && !info.isTomorrow;
    const isPast = at < now && !isNext;
    return `<div role="listitem" class="pcard pt-${p.toLowerCase()}${isNext ? ' next' : ''}${isPast ? ' past' : ''}">
      <div class="ic">${ICON_PRAYER[p]}</div>
      <div class="nm">${S.lang === 'ar' ? AR_PRAYER[p] : p}${isNext ? `<span class="mobile-next">${t('next')}</span>` : ''}</div>
      <div class="tm">${showAt(p)}</div>
    </div>`;
  }).join('');
}

function renderMHomeSun() {
  const src = $('sunGrid'); if (!src) return;
  const dst = $('sunGridM'); if (!dst) return;
  dst.innerHTML = src.innerHTML;
  if (window.PTMotion) { try { PTMotion.updateSunArc(); } catch (e) { /* no times yet */ } }
}

function renderMHomeCards() {
  if (window.renderRamadan) renderRamadan('ramadanCardM');
  if (window.renderDailyCard) renderDailyCard('dailyCardM');
  if (window.renderHistory) renderHistory('histChipsM');
  if (window.renderContinueReading) window.renderContinueReading();
}

if (PT) {
  PT.onNavigate((page) => gotoPage(page === 'prayers' && document.body.classList.contains('m-mode') ? 'mhome' : page));
  if (typeof PT.onConsumerState === 'function') PT.onConsumerState((state) => {
    if (!state || typeof state !== 'object') return;
    let changed = false;
    for (const key of ['widget', 'mini']) {
      if (typeof state[key] === 'boolean' && S.cfg[key] !== state[key]) {
        S.cfg[key] = state[key]; changed = true;
      }
    }
    if (!changed) return;
    try { localStorage.setItem('pts', JSON.stringify(S.cfg)); } catch (e) { /* keep UI usable */ }
    if (typeof renderSettings === 'function') renderSettings();
  });

}

/* ═══ I18N ═══ */
function t(key) {
  const parts = key.split('.');
  let cur = T[S.lang] || T.en;
  for (const p of parts) { cur = cur && cur[p]; }
  if (cur == null) { cur = T.en; for (const p of parts) cur = cur && cur[p]; }
  return cur == null ? key : cur;
}

let _textModalOpener = null;
function setLayerOpen(el, open) {
  if (!el) return;
  const isOpen = !!open;
  el.classList.toggle('open', isOpen);
  if (isOpen) el.removeAttribute('inert');
  else el.setAttribute('inert', '');
  el.setAttribute('aria-hidden', String(!isOpen));
}
window.setLayerOpen = setLayerOpen;

const $ = (id) => document.getElementById(id);

function fmtDate(d, opts) {
  const zone = resolveTz();
  return d.toLocaleDateString(S.lang === 'ar' ? 'ar-SA' : 'en-US', { ...opts, timeZone: zone || undefined });
}
function updateTopbarDate() {
  const date = $('tbDate');
  if (date) date.textContent = fmtDate(new Date(), { weekday: 'short', day: 'numeric', month: 'short' });
}

function hijriOf(date) {
  try {
    return new Intl.DateTimeFormat(S.lang === 'ar' ? 'ar-SA-u-ca-islamic-umalqura-nu-latn' : 'en-US-u-ca-islamic-umalqura-nu-latn', { day: 'numeric', month: 'long', year: 'numeric', timeZone: resolveTz() || undefined }).format(date);
  } catch (e) { return ''; }
}
function hijriDayNum(date) {
  try {
    return new Intl.DateTimeFormat('en-u-ca-islamic-umalqura-nu-latn', { day: 'numeric' }).format(date);
  } catch (e) { return ''; }
}

/* ═══ PERSISTENCE (same keys as Phase 1) ═══ */
function load() {
  try {
    const s = localStorage.getItem('pts');
    if (s) {
      const stored = JSON.parse(s);
      if (stored && typeof stored === 'object' && !Array.isArray(stored)) {
        const { adhan, ...cfg } = stored;
        const flag = cfg.adhanEnabled ?? adhan;
        cfg.adhanEnabled = flag === true || flag === 'true';
        S.cfg = deepMerge(defaultCfg(), cfg);
        if (Object.prototype.hasOwnProperty.call(stored, 'adhan')) {
          try { localStorage.setItem('pts', JSON.stringify(S.cfg)); } catch (e) { /* valid for this session */ }
        }
      }
    }
    if (s && S.cfg.methodAutoDone === undefined) S.cfg.methodAutoDone = true; // existing installs keep their method
    const l = localStorage.getItem('ptl');
    if (l) {
      const d = JSON.parse(l), lat = Number(d.lat), lon = Number(d.lon);
      if (d.lat != null && d.lon != null && isFiniteLat(lat) && isFiniteLon(lon)) {
        S.lat = lat; S.lon = lon;
        const key = roundKey(lat, lon);
        if (d.labelKey === key) {
          S.city = typeof d.city === 'string' ? d.city : '';
          S.country = typeof d.country === 'string' ? d.country : '';
          S.locLabelKey = key;
        } else {
          S.city = ''; S.country = ''; S.locLabelKey = '';
        }
      }
    }
    const c = localStorage.getItem('ptt'); if (c) { const d = JSON.parse(c); S.times = d.times; S.hijri = d.hijri; }
    const lg = localStorage.getItem('ptlg');
    if (lg) S.lang = lg;
    // First run: follow the browser/phone language so Arabic speakers don't
    // land on an all-English app. A saved choice always wins.
    else if (typeof navigator !== 'undefined' && /^ar/i.test(navigator.language || '')) S.lang = 'ar';
    // Normalize numeric settings (old saves may hold 0 that was mis-stored, or junk)
    const nm = Number(S.cfg.notifMin);
    S.cfg.notifMin = Number.isFinite(nm) ? Math.min(120, Math.max(0, Math.round(nm))) : 10;
    const im = Number(S.cfg.iqamaMin);
    S.cfg.iqamaMin = Number.isFinite(im) ? Math.min(60, Math.max(0, Math.round(im))) : 0;
    const asm = Number(S.cfg.autoSilentMin);
    S.cfg.autoSilentMin = Number.isFinite(asm) ? Math.min(120, Math.max(5, Math.round(asm))) : 20;
    S.cfg.autoSilent = S.cfg.autoSilent === true;
    const av = Number(S.cfg.adhanVol);
    S.cfg.adhanVol = Number.isFinite(av) ? Math.min(1, Math.max(0, av)) : 1;
  } catch (e) { /* fresh start */ }
}
function defaultCfg() {
  return JSON.parse(JSON.stringify(S.cfg));
}
function deepMerge(base, over) {
  if (over == null) return base;
  if (Array.isArray(over) || typeof over !== 'object') return over;
  const out = { ...base };
  for (const k of Object.keys(over)) {
    out[k] = (over[k] && typeof over[k] === 'object' && !Array.isArray(over[k]) && base[k] && typeof base[k] === 'object')
      ? deepMerge(base[k], over[k]) : over[k];
  }
  // Theme id migration from Phase 1 saves
  if (out.theme && THEME_MIGRATE[out.theme]) out.theme = THEME_MIGRATE[out.theme];
  return out;
}
const saveCfg = () => { localStorage.setItem('pts', JSON.stringify(S.cfg)); pushCfg(); };
const saveLoc = () => {
  const labelKey = (S.lat != null && S.lon != null && (S.city || S.country)) ? roundKey(S.lat, S.lon) : '';
  S.locLabelKey = labelKey;
  localStorage.setItem('ptl', JSON.stringify({ lat: S.lat, lon: S.lon, city: S.city, country: S.country, labelKey }));
  // Location changed → the coordinate→timezone cache is meaningless now.
  try {
    const cached = localStorage.getItem('pttz');
    if (cached) {
      const map = JSON.parse(cached);
      const cur = (S.lat != null && S.lon != null) ? S.lat.toFixed(4) + ',' + S.lon.toFixed(4) : '';
      if (map._loc !== cur) {
        Object.keys(map).forEach((k) => { delete map[k]; });
        localStorage.setItem('pttz', JSON.stringify(map));
      }
    }
  } catch (e) { /* ignore */ }
  pushCfg();
  if (typeof scheduleMidnight === 'function') scheduleMidnight();
};
const saveTimes = () => localStorage.setItem('ptt', JSON.stringify({ times: S.times, hijri: S.hijri }));

/* ═══ THEME ═══ */
function applyTheme(id) {
  if (!THEMES.some((x) => x.id === id)) {
    // allow saved custom themes (pt3) — validated by store3
    const custom = (typeof DB3 !== 'undefined' && DB3) ? DB3.customThemes.find((c) => c.id === id) : null;
    if (!custom) id = 'islamic';
  }
  S.cfg.theme = id;
  document.body.dataset.theme = id;
  const themeColor = document.querySelector?.('meta[name="theme-color"]');
  if (themeColor && window.getComputedStyle) themeColor.content = window.getComputedStyle(document.body).getPropertyValue('--bg').trim();
  document.querySelectorAll('.sw').forEach((el) => {
    const active = el.dataset.theme === id;
    el.classList.toggle('active', active);
    el.setAttribute('aria-pressed', String(active));
  });
  const sel = $('setTheme'); if (sel) sel.value = id;
  if (PT) { PT.setTheme(id, themeIsDark(id)); if (S.cfg.widget) PT.widgetToggle(true); }
  // Android status bar icons follow the theme's luminance
  if (typeof window.ptStatusBar === 'function') {
    const th = THEMES.find((x) => x.id === id);
    const dark = th ? (th.dark !== false) : false;
    window.ptStatusBar(dark);
  }
}
/* Time-based theme (opt-in): OLED between Maghrib and Fajr, otherwise the
   user's chosen theme (or Islamic when that one is dark). Never overwrites
   the saved theme choice, so switching it off restores it exactly. */
function autoThemeTick() {
  if (!S.cfg.autoTheme) {
    if (S._autoTheme) { S._autoTheme = null; applyTheme(S.cfg.theme); }
    return;
  }
  const I = S.todaySchedule && S.todaySchedule.instants;
  if (!I || !Number.isFinite(I.Maghrib) || !Number.isFinite(I.Fajr)) return;
  const now = Date.now();
  const night = now >= I.Maghrib || now < I.Fajr;
  const base = S.cfg.theme;
  const target = night ? 'oled' : (themeIsDark(base) ? 'islamic' : base);
  if (S._autoTheme === target) return;
  S._autoTheme = target;
  applyTheme(target);
  S.cfg.theme = base;
}
function buildSwatches() {
  const wrap = $('sbSwatches'); if (!wrap) return;
  wrap.innerHTML = '';
  wrap.setAttribute('role', 'group');
  wrap.setAttribute('aria-label', S.lang === 'ar' ? 'اختر المظهر' : 'Choose appearance');
  THEMES.forEach((th) => {
    const b = document.createElement('button');
    b.className = 'sw' + (th.id === S.cfg.theme ? ' active' : '');
    b.dataset.theme = th.id;
    b.title = S.lang === 'ar' ? th.ar : th.en;
    b.setAttribute('aria-label', b.title);
    b.setAttribute('aria-pressed', String(th.id === S.cfg.theme));
    // Sidebar variant: colour dot + theme name. Mobile sheet keeps bare
    // colour squares (.ms .sw), where saving space matters more because the
    // sheet covers content.
    if (wrap.closest('.sb-foot')) {
      b.style.background = 'none';
      const dot = document.createElement('span'); dot.className = 'sw-dot'; dot.style.background = themePreview(th);
      const lbl = document.createElement('span'); lbl.className = 'sw-lbl'; lbl.textContent = S.lang === 'ar' ? th.ar : th.en;
      b.appendChild(dot); b.appendChild(lbl);
    } else {
      b.style.background = themePreview(th);
      b.title = S.lang === 'ar' ? th.ar : th.en;
    }
    b.onclick = (e) => { PTMotion.themeChange(() => { applyTheme(th.id); saveCfg(); }, e); };
    wrap.appendChild(b);
  });
}

/* ═══ NAVIGATION ═══ */
const PAGE_ORDER = ['prayers', 'mhome', 'planner', 'calendar', 'qibla', 'quran', 'names', 'dhikr', 'stats', 'downloads', 'contact', 'settings'];
function gotoPage(name) {
  if (document.body.classList.contains('m-mode') && name === 'prayers') name = 'mhome';
  if (window.PTCompass && name !== 'qibla') window.PTCompass.stop();
  // Sidebar active states update instantly (responsiveness); the page swap
  // itself rides a shared-axis View Transition when supported + motion OK.
  const dest = name === 'mhome' ? 'prayers' : name;
  document.querySelectorAll('[data-page]').forEach((b) => b.classList.toggle('active', b.dataset.page === dest));
  window.PTAtlas?.navigate(name);
  if (window.PTMotion) {
    const prevName = ((document.querySelector('.page.active') || {}).id || '').replace('page-', '');
    PTMotion.navigate(() => _activatePage(name), PAGE_ORDER.indexOf(name), PAGE_ORDER.indexOf(prevName));
  } else _activatePage(name);
}
function _activatePage(name) {
  document.querySelectorAll('.page').forEach((p) => p.classList.remove('active'));
  const pg = $('page-' + name); if (pg) pg.classList.add('active');
  if (window.PTMotion && pg && (name === 'prayers' || name === 'mhome')) PTMotion.revealHome(pg);
  const content = document.querySelector('main.content');
  if (content) content.scrollTop = 0;
  syncMiniBar();
  if (name === 'mhome') { renderMHome(); renderMHomeCards(); }
  if (window.PTMotion && name === 'mhome') PTMotion.stagger($('mStrip'));
  // Sidebar indicator + list stagger + sun arc — the motion module keeps one
  // gold bar for the whole rail and slides it to the active row (transform-only).
  if (window.PTMotion) {
    PTMotion.layoutIndicators();
    PTMotion.stagger($('prayerCards'));
    try { PTMotion.updateSunArc(); } catch (e) { /* times not ready */ }
  }
  if (name === 'planner') window.PTPlanner?.mount();
  if (name === 'calendar' && window.renderCalendar) renderCalendar();
  if (name === 'quran' && window.renderSurahList) renderSurahList();
  if (name === 'names' && window.renderNames) renderNames();
  if (name === 'dhikr' && window.renderDhikr) { renderDhikr(); }
  if (name === 'dhikr' && window.renderDhikrLibrary) renderDhikrLibrary();
  if (name === 'stats' && window.renderStats) renderStats();
  if (name === 'settings' && window.renderSettings) { renderSettings(); if (window.renderLocations) renderLocations(); if (window.renderThemeBuilder) renderThemeBuilder(); }
  if (name === 'qibla' && window.renderQibla) renderQibla();
  if (name === 'prayers') { if (window.renderHistory) renderHistory(); if (window.renderRamadan) renderRamadan(); if (window.renderDailyCard) renderDailyCard(); }
}

/* ═══ TOAST ═══ */
let toastTimer = null;
function showToast(msg, ms = 3000) {
  const el = $('toast'); el.textContent = msg; el.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('show'), ms);
}

/* ═══ TIME HELPERS ═══ */
/* Parse a time string robustly: local engine gives clean "HH:MM", but the
   browser API fallback may append timezone suffixes like "05:27 (EET)". */
function parseHM(str) {
  const m = String(str).match(/(\d{1,2}):(\d{2})/);
  return m ? [parseInt(m[1], 10), parseInt(m[2], 10)] : [0, 0];
}
function timeStrToDate(str, base = new Date()) {
  const [h, m] = parseHM(str);
  const d = new Date(base); d.setHours(h, m, 0, 0);
  return d;
}
function adjTime(name, str) {
  const off = (S.cfg.offsets[name] || 0);
  const [h, m] = parseHM(str);
  const d = new Date(); d.setHours(h, m + off, 0, 0);
  return d;
}
function fmt(d) {
  return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', hour12: !S.cfg.h24 });
}
function fmtCountdown(ms) {
  const s = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), ss = s % 60;
  return [h, m, ss].map((v) => String(v).padStart(2, '0')).join(':');
}
function pad2(n) { return String(n).padStart(2, '0'); }

/* ═══ API FETCH (display source of truth) ═══ */
/* Network wrapper: single-flight per endpoint + exponential backoff +
   navigator.onLine awareness. Local-only features never go through this. */
const _netInflight = new Map();
const _netBackoff = new Map();
const NET_TIMEOUT_MS = 12000; // per-request; a hung request never blocks its key forever
function netFetch(url) {
  // Dedup key = FULL URL. Truncating at '?' made different queries (cities,
  // coordinates) share one key and cross-contaminate responses.
  const key = url;
  if (!navigator.onLine) return Promise.reject(new Error('offline'));
  if (_netInflight.has(key)) return _netInflight.get(key);
  const delay = _netBackoff.get(key) || 0;
  const ctrl = (typeof AbortController !== 'undefined') ? new AbortController() : null;
  const timer = ctrl ? setTimeout(() => ctrl.abort(), NET_TIMEOUT_MS) : null;
  const p = (async () => {
    if (delay) await new Promise((r) => setTimeout(r, delay));
    try {
      const r = await fetch(url, ctrl ? { signal: ctrl.signal } : undefined);
      if (!r.ok) throw new Error('HTTP ' + r.status);
      _netBackoff.delete(key);
      return r;
    } catch (e) {
      _netBackoff.set(key, Math.min(60000, (delay || 1000) * 2));
      throw e;
    } finally {
      if (timer) clearTimeout(timer);
      _netInflight.delete(key); // key released even on timeout → reusable
    }
  })();
  _netInflight.set(key, p);
  return p;
}

function locationDateKey(date, timeZone) {
  const at = date instanceof Date ? date : new Date(date == null ? Date.now() : date);
  const tz = timeZone == null ? resolveTz() : timeZone;
  const engine = (typeof window !== 'undefined') ? window.PT_ENGINE : null;
  if (tz && engine && typeof engine.zonedToday === 'function') {
    try { return engine.zonedToday(tz, at).key; } catch (e) { /* use Intl fallback */ }
  }
  if (tz && typeof Intl !== 'undefined') {
    try {
      const parts = {};
      new Intl.DateTimeFormat('en-US', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit' })
        .formatToParts(at).forEach((p) => { parts[p.type] = p.value; });
      if (parts.year && parts.month && parts.day) return `${parts.year}-${parts.month}-${parts.day}`;
    } catch (e) { /* invalid or unsupported timezone — use device date */ }
  }
  return localDateKey(at);
}

async function fetchTimes(lat, lon) {
  // Any platform with the local engine: it is the single display source — no
  // AlAdhan API timings may overwrite them, so what you see is what fires.
  // The API path remains a fallback for plain browsers without the engine.
  if (window.Plat && (Plat.isElectron() || Plat.isAndroid() || window.__ptAdhan)) {
    await refreshTodaySchedule();
    return;
  }
  const [year, month, day] = locationDateKey(new Date(), resolveTz()).split('-');
  const url = `https://api.aladhan.com/v1/timings/${day}-${month}-${year}?latitude=${lat}&longitude=${lon}&method=${S.cfg.method}`;
  try {
    const r = await netFetch(url);
    const d = await r.json();
    S.times = d.data.timings; S.hijri = d.data.date.hijri;
    saveTimes();
    $('offBadge').classList.remove('show');
  } catch (e) {
    $('offBadge').classList.add('show');
    if (!S.times) { showToast(t('failedLoad')); }
    else showToast(t('cached'));
  }
  renderAll();
}

async function fetchByCity(city, country, userInitiated = false) {
  const requestId = ++_locationRequestSeq;
  // Geocoding only (lat/lon) — timings are ALWAYS computed by the local engine
  // so there is exactly one source of prayer times.
  // Primary: AlAdhan addressInfo. Verified 2026-10-22: the endpoint now answers
  // 404 for plain city names, so a second resolver (Nominatim, already in CSP)
  // fills in when AlAdhan can't geocode. Both only ever supply coordinates.
  const url = `https://api.aladhan.com/v1/addressInfo?address=${encodeURIComponent(city + (country ? ',' + country : ''))}`;
  let geo = null;                 // { lat, lon } — the ONLY thing these APIs give us
  // AlAdhan addressInfo returns 404 for plain city-name searches. Only send
  // address-like input (with a street number) there; city names go straight
  // to the existing Nominatim resolver instead of generating a known 404.
  if (/\d/.test(city)) {
    try {
      const r = await netFetch(url); const d = await r.json();
      if (d.code === 200 && d.data && isFiniteLat(d.data.latitude) && isFiniteLon(d.data.longitude)) {
        geo = { lat: Number(d.data.latitude), lon: Number(d.data.longitude) };
      }
    } catch (e) { /* AlAdhan down / 404 — try OSM below */ }
  }
  if (requestId !== _locationRequestSeq) return;
  if (!geo) {
    // Fallback: Nominatim (already allowed by CSP). Nominatim asks for an app
    // identity; keep it honest and minimal.
    try {
      const oUrl = 'https://nominatim.openstreetmap.org/search?format=json&limit=1&q=' + encodeURIComponent(city + (country ? ',' + country : ''));
      const r2 = await netFetch(oUrl); const list = await r2.json();
      const hit = Array.isArray(list) && list[0];
      if (hit && isFiniteLat(hit.lat) && isFiniteLon(hit.lon)) {
        geo = { lat: Number(hit.lat), lon: Number(hit.lon) };
      }
    } catch (e) { /* offline or geocoder down */ }
  }
  if (requestId !== _locationRequestSeq) return;
  if (!geo) { showToast(t('toast.locFail')); return; }
  clearActiveSavedLocation();
  S.lat = geo.lat; S.lon = geo.lon;
  S.city = city; S.country = country;
  S.locLabelKey = roundKey(S.lat, S.lon);
  saveLoc();
  S.times = null; S.hijri = null;            // drop any stale API cache
  localStorage.removeItem('ptt');
  await refreshTodaySchedule();
  renderAll(); closeLocModal();
  if (userInitiated) animateLocationArrival();
  showToast(t('toast.locSet'));
}

/* ═══ REGION DEFAULT METHOD ═══
   First detected location only: pick the calculation method used locally.
   Never overrides a method the user chose, and existing installs are left alone. */
const REGION_METHOD = (() => {
  const m = {};
  const set = (ids, v) => ids.split(' ').forEach((c) => { m[c] = v; });
  set('SA', '4'); set('AE OM BH', '8'); set('KW', '9'); set('QA', '10'); set('EG', '5');
  set('PK IN BD AF', '1'); set('US CA MX', '2');
  set('GB IE FR DE ES PT IT NL BE LU CH AT SE NO DK FI PL CZ GR RO BG HU HR RS BA AL', '3');
  return m;
})();
function autoMethodForCountry(code) {
  try {
    if (S.cfg.methodAutoDone || !code) return;
    const id = REGION_METHOD[String(code).toUpperCase()];
    S.cfg.methodAutoDone = true;
    if (id && id !== S.cfg.method) {
      S.cfg.method = id;
      if (typeof saveCfg === 'function') saveCfg();
      if (S.lat != null && typeof fetchTimes === 'function') fetchTimes(S.lat, S.lon);
      if (typeof $ === 'function' && $('setMethod')) $('setMethod').value = id;
      if (typeof updateMethodBadges === 'function') updateMethodBadges();
    } else if (typeof saveCfg === 'function') saveCfg();
  } catch (e) { /* best effort */ }
}

/* ═══ OFFLINE SCHEDULE (platform adapter: main process on desktop, adhan lib on mobile/browser) ═══ */
let scheduleRefreshId = 0;
function scheduleSettingsKey({ lat, lon, tz, method, madhab, offsets }) {
  return JSON.stringify([lat, lon, tz, method, madhab, PRAYERS.map((p) => offsets?.[p] ?? 0)]);
}
async function refreshTodaySchedule(now = new Date()) {
  if (S.lat == null || !window.Plat) return;
  try {
    // The prayer day belongs to the ACTIVE LOCATION's timezone, not the
    // device's: with a Tokyo location the dashboard must show Tokyo's
    // "today" even while the device is still on yesterday. Empty tz →
    // device-local day (unchanged legacy behavior).
    const E = (typeof window !== 'undefined') ? window.PT_ENGINE : null;
    const tz = resolveTz();
    const locDay = (E && E.zonedToday) ? E.zonedToday(tz, now) : { key: localDateKey(now) };
    const refreshId = ++scheduleRefreshId;
    const cfg = { lat: S.lat, lon: S.lon, method: S.cfg.method, madhab: S.cfg.madhab, offsets: S.cfg.offsets, tz };
    const nextDay = new Date(`${locDay.key}T00:00:00Z`);
    nextDay.setUTCDate(nextDay.getUTCDate() + 1);
    const [today, tomorrow] = await Promise.all([
      window.Plat.getDay(locDay.key, cfg),
      window.Plat.getDay(nextDay.toISOString().slice(0, 10), cfg).catch(() => null),
    ]);
    if (refreshId !== scheduleRefreshId || cfg.lat !== S.lat || cfg.lon !== S.lon || tz !== resolveTz()) return;
    S.todaySchedule = today;
    S.todayScheduleSettings = scheduleSettingsKey(cfg);
    S.tomorrowFajr = today && tomorrow && tomorrow.instants ? tomorrow.instants.Fajr : null;
    if (S.todaySchedule && S.todaySchedule.timings) {
      // SINGLE SOURCE OF TRUTH: what the dashboard shows is what the
      // scheduler fires (offsets already applied by the same engine).
      S.times = S.todaySchedule.timings;
      S.hijri = null;
      saveTimes();
    }
    renderSunSection();
    renderMHomeSun();
    renderAll();
  } catch (e) { /* no location / offline — hide sun section */ }
}

/* ═══ DASHBOARD ═══ */
function renderAll() {
  updateTopbarDate();
  renderDashboard();
  // The mobile home is a separate DOM tree from the desktop dashboard, so it has
  // to be repainted by the same events. Without this, its hero (next prayer +
  // time) and prayer strip kept their "—" placeholders until the countdown's
  // 30th tick — up to half a minute of live countdown under an unnamed prayer.
  if (document.body.classList.contains('m-mode')) renderMHome();
  renderMHomeCards();
  const activeHome = typeof document.querySelector === 'function'
    ? document.querySelector('#page-prayers.active, #page-mhome.active') : null;
  if (window.PTMotion && activeHome) {
    PTMotion.revealHome(activeHome);
    PTMotion.stagger(activeHome.id === 'page-mhome' ? $('mStrip') : $('prayerCards'));
  }
  renderSunSection(); // API-backed rows in browser; full night times via ptGetDay on desktop
  if (window.renderQibla) renderQibla();
  if (window.renderCalendar && document.getElementById('page-calendar').classList.contains('active')) renderCalendar();
  updateLocNames();
}

function nextPrayerInfo(now = instantNow()) {
  if (!S.times) return null;
  // Absolute instants from the calculation contract when available — never
  // re-parse "HH:MM" through the device timezone. Fallback (plain browser
  // without the engine) keeps the legacy string path.
  const I = S.todaySchedule && S.todaySchedule.instants;
  const list = PRAYERS.map((p) => ({
    prayer: p,
    at: (I && Number.isFinite(I[p])) ? new Date(I[p]) : adjTime(p, S.times[p]),
  }));
  let next = list.find((x) => x.at > now);
  let isTomorrow = false;
  if (!next) {
    // The next calendar day's Fajr can move relative to today, especially
    // at a DST change. Only estimate if the calculation is unavailable.
    if (Number.isFinite(S.tomorrowFajr) && S.tomorrowFajr > now) {
      next = { prayer: 'Fajr', at: new Date(S.tomorrowFajr) };
    } else if (I && Number.isFinite(I.Fajr)) {
      next = { prayer: 'Fajr', at: new Date(I.Fajr + 86400000) };
    } else {
      const d = adjTime('Fajr', S.times.Fajr); d.setDate(d.getDate() + 1);
      next = { prayer: 'Fajr', at: d };
    }
    isTomorrow = true;
  }
  const idx = PRAYERS.indexOf(next.prayer);
  return { next, isTomorrow, idx };
}

function renderDashboard() {
  if (!S.times) return;

  // Hero
  const info = nextPrayerInfo();
  const I = S.todaySchedule && S.todaySchedule.instants;
  const atOf = (p) => (I && Number.isFinite(I[p])) ? new Date(I[p]) : adjTime(p, S.times[p]);
  const showAt = (p) => (I && Number.isFinite(I[p])) ? fmtAtLoc(atOf(p)) : fmt(atOf(p));
  $('heroName').textContent = S.lang === 'ar' ? AR_PRAYER[info.next.prayer] : info.next.prayer;
  $('heroTime').textContent = ((I && Number.isFinite(I[info.next.prayer])) ? fmtAtLoc(info.next.at) : fmt(info.next.at)) + (info.isTomorrow ? ` · ${t('tomorrow')}` : '');
  $('heroGreg').textContent = fmtDate(new Date(), { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
  $('heroHijri').textContent = S.hijri
    ? `${S.hijri.day} ${(S.lang === 'ar' ? HMA : HME)[parseInt(S.hijri.month.number) - 1]} ${S.hijri.year} ${S.lang === 'ar' ? 'هـ' : 'AH'}`
    : hijriOf(new Date());
  $('heroCdLbl').textContent = t('startsIn');
  $('heroNextLbl').textContent = t('nextPrayer');

  // Prayer cards — instants path: the engine already applied the offsets,
  // so re-adding them here displayed doubled times (04:32 → 04:37 for +5)
  // and mis-stated past/next across timezones. adjTime remains only for the
  // raw API fallback where timings are genuinely unadjusted.
  const now = instantNow();
  $('prayerCards').innerHTML = PRAYERS.map((p, i) => {
    const at = atOf(p);
    const isNext = info.idx === i && !info.isTomorrow;
    const isPast = at < now && !isNext;
    const sunrise = (I && Number.isFinite(I.Sunrise))
      ? `<div class="sr">${t('sunrise')} ${fmtAtLoc(new Date(I.Sunrise))}</div>`
      : (S.times.Sunrise ? `<div class="sr">${t('sunrise')} ${fmt(timeStrToDate(S.times.Sunrise))}</div>` : '');
    return `<div role="listitem" class="pcard pt-${p.toLowerCase()}${isNext ? ' next' : ''}${isPast ? ' past' : ''}">
      ${isNext ? `<span class="ribbon">${t('next')}</span>` : ''}
      <span class="sr-only">${isNext ? (S.lang === 'ar' ? 'الصلاة القادمة' : 'Next prayer') : isPast ? (S.lang === 'ar' ? 'مضى وقتها اليوم' : 'Time passed today') : (S.lang === 'ar' ? 'لاحقًا اليوم' : 'Later today')}</span>
      <div class="ic">${ICON_PRAYER[p]}</div>
      <div class="nm">${S.lang === 'ar' ? AR_PRAYER[p] : p}</div>
      <div class="nm-ar">${S.lang === 'ar' ? p : AR_PRAYER[p]}</div>
      <div class="tm">${showAt(p)}</div>
      ${p === 'Fajr' ? sunrise : ''}
    </div>`;
  }).join('');

  // Glance
  const q = qiblaBearing();
  const cells = [
    { i: ICONS.mosque, v: '5', l: t('prayersCount') },
    { i: ICONS.clock, v: `${S.lang === 'ar' ? AR_PRAYER[info.next.prayer] : info.next.prayer}`, l: t('nextPrayer') },
    { i: ICONS.compass, v: `${Math.round(q)}°`, l: t('qiblaBearing') },
    { i: ICONS.moon, v: hijriOf(new Date()).replace(/[,،]?\s*\d{4}\s*(هـ|AH)?\.?\s*$/, ''), l: t('hijri') },
  ];
  $('glanceGrid').innerHTML = cells.map((c) => `<div class="gcell"><span class="gi">${c.i}</span><div><div class="gv">${c.v}</div><div class="gl">${c.l}</div></div></div>`).join('');
}

/* Sun & night times — from the offline main-process scheduler */
function renderSunSection() {
  const el = $('sunGrid'); if (!el) return;
  const ts = S.todaySchedule && S.todaySchedule.sun;
  const rows = [
    { i: ICONS.sunrise, k: 'sunrise', lbl: t('sunrise'), v: (ts && ts.sunrise) || (S.times && S.times.Sunrise ? fmt(timeStrToDate(S.times.Sunrise)) : '—') },
    { i: ICONS.duha, k: 'duha', lbl: t('duha'), v: (ts && ts.duha) || '—' },
    { i: ICONS.sunset, k: 'sunset', lbl: t('sunset'), v: (ts && ts.sunset) || (S.times && S.times.Sunset ? fmt(timeStrToDate(S.times.Sunset)) : '—') },
    { i: ICONS.sun, k: 'dhuhr', lbl: t('solarNoon'), v: (ts && ts.dhuhr) || (S.times && S.times.Dhuhr ? fmt(timeStrToDate(S.times.Dhuhr)) : '—') },
    { i: ICONS.midnight, k: 'midnight', lbl: t('midnight'), v: ts && ts.midnight ? ts.midnight : '—' },
    { i: ICONS.firstThird, k: 'firstThird', lbl: t('firstThird'), v: ts && ts.firstThird ? ts.firstThird : '—' },
    { i: ICONS.lastThird, k: 'lastThird', lbl: t('lastThird'), v: ts && ts.lastThird ? ts.lastThird : '—' },
  ];
  el.innerHTML = rows.map((r) => `<div class="sun-cell"><div class="ic">${r.i}</div><div class="lbl">${r.lbl}</div><div class="tm">${r.v}</div></div>`).join('');
  // Forbidden prayer windows (after Fajr → sunrise, zenith, after Asr → sunset).
  const sr = (ts && ts.sunrise) || (S.times && S.times.Sunrise ? fmt(timeStrToDate(S.times.Sunrise)) : '');
  const ss = (ts && ts.sunset) || (S.times && S.times.Sunset ? fmt(timeStrToDate(S.times.Sunset)) : '');
  const zn = (ts && ts.dhuhr) || (S.times && S.times.Dhuhr ? fmt(timeStrToDate(S.times.Dhuhr)) : '');
  const np = document.createElement('div');
  np.className = 'sun-np';
  if (sr && ss && zn) {
    np.textContent = `${t('noPrayer')}: ${t('npFajr')} (${sr}) · ${t('npZenith')} (${zn}) · ${t('npAsr')} (${ss})`;
  } else {
    np.style.display = 'none';
  }
  el.appendChild(np);
  if (window.PTMotion) { try { PTMotion.updateSunArc(); } catch (e) { /* no times yet */ } }
}

/* ═══ COUNTDOWN ═══ */
let cdTimer = null;
let tickN = 0;
function startCountdown() {
  if (cdTimer) clearInterval(cdTimer);
  cdTimer = setInterval(tick, 1000);
  tick();
}
let nextPrayerAnnouncementKey = '';
function announceNextPrayer(info) {
  const status = $('prayerAnnouncement');
  if (!status) return;
  const key = `${info.next.prayer}|${info.next.at.getTime()}|${S.lang}`;
  if (key === nextPrayerAnnouncementKey) return;
  nextPrayerAnnouncementKey = key;
  const name = S.lang === 'ar' ? AR_PRAYER[info.next.prayer] : info.next.prayer;
  status.textContent = `${t('nextPrayer')}: ${name}, ${fmtAtLoc(info.next.at)}${info.isTomorrow ? ` · ${t('tomorrow')}` : ''}`;
}
function tick() {
  window.renderHomeCheckin?.();
  // Cached HH:MM strings cannot drive the countdown on devices in another
  // timezone. Wait for real instants when a local engine is available.
  if (!S.times || (!S.todaySchedule && (IS_DESKTOP || window.__ptAdhan))) {
    // Loading state: skeleton where the digits will be (no more "--:--:--").
    const M = window.PTMotion;
    if (M) { M.skeleton($('heroCd')); const mCd0 = $('mCd'); if (mCd0) M.skeleton(mCd0); }
    return;
  }
  const info = nextPrayerInfo();
  if (!info) return;
  const previousAnnouncement = nextPrayerAnnouncementKey;
  announceNextPrayer(info);
  const cdStr = fmtCountdown(info.next.at - instantNow());
  const M = window.PTMotion;
  if (M) M.setCountdown($('heroCd'), cdStr); else $('heroCd').textContent = cdStr;
  const mCd = $('mCd'); if (mCd) { if (M) M.setCountdown(mCd, cdStr); else mCd.textContent = cdStr; }
  const miniTxt = $('miniTxt');
  if (miniTxt) {
    const miniName = S.lang === 'ar' ? AR_PRAYER[info.next.prayer] : info.next.prayer;
    const wasEmpty = miniTxt.textContent === '—';
    miniTxt.textContent = `${miniName} ${t('miniIn')} ${cdStr}`;
    if (wasEmpty) syncMiniBar();
  }
  // Progress arc / strip bar: fraction elapsed between the previous and next prayer.
  if (M) {
    const frac = M.prayerIntervalFrac();
    if (frac != null) {
      const ar = S.lang === 'ar';
      const prevP = (info.isTomorrow || info.idx === 0) ? 'Isha' : PRAYERS[info.idx - 1];
      const prevN = ar ? AR_PRAYER[prevP] : prevP;
      const nextN = ar ? AR_PRAYER[info.next.prayer] : info.next.prayer;
      // RTL reads right-to-left, so the interval arrow points left in Arabic.
      const lbl = `${prevN} ${ar ? '\u2190' : '\u2192'} ${nextN}`;
      const glass = document.querySelector('.hero-glass');
      if (glass) {
        M.mountArc(glass); M.setArc(glass, frac);
        M.mountBar(glass, true); M.setBar(glass, frac);
        M.setIntervalLbl(glass, lbl);
      }
      if (mCd) {
        M.mountBar(mCd.parentElement, true);
        M.setBar(mCd.parentElement, frac);
        M.setIntervalLbl(mCd.parentElement, lbl);
      }
    }
  }
  // Gentle pulse on the countdown in the last 15 minutes (Settings toggle).
  { const soon = S.cfg.pulse !== false && (info.next.at - instantNow()) < 15 * 60000;
    for (const el of [$('heroCd'), mCd]) if (el) el.classList.toggle('cd-soon', soon); }
  updateIqamaTick();
  if (tickN % 30 === 0) autoThemeTick();
  // Keep the label, timetable and check-in in sync at a prayer boundary.
  if (++tickN % 30 === 0 || previousAnnouncement !== nextPrayerAnnouncementKey) { renderDashboard(); renderMHome(); }
}

/* Live iqama countdown: after a prayer's adhan, count down to adhan+iqamaMin.
   Off when iqamaMin is 0 (its setting doubles as the toggle). */
function updateIqamaTick() {
  const els = [$('heroIqama'), $('mIqama')].filter(Boolean);
  if (!els.length) return;
  const im = parseInt(S.cfg.iqamaMin, 10) || 0;
  let show = null;
  if (im > 0 && S.times) {
    const now = instantNow();
    const I = S.todaySchedule && S.todaySchedule.instants;
    for (const p of PRAYERS) {
      const at = (I && Number.isFinite(I[p])) ? new Date(I[p]) : adjTime(p, S.times[p]);
      if (!at || isNaN(at)) continue;
      const iqAt = at.getTime() + im * 60000;
      if (now.getTime() >= at.getTime() && now.getTime() < iqAt) { show = { p, left: iqAt - now.getTime() }; break; }
    }
  }
  for (const el of els) {
    if (!show) { el.hidden = true; continue; }
    el.hidden = false;
    const name = S.lang === 'ar' ? AR_PRAYER[show.p] : show.p;
    el.textContent = `${name} · ${t('iqamaIn')} ${fmtCountdown(show.left)}`;
  }
}

/* ═══ QIBLA MATH (shared contract — shared/pt-engine.js) ═══ */
function qiblaBearing() {
  const E = (typeof window !== 'undefined') ? window.PT_ENGINE : null;
  if (E && S.lat != null && S.lon != null) return E.qiblaBearing(S.lat, S.lon);
  return 0; // engine missing → no invented number
}
function distToKaaba() {
  const E = (typeof window !== 'undefined') ? window.PT_ENGINE : null;
  if (E && S.lat != null && S.lon != null) return E.distToKaaba(S.lat, S.lon);
  return null;
}

/* ═══ LOCATION ═══ */
/* Coordinates as `24.7555°N, 46.7804°E` — hemisphere labels remove the
   ambiguity the bare "46.7804°, 24.7555°" had under the RTL layout. */
function fmtCoords(prec) {
  if (S.lat == null || S.lon == null) return '—';
  const la = `${Math.abs(S.lat).toFixed(prec)}°${S.lat >= 0 ? 'N' : 'S'}`;
  const lo = `${Math.abs(S.lon).toFixed(prec)}°${S.lon >= 0 ? 'E' : 'W'}`;
  return `${la}, ${lo}`;
}
/* True while the app is still on the built-in Makkah fallback (the user has
   not chosen or detected a location yet). Real fixes never land exactly on
   these coordinates, so this needs no extra stored flag. */
function locIsDefault() {
  return S.lat != null && Math.abs(S.lat - 21.3891) < 1e-6 && Math.abs(S.lon - 39.8579) < 1e-6 && S.city === 'Makkah';
}
function locCtaLabel() { return S.lang === 'ar' ? 'استخدم موقعي' : 'Use my location'; }
function paintLocCta() {
  const need = locIsDefault();
  ['tbLoc', 'mLocChip', 'heroLoc'].forEach((id) => {
    const el = $(id); if (!el) return;
    el.classList.toggle('needs-loc', need);
  });
  const tb = $('tbLoc');
  if (tb) {
    tb.setAttribute('aria-label', need
      ? (S.lang === 'ar' ? 'استخدم موقعي لتحديد أوقات الصلاة' : 'Use my location to set prayer times')
      : (S.lang === 'ar' ? 'تغيير الموقع' : 'Change location'));
    if (need) $('locName').textContent = locCtaLabel();
  }
  const m = $('mLocName'); if (m && need) m.textContent = locCtaLabel();
}
/* Primary action: ask the browser for the device location right away; if it
   is blocked or unavailable, fall back to the manual city picker. */
function onLocChip() {
  if (!locIsDefault()) { openLocModal(); return; }
  requestCurrentLocation(true, false, true);
}
/* Calculation method label (e.g. "Umm Al-Qura", "ISNA") shown next to the
   top location bar, so users can see exactly how their times are computed. */
function methodLabel() {
  const m = (typeof METHODS !== 'undefined') ? METHODS.find((x) => String(x.id) === String(S.cfg.method)) : null;
  return m ? (S.lang === 'ar' ? m.ar : m.en) : '';
}
function updateMethodBadges() {
  const lbl = methodLabel();
  const tip = t('calcMethodTip');
  const el = $('tbMethod'); if (!el) return;
  el.textContent = lbl;
  el.hidden = !lbl;
  el.title = tip ? `${tip}: ${lbl}` : lbl;
  el.setAttribute('aria-label', el.title);
  renderMethodPop();
}

/* Compact sticky bar: once the hero scrolls out of view, a thin pill at the
   top of the content keeps the live next-prayer countdown in sight. */
function syncMiniBar() {
  const bar = $('miniBar'), root = $('content'), text = $('miniTxt');
  if (!bar || !root?.getBoundingClientRect || !text) return;
  const hero = root.querySelector('#page-prayers.active #heroCard, #page-mhome.active .mhero');
  const heroBottom = hero?.getBoundingClientRect?.().bottom;
  const rootTop = root.getBoundingClientRect().top;
  const scrolled = !hero || (Number.isFinite(heroBottom) && Number.isFinite(rootTop) && heroBottom < rootTop + 4);
  bar.classList.toggle('show', text.textContent !== '—' && scrolled);
}
function initMiniBar() {
  const root = $('content'); if (!root) return;
  root.addEventListener('scroll', syncMiniBar, { passive: true });
  window.addEventListener('resize', syncMiniBar);
  syncMiniBar();
}

/* Calculation-method picker: the topbar pill doubles as a button that opens a
   small popover listing every supported method (mirrors the Settings select). */
function renderMethodPop() {
  const pop = $('methodPop'); if (!pop) return;
  const ar = S.lang === 'ar';
  pop.setAttribute('aria-label', t('calcMethodTip'));
  pop.innerHTML = `<div class="mp-title">${t('calcMethodTip')}</div>` + (typeof METHODS !== 'undefined' ? METHODS.map((m) => {
    const cur = String(m.id) === String(S.cfg.method);
    return `<button type="button" class="mp-opt${cur ? ' cur' : ''}" data-id="${m.id}" aria-pressed="${cur}">` +
      `<span class="mp-nm">${ar ? m.ar : m.en}</span>${cur ? '<span class="mp-ck" aria-hidden="true">✓</span>' : ''}</button>`;
  }).join('') : '');
  pop.querySelectorAll('.mp-opt').forEach((b) => {
    b.onclick = () => {
      S.cfg.method = b.dataset.id;
      S.cfg.methodAutoDone = true;
      saveCfg();
      if ($('setMethod')) $('setMethod').value = S.cfg.method;
      updateMethodBadges();
      if (S.lat != null) fetchTimes(S.lat, S.lon);
      closeMethodPop();
    };
  });
}
function openMethodPop() {
  const pop = $('methodPop'), btn = $('tbMethod');
  if (!pop || !btn) return;
  renderMethodPop();
  pop.hidden = false;
  btn.setAttribute('aria-expanded', 'true');
  setTimeout(() => document.addEventListener('click', methodPopDocClick), 0);
  document.addEventListener('keydown', methodPopKey);
}
function closeMethodPop() {
  const pop = $('methodPop'), btn = $('tbMethod');
  if (!pop || pop.hidden) return;
  pop.hidden = true;
  if (btn) btn.setAttribute('aria-expanded', 'false');
  document.removeEventListener('click', methodPopDocClick);
  document.removeEventListener('keydown', methodPopKey);
}
function toggleMethodPop() {
  const pop = $('methodPop');
  if (pop && !pop.hidden) closeMethodPop(); else openMethodPop();
}
function methodPopDocClick(e) {
  const pop = $('methodPop'), btn = $('tbMethod');
  const onBtn = btn && (e.target === btn || btn.contains(e.target));
  if (pop && !pop.contains(e.target) && !onBtn) closeMethodPop();
}
function methodPopKey(e) {
  if (e.key === 'Escape') { closeMethodPop(); const b = $('tbMethod'); if (b) b.focus(); }
}
function updateLocNames() {
  updateMethodBadges();
  const name = S.city ? `${S.city}${S.country ? ', ' + S.country : ''}` : (S.lat != null ? `${S.lat.toFixed(2)}, ${S.lon.toFixed(2)}` : t('detecting'));
  // v1.4.0: the top-bar chip ellipsized from the START under RTL, so users
  // saw ".udi Arabia" and lost the city. Truncate in JS from the END instead.
  const trunc = (s, n) => (s.length > n ? s.slice(0, n - 1).trimEnd() + '…' : s);
  const compact = document.body.classList.contains('m-mode') && S.city ? S.city : name;
  $('locName').textContent = trunc(compact, 26);
  $('heroLocName').textContent = trunc(name, 26);
  $('setLocName').textContent = name; // settings card has room for the full name
  $('setCoords').textContent = fmtCoords(4);
  paintLocCta();
  const cd = $('coordsDisp'); if (cd) { cd.textContent = fmtCoords(4); cd.dir = 'ltr'; }
}
let _locModalOpener = null;
let _locationRequestSeq = 0;
let _locationArrivalTimer = null;
const GPS_OPTIONS = Object.freeze({ timeout: 15000, maximumAge: 0, enableHighAccuracy: true });
const GPS_POOR_ACCURACY_M = 1000;
function animateLocationArrival() {
  const chip = $('tbLoc');
  if (!chip || (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches)) return;
  if (chip.classList.contains('loc-arriving')) return;
  const plane = chip.querySelector('.loc-flight-plane');
  const width = chip.clientWidth;
  if (plane && typeof width === 'number' && Number.isFinite(width)) {
    const distance = Math.max(0, width - 31) * (document.documentElement.dir === 'rtl' ? 1 : -1);
    plane.style.setProperty('--flight-x', `${distance}px`);
    plane.style.setProperty('--flight-x-mid', `${distance / 2}px`);
    plane.style.setProperty('--flight-x-near', `${distance * 0.9}px`);
  }
  clearTimeout(_locationArrivalTimer);
  chip.classList.add('loc-arriving');
  const rawDuration = typeof getComputedStyle === 'function'
    ? getComputedStyle(chip).getPropertyValue('--t-location-arrival').trim()
    : '480ms';
  const duration = Number.parseFloat(rawDuration);
  const durationMs = rawDuration.endsWith('ms') ? duration : rawDuration.endsWith('s') ? duration * 1000 : 480;
  const cleanupDelay = Number.isFinite(durationMs) && durationMs > 0 ? durationMs + 32 : 512;
  _locationArrivalTimer = setTimeout(() => {
    chip.classList.remove('loc-arriving');
    _locationArrivalTimer = null;
  }, cleanupDelay);
}
function openLocModal() {
  const overlay = $('locOverlay');
  if (!overlay.classList.contains('open')) _locModalOpener = document.activeElement;
  setLayerOpen(overlay, true);
  const input = $('cityInp'); if (input && input.focus) input.focus();
}
function closeLocModal() {
  const overlay = $('locOverlay');
  if (!overlay.classList.contains('open')) return;
  setLayerOpen(overlay, false);
  setTimeout(() => overlay.classList.remove('welcome'), 300);
  const opener = _locModalOpener; _locModalOpener = null;
  if (opener && opener.isConnected && typeof opener.focus === 'function') opener.focus();
}
function invalidateLocationRequests() { _locationRequestSeq++; }
function clearActiveSavedLocation() {
  if (typeof DB3 === 'undefined' || !DB3 || !DB3.prefs || !DB3.prefs.activeLoc) return;
  delete DB3.prefs.activeLoc;
  if (typeof save3 === 'function') save3();
}
function applyGPSPosition(pos, requestId, userInitiated) {
  if (requestId !== _locationRequestSeq) return false;
  const coords = pos && pos.coords;
  const lat = coords ? Number(coords.latitude) : NaN;
  const lon = coords ? Number(coords.longitude) : NaN;
  if (!coords || !Number.isFinite(lat) || !Number.isFinite(lon) || !isFiniteLat(lat) || !isFiniteLon(lon)) {
    showToast(S.lang === 'ar' ? 'إحداثيات GPS غير صالحة — تحقق من إعدادات الموقع' : 'GPS returned invalid coordinates — check your location settings');
    updateLocNames();
    if (userInitiated) closeLocModal();
    return false;
  }
  const acc = Number.isFinite(coords.accuracy) && coords.accuracy >= 0 ? coords.accuracy : null;
  const hadPrevious = S.lat != null && S.lon != null;
  // Browser geolocation can fall back to a coarse network/IP estimate. On a
  // first run there is no known-good location to protect, so never persist a
  // fix whose reported accuracy is poor or missing (it can resolve to another
  // country and then look convincing after reverse geocoding).
  if (acc == null || acc > GPS_POOR_ACCURACY_M) {
    const accuracyText = acc == null
      ? (S.lang === 'ar' ? 'دقة GPS غير متاحة' : 'GPS accuracy unavailable')
      : (S.lang === 'ar' ? `دقة GPS ضعيفة (±${Math.round(acc)} م)` : `GPS accuracy poor (±${Math.round(acc)}m)`);
    if (hadPrevious) {
      showToast(S.lang === 'ar' ? `${accuracyText} — تم الاحتفاظ بالموقع السابق` : `${accuracyText} — keeping previous location`);
      updateLocNames();
    } else {
      makkahFallback(S.lang === 'ar'
        ? `${accuracyText} — تم استخدام مكة مؤقتًا؛ أعد المحاولة أو ابحث عن مدينتك.`
        : `${accuracyText} — using Makkah temporarily; retry GPS or search for your city.`);
    }
    if (userInitiated) closeLocModal();
    return false;
  }
  clearActiveSavedLocation();
  S.lat = lat; S.lon = lon; S.city = ''; S.country = ''; S.locLabelKey = '';
  saveLoc(); updateLocNames();
  revGeo(S.lat, S.lon); fetchTimes(S.lat, S.lon); refreshTodaySchedule();
  if (userInitiated) {
    closeLocModal();
    animateLocationArrival();
  }
  return true;
}
function requestCurrentLocation(userInitiated, startup, pickerOnFail) {
  if (!navigator.geolocation) {
    if (startup) makkahFallback(); else showToast(t('toast.gpsNo'));
    if (pickerOnFail) setTimeout(openLocModal, 250);
    return false;
  }
  const requestId = ++_locationRequestSeq;
  if (userInitiated) $('locName').textContent = t('detecting');
  navigator.geolocation.getCurrentPosition((pos) => applyGPSPosition(pos, requestId, userInitiated), (err) => {
    if (requestId !== _locationRequestSeq) return;
    if (startup && S.lat == null) { makkahFallback(); return; }
    showToast(t(err && err.code === 1 ? 'toast.gpsDenied' : 'toast.gpsFail'));
    updateLocNames();
    if (userInitiated) closeLocModal();
    if (pickerOnFail) setTimeout(openLocModal, 250);
  }, GPS_OPTIONS);
  return true;
}
function useGPS() { requestCurrentLocation(true, false); }
/* Nominatim reverse geocoding — an OPTIONAL service for a friendly city
   name. Coordinates keep working when it is unavailable. Cache: rounded
   coordinates → { city, country } with a TTL; throttle between requests;
   skip when the rounded coordinates already match the current location. */
const _revGeo = { cache: null, lastCall: 0, inflight: null };
const REV_GEO = { TTL_MS: 7 * 24 * 3600 * 1000, MIN_GAP_MS: 2000, ROUND_DP: 2, CACHE_VERSION: 3 };
function revGeoCache() {
  if (_revGeo.cache) return _revGeo.cache;
  try {
    const stored = JSON.parse(localStorage.getItem('ptrevgeo') || 'null');
    _revGeo.cache = stored && stored._version === REV_GEO.CACHE_VERSION ? stored : { _version: REV_GEO.CACHE_VERSION };
  } catch (e) { _revGeo.cache = { _version: REV_GEO.CACHE_VERSION }; }
  return _revGeo.cache;
}
const roundKey = (lat, lon) => `${Number(lat).toFixed(REV_GEO.ROUND_DP)},${Number(lon).toFixed(REV_GEO.ROUND_DP)}`;
async function revGeo(lat, lon) {
  const key = roundKey(lat, lon);
  const curKey = (S.lat != null && S.lon != null) ? roundKey(S.lat, S.lon) : '';
  if (key === curKey && S.city && S.locLabelKey === key) return; // only trust a label tied to these coordinates
  const c = revGeoCache();
  const hit = c[key];
  if (hit && typeof hit.city === 'string' && typeof hit.country === 'string' && (Date.now() - hit.t) < REV_GEO.TTL_MS) {
    S.city = hit.city; S.country = hit.country; S.locLabelKey = key; saveLoc(); updateLocNames();
    return;
  }
  // Reuse the single inflight ONLY when it targets the same coordinates —
  // a lookup for a different location must never be answered by (or bound
  // to) another coordinate's request.
  if (_revGeo.inflight) {
    if (_revGeo.inflight.key === key) return _revGeo.inflight.promise;
    return undefined; // another coordinate is in flight; skip this one
  }
  const gap = Date.now() - _revGeo.lastCall;
  const promise = (async () => {
    try {
      if (gap < REV_GEO.MIN_GAP_MS) await new Promise((r) => setTimeout(r, REV_GEO.MIN_GAP_MS - gap));
      _revGeo.lastCall = Date.now();
      const r = await netFetch(`https://nominatim.openstreetmap.org/reverse?lat=${lat}&lon=${lon}&format=json`);
      const d = await r.json();
      const city = (d.address && (d.address.city || d.address.town || d.address.village || d.address.municipality || d.address.hamlet)) || '';
      const country = (d.address && d.address.country) || '';
      autoMethodForCountry(d.address && d.address.country_code);
      if (city || country) {
        c[key] = { city, country, t: Date.now() };
        try { localStorage.setItem('ptrevgeo', JSON.stringify(c)); } catch (e) { /* full */ }
        if (key === roundKey(S.lat, S.lon)) { S.city = city; S.country = country; S.locLabelKey = key; saveLoc(); updateLocNames(); }
      }
    } catch (e) { /* offline / throttled / down — coordinates keep working */ }
    finally { if (_revGeo.inflight && _revGeo.inflight.key === key) _revGeo.inflight = null; }
  })();
  _revGeo.inflight = { key, promise };
  return promise;
}
function setManualLoc() {
  const c = $('cityInp').value.trim();
  if (!c) { showToast(t('toast.noCity')); return; }
  fetchByCity(c, $('cntryInp').value.trim(), true);
}

/* ═══ AUDIO (browser fallback; desktop uses main process) ═══ */
let audioCtx = null;
function beep() {
  try {
    audioCtx = audioCtx || new (window.AudioContext || window.webkitAudioContext)();
    [0, 0.35, 0.7].forEach((off, i) => {
      const osc = audioCtx.createOscillator(), g = audioCtx.createGain();
      osc.connect(g); g.connect(audioCtx.destination);
      osc.frequency.value = 440 + i * 110; osc.type = 'sine';
      const t0 = audioCtx.currentTime + off;
      g.gain.setValueAtTime(0, t0);
      g.gain.linearRampToValueAtTime(0.4, t0 + 0.05);
      g.gain.linearRampToValueAtTime(0, t0 + 0.3);
      osc.start(t0); osc.stop(t0 + 0.35);
    });
  } catch (e) { /* no audio */ }
}
function browserAdhanSource(prayer) {
  const profile = S.cfg.adhanProfiles && S.cfg.adhanProfiles[prayer];
  const type = profile && profile.reciter || S.cfg.adhanType;
  const chosen = Object.prototype.hasOwnProperty.call(ADHAN_SOUNDS, type) ? type : 'alafasy';
  return './adhans/' + (chosen === 'alafasy' ? 'default' : chosen) + '.mp3';
}
function unlockBrowserAudio() {
  const a = $('adhanAudio');
  if (!a || IS_DESKTOP || (window.Capacitor && window.Capacitor.isNativePlatform())) return;
  a.src = browserAdhanSource();
  const volume = a.volume;
  a.volume = 0;
  try {
    a.play().then(() => { a.pause(); a.currentTime = 0; a.volume = volume; }).catch(() => { a.volume = volume; });
    audioCtx = audioCtx || new (window.AudioContext || window.webkitAudioContext)();
    if (audioCtx.state === 'suspended') audioCtx.resume().catch(() => {});
  } catch (e) { a.volume = volume; }
}
function playAdhanBrowser(prayer) {
  const a = $('adhanAudio');
  const profile = S.cfg.adhanProfiles && S.cfg.adhanProfiles[prayer];
  a.src = browserAdhanSource(prayer); // always refresh: changing reciter must take effect
  const volume = profile && profile.vol != null ? profile.vol : S.cfg.adhanVol;
  a.volume = Number.isFinite(Number(volume)) ? Math.max(0, Math.min(1, Number(volume))) : 1;
  a.currentTime = 0;
  a.play().catch((error) => {
    showToast(t('toast.adhanFail'));
    const status = $('azanStatus');
    if (status) status.textContent = error && error.name === 'NotAllowedError'
      ? (S.lang === 'ar' ? 'المتصفح منع الصوت — اضغط تجربة الأذان لتفعيله' : 'Audio blocked — tap Test Adhan to enable playback')
      : t('toast.adhanFail');
  });
}
/* ═══ FULL-SCREEN AZAN SCREEN ═══
   One presentation surface shared by the Test Adhan button and the automatic
   prayer-time event (foreground) on Android and the web build. The desktop
   app keeps its own separate always-on-top Electron overlay window
   (adhan.html) — PT.testOverlay() — unchanged. */
const AZAN_AR = { Fajr: 'الفجر', Dhuhr: 'الظهر', Asr: 'العصر', Maghrib: 'المغرب', Isha: 'العشاء', Test: 'الأذان' };
let _azanOpen = false;
let _azanClockTimer = null;
let _azanOpener = null;
function _azanTick() {
  const el = $('azanClock'); if (!el) return;
  const d = new Date();
  const h = S.cfg.h24 ? d.getHours() : ((d.getHours() % 12) || 12);
  el.textContent = `${h}:${String(d.getMinutes()).padStart(2, '0')}`;
}
function showAzanScreen(prayer) {
  const el = $('azanOverlay'); if (!el) return;
  if (!_azanOpen) _azanOpener = document.activeElement;
  const key = AZAN_AR[prayer] ? prayer : 'Test';
  $('azanArName').textContent = AZAN_AR[key];
  $('azanEnName').textContent = key === 'Test' ? t('azan.playing') : key;
  const city = $('azanCity'); if (city) city.textContent = S.city || '';
  $('azanStatus').textContent = t('azan.playing');
  _azanTick();
  if (_azanClockTimer) clearInterval(_azanClockTimer);
  _azanClockTimer = setInterval(_azanTick, 1000);
  setLayerOpen(el, true);
  _azanOpen = true;
  const stop = $('azanStop');
  if (stop) stop.focus(); else el.focus();
}
function hideAzanScreen(stopAudio) {
  const el = $('azanOverlay'); if (!el) return;
  setLayerOpen(el, false);
  _azanOpen = false;
  if (_azanClockTimer) { clearInterval(_azanClockTimer); _azanClockTimer = null; }
  if (stopAudio) { const a = $('adhanAudio'); if (a) { try { a.pause(); } catch (e) { /* ignore */ } } }
  const opener = _azanOpener; _azanOpener = null;
  if (opener && opener !== document.body && opener.isConnected && typeof opener.focus === 'function') opener.focus();
}
/* True while the full-screen azan is showing — the Android back-button chain
   (www-build/entry.js) and the foreground notification hook consult this. */
window.ptAzanScreen = { isOpen: () => _azanOpen, show: showAzanScreen, hide: hideAzanScreen };

function testAdhan() {
  // Desktop: run the REAL pipeline (bundled audio file, configured volume, the
  // actual overlay shown at prayer time — also logged to azan-debug.log), so
  // the test verifies exactly what will happen at prayer time, offline too.
  // The CDN <audio> preview is kept only for the browser/PWA build.
  if (IS_DESKTOP && PT && typeof PT.testOverlay === 'function') {
    showToast(t('toast.adhanOverlay'));
    PT.testOverlay();
    return;
  }
  // Android (v1.4.0): open the SAME full-screen Azan screen the automatic
  // prayer-time event uses, and play the LOCAL bundled recording — the same
  // file the adhan notification channel ships (res/raw). No CDN, works offline.
  const onAndroid = !!(window.Capacitor && window.Capacitor.isNativePlatform());
  if (onAndroid) {
    showToast(t('toast.adhanOverlay'));
    const a = $('adhanAudio');
    const type = S.cfg.adhanType;
    a.src = `./adhans/${type === 'alafasy' ? 'default' : type}.mp3`;
    a.volume = S.cfg.adhanVol != null ? S.cfg.adhanVol : 1;
    a.currentTime = 0;
    a.play().catch(() => showToast(t('toast.adhanFail')));
    showAzanScreen('Test');
    return;
  }
  // Browser / PWA: bundled audio, including offline playback.
  showToast(t('toast.adhanPlay'));
  showAzanScreen('Test');
  playAdhanBrowser();
}

function applyAndroidAdhanNotesLang() {
  const androidNote = $('androidAzanNote');
  if (androidNote) androidNote.textContent = t('set.androidAdhanNote');
  const perPrayerNote = $('androidPerNote');
  if (perPrayerNote) perPrayerNote.textContent = t('set.androidPerPrayerNote');
}

/* ═══ I18N APPLY ═══ */
function applyLang() {
  // Presentation copy belongs to the existing language switch, not a second state.
  const designCopy = S.lang === 'ar'
    ? { eyebrow: 'رفيقك كل يوم', title: 'يومك، على وقت الصلاة.', schedule: 'أوقات الصلاة اليوم', hours: 'ساعة', minutes: 'دقيقة', seconds: 'ثانية' }
    : { eyebrow: 'YOUR DAILY COMPANION', title: 'Your day, in prayer.', schedule: 'Today’s prayer times', hours: 'HOURS', minutes: 'MINUTES', seconds: 'SECONDS' };
  document.querySelectorAll('[data-design-copy]').forEach(el => { el.textContent = designCopy[el.dataset.designCopy]; });
  $('tbLoc').setAttribute('aria-label', S.lang === 'ar' ? 'تغيير الموقع' : 'Change location');
  const recitationCopy = S.lang === 'ar'
    ? { title: 'تسميع القرآن بالصوت', subtitle: 'اقرأ بصوتك وتابع الكلمات واحدة واحدة', credit: 'محرك التسميع:', weights: '(أوزان النموذج)' }
    : { title: 'Quran recitation', subtitle: 'Read aloud and follow along word by word', credit: 'Recitation engine:', weights: '(model weights)' };
  document.querySelectorAll('[data-recitation-copy]').forEach((el) => { el.textContent = recitationCopy[el.dataset.recitationCopy]; });
  updateMethodBadges();
  document.documentElement.lang = S.lang;
  document.documentElement.dir = S.lang === 'ar' ? 'rtl' : 'ltr';
  if (window.updateQuranFontStatus) window.updateQuranFontStatus();
  const iconButtonLabels = {
    langBtn: S.lang === 'ar' ? 'تغيير اللغة' : 'Change language',
    histPrev: t('hist.prev'), histNext: t('hist.next'),
    histPrevM: t('hist.prev'), histNextM: t('hist.next'),
    calPrev: t('cal.prev'), calNext: t('cal.nextM'),
    rdBack: S.lang === 'ar' ? 'العودة إلى القائمة' : 'Back to list',
    rdPrev: S.lang === 'ar' ? 'السورة السابقة' : 'Previous surah',
    rdNext: S.lang === 'ar' ? 'السورة التالية' : 'Next surah',
    rdFontMinus: S.lang === 'ar' ? 'تصغير النص' : 'Smaller text',
    rdFontPlus: S.lang === 'ar' ? 'تكبير النص' : 'Larger text',
    rdLine: S.lang === 'ar' ? 'تباعد الأسطر' : 'Line spacing',
    rdTr: S.lang === 'ar' ? 'الترجمة' : 'Translation',
    rdDark: S.lang === 'ar' ? 'الوضع الليلي' : 'Night mode',
    plStop: t('azan.stop'),
  };
  Object.entries(iconButtonLabels).forEach(([id, label]) => {
    const button = $(id); if (button) { button.title = label; button.setAttribute('aria-label', label); }
  });
  const navJump = $('navSettingsJump');
  if (navJump) { navJump.title = t('nav.settings'); navJump.setAttribute('aria-label', t('nav.settings')); }

  // Sidebar + bottom nav
  document.getElementById('sbTitle').textContent = t('appName');
  document.getElementById('sbSub').textContent = t('sub');    const navMap = { prayers: 'nav.prayers', planner: 'nav.planner', calendar: 'nav.calendar', qibla: 'nav.qibla', quran: 'nav.quran', names: 'nav.names', dhikr: 'nav.dhikr', stats: 'nav.stats', downloads: 'nav.downloads', contact: 'nav.contact', settings: 'nav.settings' };
  document.querySelectorAll('[data-page]').forEach((b) => {
    const key = navMap[b.dataset.page];
    if (!key) return;
    // `.t` is the sidebar row, `.mst` the tile in the mobile More sheet — the
    // sheet used to stay English in Arabic because only `.t` was repainted.
    const el = b.querySelector('.t') || b.querySelector('.mst');
    if (el) el.textContent = t(key);
  });

  // Mobile home + More sheet labels
  const mMore = $('mMoreTabLbl'); if (mMore) mMore.textContent = t('more');
  const mMoreSheet = $('mMoreTitle'); if (mMoreSheet) mMoreSheet.textContent = t('more');
  const mQibla = $('mQiblaLbl'); if (mQibla) mQibla.textContent = t('nav.qibla');
  const mLang = $('mLangLbl'); if (mLang) mLang.textContent = t('language');
  const mLoc = $('mLocLbl'); if (mLoc) mLoc.textContent = t('location');
  const mTheme = $('mThemeLbl'); if (mTheme) mTheme.textContent = t('set.theme');
  const mHistHint = $('histHintM'); if (mHistHint) mHistHint.textContent = t('hist.hint');
  const mHistLbl = $('lblHistM'); if (mHistLbl) mHistLbl.textContent = t('hist.title');
  const histLbl = $('lblHist'); if (histLbl) histLbl.textContent = t('hist.title');
  const histHint = $('histHint'); if (histHint) histHint.textContent = t('hist.hint');
  ['histControls', 'histControlsM'].forEach((id) => { const el = $(id); if (el) el.setAttribute('aria-label', t('hist.date')); });

  // Topbar
  $('offBadge').textContent = t('offline');
  updateTopbarDate();

  // Dashboard labels
  $('lblToday').textContent = S.lang === 'ar' ? 'صلوات اليوم' : "Today's Prayers";
  $('lblSun').textContent = t('sunNight');
  const lblSunM = $('lblSunM'); if (lblSunM) lblSunM.textContent = t('sunNight');
  $('lblGlance').textContent = t('qiblaBearing');
  $('heroNextLbl').textContent = t('nextPrayer');
  $('heroCdLbl').textContent = t('startsIn');

  // Qibla
  $('lblYc').textContent = t('qibla.yourCoords');
  $('lblKc').textContent = t('qibla.kaabaCoords');
  $('lblHtu').textContent = t('qibla.how');
  $('qHelp').textContent = t('qibla.howText');
  if (window.PTCompass && window.PTCompass.refresh) window.PTCompass.refresh();

  // Quran
  $('qrSearch').placeholder = t('quran.search');
  [['qtList', 'quran.tabsSurahs'], ['qtRead', 'quran.tabsRead'], ['qtSearch', 'quran.tabsSearch'], ['qtMarks', 'quran.tabsBookmarks']]
    .forEach(([id, key]) => { const el = $(id); if (el) el.textContent = t(key); });
  const calToday = $('calToday'); if (calToday) { calToday.textContent = t('cal.todayBtn'); calToday.setAttribute('aria-label', t('cal.todayBtn')); }
  const statsToday = $('stTodayH'); if (statsToday) statsToday.textContent = t('today');
  // Stats — keep page headings, legend, and note in the active language.
  [
    ['stStreakH', 'stats.streaks'], ['stWeekH', 'stats.thisWeek'], ['stMonthH', 'stats.thisMonth'],
    ['stChartH', 'stats.last30Days'], ['stPerPrayerH', 'stats.byPrayer'],
    ['stLegendCompleted', 'stats.completed'], ['stLegendPartial', 'stats.partial'],
    ['stLegendMissed', 'stats.missed'], ['stNote', 'stats.note'],
  ].forEach(([id, key]) => { const el = $(id); if (el) el.textContent = t(key); });

  // Names
  $('nmSearch').placeholder = t('names.search');
  $('nhBadge').textContent = t('names.day');

  // Dhikr
  $('dhDailyLbl').textContent = t('dhikr.daily');
  $('dhTotalLbl').textContent = t('dhikr.total');
  $('dhRoundLbl').textContent = t('dhikr.target');
  $('dhikrHint').textContent = t('dhikr.tapHint');

  // Settings page headers
  $('shGeneral').textContent = t('set.general');
  $('shCalc').textContent = t('set.calc');
  $('shNotif').textContent = t('set.notif');
  const shTajw = $('shTajw');
  if (shTajw) { shTajw.textContent = t('set.tajwSec'); $('slTajw').textContent = t('set.tajw'); $('slTajwS').textContent = t('set.tajwS'); }
  $('shAdhan').textContent = t('set.adhanSec');
  $('shDesktop').textContent = t('set.desktop');
  $('shData').textContent = t('set.data');
  $('slExport').textContent = t('set.export');
  $('slImport').textContent = t('set.import');
  $('backupNote').textContent = t('set.backupNote');
  $('shThemeBuilder').textContent = t('set.themeBuilder');
  $('shKeys').textContent = t('set.shortcuts');
  $('shWidget').textContent = t('set.widgetTitle');
  $('slWidget').textContent = t('set.widget');
  $('slWidgetS').textContent = t('set.widgetS');
  $('slMini').textContent = t('set.mini');
  $('slMiniS').textContent = t('set.miniS');
  $('shLocation').textContent = t('set.location');
  $('shLocs').textContent = S.lang === 'ar' ? 'المواقع المحفوظة' : 'Saved Locations';
  $('slAddLoc').textContent = S.lang === 'ar' ? 'حفظ الموقع الحالي' : 'Save current as location';
  $('slLang').textContent = t('set.language');
  $('slTheme').textContent = t('set.theme');
  $('sl24').textContent = t('set.h24');
  $('slMethod').textContent = t('set.method');
  $('slMadhab').textContent = t('set.madhab');
  $('slMadhabS').textContent = t('set.madhabS');
  const madhabSelect = $('setMadhab');
  if (madhabSelect) {
    if (madhabSelect.options[0]) madhabSelect.options[0].textContent = t('set.shafi');
    if (madhabSelect.options[1]) madhabSelect.options[1].textContent = t('set.hanafi');
  }
  $('slAdjust').textContent = t('set.adjust');
  $('slNotif').textContent = t('set.notif');
  $('slNotifS').textContent = t('set.notifS');
  const toastLabel = $('slSilentToast'); if (toastLabel) toastLabel.textContent = t('set.silentToast');
  const toastDesc = $('slSilentToastS'); if (toastDesc) toastDesc.textContent = t('set.silentToastS');
  $('slMinBefore').textContent = t('set.minutesBefore');
  const slIqama = $('slIqama'); if (slIqama) slIqama.textContent = t('set.iqamaAfter');
  const slAs = $('slAutoSilent'); if (slAs) slAs.textContent = t('set.autoSilent');
  const slAsS = $('slAutoSilentS'); if (slAsS) slAsS.textContent = t('set.autoSilentS');
  const slAsM = $('slAutoSilentMin'); if (slAsM) slAsM.textContent = t('set.autoSilentMin');
  $('slBeep').textContent = t('set.beep');
  const slAt = $('slAutoTheme'); if (slAt) slAt.textContent = t('set.autoTheme');
  const slNh = $('slNhHome'); if (slNh) slNh.textContent = t('set.nhHome');
  const slNhS = $('slNhHomeS'); if (slNhS) slNhS.textContent = t('set.nhHomeS');
  const slNhL = $('slNhLook'); if (slNhL) slNhL.textContent = t('set.nhLook');
  { const sel = $('setNhLook'); if (sel) { const o = sel.options; if (o[0]) o[0].textContent = t('set.nhNoir'); if (o[1]) o[1].textContent = t('set.nhOasis'); if (o[2]) o[2].textContent = t('set.nhPlum'); } }
  const slPu = $('slPulse'); if (slPu) slPu.textContent = t('set.pulse');
  $('slAdhan').textContent = t('set.adhanSound');
  $('slReciter').textContent = t('set.reciter');
  $('slAdhanStyle').textContent = t('set.adhanStyle');
  $('slVol').textContent = t('set.volume');
  $('slOverlay').textContent = t('set.overlay');
  $('slPerPrayer').textContent = t('set.perPrayer');
  $('slTestAdhan').textContent = t('set.testAdhan');
  $('slImsak').textContent = S.lang === 'ar' ? 'إزاحة تقديرية للإمساك' : 'Imsak estimate offset';
  $('imsakNote').textContent = S.lang === 'ar'
    ? 'وقت الإمساك تقديري (قبل الفجر بهذه الدقائق). عدّل الرقم حسب الممارسة المحلية.'
    : 'Imsak is shown as an estimate (Fajr minus this many minutes). Adjust to follow your local practice.';
  $('slSww').textContent = t('set.sww');
  $('slSwwS').textContent = t('set.swwS');
  $('slCtt').textContent = t('set.ctt');
  $('slCttS').textContent = t('set.cttS');
  $('slTestNotif').textContent = t('set.testNotif');
  $('slTestNotifBtn').textContent = S.lang === 'ar' ? 'اختبار' : 'Test';
  ['histTodayBtn', 'histTodayBtnM'].forEach((id) => { const el = $(id); if (el) { el.textContent = t('hist.today'); el.setAttribute('aria-label', t('hist.today')); } });
  ['histDate', 'histDateM'].forEach((id) => { const el = $(id); if (el) el.setAttribute('aria-label', t('hist.date')); });
  $('dataNote').textContent = t('set.dataNote');
  $('slClearCache').textContent = t('set.clearCache');
  $('cacheNote').textContent = t('set.cacheNote');
  $('creditsNote').textContent = t('set.credits');
  const aboutLine = $('aboutLine');
  if (aboutLine && typeof aboutLine.textContent === 'string') {
    const version = aboutLine.textContent.match(/^SalahNest v([^\s·]+)/);
    if (version) aboutLine.textContent = `SalahNest v${version[1]} · ${t('set.localData')}`;
  }
  // About card + full-screen Azan labels (both languages)
  const shAbout = $('shAbout'); if (shAbout) shAbout.textContent = t('set.about');
  const aboutDev = $('aboutDev'); if (aboutDev) aboutDev.textContent = t('set.developer');
  const aboutDua = $('aboutDua'); if (aboutDua) aboutDua.textContent = t('set.dua');
  const azStop = $('azanStopLbl'); if (azStop) azStop.textContent = t('azan.stop');
  const azClose = $('azanCloseLbl'); if (azClose) azClose.textContent = t('azan.close');
  const azStatus = $('azanStatus'); if (azStatus) azStatus.textContent = t('azan.playing');
  const footDev = $('footDev'); if (footDev) footDev.textContent = t('set.developer');
  const footDua = $('footDua'); if (footDua) footDua.textContent = t('set.dua');
  $('slGps').textContent = t('set.gps');
  $('slCitySearch').textContent = t('set.searchCity');
  applyAndroidAdhanNotesLang();

  // Location modal
  $('locTitle').textContent = S.lang === 'ar' ? 'تحديد الموقع' : 'Set Location';
  $('locGpsLbl').textContent = t('set.gps');
  const lw = $('locWelcomeTitle'); if (lw) lw.textContent = S.lang === 'ar' ? 'أوقات الصلاة حيث أنت' : 'Prayer times where you are';
  const lt = $('locWelcomeText'); if (lt) lt.textContent = S.lang === 'ar' ? 'اضغط مرة واحدة لاستخدام موقع جهازك. يبقى الموقع على جهازك ولا يُرسل لأي حساب.' : 'One tap uses your device location. It stays on your device and is never tied to an account.';
  const lo = $('locOrLbl'); if (lo) lo.textContent = S.lang === 'ar' ? 'أو ابحث عن مدينتك' : 'or search for your city';
  $('lblCity').textContent = t('set.city');
  $('lblCountry').textContent = t('set.country');
  $('cityInp').placeholder = S.lang === 'ar' ? 'مثال: الرياض، القاهرة، لندن…' : 'e.g. Riyadh, Cairo, London…';
  $('cntryInp').placeholder = S.lang === 'ar' ? 'مثال: السعودية، مصر…' : 'e.g. Saudi Arabia, Egypt…';
  $('locSearchLbl').textContent = t('set.setLoc');
  $('btnCancelLoc').textContent = t('set.cancel');

  $('setTheme') && ($('setTheme').value = S.cfg.theme);
  window.PTAtlas?.locale(S.lang === 'ar');
  const sidebarTheme = $('sbThemeLbl'); if (sidebarTheme) sidebarTheme.textContent = t('set.theme');

  // Text modal
  const tmOk = $('txtModalOk'); if (tmOk) tmOk.textContent = S.lang === 'ar' ? 'موافق' : 'OK';
  const tmCancel = $('txtModalCancel'); if (tmCancel) tmCancel.textContent = S.lang === 'ar' ? 'إلغاء' : 'Cancel';

  // Swatch titles + settings selects
  buildSwatches();
  if (window.fillSettingsSelects) fillSettingsSelects();

  // Re-render data views in the new language
  renderAll();
  // History chips exist in separate desktop and mobile trees; refresh both.
  if (window.renderHistory) {
    window.renderHistory();
  }
  if (window.renderNames && document.getElementById('page-names').classList.contains('active')) renderNames();
  if (document.getElementById('page-dhikr').classList.contains('active')) {
    window.renderDhikr?.();
    window.renderDhikrLibrary?.();
  }
  if (window.renderCalendar && document.getElementById('page-calendar').classList.contains('active')) renderCalendar();
  if (window.renderSurahList && document.getElementById('page-quran').classList.contains('active')) renderSurahList();
  if (window.renderSettings && document.getElementById('page-settings').classList.contains('active')) renderSettings();
  if (window.renderLocations) renderLocations();

  // Downloads + Quran Radio labels live in js/extras.js (loaded after this file).
  if (window.applyExtrasLang) window.applyExtrasLang();
  if (window.applyContactLanguage) window.applyContactLanguage();
  if ($('page-planner')?.classList.contains('active')) window.PTPlanner?.mount();
  if (window.renderStatsIfVisible) window.renderStatsIfVisible();
}

/* ═══ APP-CHROME ICONS ═══
   Navigation, topbar and sheet glyphs are declared once in ICONS (data.js) and
   painted into every [data-icon] placeholder, so the chrome shares the dashboard's
   single stroke language instead of the colour-emoji set it used before. */
function paintIcons(root) {
  (root || document).querySelectorAll('[data-icon]').forEach((el) => {
    const svg = ICONS[el.dataset.icon];
    if (svg) el.innerHTML = svg;
  });
}

/* ═══ INIT ═══ */
async function init() {
  load();
  applyTheme(S.cfg.theme);
  applyLangStatic();       // nav/labels before data renders
  paintIcons();            // chrome glyphs (nav, topbar, sheets) from the shared set
  buildSwatches();

  // The Setup Hub promo is a Windows installer. On phones/tablets it is dead
  // weight (and the "UNSIGNED" label scares people for nothing) — only show it
  // where the .exe can actually run.
  if (!/windows/i.test(navigator.userAgent || '')) {
    document.querySelectorAll('.setup-hub-feature').forEach((el) => { el.style.display = 'none'; });
  }

  // Narrow viewport (phone / small window): dedicated mobile UI — desktop unaffected
  initMobileUI();
  // Derive the mode from the viewport AT BOOT, not only on resize. The stylesheet
  // hides #page-prayers below 768px while m-mode is off, and routing to the mobile
  // home only happens in applyMMode — so with a resize-only trigger a phone's first
  // paint was an EMPTY content area (topbar + bottom nav, nothing between) until a
  // later scroll/rotate happened to fire a resize. See docs/design-review §F2.
  applyMMode(window.innerWidth <= 768);
  let mqTick = null;
  window.addEventListener('resize', () => {
    clearTimeout(mqTick);
    mqTick = setTimeout(() => { applyMMode(window.innerWidth <= 768); updateLocNames(); }, 120);
  });

  // Navigation wiring
  document.querySelectorAll('[data-page]').forEach((b) => b.addEventListener('click', () => {
    if (b.closest('#mMoreSheet')) closeMoreSheet();
    gotoPage(b.dataset.page);
  }));
  $('tbLoc').onclick = onLocChip;
  const tbMethodBtn = $('tbMethod');
  if (tbMethodBtn) tbMethodBtn.onclick = (e) => { e.stopPropagation(); toggleMethodPop(); };
  initMiniBar();
  $('heroLoc').onclick = openLocModal;
  $('langBtn').onclick = () => {
    S.lang = S.lang === 'en' ? 'ar' : 'en';
    localStorage.setItem('ptlg', S.lang);
    applyLang(); pushCfg();
    showToast(S.lang === 'ar' ? t('toast.switchedAr') : t('toast.switchedEn'));
  };

  // Location modal wiring
  $('btnGps').onclick = useGPS; $('btnGps2').onclick = useGPS;
  $('btnCitySearch').onclick = openLocModal;
  $('btnSetLoc').onclick = setManualLoc;
  $('btnCancelLoc').onclick = closeLocModal;
  $('locOverlay').addEventListener('click', (e) => { if (e.target === $('locOverlay')) closeLocModal(); });
  document.addEventListener('keydown', (e) => {
    if (_azanOpen) {
      if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); hideAzanScreen(true); return; }
      if (e.key === 'Tab') {
        const dialog = $('azanOverlay');
        const items = [...dialog.querySelectorAll('button:not([disabled]),[tabindex]:not([tabindex="-1"])')];
        if (!items.length) { e.preventDefault(); dialog.focus(); return; }
        const first = items[0], last = items[items.length - 1];
        if (!dialog.contains(document.activeElement)) { e.preventDefault(); (e.shiftKey ? last : first).focus(); }
        else if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
        else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
      }
      return;
    }
    const overlay = $('locOverlay');
    if (!overlay.classList.contains('open') || $('txtModal').classList.contains('open')) return;
    if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); closeLocModal(); return; }
    if (e.key !== 'Tab') return;
    const dialog = overlay.querySelector('[role="dialog"]');
    if (!dialog) return;
    const items = [...dialog.querySelectorAll('button:not([disabled]),input:not([disabled]),select:not([disabled]),[tabindex]:not([tabindex="-1"])')];
    if (!items.length) { e.preventDefault(); dialog.focus(); return; }
    const first = items[0], last = items[items.length - 1];
    if (!dialog.contains(document.activeElement)) { e.preventDefault(); (e.shiftKey ? last : first).focus(); }
    else if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
    else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
  }, true);

  // Push the loaded config to the main scheduler immediately — without this,
  // notifications/adhan stay silent until the first settings change.
  pushCfg();

  // Restore cached view instantly (cached strings render without the engine)
  if (S.times) renderAll();

  // Calculation must not start before the local engine exists (web/Android);
  // on desktop this await is instant. Bounded — a missing bundle degrades to
  // the API fallback after 2s, and a late bundle still re-triggers below.
  const engineOnTime = await engineReady;
  // The mobile/PWA bundle supplies timezone lookup after app.js has begun.
  // Re-push so native/web alert schedulers replace any device-zone fallback.
  pushCfg();
  if (!engineOnTime && !Plat.isElectron()) {
    console.warn('[pt] calculation engine not loaded at startup — using API fallback until it arrives');
    // Degraded mode must not become permanent: when the bundle finally
    // arrives, run the first local calculation.
    const t0 = Date.now();
    const iv = setInterval(() => {
      if (window.__ptAdhan && window.PT_ENGINE) {
        clearInterval(iv);
        pushCfg();
        if (S.lat != null) refreshTodaySchedule();
      } else if (Date.now() - t0 > 30000) clearInterval(iv);
    }, 250);
  }

  if (S.lat != null) {
    if (S.locLabelKey !== roundKey(S.lat, S.lon)) { S.city = ''; S.country = ''; revGeo(S.lat, S.lon); }
    fetchTimes(S.lat, S.lon);
  } else if (S.city) { fetchByCity(S.city, S.country); }
  else if (_locationRequestSeq === 0) {
    makkahFallback(undefined, true);
    // First run: don't leave a new user on Makkah times behind a 3s toast —
    // open the location picker once so they set their own city.
    try {
      if (!localStorage.getItem('ptlocprompted')) {
        localStorage.setItem('ptlocprompted', '1');
        const welcome = () => { const m = $('locOverlay'); if (m) m.classList.add('welcome'); setTimeout(openLocModal, 800); };
        // GPS is only ever requested after an explicit tap (see test-location-date).
        welcome();
      }
    } catch (e) { /* storage unavailable: skip the prompt, toast already explains */ }
  }

  refreshTodaySchedule();
  startCountdown();
  // Sun & night arc cards (desktop dashboard + mobile home) mount once here;
  // tick + renders keep the marker honest.
  if (window.PTMotion) {
    const sg = $('sunGrid'); if (sg) PTMotion.mountSunArc(sg);
    const sgm = $('sunGridM'); if (sgm) PTMotion.mountSunArc(sgm);
  }
  if (window.initPhase3) initPhase3();   // Phase 3: history, dhikr library, locations, backup, theme builder
  loadQuranDataset();                     // Phase 3: bundled Quran text (async, non-blocking)
  wireKeyboardShortcuts();

  // Midnight rollover + hourly refresh
  scheduleMidnight();
  // One-second after local midnight: re-render everything on the NEW day
  // (history chips, streaks, daily dhikr, calendar all key off localDateKey).
  setTimeout(() => {
    renderAll();
    if (window.renderHistory) renderHistory();
    if (window.renderStats) renderStatsIfVisible();
    if (window.renderRamadan) renderRamadan();
    if (window.renderDailyCard) renderDailyCard();
  }, 1000);
  setInterval(() => { if (S.lat != null) fetchTimes(S.lat, S.lon); refreshTodaySchedule(); }, 3600000);

  // online/offline badges
  window.addEventListener('online', () => { $('offBadge').classList.remove('show'); if (S.lat != null) fetchTimes(S.lat, S.lon); });
  window.addEventListener('offline', () => $('offBadge').classList.add('show'));
}

function applyLangStatic() {
  // Lightweight first-pass labels so first paint isn't English-only in AR mode.
  applyLang();
}

/* ═══ PHASE 3: Quran dataset loader (bundled, verified; only selected surah rendered) ═══ */
let QURAN_DATA = null;
let quranLoadStarted = false;
function loadQuranDataset() {
  if (quranLoadStarted) return; quranLoadStarted = true;
  fetch('data/quran.json')
    .then((r) => { if (!r.ok) throw new Error(r.status); return r.json(); })
    .then((d) => {
      if (d && d.v === 1 && Array.isArray(d.surahs) && d.surahs.length === 114) {
        QURAN_DATA = d;
        if (window.renderReaderState) renderReaderState();
        if (window.renderDailyCard && document.body.classList.contains('m-mode')) renderDailyCard('dailyCardM');
      }
    })
    .catch(() => { /* offline/file:// — reader shows unavailable notice */ });
}

/* ═══ PHASE 3: keyboard shortcuts (ignored while typing) ═══ */
function wireKeyboardShortcuts() {
  document.addEventListener('keydown', (e) => {
    const tag = (document.activeElement && document.activeElement.tagName) || '';
    if (tag === 'INPUT' || tag === 'SELECT' || tag === 'TEXTAREA' || document.activeElement.isContentEditable) return;
    if (e.ctrlKey && !e.shiftKey && e.key >= '1' && e.key <= '9') {
      e.preventDefault();
      // Keep the established shortcut mapping independent of visual groups.
      const pages = ['prayers', 'calendar', 'qibla', 'quran', 'names', 'dhikr', 'stats', 'downloads', 'settings'];
      const page = pages[+e.key - 1];
      if (page) gotoPage(page);
    } else if (e.ctrlKey && e.shiftKey && (e.key === 'P' || e.key === 'p')) {
      e.preventDefault(); toggleWidgetSetting();
    } else if (e.ctrlKey && e.shiftKey && (e.key === 'M' || e.key === 'm')) {
      e.preventDefault(); toggleMiniMode();
    }
  });
}

function toggleWidgetSetting() {
  S.cfg.widget = !S.cfg.widget; saveCfg(); renderSettings();
  if (PT) PT.widgetToggle(S.cfg.widget);
  showToast((S.lang === 'ar' ? (S.cfg.widget ? 'تم إظهار الأداة' : 'تم إخفاء الأداة') : (S.cfg.widget ? 'Widget shown' : 'Widget hidden')));
}
function toggleMiniMode() {
  S.cfg.mini = !S.cfg.mini; saveCfg(); renderSettings();
  if (PT) PT.miniToggle(S.cfg.mini);
  showToast(S.lang === 'ar' ? (S.cfg.mini ? 'الوضع المصغر' : 'الوضع الكامل') : (S.cfg.mini ? 'Mini mode on' : 'Mini mode off'));
}

function makkahFallback(message, quiet) {
  invalidateLocationRequests();
  clearActiveSavedLocation();
  S.lat = 21.3891; S.lon = 39.8579; S.city = 'Makkah'; S.country = 'Saudi Arabia';
  saveLoc(); updateLocNames(); fetchTimes(S.lat, S.lon); refreshTodaySchedule();
  // Honest default: the location chip alone was easy to miss — say why the
  // app is showing Makkah so the user can set their own city.
  if (!quiet || message) showToast(message || t('toast.makkahDefault'));
}

function scheduleMidnight() {
  // Re-render at the ACTIVE LOCATION's local midnight when it differs from
  // the device's (location date rolls over at a different moment). The old
  // offset+setHours(24) math set DEVICE-wall midnight on a location-shifted
  // date and fired 7–30 h off; msToNextLocationMidnight scans the monotone
  // location day key instead — exact and DST-safe by construction.
  if (locationMidnightTimer != null) clearTimeout(locationMidnightTimer);
  const ms = msToNextLocationMidnight(resolveTz(), new Date());
  locationMidnightTimer = setTimeout(() => {
    locationMidnightTimer = null;
    if (S.lat != null) fetchTimes(S.lat, S.lon);
    refreshTodaySchedule(); scheduleMidnight();
  }, Math.max(1000, ms));
}

init();
