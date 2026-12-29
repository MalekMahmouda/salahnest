'use strict';

/* ════════════════════════════════════════════════════════════
   Prayer Times — page renderers.
   Depends on app.js: S, t(), $, fmt, adjTime, timeStrToDate, PT,
   qiblaBearing, distToKaaba, hijriOf, hijriDayNum, saveCfg,
   showToast, useGPS, openLocModal, pad2.
   All renderers are exposed on window for gotoPage()/applyLang().
   ════════════════════════════════════════════════════════════ */

/* ═══ QIBLA ═══ */
window.renderQibla = function renderQibla() {
  if (S.lat == null) return;
  const b = qiblaBearing();
  $('qDeg').textContent = `${Math.round(b)}°`;
  // Deliberate source (Phase 13): the ACTIVE location — never silently mixed
  // with device GPS. The location modal's GPS button is the explicit way to
  // make coordinates current.
  $('qSub').textContent = `${t('qibla.from')} ${S.city || fmtCoords(2)}`;
  // Needle static render (v1.5): north-up map; the centered needle rests at
  // the bare bearing (screen angle = bearing when no device heading exists).
  // The live compass takes over dial + needle the moment it starts.
  $('compassIn').style.transform = 'rotate(0deg)';
  $('qNeedle').style.transform = `rotate(${b}deg)`;
  // Live heading (Android/web sensors) rotates the dial by −heading so the
  // rose matches the world; desktop keeps the static map, honestly labeled —
  // it never pretends to have a live compass sensor (Phase 8).
  if (window.PTCompass) window.PTCompass.start();
  const d = distToKaaba();
  $('qDist').innerHTML = d != null
    ? `<span class="muted">${t('qibla.distance')}:</span> <b>${d.toLocaleString()}</b> ${t('qibla.km')}`
    : '';
};

/* ═══ CALENDAR ═══ */
const CAL = { y: new Date().getFullYear(), m: new Date().getMonth(), sel: null };
const DOW_EN = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const DOW_AR = ['إثنين', 'ثلاثاء', 'أربعاء', 'خميس', 'جمعة', 'سبت', 'أحد'];

