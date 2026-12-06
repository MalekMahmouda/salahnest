'use strict';
/* ═══ Full-page Mushaf (Madani, 604 pages, 15 lines) ═══
 * Line and page layout come from the free Quran.com API v4 (no key). Each page
 * is fetched once, cached in IndexedDB, then works offline. Opens from the
 * reader ("Page" button): swipe or use the arrows, jump to any page, tap an
 * ayah for Tafsir / Word by word / Recite.
 */
(function () {
  const DB = 'ptpacks', STORE = 'kv';
  const isAr = () => (typeof S !== 'undefined' && S.lang === 'ar');
  const T = (ar, en) => (isAr() ? ar : en);
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const toAr = (n) => String(n).replace(/\d/g, (d) => '٠١٢٣٤٥٦٧٨٩'[d]);
  function idb() { return new Promise((res, rej) => { const r = indexedDB.open(DB, 1); r.onupgradeneeded = () => r.result.createObjectStore(STORE); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); }); }
  async function idbGet(k) { const d = await idb(); return new Promise((res, rej) => { const q = d.transaction(STORE).objectStore(STORE).get(k); q.onsuccess = () => res(q.result); q.onerror = () => rej(q.error); }); }
  async function idbPut(k, v) { const d = await idb(); return new Promise((res, rej) => { const t = d.transaction(STORE, 'readwrite'); t.objectStore(STORE).put(v, k); t.oncomplete = res; t.onerror = () => rej(t.error); }); }

  /* Pure: API payload -> { lines: [{ n, items: [{ t, k, end }] }] } ordered by line.
     Each item is a word (t) or an ayah-end marker (end: true), k = "surah:ayah". */
  function layout(payload) {
    const verses = payload && payload.verses;
    if (!Array.isArray(verses) || !verses.length) throw new Error('bad page payload');
    const by = {};
    for (const v of verses) {
      for (const w of v.words || []) {
        const n = w.line_number; if (!n) continue;
        (by[n] = by[n] || []).push(w.char_type_name === 'end' ? { t: String(v.verse_key.split(':')[1]), k: v.verse_key, end: true } : { t: w.text_uthmani || w.text || '', k: v.verse_key });
      }
    }
    const lines = Object.keys(by).map(Number).sort((a, b) => a - b).map((n) => ({ n, items: by[n] }));
    if (!lines.length) throw new Error('empty page');
    return { lines, first: verses[0].verse_key, count: verses.length, juz: verses[0].juz_number || 0, hizb: verses[0].hizb_number || 0 };
  }

  const mem = {};
  async function loadPage(p, download) {
    if (mem[p]) return mem[p];
    let v = null;
    try { v = await idbGet('mushaf-v2-' + p); } catch (e) { /* private mode */ }
    if (v) return (mem[p] = v);
    if (!download) return null;
    const r = await fetch(`https://api.quran.com/api/v4/verses/by_page/${p}?words=true&word_fields=text_uthmani,line_number&fields=juz_number,hizb_number&per_page=50`);
    if (!r.ok) throw new Error('HTTP ' + r.status);
    v = layout(await r.json());
    try { await idbPut('mushaf-v2-' + p, v); } catch (e) { /* ok this session */ }
    return (mem[p] = v);
  }
  async function pageOf(s, a) {
    const r = await fetch(`https://api.quran.com/api/v4/verses/by_key/${s}:${a}?fields=page_number`);
    if (!r.ok) throw new Error('HTTP ' + r.status);
    return (await r.json()).verse.page_number;
  }

  let page = 1, sel = null;
  function close() { const o = document.getElementById('mushafOv'); if (o) o.remove(); }
  function ensureStyle() {
    if (document.getElementById('mushafCss')) return;
    const st = document.createElement('style'); st.id = 'mushafCss';
    st.textContent = `#mushafOv{position:fixed;inset:0;z-index:9100;background:#f6f2e8;color:#2a2418;display:flex;flex-direction:column}
#mushafOv .mp-bar{display:flex;gap:8px;align-items:center;justify-content:space-between;padding:8px 12px;background:#0b1611;color:#e9dfc8}
#mushafOv .mp-bar button,.mp-root .mp-act button{border:0;border-radius:10px;padding:8px 12px;background:rgba(233,223,200,.14);color:inherit;font:inherit}
#mushafOv .mp-bar input{width:64px;text-align:center;border-radius:8px;border:1px solid rgba(233,223,200,.4);padding:6px;background:transparent;color:inherit}
.mp-root .mp-body{flex:1;overflow-x:hidden;overflow-y:auto;min-width:0;padding:10px 10px 12px;display:flex;justify-content:center;align-items:stretch;background:#f6f2e8}
.mp-root .mp-book{min-width:0;box-sizing:border-box;display:flex;flex-direction:row-reverse;direction:ltr;gap:0;width:100%;max-width:1060px;margin:0 auto;background:#fcf9f1;border:1px solid #d8cfb9;box-shadow:0 2px 14px rgba(80,62,30,.12)}
.mp-root .mp-sheet{flex:1;min-width:0;display:flex;flex-direction:column;padding:0 14px 8px;position:relative;background:#fcf9f1;font-size:20px}
.mp-root .mp-sheet+.mp-sheet{border-right:1px solid #d8cfb9}
.mp-root .mp-tabs{display:flex;flex-direction:row;direction:rtl;justify-content:flex-start;margin:0 0 10px;font-family:'Amiri','KFGQPC Hafs',serif}
.mp-root .mp-tab{font-size:.62em;padding:.25em 1.1em;border:1px solid #cfc3a3;border-top:0;background:#f3ecd9;color:#4a3d22}
.mp-root .mp-tab+.mp-tab{border-right:0}
.mp-root .mp-lines{min-width:0;flex:1;display:flex;flex-direction:column;justify-content:space-between;min-height:0}
.mp-root .mp-line{direction:rtl;text-align:justify;text-align-last:justify;font-family:'KFGQPC Hafs','Amiri',serif;font-size:1em;line-height:1.75;white-space:nowrap}
.mp-root .mp-line.short{text-align-last:center}
.mp-root .mp-w{cursor:pointer}.mp-root .mp-w.sel{background:rgba(154,123,69,.28);border-radius:6px}
.mp-root .mp-end{display:inline-flex;align-items:center;justify-content:center;min-width:1.55em;height:1.55em;border-radius:50%;border:1.6px solid #8b6b3a;color:#5a4220;font-size:.56em;vertical-align:middle;padding:0 .1em;margin:0 .2em;background:#fdf9ec;font-family:inherit;box-shadow:inset 0 0 0 1.5px #fdf9ec,inset 0 0 0 2.4px #c9ad78}
.mp-root .mp-head{direction:rtl;text-align:center;font-size:1.2em;padding:5px 10px;margin:4px 0;border:2px solid #8b6b3a;font-family:'KFGQPC Hafs','Amiri',serif;color:#4a3412;background:linear-gradient(#f4ead0,#efe2bf);box-shadow:inset 0 0 0 3px #fcf9f1,inset 0 0 0 4px #b8975b}
.mp-root .mp-pn{text-align:center;font-size:.6em;color:#7b6a45;padding-top:4px;font-family:'Amiri',serif}
.mp-root .mp-frame{flex:1;display:flex;flex-direction:column;min-height:0;padding:10px;border:2px solid #7d5f33;border-radius:6px;background:var(--mp-orn),#f1e6c8;box-shadow:inset 0 0 0 2px #fcf9f1,inset 0 0 0 3.5px #7d5f33}
.mp-root .mp-banner{direction:rtl;text-align:center;margin:0 auto 10px;width:74%;padding:.3em 0;font-size:1.15em;font-family:'KFGQPC Hafs','Amiri',serif;color:#4a3412;background:linear-gradient(#fdf8ea,#f3e8c8);border:2px solid #7d5f33;border-radius:9px;box-shadow:0 0 0 4px #ecdcb4,0 0 0 5.5px #7d5f33,inset 0 0 0 2px #fcf9f1}
.mp-root .mp-oval{flex:1;min-height:0;display:flex;flex-direction:column;justify-content:center;padding:6% 12%;border-radius:50%;background:radial-gradient(ellipse at 50% 45%,#fffdf6,#f8f0da);border:3px solid #7d5f33;box-shadow:0 0 0 4px #ecdcb4,0 0 0 5.5px #7d5f33,inset 0 0 0 3px #e8d7ad,inset 0 0 0 5px #7d5f33}
.mp-root .mp-oval .mp-lines{flex:0 1 auto;gap:.9em;justify-content:center}
.mp-root .mp-oval .mp-line{text-align:center;text-align-last:center}
.mp-root .mp-band{flex:0 0 auto;height:2.2em;margin-top:10px;border:2px solid #7d5f33;border-radius:8px;background:var(--mp-orn),#f1e6c8;box-shadow:inset 0 0 0 2px #fcf9f1}
.mp-root .mp-act{display:flex;gap:8px;justify-content:center;padding:8px;border-top:1px solid rgba(92,77,31,.3);background:#f4ecd6}
.mp-root .mp-act button{background:rgba(92,77,31,.12);color:#231d10}
.mp-root .mp-msg{text-align:center;padding:30px 12px;width:100%}
.mp-root .mp-msg button{border:0;border-radius:10px;padding:8px 14px;margin:2px;background:#0b1611;color:#e9dfc8;font:inherit}
.mp-root{--mp-orn:url("data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' width='28' height='28' viewBox='0 0 28 28'><g fill='none' stroke='%23a98a55' stroke-width='.9'><circle cx='14' cy='14' r='3.2'/><path d='M14 3c3 3 3 6 0 8-3-2-3-5 0-8zM14 25c3-3 3-6 0-8-3 2-3 5 0 8zM3 14c3-3 6-3 8 0-2 3-5 3-8 0zM25 14c-3-3-6-3-8 0 2 3 5 3 8 0z'/><path d='M0 0q5 5 0 10M28 0q-5 5 0 10M0 28q5-5 0-10M28 28q-5-5 0-10'/></g><circle cx='14' cy='14' r='1.2' fill='%23a98a55'/></svg>")}
/* inline reading screen (the Read tab itself) */
body .mushaf.mp-inl,body .mushaf.mp-inl.mnight,body .mushaf.mp-inl.msepia,body.web-mode .mushaf.mp-inl{background:transparent!important;border:0!important;box-shadow:none!important;border-radius:0!important;padding:0!important}
.mushaf.mp-inl::before,.mushaf.mp-inl::after,.mushaf.mp-inl .mushaf-frame-t,.mushaf.mp-inl .mushaf-frame-b{display:none}
.mushaf-wrap.mp-wide{max-width:1120px}
.mushaf-ctl.mp-ctl{position:static!important}
body .mushaf-ctl.mp-ctl #rdFontMinus,body .mushaf-ctl.mp-ctl #rdFontPlus,body .mushaf-ctl.mp-ctl #rdLine,body .mushaf-ctl.mp-ctl #rdTr,body .mushaf-ctl.mp-ctl #rdDark{display:none}
.mp-root.mp-inline{display:block;background:transparent}
.mp-inline .mp-tools{display:flex;flex-wrap:wrap;gap:8px;align-items:center;justify-content:center;direction:rtl;margin:4px 0 12px;font-family:'Amiri',serif}
.mp-inline .mp-ib{display:inline-flex;align-items:center;gap:6px;border:1px solid #d8cfb9;background:#fcf9f1;color:#4a3d22;border-radius:999px;padding:8px 14px;font:600 13px/1 inherit;font-family:inherit;cursor:pointer}
.mp-inline .mp-ib svg{width:18px;height:18px;flex:none}
.mp-inline .mp-ib:hover{background:#f3ecd9}
.mp-inline .mp-pg{direction:rtl;display:inline-flex;align-items:center;gap:4px;background:#fcf9f1;border:1px solid #d8cfb9;border-radius:999px;padding:3px 6px;color:#4a3d22}
.mp-inline .mp-pg button{border:0;background:transparent;font-size:20px;line-height:1;padding:4px 10px;color:inherit;cursor:pointer}
.mp-inline .mp-pg input{width:52px;text-align:center;border:0;background:transparent;color:inherit;font:inherit;-moz-appearance:textfield}
.mp-inline .mp-pg input::-webkit-outer-spin-button,.mp-inline .mp-pg input::-webkit-inner-spin-button{-webkit-appearance:none;margin:0}
.mp-inline .mp-info{text-align:center;color:#6b5b3a;font-size:13px;margin:0 0 8px;direction:rtl}
.mp-inline .mp-body{overflow:visible;padding:6px 0 12px;background:transparent;display:block}
.mp-inline .mp-book{border-radius:4px;border-color:#e0d6bd;box-shadow:0 10px 30px rgba(80,62,30,.18),0 1px 3px rgba(80,62,30,.2);position:relative;overflow:hidden}
.mp-inline .mp-sheet{aspect-ratio:5/7}
.mp-inline .mp-sheet:first-child{background:linear-gradient(to right,rgba(110,88,45,.17),rgba(110,88,45,.04) 9%,transparent 18%),#fcf9f1}
.mp-inline .mp-sheet+.mp-sheet{background:linear-gradient(to left,rgba(110,88,45,.17),rgba(110,88,45,.04) 9%,transparent 18%),#fcf9f1;border-right:0}
.mp-inline .mp-sheet:only-child{background:#fcf9f1}
.mp-inline .mp-act{border-radius:12px;margin-top:6px;border:1px solid #e0d6bd}
@media (max-width:700px){
  .mp-inline .mp-sheet{aspect-ratio:10/16;padding:0 10px 6px}
  .mp-inline .mp-ib span{display:none}
  .mp-inline .mp-ib{padding:9px 12px}
  .mp-inline .mp-book{border-radius:14px}
  .mp-root .mp-frame{padding:7px}
  .mp-inline .mp-end{font-size:.72em}
}
#page-quran.qt-read:has(.mushaf.mp-inl) .radio-bar,#page-quran.qt-read:has(.mushaf.mp-inl) #quranFontStatus{display:none}`;
    document.head.appendChild(st);
  }
  function surahName(k) { const s = QURAN_DATA && QURAN_DATA.surahs[+k.split(':')[0] - 1]; return s ? s.ar.replace(/^\s*سُورَةُ\s*|^\s*سورة\s*/, '') : ''; }

  let spread = false;
  const ordWord = (n) => 'الجزء ' + toAr(n);
  async function getData(p, download) {
    let d = await loadPage(p, false);
    if (!d && download) d = await loadPage(p, true);
    return d;
  }
  function sheetHtml(p, data) {
    const firstSurah = +data.first.split(':')[0];
    const tabs = `<div class="mp-tabs"><span class="mp-tab">${data.juz ? ordWord(data.juz) : ''}</span><span class="mp-tab">سورة ${esc(surahName(data.first))}</span></div>`;
    const line = (l) => `<div class="mp-line${l.items.length < 4 ? ' short' : ''}">${l.items.map((w) => w.end ? `<span class="mp-w mp-end" data-k="${w.k}">${toAr(w.t)}</span>` : `<span class="mp-w" data-k="${w.k}">${esc(w.t)}</span>`).join(' ')}</div>`;
    const startsSurah = /:1$/.test(data.first) && data.lines[0].n > 1;
    const bism = startsSurah && firstSurah !== 1 && firstSurah !== 9 ? `<div class="mp-line short">بِسْمِ ٱللَّهِ ٱلرَّحْمَـٰنِ ٱلرَّحِيمِ</div>` : '';
    const lines = data.lines.map(line).join('');
    let inner;
    if (p <= 2 && startsSurah) {
      inner = `<div class="mp-frame"><div class="mp-banner">سُورَةُ ${esc(surahName(data.first))}</div><div class="mp-oval"><div class="mp-lines">${bism}${lines}</div></div><div class="mp-band"></div></div>`;
    } else {
      inner = (startsSurah ? `<div class="mp-head">سُورَةُ ${esc(surahName(data.first))}</div>${bism}` : '') + `<div class="mp-lines">${lines}</div>`;
    }
    return `<div class="mp-sheet" data-p="${p}">${tabs}${inner}<div class="mp-pn">${toAr(p)}</div></div>`;
  }
  function fit(body) {
    body.querySelectorAll('.mp-sheet').forEach((sh) => {
      sh.style.fontSize = '20px';
      let widest = 1; sh.querySelectorAll('.mp-line').forEach((l) => { const r = document.createRange(); r.selectNodeContents(l); widest = Math.max(widest, l.scrollWidth, r.getBoundingClientRect().width); });
      const ln = sh.querySelector('.mp-lines');
      const avail = (ln ? ln.clientWidth : sh.clientWidth) - 4;
      let fs = Math.floor(20 * avail / widest * 10) / 10;
      const cnt = sh.querySelectorAll('.mp-line').length || 1;
      const hmax = (sh.clientHeight - 60) / (cnt * 1.75 + 1.2) * 1.0;
      fs = Math.max(8, Math.min(34, fs, hmax > 0 ? hmax : fs));
      sh.style.fontSize = fs + 'px';
    });
  }
  async function show(p, download) {
    const body = document.getElementById('mpBody'); if (!body) return;
    const inl = !!body.closest('.mp-inline');
    spread = (inl ? body.clientWidth || window.innerWidth : window.innerWidth) >= (inl ? 700 : 820);
    page = Math.max(1, Math.min(604, p)); sel = null;
    if (spread && page % 2 === 0) page -= 1;
    document.getElementById('mpNum').value = page;
    document.getElementById('mpAct').innerHTML = '';
    const pages = spread && page < 604 ? [page, page + 1] : [page];
    let datas = await Promise.all(pages.map((q) => getData(q, false)));
    if (datas.some((d) => !d)) {
      if (!download) {
        body.innerHTML = `<div class="mp-msg">${T('الصفحة دي مش محمّلة. بتتحمّل مرة واحدة وبعدها بدون نت.', 'This page is not saved yet. It downloads once, then works offline.')}<br><br><button id="mpDl">${T('حمّل الصفحة', 'Download page')}</button>${hooks.plain ? `<button id="mpPlain">${T('نص عادي', 'Plain text')}</button>` : ''}</div>`;
        { const pl = document.getElementById('mpPlain'); if (pl) pl.onclick = hooks.plain; }
        document.getElementById('mpDl').onclick = () => show(page, true);
        return;
      }
      body.innerHTML = `<div class="mp-msg">${T('بيحمّل…', 'Downloading…')}</div>`;
      try { datas = await Promise.all(pages.map((q) => getData(q, true))); } catch (e) { body.innerHTML = `<div class="mp-msg">${T('تعذّر التحميل. تأكد من الإنترنت.', 'Download failed. Check your connection.')}<br><br><button id="mpDl">${T('حاول تاني', 'Retry')}</button></div>`; document.getElementById('mpDl').onclick = () => show(page, true); return; }
    }
    body.innerHTML = '<div class="mp-book">' + pages.map((q, i) => sheetHtml(q, datas[i])).join('') + '</div>';
    body.scrollTop = 0;
    fit(body);
    body.querySelectorAll('.mp-w').forEach((el) => el.addEventListener('click', () => pick(el.dataset.k)));
    lastFirst = datas[0].first;
    if (hooks.onPage) hooks.onPage(+datas[0].first.split(':')[0], datas[0].first, page);
    document.getElementById('mpTitle').textContent = T('صفحة ', 'Page ') + (isAr() ? toAr(page) : page) + (pages.length > 1 ? '–' + (isAr() ? toAr(page + 1) : page + 1) : '') + ' / ' + (isAr() ? toAr(604) : 604);
  }
  function pick(k) {
    sel = k;
    document.querySelectorAll('.mp-root .mp-w').forEach((e) => e.classList.toggle('sel', e.dataset.k === k));
    const [s, a] = k.split(':').map(Number);
    const act = document.getElementById('mpAct');
    act.innerHTML = `<span style="align-self:center;opacity:.7">${esc(surahName(k))} ${a}</span>
      <button data-x="tafsir">📖 ${T('تفسير', 'Tafsir')}</button><button data-x="words">🔤 ${T('كلمة بكلمة', 'Words')}</button><button data-x="rec">🎙 ${T('تسميع', 'Recite')}</button>`;
    act.querySelector('[data-x=tafsir]').onclick = () => window.PTTafsir && PTTafsir.open(s, a);
    act.querySelector('[data-x=words]').onclick = () => window.PTWords && PTWords.open(s, a);
    act.querySelector('[data-x=rec]').onclick = () => window.PTRecitationUI && PTRecitationUI.open(s, a);
  }

  let lastFirst = '1:1';
  const START = [1,2,50,77,106,128,151,177,187,208,221,235,249,255,262,267,282,293,305,312,322,332,342,350,359,367,377,385,396,404,411,415,418,428,434,440,446,453,458,467,477,483,489,496,499,502,507,511,515,518,520,523,526,528,531,534,537,542,545,549,551,553,554,556,558,560,562,564,566,568,570,572,574,575,577,578,580,582,583,585,586,587,587,589,590,591,591,592,593,594,595,595,596,596,597,597,598,598,599,599,600,600,601,601,601,602,602,602,603,603,603,604,604,604];
  const ICO = {
    play: '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M8 5.4v13.2L19 12z"/></svg>',
    mic: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5.5 11a6.5 6.5 0 0 0 13 0M12 17.5V21"/></svg>',
    book: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"><path d="M4 5.5C7 4 9.5 4.2 12 6c2.5-1.8 5-2 8-.5V19c-3-1.5-5.5-1.3-8 .5-2.5-1.8-5-2-8-.5z"/><path d="M12 6v13.5"/></svg>'
  };
  function cur() { const k = sel || lastFirst; const [s, a] = k.split(':').map(Number); return { s, a }; }
  async function mount(host, s, a, opts) {
    hooks = opts || {};
    ensureStyle(); close();
    host.className = 'mp-root mp-inline';
    host.innerHTML = `<div class="mp-tools">
      <button class="mp-ib" id="mpPlay" type="button">${ICO.play}<span>${T('استماع', 'Listen')}</span></button>
      <button class="mp-ib" id="mpRec" type="button">${ICO.mic}<span>${T('تسميع', 'Recite')}</span></button>
      <button class="mp-ib" id="mpTaf" type="button">${ICO.book}<span>${T('تفسير', 'Tafsir')}</span></button>
      <span class="mp-pg"><button id="mpPrev" type="button" aria-label="Previous page">›</button><input id="mpNum" type="number" min="1" max="604" inputmode="numeric" aria-label="Page"><button id="mpNext" type="button" aria-label="Next page">‹</button></span>
    </div><div class="mp-info"><span id="mpTitle"></span></div><div class="mp-body" id="mpBody"></div><div class="mp-act" id="mpAct"></div>`;
    const wrap = host.closest('.mushaf-wrap'); if (wrap) wrap.classList.add('mp-wide');
    const mu = host.closest('.mushaf'); if (mu) mu.classList.add('mp-inl');
    const ctl = document.querySelector('.mushaf-ctl'); if (ctl) ctl.classList.add('mp-ctl');
    document.getElementById('mpPrev').onclick = () => show(page - (spread ? 2 : 1), true);
    document.getElementById('mpNext').onclick = () => show(page + (spread ? 2 : 1), true);
    document.getElementById('mpNum').onchange = () => show(+document.getElementById('mpNum').value || 1, true);
    document.getElementById('mpPlay').onclick = () => { if (window.qrLoadAndPlay) window.qrLoadAndPlay(cur().s - 1); };
    document.getElementById('mpRec').onclick = () => { const c = cur(); if (window.PTRecitationUI) PTRecitationUI.open(c.s, c.a); };
    document.getElementById('mpTaf').onclick = () => { const c = cur(); if (window.PTTafsir) PTTafsir.open(c.s, c.a); };
    wireSwipe(document.getElementById('mpBody'));
    if (!window.__mpResize) { let tm; window.__mpResize = true; window.addEventListener('resize', () => { clearTimeout(tm); tm = setTimeout(() => { if (document.querySelector('.mp-inline #mpBody') && document.querySelector('.mp-inline #mpBody').offsetParent) show(page, false); }, 250); }); }
    let p = START[s - 1] || 1;
    if (a && a > 1) { try { p = await pageOf(s, a); } catch (e) { /* keep the surah's first page */ } }
    await show(p, true);
    if (a && a > 1) { const el = document.querySelector(`.mp-root .mp-w[data-k="${s}:${a}"]`); if (el) pick(`${s}:${a}`); }
  }
  function wireSwipe(body) {
    let x0 = null;
    body.addEventListener('touchstart', (e) => { x0 = e.touches[0].clientX; }, { passive: true });
    body.addEventListener('touchend', (e) => { if (x0 == null) return; const dx = e.changedTouches[0].clientX - x0; x0 = null; if (Math.abs(dx) > 70) show(page + (dx > 0 ? -1 : 1) * (spread ? 2 : 1), true); }, { passive: true });
  }
  let hooks = {};
  async function open(s, a) {
    hooks = {}; close(); ensureStyle();
    const ov = document.createElement('div'); ov.id = 'mushafOv'; ov.className = 'mp-root'; ov.setAttribute('role', 'dialog'); ov.setAttribute('aria-modal', 'true');
    ov.innerHTML = `<div class="mp-bar"><button id="mpX" aria-label="Close">✕</button><button id="mpPrev" aria-label="Previous page">›</button>
      <span id="mpTitle" style="flex:1;text-align:center"></span>
      <input id="mpNum" type="number" min="1" max="604" inputmode="numeric" aria-label="Page"><button id="mpGo">${T('اذهب', 'Go')}</button><button id="mpNext" aria-label="Next page">‹</button></div>
      <div class="mp-body" id="mpBody"></div><div class="mp-act" id="mpAct"></div>`;
    document.body.appendChild(ov);
    document.getElementById('mpX').onclick = close;
    document.getElementById('mpPrev').onclick = () => show(page - (spread ? 2 : 1), true);
    document.getElementById('mpNext').onclick = () => show(page + (spread ? 2 : 1), true);
    document.getElementById('mpGo').onclick = () => show(+document.getElementById('mpNum').value || 1, true);
    let x0 = null;
    const body = document.getElementById('mpBody');
    body.addEventListener('touchstart', (e) => { x0 = e.touches[0].clientX; }, { passive: true });
    body.addEventListener('touchend', (e) => { if (x0 == null) return; const dx = e.changedTouches[0].clientX - x0; x0 = null; if (Math.abs(dx) > 70) show(page + (dx > 0 ? -1 : 1) * (spread ? 2 : 1), true); }, { passive: true });
    let p = 1;
    if (s) { try { p = await pageOf(s, a || 1); } catch (e) { p = 1; } }
    await show(p, true);
    if (s && a) { const el = document.querySelector(`.mp-root .mp-w[data-k="${s}:${a}"]`); if (el) pick(`${s}:${a}`); }
  }
  if (!window.__mpKeys && typeof document.addEventListener === 'function') {
    window.__mpKeys = true;
    document.addEventListener('keydown', (e) => {
      if (e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey) return;
      if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
      const t = e.target; if (t && (/^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName) || t.isContentEditable)) return;
      const b = document.getElementById('mpBody'); if (!b || !b.offsetParent) return;
      const modalOpen = [...document.querySelectorAll('[role=dialog]')].some((d) => d.id !== 'mushafOv' && !d.closest('[inert],[aria-hidden=true]') && getComputedStyle(d).visibility !== 'hidden' && d.getClientRects().length);
      if (modalOpen) return;
      e.preventDefault();
      show(page + (e.key === 'ArrowLeft' ? 1 : -1) * (spread ? 2 : 1), true);
    });
  }
  window.PTMushaf = { open, close, layout, mount };
})();
