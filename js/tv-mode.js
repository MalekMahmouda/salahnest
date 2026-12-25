'use strict';

const PTMosqueDisplay = (() => {
  const prayers = ['Fajr', 'Dhuhr', 'Asr', 'Maghrib', 'Isha'];
  const minute = 60000;
  const validTime = (v) => typeof v === 'string' && /^(?:[01][0-9]|2[0-3]):[0-5][0-9]$/.test(v);
  function minutes(value, max, fallback = null, min = 0) {
    if (value == null || (typeof value === 'string' && !/^\d{1,3}$/.test(value))) return fallback;
    if (typeof value !== 'string' && typeof value !== 'number') return fallback;
    const n = Number(value);
    return Number.isInteger(n) && n >= min && n <= max ? n : fallback;
  }
  function sanitize(value) {
    return {
      name: typeof value?.name === 'string' ? value.name.trim().slice(0, 64) : '',
      site: typeof value?.site === 'string' ? value.site.slice(0, 86) : '',
      times: Object.fromEntries([...prayers, 'Friday'].map((p) => [p, validTime(value?.times?.[p]) ? value.times[p] : ''])),
      delays: Object.fromEntries(prayers.map((p) => [p, minutes(value?.delays?.[p], 120)])),
      prayerMinutes: minutes(value?.prayerMinutes, 60, 10, 1),
      dhikrMinutes: minutes(value?.dhikrMinutes, 60, 8, 1),
    };
  }
  function shiftDay(day, delta) {
    const at = new Date(`${day}T12:00:00Z`);
    at.setUTCDate(at.getUTCDate() + delta);
    return at.toISOString().slice(0, 10);
  }
  // Translate a local clock time to an instant in the mosque's timezone. At a
  // repeated DST time, use the first matching occurrence not before the adhan.
  // Nonexistent wall times (spring-forward) are never silently moved.
  function wallIqama(at, value, local) {
    const parts = (ms) => Object.fromEntries(local.formatToParts(ms).map(({type, value: v}) => [type, v]));
    const date = (p) => `${p.year}-${p.month}-${p.day}`;
    const day = date(parts(at));
    const wall = Date.parse(`${day}T${value}:00Z`);
    const offsets = new Set([-1, 0, 1].map(delta => {
      const sample = wall + delta * 86400000;
      const p = parts(sample);
      return Date.parse(`${date(p)}T${p.hour}:${p.minute}:00Z`) - sample;
    }));
    return [...offsets].map(off => wall - off).sort((a, b) => a - b).find(ms => {
      if (ms < at) return false;
      const p = parts(ms);
      return date(p) === day && `${p.hour}:${p.minute}` === value;
    }) ?? null;
  }
  function timeline(days, settings, timeZone) {
    const local = new Intl.DateTimeFormat('en-CA', {
      timeZone: timeZone || undefined, year:'numeric', month:'2-digit', day:'2-digit',
      hour:'2-digit', minute:'2-digit', hourCycle:'h23', calendar:'gregory', numberingSystem:'latn',
    });
    const events = days.flatMap(day => prayers.flatMap(prayer => {
      const adhan = day?.instants?.[prayer];
      if (!Number.isFinite(adhan)) return [];
      const fixed = settings.times[prayer];
      const delay = settings.delays[prayer];
      const iqama = fixed ? wallIqama(adhan, fixed, local) : delay == null ? null : adhan + minute * delay;
      return [{ prayer, day: day.date, adhan, iqama, invalid: !!fixed && iqama == null }];
    })).sort((a, b) => a.adhan - b.adhan);
    return events.map((event, i) => {
      const next = events[i + 1]?.adhan ?? Infinity;
      if (event.iqama == null) return event;
      if (event.iqama >= next) return { ...event, iqama: null, invalid: true };
      // An unexpectedly short interval must not carry a blackout or adhkar
      // into the next prayer's adhan (e.g. extreme locations or offsets).
      const prayerEnd = Math.min(next, event.iqama + settings.prayerMinutes * minute);
      return { ...event, prayerEnd, dhikrEnd: Math.min(next, prayerEnd + settings.dhikrMinutes * minute) };
    });
  }
  function phaseAt(events, now) {
    const next = events.find(event => event.adhan > now);
    const latest = events[(next ? events.indexOf(next) : events.length) - 1];
    if (latest?.iqama != null) {
      if (now < latest.iqama) return { phase:'iqama', prayer:latest };
      if (now < latest.prayerEnd) return { phase:'prayer', prayer:latest };
      if (now < latest.dhikrEnd) return { phase:'dhikr', prayer:latest };
    }
    return { phase:'next', prayer:next };
  }
  return { prayers, validTime, sanitize, shiftDay, timeline, phaseAt };
})();
if (typeof module === 'object' && module.exports) module.exports = PTMosqueDisplay;

