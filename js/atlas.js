'use strict';

/* View layer only. Routes, theme state, calculations and records remain in their
   respective modules. Keeping this copy beside the layouts makes adding a screen
   possible without changing prayer/reader settings or data formats. */
window.PTAtlas = (() => {
  const copy = {
    dailyNav: ['Daily', 'يومك'], libraryNav: ['Library', 'المكتبة'], appNav: ['SalahNest', 'صلاة نست'],
    calendarKicker: ['Plan ahead', 'خطّط ليومك'], calendarTitle: ['Prayer calendar', 'تقويم الصلاة'],
    calendarLead: ['Select a date to see its prayer times.', 'اختر تاريخًا لعرض مواقيت الصلاة فيه.'],
    dayTimetable: ['Day timetable', 'مواقيت اليوم المحدد'], dayHint: ['Pick a date on the calendar.', 'اختر يومًا من التقويم.'],
    qiblaKicker: ['Find your direction', 'اعرف اتجاهك'], qiblaTitle: ['Qibla compass', 'بوصلة القبلة'],
    qiblaLead: ['See the direction of the Kaaba from your selected location.', 'اعرف اتجاه الكعبة من الموقع الذي اخترته.'],
    quranKicker: ['Read and listen', 'اقرأ واستمع'], quranTitle: ['Quran library', 'مكتبة القرآن'],
    quranLead: ['Open the Mushaf, search verses, or listen and recite.', 'افتح المصحف، أو ابحث عن آية، أو استمع وسمّع.'],
    namesKicker: ['Reflect', 'تدبّر'], namesTitle: ['The 99 Names', 'أسماء الله الحسنى'],
    namesLead: ['Explore the names, their meanings, and related dhikr.', 'تعرّف على الأسماء ومعانيها والذكر المرتبط بها.'],
    statsKicker: ['Your prayer record', 'سجل صلاتك'], statsTitle: ['Prayer activity', 'متابعة الصلاة'],
    statsLead: ['See your check-ins and streaks, saved on this device.', 'تابع صلواتك المسجّلة وأيام مواظبتك. تظل البيانات على جهازك.'],
    dhikrKicker: ['Remember', 'اذكر الله'], dhikrTitle: ['Dhikr studio', 'الذكر والتسبيح'],
    dhikrLead: ['Count at your own pace, or open the adhkar library.', 'سبّح بالعدّاد أو افتح مكتبة الأذكار.'],
    counterTitle: ['Counter', 'عدّاد التسبيح'], adhkarTitle: ['Adhkar library', 'مكتبة الأذكار'],
    settingsKicker: ['Make it yours', 'خصّص تطبيقك'], settingsTitle: ['Settings', 'الإعدادات'],
    settingsLead: ['Choose how SalahNest looks, calculates prayer times, and alerts you.', 'اختر المظهر وطريقة حساب المواقيت وضبط التنبيهات.'],
    setgeneral: ['Appearance', 'المظهر واللغة'], setprayer: ['Prayer & adhan', 'الصلاة والأذان'],
    setlocation: ['Location', 'الموقع'], setdevices: ['Recitation & devices', 'التسميع والأجهزة'],
    setdata: ['Data & about', 'البيانات وعن التطبيق'], downloadsKicker: ['On your devices', 'على أجهزتك'],
    quranListen: ['Listen & recite', 'استمع وسمّع'], listenTab: ['Listen', 'استمع'],
  };
  let settings = 'general';
  const setLabel = (el, value) => { if (el) el.setAttribute('aria-label', value); };
  const choose = (group) => {
    settings = group;
    document.querySelectorAll('[data-setting-tab]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.settingTab === group)));
    // A class, not the hidden attribute: platform-only cards and the update
    // controller continue owning their specific availability.
    document.querySelectorAll('[data-setting-group]').forEach((panel) => panel.classList.toggle('atlas-filtered', panel.dataset.settingGroup !== group));
  };
  function locale(isAr) {
    const text = (a, b) => isAr ? b : a;
    document.querySelectorAll('[data-atlas]').forEach((el) => { const pair = copy[el.dataset.atlas]; if (pair) el.textContent = pair[Number(isAr)]; });
    ['mMoreTabLbl', 'mMoreTitle'].forEach((id) => { document.getElementById(id).textContent = text('Explore', 'استكشف'); });
    const close = document.getElementById('mMoreClose');
    close.title = text('Close', 'إغلاق'); setLabel(close, close.title);
    setLabel(document.querySelector('.bnav'), text('Mobile navigation', 'التنقّل على الهاتف'));
    setLabel(document.querySelector('.sb-nav'), text('Main navigation', 'التنقّل الرئيسي'));
    setLabel(document.querySelector('.mobile-brand'), text('SalahNest, Today', 'صلاة نست، اليوم'));
    document.querySelectorAll('.sb-nav [data-page]').forEach((b) => setLabel(b, b.querySelector('.t')?.textContent || 'SalahNest'));
    setLabel(document.querySelector('.settings-index'), text('Settings sections', 'أقسام الإعدادات'));
    setLabel(document.querySelector('.qtabs'), text('Quran library views', 'أقسام مكتبة القرآن'));
    for (const id of ['qrSearch', 'qsInput', 'nmSearch']) {
      const input = document.getElementById(id); if (input) setLabel(input, input.placeholder);
    }
    setLabel(document.getElementById('dhTargetSel'), text('Dhikr target', 'هدف التسبيح'));
    setLabel(document.getElementById('dhCustom'), text('Custom target', 'هدف مخصص'));
    const names = { setLang:'slLang', setTheme:'slTheme', setMethod:'slMethod', setMadhab:'slMadhab', setReciterSel:'slReciter', setAdhanType:'slAdhanStyle', setVol:'slVol' };
    Object.entries(names).forEach(([select, label]) => document.getElementById(select)?.setAttribute('aria-labelledby', label));
    navigate(document.querySelector('.page.active')?.id.slice(5) || 'prayers');
  }
  function navigate(page) {
    const dest = page === 'mhome' ? 'prayers' : page;
    const fromRail = document.querySelector(`.sb-nav [data-page="${dest}"] .t`);
    const context = document.getElementById('atlasContext');
    if (context) context.textContent = dest === 'prayers' ? (document.documentElement.dir === 'rtl' ? 'اليوم' : 'Today') : (fromRail?.textContent || 'SalahNest');
    const dock = document.querySelector('.bnav-inner');
    const mobileActive = [...dock.querySelectorAll('[data-page]')].find((b) => b.dataset.page === dest);
    document.querySelectorAll('.sb-nav [data-page], .bnav [data-page], #mMoreSheet [data-page]').forEach((b) => {
      if (b.dataset.page === dest) b.setAttribute('aria-current', 'page');
      else b.removeAttribute('aria-current');
    });
    const more = document.getElementById('mMoreTab');
    more.classList.toggle('active', !mobileActive);
    if (!mobileActive) more.setAttribute('aria-current', 'page'); else more.removeAttribute('aria-current');
    if (mobileActive && dest === 'prayers') mobileActive.querySelector('.t').textContent = document.documentElement.dir === 'rtl' ? 'اليوم' : 'Today';
  }
  document.querySelectorAll('[data-setting-tab]').forEach((b) => b.addEventListener('click', () => choose(b.dataset.settingTab)));
  choose(settings);
  return { locale, navigate };
})();
