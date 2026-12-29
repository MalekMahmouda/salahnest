'use strict';

/* ════════════════════════════════════════════════════════════
   reader — Quran Mushaf Reading Mode.
   Data: bundled verified data/quran.json (Tanzil texts; never modified).
   Renders ONLY the selected surah into the DOM, as a mushaf page:
   continuous justified Arabic flow, ornamental ayah medallions,
   bismillah line, ornate surah header. Search is offline.
   Depends on: $, S, t(), DB3, save3, escHtml (pages3), showToast,
   SURAHS, RECITERS (data.js), qrLoadAndPlay (pages.js).
   ════════════════════════════════════════════════════════════ */

let rdSurah = 1;

const KFGQPC_FONT_URL = 'https://verses.quran.foundation/fonts/quran/hafs/uthmanic_hafs/UthmanicHafs1Ver18.woff2';
const KFGQPC_FONT_FAMILY = 'SalahNest KFGQPC Hafs';
let kfgqpcFontLoaded = false;
let kfgqpcFontPromise = null;
let kfgqpcFontState = 'idle';

window.updateQuranFontStatus = function updateQuranFontStatus() {
  const el = $('quranFontStatus');
  if (!el) return;
  const stateKey = { idle: 'fontIdle', loading: 'fontLoading', loaded: 'fontLoaded', fallback: 'fontFallback' }[kfgqpcFontState];
  el.textContent = t(`quran.${stateKey}`);
};

function loadKfgqpcFont() {
  if (kfgqpcFontLoaded) {
    kfgqpcFontState = 'loaded';
    window.updateQuranFontStatus();
    return Promise.resolve(true);
  }
  if (typeof fetch !== 'function' || typeof FontFace !== 'function' || !document.fonts ||
      (typeof navigator !== 'undefined' && navigator.onLine === false)) {
    kfgqpcFontState = 'fallback';
    window.updateQuranFontStatus();
    return Promise.resolve(false);
  }
  if (kfgqpcFontPromise) return kfgqpcFontPromise;

  kfgqpcFontState = 'loading';
  window.updateQuranFontStatus();
  kfgqpcFontPromise = fetch(KFGQPC_FONT_URL, {
    mode: 'cors',
    credentials: 'omit',
    cache: 'no-store',
  })
    .then((response) => {
      if (!response.ok) throw new Error(`KFGQPC font request failed: ${response.status}`);
      return response.arrayBuffer();
    })
    .then((fontBytes) => new FontFace(KFGQPC_FONT_FAMILY, fontBytes, {
      style: 'normal', weight: '400', display: 'swap',
    }).load())
    .then((face) => {
      document.fonts.add(face);
      kfgqpcFontLoaded = true;
      kfgqpcFontState = 'loaded';
      window.updateQuranFontStatus();
      return true;
    })
    .catch(() => {
      kfgqpcFontPromise = null;
      kfgqpcFontState = 'fallback';
      window.updateQuranFontStatus();
      return false;
    });
  return kfgqpcFontPromise;
}

function rdPrefs() {
  const p = DB3.prefs;
  return {
    font: p.readerFont || 26,
    line: p.readerLine || 2.05,
    tone: p.readerTone !== undefined ? p.readerTone : (p.readerDark === true ? 'night' : ''),
    dark: p.readerTone !== undefined ? p.readerTone === 'night' : p.readerDark === true,
    tr: p.readerTr !== false, // default on
  };
}

window.renderReaderState = function renderReaderState() {
  // Called when dataset finishes loading; restore last position.
  const p = DB3.prefs;
  if (p.lastSurah) rdSurah = p.lastSurah;
};

/* Arabic-Indic digits for the medallions */
function arNum(n) {
  return String(n).replace(/\d/g, (d) => '٠١٢٣٤٥٦٧٨٩'[d]);
}