window.renderCalendar = function renderCalendar() {
  // Day-of-week header (Monday-first)
  $('calDowRow').innerHTML = (S.lang === 'ar' ? DOW_AR : DOW_EN).map((d) => `<div class="cal-dow">${d}</div>`).join('');

  const first = new Date(CAL.y, CAL.m, 1);
  const daysInMonth = new Date(CAL.y, CAL.m + 1, 0).getDate();
  const startCol = (first.getDay() + 6) % 7; // Monday-first index

  const stripYear = (s) => s.replace(/[,،]?\s*\d{4}\s*(هـ|AH)?\.?\s*$/, '');
  $('calTitle').innerHTML =
    `${fmtDate(first, { month: 'long', year: 'numeric' })}` +
    ` <span class="hj">${stripYear(hijriOf(first))} — ${stripYear(hijriOf(new Date(CAL.y, CAL.m, daysInMonth)))}</span>`;

  let html = '';
  for (let i = 0; i < startCol; i++) html += `<div class="cal-cell other" style="visibility:hidden"></div>`;
  for (let d = 1; d <= daysInMonth; d++) {
    const date = new Date(CAL.y, CAL.m, d);
    const isToday = date.toDateString() === new Date().toDateString();
    const isSel = CAL.sel === d;
    const dateLabel = fmtDate(date, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
    html += `<button type="button" class="cal-cell${isToday ? ' today' : ''}${isSel ? ' sel' : ''}" data-d="${d}" aria-label="${dateLabel}" aria-pressed="${isSel}"${isToday ? ' aria-current="date"' : ''}>
      <div class="dg">${d}</div>
      <div class="hj">${hijriDayNum(date)}</div>
    </button>`;
  }
  $('calGrid').innerHTML = html;
  $('calGrid').querySelectorAll('.cal-cell[data-d]').forEach((el) => {
    el.onclick = () => { CAL.sel = +el.dataset.d; renderCalendar(); $('calGrid').querySelector('.sel')?.focus({ preventScroll: true }); };
  });
  if (CAL.sel) showCalDay(new Date(CAL.y, CAL.m, CAL.sel));
  else { $('calDayPanel').style.display = 'none'; $('calDayHint').hidden = false; }
};

const PRAYERS_CAL = ['Fajr', 'Sunrise', 'Dhuhr', 'Asr', 'Maghrib', 'Isha'];
let calDayCache = {};
// Monotonic request counter: a SLOW getDay for a previously clicked day must
// never overwrite the panel of the day selected while it was in flight.
let calDaySeq = 0;

async function showCalDay(date) {
  const panel = $('calDayPanel');
  $('calDayHint').hidden = true;
  panel.style.display = 'block';
  const key = localDateKey(date);
  const seq = ++calDaySeq;
  panel.innerHTML = `<b>${fmtDate(date, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}</b>
    <div class="muted" style="font-size:12px">${hijriOf(date)}</div>
    <div class="muted" style="font-size:12px;margin-top:6px">${t('cal.noTimes')}…</div>`;
  let timings = calDayCache[key];
  if (!timings) {
    if (S.lat != null && window.Plat) {
      try {
        const res = await window.Plat.getDay(key, { lat: S.lat, lon: S.lon, method: S.cfg.method, madhab: S.cfg.madhab, offsets: S.cfg.offsets, tz: (typeof resolveTz === 'function' ? resolveTz() : '') });
        timings = res && res.timings; if (timings) calDayCache[key] = timings;
      } catch (e) { /* fall through */ }
    }
    if (!timings && S.lat != null && !window.Plat) {
      try { // ancient fallback: AlAdhan API for the specific date
        const r = await fetch(`https://api.aladhan.com/v1/timings/${pad2(date.getDate())}-${pad2(date.getMonth() + 1)}-${date.getFullYear()}?latitude=${S.lat}&longitude=${S.lon}&method=${S.cfg.method}`);
        const d = await r.json();
        if (d.code === 200) { timings = d.data.timings; calDayCache[key] = timings; }
      } catch (e) { /* offline */ }
    }
  }
  if (!timings) { if (seq !== calDaySeq) return; panel.querySelector('.muted:last-child').textContent = t('cal.noTimes'); return; }
  if (seq !== calDaySeq) return; // a newer day was selected while loading
  const labels = { Fajr: AR_PRAYER.Fajr, Sunrise: 'الشروق', Dhuhr: AR_PRAYER.Dhuhr, Asr: AR_PRAYER.Asr, Maghrib: AR_PRAYER.Maghrib, Isha: AR_PRAYER.Isha };
  panel.innerHTML = `<b>${fmtDate(date, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}</b>
    <div class="muted" style="font-size:12px">${hijriOf(date)}</div>
    <div class="times">${PRAYERS_CAL.map((p) => `
      <div class="sun-cell"><div class="lbl">${S.lang === 'ar' ? labels[p] : p}</div>
      <div class="tm">${fmt(timeStrToDate(timings[p], date))}</div></div>`).join('')}</div>`;
}

window.calNav = function calNav(dir) {
  CAL.m += dir;
  if (CAL.m < 0) { CAL.m = 11; CAL.y--; }
  if (CAL.m > 11) { CAL.m = 0; CAL.y++; }
  CAL.sel = null;
  $('calDayPanel').style.display = 'none';
  renderCalendar();
};

window.exportMonthCsv = async function exportMonthCsv() {
  showToast(t('cal.exportCsv') + ' …');
  const days = new Date(CAL.y, CAL.m + 1, 0).getDate();
  const rows = [['Date', 'Hijri', 'Fajr', 'Sunrise', 'Dhuhr', 'Asr', 'Maghrib', 'Isha']];
  for (let d = 1; d <= days; d++) {
    const date = new Date(CAL.y, CAL.m, d);
    const key = localDateKey(date);
    let timings = calDayCache[key];
    if (!timings && window.Plat && S.lat != null) {
      try { timings = (await window.Plat.getDay(key, { lat: S.lat, lon: S.lon, method: S.cfg.method, madhab: S.cfg.madhab, offsets: S.cfg.offsets, tz: (typeof resolveTz === 'function' ? resolveTz() : '') })).timings; calDayCache[key] = timings; } catch (e) { continue; }
    }
    if (!timings) continue;
    rows.push([key, hijriOf(date), timings.Fajr, timings.Sunrise, timings.Dhuhr, timings.Asr, timings.Maghrib, timings.Isha]);
  }
  const csv = rows.map((r) => r.join(',')).join('\n');
  const blob = new Blob(['\ufeff' + csv], { type: 'text/csv;charset=utf-8' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `prayer-times-${CAL.y}-${pad2(CAL.m + 1)}.csv`;
  a.click();
  URL.revokeObjectURL(a.href);
};

/* ═══ QURAN ═══ */
const qrAudio = new Audio();
qrAudio.preload = 'none';
let qrIdx = -1, qrPlaying = false, qrFallbackTried = false;
// Output-device changes (HDMI sleep, Bluetooth unplug) can strand a Chromium
// stream on a dead endpoint — rebind to the live system default when the
// device list changes (same silent-output cure as the adhan overlay).
try {
  if (navigator.mediaDevices && navigator.mediaDevices.addEventListener) {
    navigator.mediaDevices.addEventListener('devicechange', () => { try { qrAudio.setSinkId(''); } catch (e) { /* ignore */ } });
  }
} catch (e) { /* optional */ }

function qrUrl(n, reciterId) {
  const r = RECITERS.find((x) => x.id === reciterId) || RECITERS[0];
  // Per-reciter URL template ({n} = surah number, {n3} = 3-digit padded).
  return String(r.url).replace('{n3}', String(n).padStart(3, '0')).replace('{n}', String(n));
}

/* Offline surahs (Android only: window.ptOffline comes from the native build) */
function dlButton(n) {
  if (!window.ptOffline) return '';
  const L = S.lang === 'ar';
  const st = window.ptOffline.state(n, S.cfg.reciter);
  const label = st.s === 'done' ? (L ? 'محفوظة للاستماع بدون إنترنت، اضغط للحذف' : 'Saved for offline, tap to remove')
    : st.s === 'busy' ? (L ? 'جارٍ التحميل، اضغط للإلغاء' : 'Downloading, tap to cancel')
    : (L ? 'تحميل للاستماع بدون إنترنت' : 'Download for offline');
  const txt = st.s === 'done' ? '✓' : st.s === 'busy' ? `${st.pct}%` : '↓';
  return `<button type="button" class="icon-btn surah-dl" data-dl="${n}" title="${label}" aria-label="${label}" style="min-width:34px;height:30px;font-size:12px;margin-inline-start:8px">${txt}</button>`;
}
async function toggleSurahDownload(n) {
  const o = window.ptOffline;
  if (!o) return;
  const st = o.state(n, S.cfg.reciter);
  if (st.s === 'busy') { o.cancel(n, S.cfg.reciter); return; }
  if (st.s === 'done') { await o.remove(n, S.cfg.reciter); return; }
  const ok = await o.download(n, S.cfg.reciter, qrUrl(n, S.cfg.reciter));
  if (!ok) showToast(S.lang === 'ar' ? 'تعذر التحميل' : 'Download failed');
}
{
  let dlTimer = null;
  window.addEventListener('ptoffline-change', () => {
    clearTimeout(dlTimer);
    dlTimer = setTimeout(() => { if (document.getElementById('surahList')) window.renderSurahList(); }, 150);
  });
}

window.renderSurahList = function renderSurahList() {
  const q = $('qrSearch').value.toLowerCase().trim();
  const list = !q ? SURAHS : SURAHS.filter((s) =>
    s.ar.includes($('qrSearch').value.trim()) || s.en.toLowerCase().includes(q) || s.tr.toLowerCase().includes(q) || String(s.n) === q);
  $('surahList').innerHTML = list.length ? list.map((s) => {
    const gi = SURAHS.indexOf(s);
    return `<div class="surah-item${gi === qrIdx && qrPlaying ? ' playing' : ''}" data-idx="${gi}">
      <button type="button" class="surah-open" aria-label="${S.lang === 'ar' ? 'قراءة سورة' : 'Read surah'} ${S.lang === 'ar' ? s.ar : s.en}">
        <span class="num">${s.n}</span>
        <span class="meta"><span class="ar" lang="ar" dir="rtl">${s.ar}</span><span class="en" lang="en" dir="ltr">${s.en} · ${s.tr}</span></span>
        <span class="side"><span class="tag ${s.t === 'M' ? 'mc' : 'md'}">${s.t === 'M' ? t('quran.meccan') : t('quran.medinan')}</span><span class="vs">${s.v} ${t('quran.verses')}</span></span>
      </button>${dlButton(s.n)}
    </div>`;
  }).join('') : `<div class="muted" style="padding:20px;text-align:center">${t('quran.noResults')}</div>`;
  $('surahList').querySelectorAll('.surah-dl').forEach((b) => {
    b.onclick = (e) => { e.stopPropagation(); toggleSurahDownload(+b.dataset.dl); };
    b.onkeydown = (e) => { e.stopPropagation(); };
  });
  $('surahList').querySelectorAll('.surah-item').forEach((el) => {
    const openForReading = () => {
      const surah = SURAHS[+el.dataset.idx];
      if (!surah || !window.quranOpenReader) return;
      window.quranOpenReader(surah.n);
      if (QURAN_DATA && window.switchQTab) window.switchQTab('read');
    };
    el.querySelector('.surah-open').onclick = openForReading;
  });
};

function qrSetPlayerVisibility(on) {
  $('player').classList.toggle('show', on);
}
function qrUpdateRows() {
  document.querySelectorAll('.surah-item').forEach((el) => el.classList.toggle('playing', +el.dataset.idx === qrIdx && qrPlaying));
}
function qrLoadAndPlay(idx) {
  qrIdx = idx; qrFallbackTried = false;
  const s = SURAHS[idx];
  qrSetPlayerVisibility(true);
  $('plNum').textContent = s.n;
  $('plAr').textContent = s.ar;
  $('plEn').textContent = `${s.en} · ${RECITERS.find((r) => r.id === S.cfg.reciter)?.en || RECITERS[0].en}`;
  // Bind to the LIVE system default output — Chromium can latch onto a dead
  // endpoint (errored HDMI / unplugged Bluetooth) and "play" silently while
  // other apps use a working device.
  try { qrAudio.setSinkId('').catch(() => {}); } catch (e) { /* older Chromium */ }
  const localSrc = window.ptOffline ? window.ptOffline.localUrl(s.n, S.cfg.reciter) : null;
  qrAudio.dataset.local = localSrc ? '1' : '0';
  qrAudio.src = localSrc || qrUrl(s.n, S.cfg.reciter);
  qrAudio.load();
  // Autoplay policy may reject the first play(); the play/pause button state
  // stays consistent and the next user tap retries.
  qrAudio.play().catch(() => {});
}
window.qrToggle = function () {
  if (qrIdx < 0) { qrLoadAndPlay(0); return; }
  if (qrPlaying) qrAudio.pause(); else qrAudio.play().catch(() => {});
};
window.qrStop = function () {
  qrAudio.pause(); qrAudio.currentTime = 0; qrAudio.src = '';
  qrPlaying = false; qrIdx = -1;
  $('plPlay').innerHTML = '<span data-icon="play"></span>'; paintIcons($('plPlay')); $('plPlay').classList.remove('playing');
  qrSetPlayerVisibility(false); qrUpdateRows();
};

/* player events */
qrAudio.addEventListener('play', () => { qrPlaying = true; $('plPlay').innerHTML = '<span data-icon="pause"></span>'; paintIcons($('plPlay')); $('plPlay').classList.add('playing'); qrUpdateRows(); });
qrAudio.addEventListener('pause', () => { qrPlaying = false; $('plPlay').innerHTML = '<span data-icon="play"></span>'; paintIcons($('plPlay')); $('plPlay').classList.remove('playing'); qrUpdateRows(); });
qrAudio.addEventListener('timeupdate', () => {
  if (!qrAudio.duration) return;
  $('plFill').style.width = (qrAudio.currentTime / qrAudio.duration) * 100 + '%';
  $('plElapsed').textContent = fmtSecs(qrAudio.currentTime);
});
qrAudio.addEventListener('durationchange', () => { $('plDur').textContent = fmtSecs(qrAudio.duration); });
qrAudio.addEventListener('ended', () => { if (qrIdx < SURAHS.length - 1) qrLoadAndPlay(qrIdx + 1); else window.qrStop(); });
qrAudio.addEventListener('error', () => {
  // A saved file that fails to play falls back to streaming.
  if (qrAudio.dataset.local === '1' && qrIdx >= 0) {
    qrAudio.dataset.local = '0';
    qrAudio.src = qrUrl(SURAHS[qrIdx].n, S.cfg.reciter);
    qrAudio.play().catch(() => {});
    return;
  }
  // Reciter fallback: if a non-default reciter fails, retry with Alafasy once.
  if (S.cfg.reciter !== RECITERS[0].id && !qrFallbackTried && qrIdx >= 0) {
    qrFallbackTried = true;
    qrAudio.src = qrUrl(SURAHS[qrIdx].n, RECITERS[0].id);
    qrAudio.play().catch(() => {});
    return;
  }
  showToast(t('quran.loading'));
});
function fmtSecs(s) {
  if (!s || isNaN(s)) return '0:00';
  return `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
}

/* ═══ 99 NAMES ═══ */
window.renderNames = function renderNames() {
  const dayIdx = Math.floor((Date.now() - new Date(new Date().getFullYear(), 0, 0)) / 86400000) % 99;
  const hero = ASMA[dayIdx];
  $('nhAr').textContent = hero.ar;
  $('nhTr').textContent = hero.tr;
  $('nhEn').textContent = hero.en;
  $('nhDh').textContent = hero.dhikr;

  const q = $('nmSearch').value.trim();
  const lowerQuery = q.toLowerCase();
  const normalizedQuery = window.normalizeSearchText(q);
  const list = !q ? ASMA : ASMA.filter((x) =>
    x.tr.toLowerCase().includes(lowerQuery) || x.en.toLowerCase().includes(lowerQuery)
    || window.normalizeSearchText(x.ar).includes(normalizedQuery)
    || window.normalizeSearchText(x.ar2).includes(normalizedQuery) || String(x.n) === q);
  $('namesGrid').innerHTML = list.length ? list.map((x) => `
    <button type="button" class="ncard${x.n === hero.n ? ' today' : ''}" data-n="${x.n}">
      <span class="nn">${String(x.n).padStart(2, '0')}</span>
      <span class="nar" lang="ar" dir="rtl">${x.ar}</span>
      <span class="ntr" lang="en" dir="ltr">${x.tr}</span>
      <span class="nen" lang="en" dir="ltr">${x.en.split('—')[0]}</span>
    </button>`).join('') : `<div class="muted" style="grid-column:1/-1;text-align:center;padding:18px">${t('names.noResults')}</div>`;
  $('namesGrid').querySelectorAll('.ncard').forEach((el) => {
    el.onclick = () => openName(+el.dataset.n);
  });
};
function openName(n) {
  const x = ASMA.find((a) => a.n === n); if (!x) return;
  const overlay = $('nameOverlay');
  if (!overlay.classList.contains('open')) window._nameModalOpener = document.activeElement;
  $('nmNum').textContent = `${String(x.n).padStart(2, '0')} / 99`;
  $('nmArabic').textContent = x.ar;
  $('nmTr').textContent = x.tr;
  $('nmEn').textContent = x.en;
  $('nmAr2').textContent = x.ar2;
  $('nmDhikr').textContent = x.dhikr;
  $('nmDhikrLbl').textContent = t('names.dhikr');
  window.setLayerOpen(overlay, true);
  $('nmClose').focus();
}
function closeNameOverlay() {
  const overlay = $('nameOverlay');
  if (!overlay || !overlay.classList.contains('open')) return;
  const opener = window._nameModalOpener; window._nameModalOpener = null;
  if (opener && opener.isConnected && typeof opener.focus === 'function') opener.focus();
  window.setLayerOpen(overlay, false);
}

/* ═══ DHIKR ═══ */
const RING_C = 666; // 2πr, r=106

window.renderDhikr = function renderDhikr() {
  const dh = S.cfg.dhikr;
  const chips = $('dhikrChips');
  chips.innerHTML = DHIKR_PRESETS.map((p) => {
    const lbl = S.lang === 'ar' ? p.arLabel : p.en;
    return `<button type="button" class="chip${dh.preset === p.id ? ' active' : ''}" data-id="${p.id}" aria-pressed="${dh.preset === p.id}">${lbl}</button>`;
  }).join('');
  chips.querySelectorAll('.chip').forEach((c) => {
    c.onclick = () => { dh.preset = c.dataset.id; dh.count = 0; saveCfg(); renderDhikr(); chips.querySelector('[aria-pressed="true"]')?.focus({ preventScroll: true }); };
  });

  const preset = DHIKR_PRESETS.find((p) => p.id === dh.preset) || DHIKR_PRESETS[0];
  const word = S.lang === 'ar' ? preset.ar : preset.en;
  $('dhikrWord').textContent = word;
  $('dhikrCount').textContent = dh.count;
  const ring = $('dhikrRing');
  if (ring) ring.setAttribute('aria-label', `${t('dhikr.count')}, ${S.lang === 'ar' ? 'العدد الحالي' : 'current count'} ${dh.count}`);
  $('dhikrTargetLbl').textContent = `${t('dhikr.target')}: ${dh.target}`;
  $('dhVal').textContent = dh.count;
  $('dhTargetSel').value = [33, 100, 300].includes(+dh.target) ? String(dh.target) : 'custom';
  $('dhCustom').style.display = [33, 100, 300].includes(+dh.target) ? 'none' : 'inline-block';
  $('dhResetBtn').textContent = `↺ ${t('dhikr.reset')}`;
  $('dhTargetSel').querySelector('[value=custom]').textContent = `${t('dhikr.custom')}…`;

  const today = localDateKey();
  $('dhDaily').textContent = (dh.daily[today] || {}).all || 0;
  $('dhTotal').textContent = Object.values(dh.totals).reduce((a, b) => a + (b.all || 0), 0);
  $('dhRound').textContent = `${dh.count % dh.target === 0 && dh.count > 0 ? dh.target : dh.count % dh.target}/${dh.target}`;

  const frac = Math.min(1, (dh.count % dh.target || (dh.count > 0 ? dh.target : 0)) / dh.target);
  $('ringFg').style.strokeDashoffset = String(RING_C * (1 - frac));
};

function dhikrCount() {
  const dh = S.cfg.dhikr;
  const milestoneNow = dh.count > 0 && (dh.count + 1) % dh.target === 0;
  dh.count++;
  const today = localDateKey();
  dh.daily[today] = dh.daily[today] || { all: 0 };
  dh.daily[today].all++;
  dh.totals[dh.preset] = dh.totals[dh.preset] || { all: 0 };
  dh.totals[dh.preset].all++;
  if (dh.count % dh.target === 0) { showToast(t('dhikr.done')); beep(); }
  // Motion feedback (js/motion.js): ripple at the tap point, number pop, and
  // a one-shot burst + double haptic when a tasbih round completes.
  const M = window.PTMotion;
  if (M && M.dhikrTap) M.dhikrTap($('dhikrRing'), $('dhikrCount'), milestoneNow);
  saveCfg(); renderDhikr();
}

/* ═══ SETTINGS ═══ */
window.fillSettingsSelects = function fillSettingsSelects() {
  // Themes (built-ins + saved custom themes)
  const customs = (typeof DB3 !== 'undefined' && DB3) ? DB3.customThemes : [];
  $('setTheme').innerHTML = THEMES.map((x) => `<option value="${x.id}">${S.lang === 'ar' ? x.ar : x.en}</option>`).join('')
    + customs.map((c) => `<option value="${c.id}">★ ${escHtml(c.name)}</option>`).join('');
  $('setTheme').value = S.cfg.theme;
  // Methods
  $('setMethod').innerHTML = METHODS.map((m) => `<option value="${m.id}">${S.lang === 'ar' ? m.ar : m.en}</option>`).join('');
  $('setMethod').value = S.cfg.method;
  // Adhan styles (label with friendly names)
  const adhanLabels = { alafasy: 'Mishary Alafasy', nafees: 'Ahmad al-Nafees', dubai: 'Alafasy – Dubai', zahrani: 'Mansour Al-Zahrani', turkey: 'Hafiz Özcan', classic: 'Alafasy – Classic' };
  $('setAdhanType').innerHTML = Object.keys(ADHAN_SOUNDS).map((k) => `<option value="${k}">${adhanLabels[k] || k}</option>`).join('');
  $('setAdhanType').value = S.cfg.adhanType;
  // Quran reciters
  $('setReciterSel').innerHTML = RECITERS.map((r) => `<option value="${r.id}">${S.lang === 'ar' ? r.ar : r.en}</option>`).join('');
  $('setReciterSel').value = S.cfg.reciter;
};

/* Android 12+ honesty (Phase 17): show the REAL notification + exact-alarm
   state from the plugin instead of claiming exact timing. Desktop/other:
   nothing rendered. */
function updateAndroidNotifStatus() {
  const tg = $('tgNotif'); if (!tg) return;
  const isAndroid = !!(window.Capacitor && window.Capacitor.isNativePlatform());
  let el = $('andNotifStatus');
  if (!isAndroid) {
    if (el) el.remove();
    updateBrowserNotifStatus();
    return;
  }
  if (!el) {
    el = document.createElement('div');
    el.id = 'andNotifStatus';
    el.className = 'muted';
    el.style.cssText = 'font-size:11px;margin-top:6px';
    (tg.closest('.row') || tg.parentElement).insertAdjacentElement('afterend', el);
  }
  el.textContent = '…';
  if (window.ptMobile && window.ptMobile.notifStatus) {
    window.ptMobile.notifStatus().then((s) => {
      const L = S.lang === 'ar';
      const disp = s.display === 'granted' ? (L ? 'الإشعارات: مسموحة' : 'Notifications: allowed')
        : s.display === 'denied' ? (L ? 'الإشعارات: مرفوضة — فعّلها من إعدادات النظام' : 'Notifications: denied — enable them in system settings')
        : (L ? 'الإشعارات: غير محددة' : 'Notifications: not determined');
      const exact = s.exact === true ? (L ? 'التنبيهات الدقيقة: مفعّلة' : 'Exact alarms: enabled')
        : s.exact === false ? (L ? 'التنبيهات الدقيقة: غير مفعّلة — قد تتأخر الإشعارات' : 'Exact alarms: off — alarms may be delayed by the system')
        : (L ? 'التنبيهات الدقيقة: غير معروفة' : 'Exact alarms: unknown');
      el.textContent = disp + ' · ' + exact;
      // v1.4.0: one-tap fix when exact alarms are off (Android 12+ opens the
      // special-access screen; older Android resolves to granted).
      let btn = $('andExactBtn');
      if (s.exact === false) {
        if (!btn) {
          btn = document.createElement('button');
          btn.id = 'andExactBtn';
          btn.className = 'btn sm';
          btn.style.cssText = 'margin-top:6px';
          el.insertAdjacentElement('afterend', btn);
          btn.onclick = async () => {
            if (window.ptMobile && window.ptMobile.requestExactAlarms) {
              await window.ptMobile.requestExactAlarms();
              updateAndroidNotifStatus();
            }
          };
        }
        btn.textContent = S.lang === 'ar' ? 'تفعيل التنبيهات الدقيقة' : 'Enable exact alarms';
      } else if (btn) btn.remove();
    }).catch(() => { el.textContent = ''; });
  }
}

function updateBrowserNotifStatus() {
  if (IS_DESKTOP || !window.PTWebAlerts) return;
  let el = $('webNotifStatus');
  if (!el) {
    el = document.createElement('div'); el.id = 'webNotifStatus'; el.className = 'note';
    const tg = $('tgNotif'); (tg.closest('.row') || tg.parentElement).insertAdjacentElement('afterend', el);
  }
  const ar = S.lang === 'ar', state = window.PTWebAlerts.permission();
  const labels = ar
    ? { granted: 'الإشعارات: مسموحة', denied: 'الإشعارات: محظورة — فعّلها من إعدادات الموقع في المتصفح', default: 'فعّل الإشعارات للسماح بها', unsupported: 'هذا المتصفح لا يدعم الإشعارات؛ على iPhone ثبّت الموقع على الشاشة الرئيسية ثم افتحه منها', insecure: 'الإشعارات تحتاج HTTPS أو localhost' }
    : { granted: 'Notifications: allowed', denied: 'Notifications blocked — allow them in browser site settings', default: 'Enable notifications to allow permission', unsupported: 'Notifications unavailable; on iPhone install to the Home Screen and open from there', insecure: 'Notifications require HTTPS or localhost' };
  el.textContent = (labels[state] || state) + (ar
    ? ' · الأذان والتنبيهات تعمل أثناء تشغيل الصفحة فقط؛ إغلاق الموقع أو قفل الشاشة قد يوقفها. اضغط تجربة الأذان لتفعيل الصوت. لتنبيهات أندرويد في الخلفية استخدم التطبيق الأصلي.'
    : ' · Alerts work only while this page is running; closing it or locking the screen may stop them. Tap Test Adhan to enable sound. Use the native Android app for background alarms.');
}

function syncSettingsSwitch(id, value) {
  const el = $(id), on = !!value;
  el.classList.toggle('on', on);
  el.setAttribute('role', 'switch');
  el.setAttribute('aria-checked', String(on));
}

window.renderSettings = function renderSettings() {
  window.fillSettingsSelects();
  $('setLang').value = S.lang;
  $('setMadhab').value = S.cfg.madhab;
  $('setVol').value = S.cfg.adhanVol != null ? S.cfg.adhanVol : 1;
  syncSettingsSwitch('tg24', S.cfg.h24);
  syncSettingsSwitch('tgNotif', S.cfg.notif);
  syncSettingsSwitch('tgSilentToast', S.cfg.desktop.silentPrayerToasts === true);
  updateAndroidNotifStatus();
  syncSettingsSwitch('tgBeep', S.cfg.beep);
  syncSettingsSwitch('tgPulse', S.cfg.pulse !== false);
  syncSettingsSwitch('tgAutoTheme', !!S.cfg.autoTheme);
  syncSettingsSwitch('tgNhHome', !!(S.cfg && S.cfg.nhHome));
  { const nl = $('setNhLook'); if (nl && window.PTNorth) nl.value = PTNorth.variant(); }
  syncSettingsSwitch('tgAdhan', S.cfg.adhanEnabled);
  syncSettingsSwitch('tgOverlay', S.cfg.desktop.overlay);
  syncSettingsSwitch('tgSww', S.cfg.desktop.startWithWindows);
  syncSettingsSwitch('tgCtt', S.cfg.desktop.closeToTray);
  syncSettingsSwitch('tgWidget', S.cfg.widget);
  syncSettingsSwitch('tgMini', S.cfg.mini);
  { const tgT = $('tgTajw'); if (tgT) syncSettingsSwitch('tgTajw', S.cfg.tajw); }
  $('nbVal').textContent = S.cfg.notifMin;
  const iqVal = $('iqVal'); if (iqVal) iqVal.textContent = S.cfg.iqamaMin;
  syncSettingsSwitch('tgAutoSilent', S.cfg.autoSilent);
  const asVal = $('asVal'); if (asVal) asVal.textContent = S.cfg.autoSilentMin;

  // Offsets
  $('offsetRows').innerHTML = PRAYERS.map((p) => `
    <div class="row"><span class="lbl">${S.lang === 'ar' ? AR_PRAYER[p] : p}</span>
    <div class="stepper"><button data-off="${p}" data-d="-1">−</button>
    <div class="val">${(S.cfg.offsets[p] > 0 ? '+' : '') + S.cfg.offsets[p]}</div>
    <button data-off="${p}" data-d="1">+</button></div></div>`).join('');
  $('offsetRows').querySelectorAll('[data-off]').forEach((b) => {
    b.onclick = () => {
      const p = b.dataset.off;
      S.cfg.offsets[p] = Math.max(-30, Math.min(30, (S.cfg.offsets[p] || 0) + (+b.dataset.d)));
      saveCfg(); renderSettings(); renderDashboard();
    };
  });

  // Per-prayer adhan: mute toggle + reciter profile + volume (additive
  // profiles; adhanType stays default). v1.4.0: on Android the notification
  // channel carries ONE global reciter + sound — per-prayer reciter/volume
  // cannot be honored, so those controls are hidden and the row keeps only
  // the honest mute toggle (silent notification, alert still arrives).
  const isAndroid = !!(window.Capacitor && window.Capacitor.isNativePlatform());
  $('adhanPerRows').innerHTML = PRAYERS.map((p) => {
    const on = S.cfg.adhanPerPrayer[p] !== false;
    const prof = (S.cfg.adhanProfiles && S.cfg.adhanProfiles[p]) || {};
    if (isAndroid) {
      return `<div class="row">
        <span class="lbl">${S.lang === 'ar' ? AR_PRAYER[p] : p}</span>
        <button class="toggle${on ? ' on' : ''}" data-adp="${p}" role="switch" aria-checked="${on}" aria-label="${S.lang === 'ar' ? `أذان صلاة ${AR_PRAYER[p]}` : `Adhan for ${p}`}"></button>
      </div>`;
    }
    return `<div class="row" style="flex-wrap:wrap">
      <span class="lbl" style="min-width:70px">${S.lang === 'ar' ? AR_PRAYER[p] : p}</span>
      <button class="toggle${on ? ' on' : ''}" data-adp="${p}" role="switch" aria-checked="${on}" aria-label="${S.lang === 'ar' ? `أذان صلاة ${AR_PRAYER[p]}` : `Adhan for ${p}`}"></button>
      <select class="select" data-prof-rec="${p}" style="max-width:150px;font-size:12px">
        <option value="">${t('set.defaultMuadhdhin')}</option>
        ${Object.keys(ADHAN_SOUNDS).map((k) => `<option value="${k}" ${prof.reciter === k ? 'selected' : ''}>${k}</option>`).join('')}
      </select>
      <input type="range" data-prof-vol="${p}" min="0" max="1" step="0.05" value="${prof.vol != null ? prof.vol : 1}" style="width:80px" title="${t('set.volume')}" aria-label="${t('set.volume')}">
      <span style="font-size:11px;color:var(--text-muted);min-width:34px">${prof.vol != null ? Math.round(prof.vol * 100) + '%' : '—'}</span>
    </div>`;
  }).join('');
  $('adhanPerRows').querySelectorAll('[data-adp]').forEach((b) => {
    b.onclick = () => {
      const p = b.dataset.adp;
      S.cfg.adhanPerPrayer[p] = S.cfg.adhanPerPrayer[p] === false ? true : false;
      saveCfg(); renderSettings();
    };
  });
  $('adhanPerRows').querySelectorAll('[data-prof-rec]').forEach((sel) => {
    sel.onchange = () => {
      const p = sel.dataset.profRec;
      S.cfg.adhanProfiles = S.cfg.adhanProfiles || {};
      S.cfg.adhanProfiles[p] = S.cfg.adhanProfiles[p] || {};
      if (sel.value) S.cfg.adhanProfiles[p].reciter = sel.value; else delete S.cfg.adhanProfiles[p].reciter;
      if (!Object.keys(S.cfg.adhanProfiles[p]).length) delete S.cfg.adhanProfiles[p];
      saveCfg();
    };
  });
  $('adhanPerRows').querySelectorAll('[data-prof-vol]').forEach((inp) => {
    inp.oninput = () => {
      const p = inp.dataset.profVol;
      S.cfg.adhanProfiles = S.cfg.adhanProfiles || {};
      S.cfg.adhanProfiles[p] = S.cfg.adhanProfiles[p] || {};
      S.cfg.adhanProfiles[p].vol = parseFloat(inp.value);
      saveCfg(); renderSettings();
    };
  });

  // Widget & mini toggles
  $('tgWidget').classList.toggle('on', !!S.cfg.widget);
  $('tgMini').classList.toggle('on', !!S.cfg.mini);
  const im = (typeof DB3 !== 'undefined' && DB3 && DB3.prefs.ramadan) ? DB3.prefs.ramadan.imsakOffset : 10;
  $('imsakVal').textContent = im;
};

/* ═══ SETTINGS EVENT WIRING (once) ═══ */
function wireSettings() {
  $('setLang').onchange = (e) => { S.lang = e.target.value; localStorage.setItem('ptlg', S.lang); applyLang(); pushCfg(); };
  $('setTheme').onchange = (e) => { PTMotion.themeChange(() => { applyTheme(e.target.value); saveCfg(); }); };
  $('setMethod').onchange = (e) => { S.cfg.method = e.target.value; S.cfg.methodAutoDone = true; saveCfg(); if (typeof updateMethodBadges === 'function') updateMethodBadges(); if (S.lat != null) fetchTimes(S.lat, S.lon); };
  $('setMadhab').onchange = (e) => { S.cfg.madhab = e.target.value; saveCfg(); refreshTodaySchedule(); };
  $('btnClearCache').onclick = async () => {
    if (!confirm(t('set.cacheConfirm'))) return;
    const button = $('btnClearCache');
    button.disabled = true;
    button.setAttribute('aria-busy', 'true');
    try {
      if (!window.SalahNestCache) throw new Error('Cache cleanup is unavailable');
      await window.SalahNestCache.clear();
      showToast(t('set.cacheCleared'));
    } catch (e) {
      showToast(t('set.cacheClearFailed'));
    } finally {
      button.disabled = false;
      button.removeAttribute('aria-busy');
    }
  };
  $('tg24').onclick = () => { S.cfg.h24 = !S.cfg.h24; saveCfg(); renderSettings(); renderDashboard(); };
  $('tgNotif').onclick = async () => {
    if (S.cfg.notif) { S.cfg.notif = false; saveCfg(); renderSettings(); return; }
    let allowed = true;
    try {
      if (window.Capacitor && window.Capacitor.isNativePlatform()) {
        allowed = !!(window.ptMobile && await window.ptMobile.requestPermissions());
      } else if (!PT && window.PTWebAlerts) {
        unlockBrowserAudio();
        allowed = await window.PTWebAlerts.requestPermission() === 'granted';
      }
    } catch (e) { allowed = false; }
    S.cfg.notif = allowed; saveCfg(); renderSettings();
    if (!allowed) showToast(S.lang === 'ar' ? 'الإشعارات غير مسموحة — تحقق من أذونات النظام أو المتصفح' : 'Notifications not allowed — check system or browser permissions');
  };
  { const tgA = $('tgAutoTheme'); if (tgA) tgA.onclick = () => { S.cfg.autoTheme = !S.cfg.autoTheme; S._autoTheme = null; saveCfg(); autoThemeTick(); renderSettings(); }; }
  { const tgP = $('tgPulse'); if (tgP) tgP.onclick = () => { S.cfg.pulse = S.cfg.pulse === false; saveCfg(); renderSettings(); }; }
  { const tgN = $('tgNhHome'); if (tgN) tgN.onclick = () => { const on = !S.cfg.nhHome; if (window.PTNorth) PTNorth.setEnabled(on); else { S.cfg.nhHome = on; saveCfg(); } renderSettings(); }; }
  $('tgBeep').onclick = () => { S.cfg.beep = !S.cfg.beep; saveCfg(); renderSettings(); };
  const toastToggle = $('tgSilentToast');
  if (toastToggle && IS_DESKTOP) toastToggle.onclick = () => {
    S.cfg.desktop.silentPrayerToasts = S.cfg.desktop.silentPrayerToasts !== true;
    saveCfg(); renderSettings();
  };
  $('tgAdhan').onclick = async () => {
    if (!S.cfg.adhanEnabled) {
      unlockBrowserAudio();
      if (window.Capacitor && window.Capacitor.isNativePlatform()) {
        if (!window.ptMobile || !await window.ptMobile.requestPermissions()) {
          showToast(S.lang === 'ar' ? 'الأذان يحتاج إذن الإشعارات على أندرويد' : 'Android adhan requires notification permission'); return;
        }
      }
    }
    S.cfg.adhanEnabled = !S.cfg.adhanEnabled; saveCfg(); renderSettings();
  };
  $('tgOverlay').onclick = () => { S.cfg.desktop.overlay = !S.cfg.desktop.overlay; if (PT) PT.setOverlayEnabled(S.cfg.desktop.overlay); saveCfg(); renderSettings(); };
  $('tgSww').onclick = () => { S.cfg.desktop.startWithWindows = !S.cfg.desktop.startWithWindows; if (PT) PT.setStartWithWindows(S.cfg.desktop.startWithWindows); saveCfg(); renderSettings(); };
  $('tgCtt').onclick = () => { S.cfg.desktop.closeToTray = !S.cfg.desktop.closeToTray; if (PT) PT.setCloseToTray(S.cfg.desktop.closeToTray); saveCfg(); renderSettings(); };
  // notifMin = 0 is VALID (alert exactly at prayer time) — stepper range 0…60.
  $('nbMinus').onclick = () => { S.cfg.notifMin = Math.max(0, (parseInt(S.cfg.notifMin, 10) || 0) - 5); saveCfg(); renderSettings(); };
  $('nbPlus').onclick = () => { S.cfg.notifMin = Math.min(60, (parseInt(S.cfg.notifMin, 10) || 0) + 5); saveCfg(); renderSettings(); };
  // iqamaMin = 0 is OFF (no iqama reminder) — stepper range 0…60, desktop only.
  const iqMinus = $('iqMinus'), iqPlus = $('iqPlus');
  if (iqMinus) iqMinus.onclick = () => { S.cfg.iqamaMin = Math.max(0, (parseInt(S.cfg.iqamaMin, 10) || 0) - 5); saveCfg(); renderSettings(); };
  if (iqPlus) iqPlus.onclick = () => { S.cfg.iqamaMin = Math.min(60, (parseInt(S.cfg.iqamaMin, 10) || 0) + 5); saveCfg(); renderSettings(); };
  // Auto-silent after adhan (Android DND). The toggle persists the intent;
  // without Notification Policy Access the native side simply no-ops.
  const autoSilentPush = async () => {
    try {
      const pl = window.Capacitor && window.Capacitor.isNativePlatform() && window.Capacitor.Plugins && window.Capacitor.Plugins.AutoSilent;
      if (pl && typeof pl.configure === 'function') await pl.configure({ enabled: !!S.cfg.autoSilent, durationMin: parseInt(S.cfg.autoSilentMin, 10) || 20 });
    } catch (e) { /* older build without the plugin */ }
  };
  const tgAs = $('tgAutoSilent');
  if (tgAs) tgAs.onclick = async () => {
    S.cfg.autoSilent = !S.cfg.autoSilent;
    saveCfg(); renderSettings(); autoSilentPush();
    if (S.cfg.autoSilent) {
      try {
        const pl = window.Capacitor && window.Capacitor.Plugins && window.Capacitor.Plugins.AutoSilent;
        const st = pl && pl.isAccessGranted ? await pl.isAccessGranted() : null;
        if (st && !st.granted) {
          showToast(S.lang === 'ar' ? 'فعّل إذن عدم الإزعاج لصلاح نست من إعدادات النظام' : 'Allow Do-Not-Disturb access for SalahNest in system settings');
          if (pl.requestAccess) pl.requestAccess();
        }
      } catch (e) { /* plugin missing */ }
    }
  };
  const asMinus = $('asMinus'), asPlus = $('asPlus');
  if (asMinus) asMinus.onclick = () => { S.cfg.autoSilentMin = Math.max(5, (parseInt(S.cfg.autoSilentMin, 10) || 20) - 5); saveCfg(); renderSettings(); autoSilentPush(); };
  if (asPlus) asPlus.onclick = () => { S.cfg.autoSilentMin = Math.min(120, (parseInt(S.cfg.autoSilentMin, 10) || 20) + 5); saveCfg(); renderSettings(); autoSilentPush(); };
  $('setVol').oninput = (e) => { S.cfg.adhanVol = parseFloat(e.target.value); saveCfg(); };
  $('setAdhanType').onchange = (e) => { S.cfg.adhanType = e.target.value; saveCfg(); };
  $('setReciterSel').onchange = (e) => { S.cfg.reciter = e.target.value; saveCfg(); if (qrIdx >= 0) qrLoadAndPlay(qrIdx); };
  $('btnTestAdhan').onclick = testAdhan;
  // Full-screen Azan screen controls (mobile + web). Explicit dismiss only —
  // no backdrop tap, so an immersive azan is never closed by an accidental touch.
  const azStop = $('azanStop'), azClose = $('azanClose');
  if (azStop) azStop.onclick = () => hideAzanScreen(true);
  if (azClose) azClose.onclick = () => hideAzanScreen(true);
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && window.ptAzanScreen && window.ptAzanScreen.isOpen()) hideAzanScreen(true);
  });
  $('tgWidget').onclick = toggleWidgetSetting;
  $('tgMini').onclick = toggleMiniMode;
  { const tgT = $('tgTajw'); if (tgT) tgT.onclick = () => { S.cfg.tajw = !S.cfg.tajw; saveCfg(); renderSettings(); }; }
  $('imsakMinus').onclick = () => { DB3.prefs.ramadan = DB3.prefs.ramadan || { imsakMode: 'fajrOffset', imsakOffset: 10 }; DB3.prefs.ramadan.imsakOffset = Math.max(0, DB3.prefs.ramadan.imsakOffset - 1); save3(); renderSettings(); };
  $('imsakPlus').onclick = () => { DB3.prefs.ramadan = DB3.prefs.ramadan || { imsakMode: 'fajrOffset', imsakOffset: 10 }; DB3.prefs.ramadan.imsakOffset = Math.min(30, DB3.prefs.ramadan.imsakOffset + 1); save3(); renderSettings(); };
  $('btnTestNotif').onclick = () => {
    if (PT) { PT.testAlert(); showToast(t('toast.testIn3')); }
    else if (window.Capacitor && window.Capacitor.isNativePlatform() && window.ptMobile) {
      window.ptMobile.testNotification().then((ok) => {
        showToast(ok ? t('toast.testIn3') : (S.lang === 'ar' ? 'الإشعارات غير مسموحة' : 'Notifications not allowed'));
        updateAndroidNotifStatus();
      }).catch(() => showToast(S.lang === 'ar' ? 'تعذر اختبار الإشعارات' : 'Notification test failed'));
    } else if (window.PTWebAlerts) {
      window.PTWebAlerts.requestPermission().then(async (p) => {
        if (p === 'granted') await window.PTWebAlerts.notify('SalahNest', S.lang === 'ar' ? 'إشعار تجريبي' : 'Test notification', 'pt-test');
        else showToast(S.lang === 'ar' ? 'الإشعارات غير مسموحة — تحقق من إعدادات المتصفح' : 'Notifications not allowed — check browser settings');
        updateBrowserNotifStatus();
      });
    } else showToast(t('toast.deskOnly'));
  };

  // Quran controls
  $('qrSearch').oninput = renderSurahList;
  $('plPlay').onclick = window.qrToggle;
  $('plStop').onclick = window.qrStop;
  $('plPrev').onclick = () => { if (qrIdx > 0) qrLoadAndPlay(qrIdx - 1); };
  $('plNext').onclick = () => { if (qrIdx < SURAHS.length - 1) qrLoadAndPlay(qrIdx + 1); };
  $('plVol').oninput = (e) => { qrAudio.volume = parseFloat(e.target.value); };
  $('plBar').onclick = (e) => {
    if (!qrAudio.duration) return;
    const r = e.currentTarget.getBoundingClientRect();
    qrAudio.currentTime = ((e.clientX - r.left) / r.width) * qrAudio.duration;
  };

  // Names
  $('nmSearch').oninput = renderNames;
  $('nmClose').onclick = closeNameOverlay;
  $('nameOverlay').addEventListener('click', (e) => { if (e.target === $('nameOverlay')) closeNameOverlay(); });
  $('nameOverlay').addEventListener('keydown', (e) => {
    if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); closeNameOverlay(); }
    if (e.key === 'Tab') { e.preventDefault(); $('nmClose').focus(); }
  });

  // Calendar
  $('calPrev').onclick = () => calNav(-1);
  $('calNext').onclick = () => calNav(1);
  $('calToday').onclick = () => { const n = new Date(); CAL.y = n.getFullYear(); CAL.m = n.getMonth(); CAL.sel = n.getDate(); renderCalendar(); };
  $('calExport').onclick = window.exportMonthCsv;

  // Dhikr
  $('dhikrRing').onclick = dhikrCount;
  // ripple origin follows the pointer; +/− buttons keep the centred ripple
  $('dhikrRing').addEventListener('pointerdown', (ev) => { if (window.PTMotion) PTMotion.beginTap(ev); });
  $('dhPlus').onclick = dhikrCount;
  $('dhMinus').onclick = () => { S.cfg.dhikr.count = Math.max(0, S.cfg.dhikr.count - 1); saveCfg(); renderDhikr(); };
  $('dhResetBtn').onclick = () => { S.cfg.dhikr.count = 0; saveCfg(); renderDhikr(); };
  $('dhTargetSel').onchange = (e) => {
    if (e.target.value === 'custom') {
      // window.prompt is unsupported in Electron — use the inline input instead.
      $('dhCustom').style.display = 'inline-block';
      $('dhCustom').focus();
      return;
    }
    $('dhCustom').style.display = 'none';
    S.cfg.dhikr.target = +e.target.value;
    saveCfg(); renderDhikr();
  };
  const applyCustomTarget = () => {
    const v = parseInt($('dhCustom').value, 10);
    if (v >= 10 && v <= 10000) { S.cfg.dhikr.target = v; saveCfg(); renderDhikr(); }
  };
  $('dhCustom').onchange = applyCustomTarget;
  $('dhCustom').onkeydown = (e) => { if (e.key === 'Enter') applyCustomTarget(); };
  document.addEventListener('keydown', (e) => {
    const target = e.target;
    const interactive = target && typeof target.closest === 'function'
      && target.closest('button,a,input,select,textarea,[contenteditable="true"]');
    if (e.code === 'Space' && document.getElementById('page-dhikr').classList.contains('active') && !interactive) {
      e.preventDefault(); dhikrCount();
    }
  });
}

document.addEventListener('DOMContentLoaded', () => {
  wireSettings();
  if (window.wireQuranTabs) window.wireQuranTabs();   // Phase 3 reader/search/bookmarks
});
