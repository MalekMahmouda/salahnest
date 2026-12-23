'use strict';

// A display-only view of the existing location and prayer schedule.
(() => {
  const view = document.getElementById('tvMode');
  const launch = document.getElementById('tvModeOpen');
  const field = (id) => document.getElementById(`tv${id}`);
  const close = field('Close');
  const full = field('Full');
  const set = (id, text) => {
    const node = field(id);
    if (node.textContent !== text) node.textContent = text;
  };
  let timer;
  let ownsFullscreen = false;
  const root = document.documentElement;
  const refreshButton = () => {
    launch.textContent = S.lang === 'ar' ? 'شاشة المسجد' : 'TV mode';
  };
  function paint() {
    if (!view.open) return;
    const ar = S.lang === 'ar';
    const now = instantNow();
    const tz = resolveTz();
    const locale = ar ? 'ar-SA' : 'en-US';
    const label = (p) => ar ? AR_PRAYER[p] : p;
    const localTime = new Intl.DateTimeFormat(locale, { timeZone: tz || undefined, hour: 'numeric', minute: '2-digit', hour12: !S.cfg.h24 });
    view.dir = ar ? 'rtl' : 'ltr';
    view.lang = ar ? 'ar' : 'en';
    set('Title', ar ? 'شاشة المسجد' : 'Mosque display');
    set('Close', ar ? 'إغلاق' : 'Close');
    set('Full', ownsFullscreen && document.fullscreenElement === root
      ? (ar ? 'إنهاء ملء الشاشة' : 'Exit full screen')
      : (ar ? 'ملء الشاشة' : 'Full screen'));
    set('Clock', localTime.format(now));
    set('Date', fmtDate(now, { calendar: 'gregory', weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }));
    const isMakkahDefault = S.lat === 21.3891 && S.lon === 39.8579;
    set('Location', isMakkahDefault ? (ar ? 'مكة المكرمة (الموقع الافتراضي)' : 'Makkah (default location)') :
      (S.city || tz || (ar ? 'الموقع الحالي' : 'Current location')));
    set('Method', document.getElementById('tbMethod').textContent.trim());
    const instants = S.todaySchedule?.instants;
    const info = instants && nextPrayerInfo(now);
    const ready = Boolean(info && Number.isFinite(info.next.at.getTime()) && PRAYERS.every(p => Number.isFinite(instants[p])));
    set('NextCaption', ar ? 'الصلاة القادمة' : 'Next prayer');
    set('Next', ready ? label(info.next.prayer) : (ar ? 'المواقيت غير متاحة' : 'Prayer times unavailable'));
    set('Time', ready ? localTime.format(info.next.at) + (info.isTomorrow ? ` · ${t('tomorrow')}` : '') : '');
    set('Countdown', ready ? fmtCountdown(info.next.at - now) : '');
    for (const p of PRAYERS) {
      set(`${p}Name`, label(p));
      set(`${p}At`, ready ? localTime.format(instants[p]) : '—');
      field(`${p}Name`).parentElement.classList.toggle('tv-next-row', ready && !info.isTomorrow && info.next.prayer === p);
    }
  }
  launch.addEventListener('click', () => {
    if (view.open) return;
    view.showModal();
    paint();
    timer = setInterval(paint, 1000);
  });
  close.addEventListener('click', () => view.close());
  full.hidden = !document.fullscreenEnabled || typeof root.requestFullscreen !== 'function';
  full.addEventListener('click', async () => {
    try {
      if (ownsFullscreen && document.fullscreenElement === root) await document.exitFullscreen();
      else if (!document.fullscreenElement) {
        await root.requestFullscreen();
        ownsFullscreen = true;
      }
    } catch (_) { /* Dialog mode remains usable on hosts that disallow fullscreen. */ }
    paint();
  });
  view.addEventListener('close', () => {
    clearInterval(timer);
    if (ownsFullscreen && document.fullscreenElement === root) document.exitFullscreen().catch(() => {});
    ownsFullscreen = false;
    launch.focus();
  });
  document.addEventListener('fullscreenchange', () => {
    if (!document.fullscreenElement) ownsFullscreen = false;
    paint();
  });
  new MutationObserver(refreshButton).observe(document.documentElement, {attributes:true, attributeFilter:['lang']});
  refreshButton();
})();