/* ═══ POPOVER (per-verse actions: bookmark / note / copy) ═══ */
let vpopEl = null;
function closeVpop() {
  if (vpopEl) { vpopEl.remove(); vpopEl = null; }
}
document.addEventListener('click', (e) => {
  if (vpopEl && !vpopEl.contains(e.target)) closeVpop();
});
function openVpop(surahN, ayahN, x, y) {
  closeVpop();
  const marked = DB3.bookmarks.some((b) => b.surah === surahN && b.ayah === ayahN);
  vpopEl = document.createElement('div');
  vpopEl.className = 'vpop';
  const L = S.lang === 'ar';
  vpopEl.innerHTML = `
    <button data-act="bm"><span class="ii">${ICONS.bookmark}</span> ${marked ? (L ? 'محفوظة — إزالة' : 'Marked — remove') : (L ? 'حفظ' : 'Bookmark')}</button>
    <button data-act="note"><span class="ii">${ICONS.pencil}</span> ${L ? 'ملاحظة' : 'Note'}</button>
    <button data-act="words">${L ? 'كلمة بكلمة' : 'Word by word'}</button>
    <button data-act="tafsir">${L ? 'تفسير' : 'Tafsir'}</button>
    <button data-act="copy">⧉ ${L ? 'نسخ' : 'Copy'}</button>`;
  document.body.appendChild(vpopEl);
  const r = vpopEl.getBoundingClientRect();
  vpopEl.style.left = Math.min(Math.max(8, x - r.width / 2), window.innerWidth - r.width - 8) + 'px';
  vpopEl.style.top = Math.min(Math.max(8, y - r.height - 12), window.innerHeight - r.height - 8) + 'px';

  vpopEl.querySelectorAll('button').forEach((b) => {
    b.onclick = (ev) => {
      ev.stopPropagation();
      const act = b.dataset.act;
      if (act === 'bm') {
        const i = DB3.bookmarks.findIndex((x2) => x2.surah === surahN && x2.ayah === ayahN);
        if (i >= 0) DB3.bookmarks.splice(i, 1); else DB3.bookmarks.push({ surah: surahN, ayah: ayahN, ts: Date.now(), note: '' });
        save3();
        const el_ayah = document.getElementById(`ayah-${surahN}-${ayahN}`);
        if (el_ayah) el_ayah.classList.toggle('marked', i < 0);
        if (window.renderBookmarks) renderBookmarks();
        closeVpop();
      } else if (act === 'note') {
        const ex = DB3.bookmarks.find((x2) => x2.surah === surahN && x2.ayah === ayahN);
        const L = S.lang === 'ar';
        openTextModal({
          title: L ? 'ملاحظة الآية' : 'Ayah note',
          label: `${L ? 'سورة' : 'Surah'} ${surahN} · ${L ? 'الآية' : 'Ayah'} ${ayahN}`,
          initial: ex ? ex.note : '',
          onOK: (note) => {
            const val = String(note).slice(0, 300);
            if (ex) ex.note = val;
            else DB3.bookmarks.push({ surah: surahN, ayah: ayahN, ts: Date.now(), note: val });
            save3();
            const el_ayah = document.getElementById(`ayah-${surahN}-${ayahN}`);
            if (el_ayah) el_ayah.classList.add('marked');
            if (window.renderBookmarks) renderBookmarks();
            showToast((L ? 'تم حفظ الملاحظة' : 'Note saved'));
          },
        });
        closeVpop();
      } else if (act === 'words') {
        closeVpop();
        if (window.PTWords) PTWords.open(surahN, ayahN);
      } else if (act === 'tafsir') {
        closeVpop();
        if (window.PTTafsir) PTTafsir.open(surahN, ayahN);
      } else if (act === 'copy') {
        const sur = QURAN_DATA && QURAN_DATA.surahs[surahN - 1];
        const ay = sur && sur.ayahs[ayahN - 1];
        if (ay) {
          navigator.clipboard.writeText(`${ay.ar}\n${ay.en}\n— ${sur.en} ${surahN}:${ay.n}`).then(() => showToast('⧉ ' + (S.lang === 'ar' ? 'تم النسخ' : 'Copied')));
        }
        closeVpop();
      }
    };
  });
}

