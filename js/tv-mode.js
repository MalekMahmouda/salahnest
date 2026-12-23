'use strict';

// Local, display-only configuration. This view never changes times or schedules alarms.
(() => {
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
  const validTime = (v) => typeof v === 'string' && /^(?:[01][0-9]|2[0-3]):[0-5][0-9]$/.test(v);
  const sanitize = (value) => {
    const name = typeof value?.name === 'string' ? value.name.trim().slice(0, 64) : '';
    const site = typeof value?.site === 'string' ? value.site.slice(0, 86) : '';
    return { name, site, times: Object.fromEntries(slots.map((p) => [p, validTime(value?.times?.[p]) ? value.times[p] : ''])) };
  };
  function load() {
    try { return sanitize(JSON.parse(localStorage.getItem(storageKey))); }
    catch (_) { return sanitize(null); }
  }
  const activeSite = () => Number.isFinite(S.lat) && Number.isFinite(S.lon) ? `${S.lat.toFixed(4)},${S.lon.toFixed(4)}|${resolveTz()}` : '';
  let display = load();
  let timer;
  let ownsFullscreen = false;
  let saveError = false;
  const set = (id, text) => {
    const node = field(id);
    if (node.textContent !== text) node.textContent = text;
  };
  const label = (p) => S.lang === 'ar' ? AR_PRAYER[p] : p;
  function chooseSetup(open) {
    if (open) {
      const state = display.site === activeSite() ? display : sanitize(null);
      field('InputName').value = state.name;
      for (const p of slots) field(`Input${p}`).value = state.times[p];
    }
    setup.hidden = !open;
    settingsButton.setAttribute('aria-expanded', String(open));
    if (open) field('InputName').focus();
  }
  const refreshButton = () => { launch.textContent = S.lang === 'ar' ? 'شاشة المسجد' : 'TV mode'; };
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
    const saved = matchesSite ? display : sanitize(null);
    const hhmm = new Intl.DateTimeFormat('en-GB', {timeZone:loc.timeZone,hour:'2-digit',minute:'2-digit',hourCycle:'h23'});
    const localTime = new Intl.DateTimeFormat(locale, loc);
    const localClock = new Intl.DateTimeFormat(locale, { ...loc, second: '2-digit' });
    const wallClock = new Intl.DateTimeFormat(locale, { ...loc, timeZone: 'UTC' });
    const wallText = (v) => validTime(v) ? wallClock.format(new Date(`2000-01-01T${v}:00Z`)) : '—';
    const today = S.todaySchedule?.date === locationDateKey(now, tz) && S.todayScheduleSettings === scheduleSettingsKey({
      lat: S.lat, lon: S.lon, tz, method: S.cfg.method, madhab: S.cfg.madhab, offsets: S.cfg.offsets,
    }) ? S.todaySchedule : null;
    const instants = today?.instants;
    const info = instants && nextPrayerInfo(now);
    const ready = Boolean(info && Number.isFinite(info.next.at.getTime()) && PRAYERS.every(p => Number.isFinite(instants[p])));
    const next = ready ? info.next.prayer : null;
    const shownIqama = (p, at) => ready && saved.times[p] && saved.times[p] >= hhmm.format(at) ? wallText(saved.times[p]) : '—';
    const early = ready && PRAYERS.some(p => saved.times[p] && shownIqama(p, instants[p]) === '—');
    const isMakkahDefault = S.lat === 21.3891 && S.lon === 39.8579;
    view.dir = ar ? 'rtl' : 'ltr';
    view.lang = ar ? 'ar' : 'en';
    const words = {
      PrayerLabel: txt('Prayer', 'الصلاة'), AdhanLabel: txt('Adhan', 'الأذان'), ColAdhan: txt('Adhan', 'الأذان'),
      IqamaLabel: txt('Iqama', 'الإقامة'), ColIqama: txt('Iqama', 'الإقامة'), SunriseLabel: txt('Sunrise', 'الشروق'),
      SunsetLabel: txt('Sunset', 'الغروب'), FridayLabel: txt('Jumu’ah', 'الجمعة'), Settings: txt('Display settings', 'إعدادات الشاشة'),
      SetupTitle: txt('Mosque display settings', 'إعدادات شاشة المسجد'), NameSetting: txt('Mosque name', 'اسم المسجد'),
      FridaySetting: txt('Jumu’ah', 'الجمعة'), Save: txt('Save', 'حفظ'), Cancel: txt('Cancel', 'إلغاء'), Close: txt('Close', 'إغلاق'),
      SetupHelp: txt('Enter your mosque’s fixed daily iqama times and Friday time in the active location’s local time. Leave any unknown time blank. Adhan still uses the app’s calculation.', 'أدخل أوقات الإقامة اليومية الثابتة ووقت الجمعة حسب التوقيت المحلي للموقع النشط. اترك أي وقت غير معروف فارغًا. يظل وقت الأذان محسوبًا من التطبيق.'),
      Full: ownsFullscreen && document.fullscreenElement === root ? txt('Exit full screen', 'إنهاء ملء الشاشة') : txt('Full screen', 'ملء الشاشة'),
    };
    for (const [id, word] of Object.entries(words)) set(id, word);
    set('Title', saved.name || txt('SalahNest Mosque Display', 'شاشة مسجد SalahNest'));
    set('Clock', localClock.format(now));
    set('Date', fmtDate(now, {calendar:'gregory', weekday:'long', day:'numeric', month:'long', year:'numeric'}));
    set('Hijri', new Intl.DateTimeFormat(locale, {calendar:'islamic-umalqura', timeZone:tz || undefined, day:'numeric', month:'long', year:'numeric'}).format(now));
    set('Location', isMakkahDefault ? txt('Makkah · default location', 'مكة المكرمة · الموقع الافتراضي') : (S.city || tz || txt('Active location', 'الموقع النشط')));
    set('Next', next ? label(next) : txt('Prayer times unavailable', 'المواقيت غير متاحة'));
    set('NextCaption', next ? (ar ? `الوقت المتبقي حتى ${label(next)}${info.isTomorrow ? ' · غدًا' : ''}` : `Time until ${label(next)}${info.isTomorrow ? ' · Tomorrow' : ''}`) : txt('Check the active location', 'تحقّق من الموقع النشط'));
    set('Time', ready ? localTime.format(info.next.at) : '—');
    set('NextIqama', next ? shownIqama(next, info.next.at) : '—');
    const countdown = ready ? fmtCountdown(info.next.at - now) : '––:––:––';
    set('Countdown', ar ? countdown.replace(/[0-9]/g, (n) => '٠١٢٣٤٥٦٧٨٩'[Number(n)]) : countdown);
    set('Sunrise', wallText(today?.sun?.sunrise));
    set('Sunset', wallText(today?.sun?.sunset));
    set('Friday', wallText(saved.times.Friday));
    set('Notice', saveError ? txt('Settings are available for this session only.', 'الإعدادات متاحة لهذه الجلسة فقط.') : early
      ? txt('An iqama time is before its adhan. Check display settings.', 'أحد أوقات الإقامة يسبق الأذان. تحقّق من إعدادات الشاشة.')
      : slots.some(p => saved.times[p]) ? '' : txt('Set your mosque’s iqama and Jumu’ah times for this location.', 'اضبط أوقات الإقامة والجمعة لمسجدك في هذا الموقع.'));
    settingsButton.disabled = !site;
    for (const p of PRAYERS) {
      set(`${p}Name`, label(p));
      set(`${p}Setting`, label(p));
      set(`${p}At`, ready ? localTime.format(instants[p]) : '—');
      set(`${p}Iqama`, shownIqama(p, instants?.[p]));
      field(`${p}Row`).classList.toggle('tv-next-row', ready && !info.isTomorrow && next === p);
    }
  }
  launch.addEventListener('click', () => {
    if (view.open) return;
    if (!saveError) display = load();
    view.showModal();
    paint();
    timer = setInterval(paint, 1000);
  });
  close.addEventListener('click', () => view.close());
  settingsButton.addEventListener('click', () => chooseSetup(setup.hidden));
  field('Cancel').addEventListener('click', () => { chooseSetup(false); settingsButton.focus(); });
  setup.addEventListener('submit', (event) => {
    event.preventDefault();
    const site = activeSite();
    if (!site) return;
    display = sanitize({ site, name: field('InputName').value, times: Object.fromEntries(slots.map(p => [p, field(`Input${p}`).value])) });
    try { localStorage.setItem(storageKey, JSON.stringify(display)); saveError = false; }
    catch (_) { saveError = true; }
    chooseSetup(false);
    settingsButton.focus();
    paint();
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
    if (ownsFullscreen && document.fullscreenElement === root) document.exitFullscreen().catch(() => {});
    ownsFullscreen = false;
    launch.focus();
  });
  document.addEventListener('fullscreenchange', () => { if (!document.fullscreenElement) ownsFullscreen = false; paint(); });
  new MutationObserver(refreshButton).observe(document.documentElement, {attributes:true,attributeFilter:['lang']});
  refreshButton();
})();