// Local, display-only configuration. This view never changes times or schedules alarms.
if (typeof document !== 'undefined') (() => {
  const storageKey = 'salahnest.tv-display.v1';
  const field = (id) => document.getElementById(`tv${id}`);
  const view = field('Mode');
  const launch = field('ModeOpen');
  const close = field('Close');
  const full = field('Full');
  const settingsButton = field('Settings');
  const setup = field('Setup');
  const root = document.documentElement;
  const slots = [...PRAYERS, 'Friday'];
  const { validTime, sanitize, shiftDay, timeline, phaseAt } = PTMosqueDisplay;
  function load() {
    try { return sanitize(JSON.parse(localStorage.getItem(storageKey))); }
    catch (_) { return sanitize(null); }
  }
  const activeSite = () => Number.isFinite(S.lat) && Number.isFinite(S.lon) ? `${S.lat.toFixed(4)},${S.lon.toFixed(4)}|${resolveTz()}` : '';
  let display = load();
  let timer;
  let ownsFullscreen = false;
  let saveError = false;
  let setupSite = '';
  let wakeLock = null;
  let wakePending = false;
  let cacheKey = '';
  let days = new Map();
  let calculatedFor = null;
  let events = [];
  async function keepAwake() {
    if (wakePending || wakeLock || !view.open || document.hidden || !navigator.wakeLock) return;
    wakePending = true;
    try {
      const lock = await navigator.wakeLock.request('screen');
      if (!view.open) { await lock.release(); return; }
      wakeLock = lock;
      lock.addEventListener('release', () => { if (wakeLock === lock) wakeLock = null; });
    } catch (_) { /* Hosts without permission keep their normal sleep policy. */ }
    finally { wakePending = false; }
  }
  function getTimeline(key, cfg, saved) {
    const signature = scheduleSettingsKey(cfg);
    if (signature !== cacheKey) { cacheKey = signature; days = new Map(); calculatedFor = null; }
    const keys = [-1, 0, 1].map(delta => shiftDay(key, delta));
    for (const old of days.keys()) if (!keys.includes(old)) days.delete(old);
    if (window.Plat) for (const day of keys) if (!days.has(day)) {
      const entry = { value:null };
      days.set(day, entry);
      Promise.resolve().then(() => window.Plat.getDay(day, cfg)).then(result => {
        // A late response from another site, location day, or closed dialog is stale.
        if (days.get(day) !== entry) return;
        if (result?.date === day) entry.value = result;
        calculatedFor = null;
        paint();
      }).catch(() => {});
    }
    if (!calculatedFor || calculatedFor.key !== key || calculatedFor.saved !== saved) {
      events = timeline(keys.map(day => days.get(day)?.value), saved, cfg.tz);
      calculatedFor = { key, saved };
    }
    return { events, today:days.get(key)?.value };
  }
  const emptySettings = sanitize(null);
  const set = (id, text) => {
    const node = field(id);
    if (node.textContent !== text) node.textContent = text;
  };
  const label = (p) => S.lang === 'ar' ? AR_PRAYER[p] : p;
  function chooseSetup(open) {
    if (open) {
      setupSite = activeSite();
      const state = display.site === setupSite ? display : emptySettings;
      field('InputName').value = state.name;
      for (const p of slots) field(`Input${p}`).value = state.times[p];
      for (const p of PRAYERS) field(`Delay${p}`).value = state.delays[p] ?? '';
      field('PrayerMinutes').value = state.prayerMinutes;
      field('DhikrMinutes').value = state.dhikrMinutes;
    }
    setup.hidden = !open;
    settingsButton.setAttribute('aria-expanded', String(open));
    paint();
    if (open) field('InputName').focus();
  }
  const refreshButton = () => { launch.textContent = S.lang === 'ar' ? 'شاشة المسجد' : 'TV mode'; paint(); };
  function paint() {
    if (!view.open) return;
    const ar = S.lang === 'ar';
    const txt = (en, arabic) => ar ? arabic : en;
    const now = instantNow();
    const tz = resolveTz();
    const loc = { timeZone: tz || undefined, hour: 'numeric', minute: '2-digit', hour12: !S.cfg.h24 };
    const locale = ar ? 'ar-SA' : 'en-US';
    const site = activeSite();
    const matchesSite = !!site && display.site === site;
    const saved = matchesSite ? display : emptySettings;
    const localTime = new Intl.DateTimeFormat(locale, loc);
    const localClock = new Intl.DateTimeFormat(locale, { ...loc, second:'2-digit' });
    const wallClock = new Intl.DateTimeFormat(locale, { ...loc, timeZone:'UTC' });
    const wallText = (v) => validTime(v) ? wallClock.format(new Date(`2000-01-01T${v}:00Z`)) : '—';
    const day = locationDateKey(now, tz);
    const result = site ? getTimeline(day, {
      lat:S.lat, lon:S.lon, tz, method:S.cfg.method, madhab:S.cfg.madhab, offsets:{ ...S.cfg.offsets },
    }, saved) : { events:[] };
    const { events:entries, today } = result;
    const state = phaseAt(entries, now.getTime());
    const event = state.prayer;
    const phase = setup.hidden ? state.phase : 'settings';
    if (view.dataset.phase !== phase) {
      view.dataset.phase = phase;
      view.scrollTop = 0;
    }
    field('Board').hidden = phase === 'prayer';
    if (phase === 'prayer') return;
    field('ScheduleLayout').hidden = phase === 'dhikr' || phase === 'settings';
    field('Dhikr').hidden = phase !== 'dhikr';
    const byPrayer = Object.fromEntries(entries.filter(e => e.day === day).map(e => [e.prayer, e]));
    const invalid = PRAYERS.some(p => byPrayer[p]?.invalid);
    const hasSettings = PRAYERS.some(p => saved.times[p] || saved.delays[p] != null);
    const showCountdown = (ms) => {
      const str = fmtCountdown(Math.ceil(ms / 1000) * 1000);
      return ar ? str.replace(/[0-9]/g, n => '٠١٢٣٤٥٦٧٨٩'[Number(n)]) : str;
    };
    const isMakkahDefault = S.lat === 21.3891 && S.lon === 39.8579;
    view.dir = ar ? 'rtl' : 'ltr';
    view.lang = ar ? 'ar' : 'en';
    const words = {
      PrayerLabel: txt('Prayer', 'الصلاة'), AdhanLabel: txt('Adhan', 'الأذان'), ColAdhan: txt('Adhan', 'الأذان'),
      IqamaLabel: txt('Iqama', 'الإقامة'), ColIqama: txt('Iqama', 'الإقامة'), SunriseLabel: txt('Sunrise', 'الشروق'),
      SunsetLabel: txt('Sunset', 'الغروب'), FridayLabel: txt('Jumu’ah', 'الجمعة'), Settings: txt('Display settings', 'إعدادات الشاشة'),
      SetupTitle: txt('Mosque display settings', 'إعدادات شاشة المسجد'), NameSetting: txt('Mosque name', 'اسم المسجد'),
      DialogLabel: txt('Mosque display', 'شاشة المسجد'), DhikrKicker: txt('After prayer', 'الذِّكر بعد السلام'),
      SetupPrayerLabel: txt('Prayer', 'الصلاة'), FixedSetting: txt('Fixed iqama time', 'وقت الإقامة الثابت'),
      DelaySetting: txt('Minutes after adhan', 'دقائق بعد الأذان'),
      PrayerMinutesSetting: txt('Black screen (minutes)', 'مدة الشاشة السوداء (دقائق)'),
      DhikrMinutesSetting: txt('Adhkar (minutes)', 'مدة الأذكار (دقائق)'),
      FridaySetting: txt('Jumu’ah (display only)', 'وقت الجمعة (للعرض فقط)'),
      Save: txt('Save', 'حفظ'), Cancel: txt('Cancel', 'إلغاء'), Close: txt('Close', 'إغلاق'),
      IqamaCaption: txt('Time until iqama', 'الوقت حتى الإقامة'),
      SetupHelp: txt('Set either a fixed local time or a delay after adhan for each prayer. If both are set, the fixed time wins. Leave both blank to skip the iqama countdown, blackout and adhkar for that prayer. The blackout starts at iqama and lasts the time you set. These settings only change this screen, not alerts.', 'حدّد وقتًا محليًا ثابتًا أو عدد الدقائق بعد الأذان لكل صلاة. إذا أدخلت الاثنين يُستخدم الوقت الثابت. اترك الخانتين فارغتين لتخطّي عدّاد الإقامة والشاشة السوداء والأذكار لهذه الصلاة. تبدأ الشاشة السوداء عند الإقامة وتستمر للمدة التي تحدّدها. هذه الإعدادات للشاشة فقط ولا تغيّر التنبيهات.'),
      Full: ownsFullscreen && document.fullscreenElement === root ? txt('Exit full screen', 'إنهاء ملء الشاشة') : txt('Full screen', 'ملء الشاشة'),
    };
    for (const [id, word] of Object.entries(words)) set(id, word);
    set('Title', saved.name || txt('SalahNest Mosque Display', 'شاشة مسجد SalahNest'));
    set('Clock', localClock.format(now));
    set('Date', fmtDate(now, {calendar:'gregory', weekday:'long', day:'numeric', month:'long', year:'numeric'}));
    set('Hijri', new Intl.DateTimeFormat(locale, {calendar:'islamic-umalqura', timeZone:tz || undefined, day:'numeric', month:'long', year:'numeric'}).format(now));
    set('Location', isMakkahDefault ? txt('Makkah · default location', 'مكة المكرمة · الموقع الافتراضي') : (S.city || tz || txt('Active location', 'الموقع النشط')));
    const waiting = phase === 'iqama';
    field('Countdown').hidden = waiting;
    field('NextCaption').hidden = waiting;
    set('Next', event ? label(event.prayer) : txt('Prayer times unavailable', 'المواقيت غير متاحة'));
    const tomorrow = event && event.day > day;
    set('NextCaption', event ? (ar ? `الوقت حتى أذان ${label(event.prayer)}${tomorrow ? ' · غدًا' : ''}` : `Time until ${label(event.prayer)} adhan${tomorrow ? ' · Tomorrow' : ''}`) : txt('Check the active location', 'تحقّق من الموقع النشط'));
    set('Time', event ? localTime.format(event.adhan) : '—');
    set('NextIqama', event?.iqama != null ? localTime.format(event.iqama) : '—');
    set('Countdown', event ? showCountdown(event.adhan - now) : '––:––:––');
    field('IqamaCount').hidden = !(event?.iqama != null && (phase === 'next' || waiting));
    set('IqamaCountdown', event?.iqama != null ? showCountdown(event.iqama - now) : '');
    set('DhikrPrayer', phase === 'dhikr' && event ? label(event.prayer) : '');
    set('DhikrClock', phase === 'dhikr' ? localTime.format(now) : '');
    set('Sunrise', wallText(today?.sun?.sunrise));
    set('Sunset', wallText(today?.sun?.sunset));
    set('Friday', wallText(saved.times.Friday));
    set('Notice', saveError ? txt('Settings are available for this session only.', 'الإعدادات متاحة لهذه الجلسة فقط.') : invalid
      ? txt('An iqama is outside its prayer window. Check the display settings.', 'أحد أوقات الإقامة خارج وقت صلاته. تحقّق من إعدادات الشاشة.')
      : hasSettings ? '' : txt('Set your mosque’s iqama times to enable all display phases.', 'اضبط أوقات الإقامة لمسجدك لتفعيل جميع مراحل العرض.'));
    settingsButton.disabled = !site;
    field('Save').disabled = !site || (phase === 'settings' && site !== setupSite);
    for (const p of PRAYERS) {
      const row = byPrayer[p];
      set(`${p}Name`, label(p));
      set(`${p}Setting`, label(p));
      set(`${p}At`, row ? localTime.format(row.adhan) : '—');
      set(`${p}Iqama`, row?.iqama != null ? localTime.format(row.iqama) : '—');
      field(`${p}Row`).classList.toggle('tv-next-row', !!event && event.day === day && event.prayer === p);
    }
  }
  launch.addEventListener('click', () => {
    if (view.open) return;
    if (!saveError) display = load();
    cacheKey = '';
    view.showModal();
    paint();
    keepAwake();
    timer = setInterval(paint, 1000);
  });
  close.addEventListener('click', () => view.close());
  settingsButton.addEventListener('click', () => chooseSetup(setup.hidden));
  field('Cancel').addEventListener('click', () => { chooseSetup(false); settingsButton.focus(); });
  setup.addEventListener('submit', (event) => {
    event.preventDefault();
    const site = activeSite();
    if (!site || site !== setupSite) return;
    display = sanitize({
      site, name:field('InputName').value, times:Object.fromEntries(slots.map(p => [p, field(`Input${p}`).value])),
      delays:Object.fromEntries(PRAYERS.map(p => [p, field(`Delay${p}`).value])),
      prayerMinutes:field('PrayerMinutes').value, dhikrMinutes:field('DhikrMinutes').value,
    });
    try { localStorage.setItem(storageKey, JSON.stringify(display)); saveError = false; }
    catch (_) { saveError = true; }
    chooseSetup(false);
    if (view.dataset.phase !== 'prayer') settingsButton.focus();
  });
  full.hidden = !document.fullscreenEnabled || typeof root.requestFullscreen !== 'function';
  full.addEventListener('click', async () => {
    try {
      if (ownsFullscreen && document.fullscreenElement === root) await document.exitFullscreen();
      else if (!document.fullscreenElement) { await root.requestFullscreen(); ownsFullscreen = true; }
    } catch (_) { /* The dialog remains usable on hosts that disallow fullscreen. */ }
    paint();
  });
  view.addEventListener('close', () => {
    clearInterval(timer);
    chooseSetup(false);
    field('Board').hidden = false;
    delete view.dataset.phase;
    cacheKey = '';
    days.clear();
    const lock = wakeLock;
    wakeLock = null;
    if (lock) lock.release().catch(() => {});
    if (ownsFullscreen && document.fullscreenElement === root) document.exitFullscreen().catch(() => {});
    ownsFullscreen = false;
    launch.focus();
  });
  document.addEventListener('visibilitychange', () => { if (!document.hidden) { paint(); keepAwake(); } });
  document.addEventListener('fullscreenchange', () => { if (!document.fullscreenElement) ownsFullscreen = false; paint(); });
  new MutationObserver(refreshButton).observe(document.documentElement, {attributes:true,attributeFilter:['lang']});
  refreshButton();
})();