/* ═══ RENDER: whole mushaf page for one surah ═══ */
window.quranOpenReader = function quranOpenReader(surahN, ayahN) {
  if (!QURAN_DATA) { showToast((S.lang === 'ar' ? 'جاري تحميل نص القرآن…' : 'Quran text still loading…')); return; }
  const sur = QURAN_DATA.surahs[surahN - 1];
  if (!sur) return;
  rdSurah = surahN;
  DB3.prefs.lastSurah = surahN;
  DB3.prefs.lastAyah = ayahN || 1;
  markReadToday();
  save3();
  // Main reading screen = the printed-mushaf book (two pages on wide screens).
  if (window.PTMushaf && window.PTMushaf.mount) {
    const setTitles = (n) => {
      const sx = QURAN_DATA.surahs[n - 1]; if (!sx) return;
      const La = S.lang === 'ar';
      $('rdTitle').textContent = La ? `${sx.n}. ${sx.ar}` : `${sx.n}. ${sx.en}`;
      $('rdMeta').textContent = `${sx.tr} · ${sx.ayahs.length} ${t('quran.verses')} · ${La ? 'مكية/مدنية' : (SURAHS[n - 1].t === 'M' ? 'Meccan' : 'Medinan')}`;
    };
    setTitles(surahN);
    const rdm = $('reader');
    rdm.style.removeProperty('--rd-font'); rdm.style.removeProperty('--rd-line');
    let firstPaint = true;
    window.PTMushaf.mount(rdm, surahN, ayahN, {
      onPage: (n) => { if (firstPaint) { firstPaint = false; return; } if (n !== rdSurah) { rdSurah = n; DB3.prefs.lastSurah = n; save3(); } setTitles(n); },
      plain: () => quranOpenPlain(surahN, ayahN),
    });
    switchQTab('read');
    return;
  }
  quranOpenPlain(surahN, ayahN);
};

function quranOpenPlain(surahN, ayahN) {
  const sur = QURAN_DATA.surahs[surahN - 1];
  rdSurah = surahN;
  const wrapM = document.querySelector('.mushaf-wrap'); if (wrapM) wrapM.classList.remove('mp-wide');
  const mu = document.querySelector('.mushaf'); if (mu) mu.classList.remove('mp-inl');
  const ct = document.querySelector('.mushaf-ctl'); if (ct) ct.classList.remove('mp-ctl');

  const rd = $('reader');
  const prefs = rdPrefs();
  const bookmarks = new Set(DB3.bookmarks.filter((b) => b.surah === surahN).map((b) => b.ayah));
  const L = S.lang === 'ar';

  $('rdTitle').textContent = L ? `${sur.n}. ${sur.ar}` : `${sur.n}. ${sur.en}`;
  $('rdMeta').textContent = `${sur.tr} · ${sur.ayahs.length} ${t('quran.verses')} · ${L ? 'مكية/مدنية' : (SURAHS[surahN - 1].t === 'M' ? 'Meccan' : 'Medinan')}`;

  // Mushaf page container + night mode + font vars
  const mushaf = rd.closest('.mushaf') || rd.parentElement;
  if (mushaf) { mushaf.classList.toggle('mnight', prefs.tone === 'night'); mushaf.classList.toggle('msepia', prefs.tone === 'sepia'); }
  rd.className = 'mushaf-page-inner';
  rd.style.setProperty('--rd-font', prefs.font + 'px');
  rd.style.setProperty('--rd-line', String(prefs.line));

  let html = `
    <div class="mushaf-surah-hdr">
      <div class="msh-ar" dir="rtl">${sur.ar}</div>
      <div class="msh-sub">
        <span>${sur.en} · ${sur.tr}</span>
        <span>${sur.ayahs.length} ${t('quran.verses')}</span>
        <button class="msh-play" id="mshPlay"><span data-icon="play"></span> ${L ? 'استماع' : 'Listen'}</button>
        <button class="msh-play" id="mshPage">${L ? 'صفحة المصحف' : 'Mushaf page'}</button>
        <button class="msh-play" id="mshRecite">${L ? 'تسميع' : 'Recite'}</button>
      </div>
    </div>`;

  // Bismillah before every surah except Al-Fatiha (1) and At-Tawbah (9)
  if (surahN !== 1 && surahN !== 9) {
    html += `<div class="mushaf-bismillah" dir="rtl">بِسْمِ ٱللَّهِ ٱلرَّحْمَٰنِ ٱلرَّحِيمِ</div>`;
  }

  // Continuous flow: inline ayahs, each ending in a medallion
  html += `<div class="mushaf-flow" dir="rtl">`;
  html += sur.ayahs.map((ay) => `
    <span class="ayah-inline${bookmarks.has(ay.n) ? ' marked' : ''}" id="ayah-${sur.n}-${ay.n}" data-s="${sur.n}" data-a="${ay.n}" role="button" tabindex="0">${ay.ar}<span class="ayah-medal" aria-label="${ay.n}">${arNum(ay.n)}</span></span>${prefs.tr ? '' : ' '}`).join('');
  html += `</div>`;

  // Meaning blocks (optional, inserted after the flow). The language comes from
  // PTTr; until that pack is downloaded the bundled English is shown instead.
  if (prefs.tr) {
    const tl = (window.PTTr && PTTr.current()) || 'en';
    const tlang = window.PTTr ? PTTr.langOf(tl) : null;
    const rtlTr = !!(tlang && tlang.rtl);
    html += `<div class="mushaf-trs-h"><span>${escHtml(tlang ? tlang.native : 'English')}</span>
      <button class="msh-link" id="mshTrPick">${L ? 'تغيير اللغة' : 'Change language'}</button></div>`;
    html += `<div class="mushaf-trs">` + sur.ayahs.map((ay) => {
      const txt = (window.PTTr && PTTr.ayah(sur.n, ay.n)) || ay.en;
      return `
      <div class="mushaf-tr${rtlTr ? ' rtl' : ''}"><span class="mtr-n">${sur.n}:${ay.n}</span> ${escHtml(txt)}</div>`;
    }).join('') + `</div>`;
  }

  rd.innerHTML = html;
  paintIcons(rd);
  void loadKfgqpcFont();

  // Listen button → existing per-surah player
  const play = $('mshPlay');
  if (play) play.onclick = () => { if (window.qrLoadAndPlay) qrLoadAndPlay(surahN - 1); };
  const pageBtn = $('mshPage');
  if (pageBtn) pageBtn.onclick = () => { if (window.PTMushaf) PTMushaf.open(surahN, ayahN || 1); };
  const recite = $('mshRecite');
  if (recite) recite.onclick = () => { if (window.PTRecitationUI) PTRecitationUI.open(surahN, ayahN || 1); };
  const trPick = $('mshTrPick');
  if (trPick) trPick.onclick = () => { if (window.PTTr) PTTr.openPicker(() => quranOpenPlain(surahN, ayahN)); };
  // A chosen language that is still downloading: fill it in as soon as it lands.
  if (prefs.tr && window.PTTr) {
    const want = PTTr.current();
    if (want !== 'en' && !PTTr.ready(want)) {
      PTTr.ensure(want).then(() => { if (rdSurah === surahN && document.getElementById('reader') === rd) quranOpenPlain(surahN, ayahN); }).catch(() => {});
    }
  }

  // Tap any verse → popover with actions
  rd.querySelectorAll('.ayah-inline').forEach((el) => {
    el.addEventListener('click', (e) => {
      e.stopPropagation();
      openVpop(+el.dataset.s, +el.dataset.a, e.clientX, e.clientY);
    });
    el.addEventListener('keydown', (e) => {
      if (e.key !== 'Enter' && e.key !== ' ') return;
      e.preventDefault(); e.stopPropagation();
      const rect = el.getBoundingClientRect();
      openVpop(+el.dataset.s, +el.dataset.a, rect.left + rect.width / 2, rect.top + rect.height / 2);
    });
  });

  // Reflect translation toggle state on the pill
  const trBtn = $('rdTr');
  if (trBtn) trBtn.classList.toggle('active', prefs.tr);

  // Switch to the Read tab only after the reader has content, so the tab's
  // "auto-open if empty" logic can't recurse back into this function.
  switchQTab('read');

  trackReadingPosition(rd, surahN);

  // scroll to target ayah or last position
  const target = ayahN ? rd.querySelector(`#ayah-${surahN}-${ayahN}`) : null;
  if (target) setTimeout(() => target.scrollIntoView({ block: 'center', behavior: 'smooth' }), 60);
}

window.renderBookmarks = function renderBookmarks() {
  const el = $('bmList'); if (!el) return;
  const q = ($('qsInput') && $('qsInput').value || '').toLowerCase().trim();
  let marks = [...DB3.bookmarks].sort((a, b) => b.ts - a.ts);
  if (q) {
    marks = marks.filter((m) => {
      const sur = QURAN_DATA && QURAN_DATA.surahs[m.surah - 1];
      const ay = sur && sur.ayahs[m.ayah - 1];
      return (sur && (sur.en.toLowerCase().includes(q) || sur.ar.includes(q))) || (ay && (ay.ar.includes(q) || ay.en.toLowerCase().includes(q))) || (m.note && m.note.toLowerCase().includes(q));
    });
  }
  el.innerHTML = marks.length ? marks.map((m) => {
    const sur = QURAN_DATA ? QURAN_DATA.surahs[m.surah - 1] : SURAHS[m.surah - 1];
    const ay = QURAN_DATA && sur.ayahs ? sur.ayahs[m.ayah - 1] : null;
    return `<div class="bm-item">
      <div class="bmm" data-open="${m.surah}:${m.ayah}" role="button" tabindex="0" aria-label="${S.lang === 'ar' ? 'فتح العلامة المرجعية' : 'Open bookmark'}: ${S.lang === 'ar' ? sur.ar : sur.en} ${m.ayah}">
        <div class="bm-meta">${S.lang === 'ar' ? sur.ar : sur.en} · ${m.surah}:${m.ayah} ${m.note ? '<span class="ii">' + ICONS.pencil + '</span>' : ''}</div>
        ${ay ? `<div class="bm-txt">${ay.ar.slice(0, 90)}…</div>` : ''}
        ${m.note ? `<div class="bm-note">${escHtml(m.note)}</div>` : ''}
      </div>
      <button class="icon-btn" data-bmdel="${m.surah}:${m.ayah}" style="width:30px;height:30px;font-size:13px" title="${S.lang === 'ar' ? 'إزالة العلامة المرجعية' : 'Remove bookmark'}" aria-label="${S.lang === 'ar' ? 'إزالة العلامة المرجعية' : 'Remove bookmark'}"><span class="ii">${ICONS.trash}</span></button>
    </div>`;
  }).join('') : `<div class="muted" style="padding:16px;text-align:center">${S.lang === 'ar' ? 'لا علامات مرجعية بعد — افتح وضع القراءة واحفظ آية.' : 'No bookmarks yet — open Read mode and bookmark an ayah.'}</div>`;

  el.querySelectorAll('[data-open]').forEach((n) => (n.onclick = () => {
    const [s, a] = n.dataset.open.split(':').map(Number);
    window.quranOpenReader(s, a);
  }));
  el.querySelectorAll('[data-open]').forEach((n) => (n.onkeydown = (e) => {
    if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); n.click(); }
  }));
  el.querySelectorAll('[data-bmdel]').forEach((b) => (b.onclick = (e) => {
    e.stopPropagation();
    const [s, a] = b.dataset.bmdel.split(':').map(Number);
    DB3.bookmarks = DB3.bookmarks.filter((x) => !(x.surah === s && x.ayah === a));
    save3(); renderBookmarks();
  }));
};

/* ═══ OFFLINE SEARCH over the bundled dataset ═══ */
let qsTimer = null;
window.wireQuranTabs = function wireQuranTabs() {
  document.querySelectorAll('.qtab').forEach((b) => (b.onclick = () => switchQTab(b.dataset.qtab)));
  $('rdBack').onclick = () => switchQTab('list');
  $('rdPrev').onclick = () => { if (rdSurah > 1) window.quranOpenReader(rdSurah - 1); };
  $('rdNext').onclick = () => { if (rdSurah < 114) window.quranOpenReader(rdSurah + 1); };
  $('rdFontPlus').onclick = () => { DB3.prefs.readerFont = Math.min(48, rdPrefs().font + 2); save3(); window.quranOpenReader(rdSurah, DB3.prefs.lastAyah); };
  $('rdFontMinus').onclick = () => { DB3.prefs.readerFont = Math.max(16, rdPrefs().font - 2); save3(); window.quranOpenReader(rdSurah, DB3.prefs.lastAyah); };
  $('rdLine').onclick = () => { const cur = rdPrefs().line; DB3.prefs.readerLine = cur >= 2.4 ? 1.4 : Math.round((cur + 0.2) * 10) / 10; save3(); window.quranOpenReader(rdSurah, DB3.prefs.lastAyah); };
  $('rdDark').onclick = () => { const o = ['', 'sepia', 'night']; const c = rdPrefs().tone; DB3.prefs.readerTone = o[(o.indexOf(c) + 1) % 3]; DB3.prefs.readerDark = DB3.prefs.readerTone === 'night'; save3(); window.quranOpenReader(rdSurah, DB3.prefs.lastAyah); };
  const trBtn = $('rdTr');
  const imBtn = $('rdImm');
  const setImm = (on) => { document.body.classList.toggle('rd-immersive', on); if (imBtn) imBtn.setAttribute('aria-pressed', on ? 'true' : 'false'); };
  if (imBtn) imBtn.onclick = () => setImm(!document.body.classList.contains('rd-immersive'));
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape') setImm(false); });
  // Pinch-to-zoom the reader text (two fingers); saved on release.
  { const rdEl = $('reader'); let d0 = 0, f0 = 0, cur = 0;
    const dist = (t) => Math.hypot(t[0].clientX - t[1].clientX, t[0].clientY - t[1].clientY);
    rdEl.addEventListener('touchstart', (e) => { if (e.touches.length === 2) { d0 = dist(e.touches); f0 = rdPrefs().font; cur = f0; } }, { passive: true });
    rdEl.addEventListener('touchmove', (e) => { if (e.touches.length === 2 && d0) { cur = Math.round(Math.min(48, Math.max(16, f0 * dist(e.touches) / d0))); rdEl.style.setProperty('--rd-font', cur + 'px'); } }, { passive: true });
    rdEl.addEventListener('touchend', () => { if (d0 && cur && cur !== f0) { DB3.prefs.readerFont = cur; save3(); } d0 = 0; }, { passive: true }); }
  if (trBtn) trBtn.onclick = () => { DB3.prefs.readerTr = !rdPrefs().tr; save3(); window.quranOpenReader(rdSurah, DB3.prefs.lastAyah); };
  $('qsInput').oninput = () => {
    clearTimeout(qsTimer);
    qsTimer = setTimeout(quranSearch, 250);
  };
};

function switchQTab(name) {
  document.querySelectorAll('.qtab').forEach((b) => {
    b.classList.toggle('active', b.dataset.qtab === name);
    b.setAttribute('aria-pressed', String(b.dataset.qtab === name));
  });
  ['list', 'read', 'search', 'marks'].forEach((x) => { const el = $('qtab-' + x); if (el) el.style.display = x === name ? 'block' : 'none'; });
  { const pq = $('page-quran'); if (pq) { pq.classList.toggle('qt-read', name === 'read'); pq.classList.toggle('qt-listen', name === 'listen'); } }
  if (name === 'marks') window.renderBookmarks();
  if (name === 'read' && !$('reader').innerHTML) window.quranOpenReader(rdSurah);
}
window.switchQTab = switchQTab;

function quranSearch() {
  const q = $('qsInput').value.trim();
  const el = $('qsResults');
  if (q.length < 2 || !QURAN_DATA) { el.innerHTML = ''; return; }
  const ql = q.toLowerCase();
  const normalizedArabicQuery = window.normalizeSearchText(q);
  const hits = [];
  for (const sur of QURAN_DATA.surahs) {
    for (const ay of sur.ayahs) {
      if (window.normalizeSearchText(ay.ar).includes(normalizedArabicQuery) || ay.en.toLowerCase().includes(ql)) {
        hits.push({ sur, ay });
        if (hits.length >= 60) break;
      }
    }
    if (hits.length >= 60) break;
  }
  el.innerHTML = hits.length
    ? `<div class="muted" style="font-size:11.5px;margin-bottom:8px">${hits.length} ${S.lang === 'ar' ? 'نتيجة (أول 60)' : 'results (first 60 shown)'}</div>` + hits.map((h) => `
      <div class="qs-hit" data-open="${h.sur.n}:${h.ay.n}" role="button" tabindex="0" aria-label="${S.lang === 'ar' ? 'افتح الآية' : 'Open verse'}: ${S.lang === 'ar' ? h.sur.ar : h.sur.en} ${h.ay.n}">
        <div class="qsh-meta">${S.lang === 'ar' ? h.sur.ar : h.sur.en} · ${h.sur.n}:${h.ay.n}</div>
        <div class="qsh-ar" dir="rtl">${h.ay.ar}</div>
        <div class="qsh-en">${escHtml(h.ay.en)}</div>
      </div>`).join('')
    : `<div class="muted" style="padding:14px;text-align:center">${S.lang === 'ar' ? 'لا نتائج' : 'No results'}</div>`;
  el.querySelectorAll('[data-open]').forEach((n) => (n.onclick = () => {
    const [s, a] = n.dataset.open.split(':').map(Number);
    window.quranOpenReader(s, a);
  }));
  el.querySelectorAll('[data-open]').forEach((n) => (n.onkeydown = (e) => {
    if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); n.click(); }
  }));
}


/* ═══ CONTINUE READING + READING STREAK ═══ */
function markReadToday() {
  const key = localDateKey(new Date());
  const days = Array.isArray(DB3.prefs.readDays) ? DB3.prefs.readDays : [];
  if (!days.includes(key)) { days.push(key); DB3.prefs.readDays = days.slice(-400); }
}

// Remember the first verse near the top of the screen while reading.
let rdObserver = null;
let rdSaveTimer = null;
function trackReadingPosition(rd, surahN) {
  if (rdObserver) { rdObserver.disconnect(); rdObserver = null; }
  if (typeof IntersectionObserver !== 'function') return;
  const visible = new Set();
  rdObserver = new IntersectionObserver((entries) => {
    entries.forEach((e) => {
      const a = +e.target.dataset.a;
      if (e.isIntersecting) visible.add(a); else visible.delete(a);
    });
    if (!visible.size || rdSurah !== surahN) return;
    clearTimeout(rdSaveTimer);
    rdSaveTimer = setTimeout(() => {
      if (!visible.size || rdSurah !== surahN) return;
      DB3.prefs.lastSurah = surahN;
      DB3.prefs.lastAyah = Math.min(...visible);
      save3();
      if (window.renderContinueReading) window.renderContinueReading();
    }, 800);
  }, { rootMargin: '0px 0px -60% 0px' });
  rd.querySelectorAll('.ayah-inline').forEach((el) => rdObserver.observe(el));
}

function readingStreak() {
  const days = new Set(Array.isArray(DB3.prefs.readDays) ? DB3.prefs.readDays : []);
  const d = new Date();
  if (!days.has(localDateKey(d))) d.setDate(d.getDate() - 1); // today not read yet: streak may still be alive
  let n = 0;
  while (days.has(localDateKey(d))) { n++; d.setDate(d.getDate() - 1); }
  return n;
}

window.renderContinueReading = function renderContinueReading() {
  const el = $('continueReadM');
  if (!el || typeof DB3 === 'undefined') return;
  const s = DB3.prefs.lastSurah;
  const L = S.lang === 'ar';
  const streak = readingStreak();
  const sur = s ? SURAHS[s - 1] : null;
  if (!sur && !streak) {
    el.innerHTML = '';
    return;
  }
  const a = DB3.prefs.lastAyah || 1;
  const streakTxt = streak ? (L ? `${streak} يوم متتالي من القراءة` : `${streak}-day reading streak`) : '';
  el.innerHTML = `<div class="card" style="display:flex;align-items:center;gap:12px;justify-content:space-between">
    <div style="min-width:0">
      <div class="muted" style="font-size:11.5px">${L ? 'تابع القراءة' : 'Continue reading'}</div>
      <div style="font-weight:600">${sur ? `${L ? sur.ar : sur.en} · ${L ? 'آية' : 'ayah'} ${a}` : (L ? 'ابدأ القراءة' : 'Start reading')}</div>
      ${streakTxt ? `<div class="muted" style="font-size:11.5px;margin-top:2px">${streakTxt}</div>` : ''}
    </div>
    <button class="btn sm primary" id="continueReadBtn" type="button">${L ? 'متابعة' : 'Continue'}</button>
  </div>`;
  $('continueReadBtn').onclick = () => {
    gotoPage('quran');
    window.quranOpenReader(sur ? s : 1, sur ? a : 1);
  };
};
