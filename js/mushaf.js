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
.mp-root [hidden]{display:none!important}
.mp-root .mp-book{position:relative}
.mp-root .mp-two::before{content:'';position:absolute;top:0;bottom:0;left:50%;width:2px;transform:translateX(-1px);background:linear-gradient(to right,rgba(70,52,22,.38),rgba(255,255,255,.55));z-index:2;pointer-events:none}
.mp-root .mp-two::after{content:'';position:absolute;top:0;bottom:0;left:50%;width:9%;max-width:96px;transform:translateX(-50%);background:linear-gradient(to right,rgba(90,68,30,0),rgba(90,68,30,.10) 28%,rgba(60,44,18,.26) 49%,rgba(60,44,18,.26) 51%,rgba(90,68,30,.10) 72%,rgba(90,68,30,0));z-index:2;pointer-events:none}
.mp-root .mp-book:not(.mp-two)::after{content:'';position:absolute;top:0;bottom:0;right:0;width:9%;background:linear-gradient(to left,rgba(60,44,18,.24),rgba(90,68,30,.08) 55%,rgba(90,68,30,0));z-index:2;pointer-events:none}
.mp-root .mp-book.mp-flipping{overflow:visible!important;perspective:2400px;perspective-origin:50% 50%}
.mp-root .mp-leaf,.mp-root .mp-under{position:absolute;pointer-events:none;box-sizing:border-box}
.mp-root .mp-under{z-index:1;overflow:hidden}
.mp-root .mp-leaf{z-index:4;transform-style:preserve-3d;will-change:transform}
.mp-root .mp-face{position:absolute;inset:0;overflow:hidden;backface-visibility:hidden;-webkit-backface-visibility:hidden;background:#fcf9f1}
.mp-root .mp-face.mp-bk{transform:rotateY(180deg)}
.mp-root .mp-face>.mp-sheet,.mp-root .mp-under>.mp-sheet{position:absolute;inset:0;width:100%;height:100%;aspect-ratio:auto;border:0}
.mp-root .mp-shade,.mp-root .mp-cast{position:absolute;inset:0;pointer-events:none;opacity:0}
.mp-root .mp-cast{z-index:3}
@media (prefers-reduced-motion:reduce){.mp-root .mp-leaf,.mp-root .mp-cast{display:none}}

.mp-root .mp-msg{text-align:center;padding:30px 12px;width:100%}
.mp-root .mp-msg button{border:0;border-radius:10px;padding:8px 14px;margin:2px;background:#0b1611;color:#e9dfc8;font:inherit}
.mp-root{--mp-orn:url("data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' width='28' height='28' viewBox='0 0 28 28'><g fill='none' stroke='%23a98a55' stroke-width='.9'><circle cx='14' cy='14' r='3.2'/><path d='M14 3c3 3 3 6 0 8-3-2-3-5 0-8zM14 25c3-3 3-6 0-8-3 2-3 5 0 8zM3 14c3-3 6-3 8 0-2 3-5 3-8 0zM25 14c-3-3-6-3-8 0 2 3 5 3 8 0z'/><path d='M0 0q5 5 0 10M28 0q-5 5 0 10M0 28q5-5 0-10M28 28q-5-5 0-10'/></g><circle cx='14' cy='14' r='1.2' fill='%23a98a55'/></svg>")}
/* inline reading screen (the Read tab itself) */
body .mushaf.mp-inl,body .mushaf.mp-inl.mnight,body .mushaf.mp-inl.msepia,body.web-mode .mushaf.mp-inl{background:transparent!important;border:0!important;box-shadow:none!important;border-radius:0!important;padding:0!important}
.mushaf.mp-inl::before,.mushaf.mp-inl::after,.mushaf.mp-inl .mushaf-frame-t,.mushaf.mp-inl .mushaf-frame-b{display:none}
.mushaf-wrap.mp-wide{max-width:1120px}
.mushaf-ctl.mp-ctl{display:none!important}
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
/* ═══ surahapp-style reading view (own CSS; colors and sizes measured from the reference) ═══ */
.mp-inline{--sa-ink:#122b1a;--sa-card:#fff;--sa-sh:0 10px 40px rgba(29,51,36,.05)}
.mp-inline .mp-seg{direction:rtl;display:flex;width:max-content;max-width:100%;margin:6px auto 22px;background:#efebe2;border-radius:28px;height:56px;padding:0;font-family:'Cairo','Tajawal',sans-serif}
.mp-inline .mp-seg button{border:0;background:transparent;border-radius:28px;padding:0 20px;font:600 16px/56px 'Cairo','Tajawal',sans-serif;color:#888;cursor:pointer;transition:background .25s,color .25s,box-shadow .25s}
.mp-inline .mp-seg button.on{background:#fff;color:rgba(0,0,0,.87);box-shadow:0 1px 3px rgba(0,0,0,.08)}
.mp-inline .mp-tools{gap:6px;margin:0 0 8px}
.mp-inline .mp-ib{border:0;background:transparent;border-radius:50%;width:40px;height:40px;padding:0;justify-content:center;color:#57534b}
.mp-inline .mp-ib:hover{background:rgba(0,0,0,.06)}
.mp-inline .mp-ib svg{width:24px;height:24px}
.mp-inline .mp-ib span{display:none}
.mp-inline .mp-nav{direction:rtl;display:flex;align-items:center;justify-content:space-between;max-width:1240px;margin:0 auto 14px;padding:0 8px;font:500 13px 'Cairo','Tajawal',sans-serif;color:#57534b}
.mp-inline .mp-nav button{border:0;background:transparent;color:inherit;font:inherit;cursor:pointer;opacity:.85;display:inline-flex;gap:4px;align-items:center}
.mp-inline .mp-nav button[disabled]{opacity:.3;cursor:default}
.mp-inline .mp-nav .mp-mid{display:inline-flex;gap:6px;align-items:center;color:#222}
.mp-inline .mp-pg{background:transparent;border:0}
.mp-inline .mp-pg input{font-size:13px;width:44px}
.mp-inline .mp-info{margin:0 0 6px;font:500 12px 'Cairo','Tajawal',sans-serif;color:#7b7566}
.mp-inline .mp-book{border-radius:0;border:1px solid #cfc9bc;background:#fffcf8;box-shadow:none}
.mp-inline .mp-sheet{background-color:#fffcf8}
.mp-inline .mp-tabs{margin:0 0 4px}
.mp-inline .mp-tab{font-size:.78em;padding:.42em 0;min-width:46%;max-width:200px;text-align:center;border:1px solid #c8c2b4;border-top:0;background:#f3f0ea;color:#333}
.mp-inline .mp-tab+.mp-tab{border-right:1px solid #c8c2b4}
.mp-inline .mp-cards{max-width:650px;margin:0 auto;padding:0 6px 24px;font-family:'Cairo','Tajawal',sans-serif}
.mp-inline .mp-cbanner{direction:rtl;margin:0 auto 22px;width:min(480px,92%);padding:.55em 0;text-align:center;font:600 26px 'KFGQPC Hafs','Amiri',serif;color:#1c2b1c;background:linear-gradient(#fdf8ea,#f3e8c8);border:3px solid #9a7a45;border-radius:14px;box-shadow:0 0 0 5px #ecdcb4,0 0 0 7px #9a7a45,inset 0 0 0 2px #fcf9f1}
.mp-inline .mp-card{background:var(--sa-card);border-radius:15px;box-shadow:var(--sa-sh);padding:36px 50px 20px;direction:rtl;color:#31302f}
.mp-inline .mp-bism{text-align:center;font:400 34px 'KFGQPC Hafs','Amiri',serif;color:#a9873b;margin:0 0 10px}
.mp-inline .mp-ay{padding:6px 0 16px;border-bottom:1px solid #ece8e0}
.mp-inline .mp-ay:last-child{border-bottom:0}
.mp-inline .mp-ay-ar{font:500 28px/2 'KFGQPC Hafs','Amiri',serif;color:var(--sa-ink);margin:0 0 6px}
.mp-inline .mp-ay-n{display:inline-flex;align-items:center;justify-content:center;min-width:1.4em;height:1.4em;border-radius:50%;border:1.5px solid #8b6b3a;font-size:.52em;margin:0 .35em;color:#5a4220;background:#fdf9ec;vertical-align:middle;box-shadow:inset 0 0 0 1.5px #fdf9ec,inset 0 0 0 2.4px #c9ad78}
.mp-inline .mp-ay-tx{font:400 16px/2.1 'Cairo','Tajawal',sans-serif;color:#31302f;text-align:justify}
.mp-inline .mp-ay-tx.en{direction:ltr;font-family:'Segoe UI','Product Sans',sans-serif;line-height:1.75;font-size:15px}
.mp-inline .mp-cmsg{text-align:center;padding:28px 0;color:#555}
.mp-inline .mp-cmsg button{border:0;border-radius:12px;padding:9px 16px;background:#0b1611;color:#e9dfc8;font:inherit;margin-top:10px;cursor:pointer}
@media (max-width:700px){.mp-inline .mp-card{padding:22px 18px 12px}.mp-inline .mp-ay-ar{font-size:24px}.mp-inline .mp-seg button{padding:0 14px}}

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

  /* ═══ Page turn: a leaf that folds over the spine, with a moving shadow ═══ */
  let flipDone = null, shownPage = 0, snap = null;
  function finishFlip() { if (flipDone) { const f = flipDone; flipDone = null; f(); } }
  const reduced = () => !!(window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches);
  function cloneSheet(sh) {
    const c = sh.cloneNode(true), cs = getComputedStyle(sh);
    c.style.backgroundImage = cs.backgroundImage; c.style.backgroundColor = cs.backgroundColor;
    c.style.fontSize = cs.fontSize; c.style.borderRight = '0';
    return c;
  }
  function box(sh, book) {
    const a = sh.getBoundingClientRect(), b = book.getBoundingClientRect();
    return { l: a.left - b.left - book.clientLeft, t: a.top - b.top - book.clientTop, w: a.width, h: a.height };
  }
  function place(el, r) { el.style.left = r.l + 'px'; el.style.top = r.t + 'px'; el.style.width = r.w + 'px'; el.style.height = r.h + 'px'; }
  const GRAD = (side) => `linear-gradient(to ${side},rgba(52,38,14,.62),rgba(52,38,14,.16) 45%,rgba(255,255,255,.22) 80%,rgba(52,38,14,.10))`;
  function flip(book, oldSheets, forward) {
    const nw = [...book.querySelectorAll('.mp-sheet')];
    if (!oldSheets.length || oldSheets.length !== nw.length || !book.animate) return false;
    const two = nw.length === 2, dur = window.innerWidth < 700 ? 560 : 780;
    const mk = (cls) => { const d = document.createElement('div'); d.className = cls; return d; };
    const layer = []; const add = (el) => { book.appendChild(el); layer.push(el); return el; };
    const faceOf = (node, cls) => { const f = mk('mp-face' + (cls ? ' ' + cls : '')); if (node) f.appendChild(node); return f; };
    const rr = nw.map((s) => box(s, book));         // [right, left?] geometry (same for old and new)
    const o = oldSheets;                             // old clones, same order
    let leafR, front, back, from, to, origin, under, castDep, castDst, depSide;
    if (two) {
      // right = nw[0], left = nw[1]
      if (forward) { leafR = rr[1]; origin = 'right center'; from = 0; to = 180; front = o[1]; back = nw[0]; under = [[o[0], rr[0]]]; castDst = rr[0]; castDep = rr[1]; depSide = 'left'; }
      else { leafR = rr[0]; origin = 'left center'; from = 0; to = -180; front = o[0]; back = nw[1]; under = [[o[1], rr[1]]]; castDst = rr[1]; castDep = rr[0]; depSide = 'right'; }
    } else {
      leafR = rr[0]; origin = 'right center';
      if (forward) { from = 0; to = 180; front = o[0]; back = null; under = []; }
      else { from = 180; to = 0; front = nw[0]; back = null; under = [[o[0], rr[0]]]; }
    }
    book.classList.add('mp-flipping');
    under.forEach(([c, r]) => { const u = add(mk('mp-under')); place(u, r); c.style.cssText += ';position:absolute;inset:0;width:100%;height:100%'; u.appendChild(c); });
    // cast shadows (destination gets darker as the leaf lands, departure fades)
    if (two) {
      const mkCast = (r, toward) => { const c = add(mk('mp-cast')); place(c, r); c.style.background = `linear-gradient(to ${toward},rgba(40,28,10,.55),rgba(40,28,10,.18) 38%,rgba(40,28,10,0) 78%)`; return c; };
      const dstSide = forward ? 'left' : 'right';  // spine side of the receiving half
      const cd = mkCast(castDst, forward ? 'right' : 'left');
      cd.style.background = `linear-gradient(to ${forward ? 'right' : 'left'},rgba(40,28,10,.5),rgba(40,28,10,.16) 40%,rgba(40,28,10,0) 80%)`;
      cd.animate([{ opacity: 0 }, { opacity: 0.2, offset: .4 }, { opacity: 1 }], { duration: dur, easing: 'cubic-bezier(.45,.05,.3,1)', fill: 'both' });
      const cp = mkCast(castDep, forward ? 'left' : 'right');
      cp.style.background = `linear-gradient(to ${forward ? 'left' : 'right'},rgba(40,28,10,.5),rgba(40,28,10,.16) 40%,rgba(40,28,10,0) 80%)`;
      cp.animate([{ opacity: 0.9 }, { opacity: 0.3, offset: .5 }, { opacity: 0 }], { duration: dur, easing: 'ease-out', fill: 'both' });
    }
    const leaf = add(mk('mp-leaf')); place(leaf, leafR); leaf.style.transformOrigin = origin;
    const spineSide = origin.startsWith('right') ? 'left' : 'right'; // gradient direction: darkest at the spine edge
    const fF = faceOf(front ? cloneSheet(front) : null);
    const sh1 = mk('mp-shade'); sh1.style.background = GRAD(origin.startsWith('right') ? 'left' : 'right'); fF.appendChild(sh1);
    leaf.appendChild(fF);
    let sh2 = null;
    const bF = faceOf(back ? cloneSheet(back) : null, 'mp-bk');
    if (!back) bF.style.background = 'linear-gradient(to right,#f1e9d3,#f7f1e0)';
    sh2 = mk('mp-shade'); sh2.style.background = GRAD(origin.startsWith('right') ? 'right' : 'left'); bF.appendChild(sh2);
    leaf.appendChild(bF);
    // the shade ramps as the leaf rises and fades as it lands
    const ease = 'cubic-bezier(.42,.04,.28,1)';
    const anims = [];
    anims.push(leaf.animate([{ transform: `rotateY(${from}deg)` }, { transform: `rotateY(${to}deg)` }], { duration: dur, easing: ease, fill: 'both' }));
    const up = from < to || (from === 0 && to === 0);
    const ramp = [{ opacity: 0 }, { opacity: .85, offset: .5 }, { opacity: .85 }], rampBack = [{ opacity: .85 }, { opacity: .85, offset: .5 }, { opacity: 0 }];
    const rev = (a) => a.slice().reverse().map((k, i, arr) => ({ opacity: k.opacity, offset: 1 - (k.offset == null ? (i === 0 ? 0 : 1) : k.offset) }));
    // forward direction of travel is 0->180 (or reversed for the phone "previous" turn)
    const dirFwd = to > from || (two && !forward ? true : false);
    const frontK = (from === 180) ? [{ opacity: .85 }, { opacity: .85, offset: .5 }, { opacity: 0 }].slice().reverse() : ramp;
    anims.push(sh1.animate(from === 180 ? [{ opacity: .85 }, { opacity: .85, offset: .5 }, { opacity: 0 }] : ramp, { duration: dur, easing: ease, fill: 'both' }));
    anims.push(sh2.animate(from === 180 ? ramp.map((k, i) => ({ opacity: [0, .85, .85][i], offset: [0, .5, 1][i] })) : rampBack, { duration: dur, easing: ease, fill: 'both' }));
    let done = false;
    const cleanup = () => { if (done) return; done = true; anims.forEach((a) => { try { a.cancel(); } catch (e) { /* gone */ } }); layer.forEach((n) => n.remove()); book.classList.remove('mp-flipping'); };
    flipDone = cleanup;
    anims[0].finished.then(() => { if (flipDone === cleanup) flipDone = null; cleanup(); }, () => {});
    return true;
  }

  async function show(p, download) {
    const body = document.getElementById('mpBody'); if (!body) return;
    finishFlip();
    if (!snap && !reduced()) { const b0 = body.querySelector('.mp-book'); if (b0) snap = { page: shownPage, sheets: [...b0.querySelectorAll('.mp-sheet')].map(cloneSheet) }; }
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
      if (!snap) body.innerHTML = `<div class="mp-msg">${T('بيحمّل…', 'Downloading…')}</div>`;
      try { datas = await Promise.all(pages.map((q) => getData(q, true))); } catch (e) { body.innerHTML = `<div class="mp-msg">${T('تعذّر التحميل. تأكد من الإنترنت.', 'Download failed. Check your connection.')}<br><br><button id="mpDl">${T('حاول تاني', 'Retry')}</button></div>`; document.getElementById('mpDl').onclick = () => show(page, true); return; }
    }
    const oldSheets = snap ? snap.sheets : [], prevPage = snap ? snap.page : shownPage; snap = null;
    body.innerHTML = '<div class="mp-book' + (pages.length > 1 ? ' mp-two' : '') + '">' + pages.map((q, i) => sheetHtml(q, datas[i])).join('') + '</div>';
    if (!oldSheets.length || prevPage === page) body.scrollTop = 0;
    fit(body);
    shownPage = page;
    if (oldSheets.length && prevPage !== page) { try { flip(body.querySelector('.mp-book'), oldSheets, page > prevPage); } catch (e) { console.warn('flip', e); } }
    body.querySelectorAll('.mp-w').forEach((el) => el.addEventListener('click', () => pick(el.dataset.k)));
    lastFirst = datas[0].first;
    if (hooks.onPage) hooks.onPage(+datas[0].first.split(':')[0], datas[0].first, page);
    document.getElementById('mpTitle').textContent = T('صفحة ', 'Page ') + (isAr() ? toAr(page) : page) + (pages.length > 1 ? '–' + (isAr() ? toAr(page + 1) : page + 1) : '') + ' / ' + (isAr() ? toAr(604) : 604);
    refreshNav();
  }
  function pick(k) {
    sel = k;
    document.querySelectorAll('.mp-root .mp-w').forEach((e) => e.classList.toggle('sel', e.dataset.k === k));
    const [s, a] = k.split(':').map(Number);
    const act = document.getElementById('mpAct');
    act.innerHTML = `<span style="align-self:center;opacity:.7">${esc(surahName(k))} ${a}</span>
      <button data-x="tafsir">${T('تفسير', 'Tafsir')}</button><button data-x="words">${T('كلمة بكلمة', 'Words')}</button><button data-x="rec">${T('تسميع', 'Recite')}</button>`;
    act.querySelector('[data-x=tafsir]').onclick = () => window.PTTafsir && PTTafsir.open(s, a);
    act.querySelector('[data-x=words]').onclick = () => window.PTWords && PTWords.open(s, a);
    act.querySelector('[data-x=rec]').onclick = () => window.PTRecitationUI && PTRecitationUI.open(s, a);
  }

  let lastFirst = '1:1';
  const START = [1,2,50,77,106,128,151,177,187,208,221,235,249,255,262,267,282,293,305,312,322,332,342,350,359,367,377,385,396,404,411,415,418,428,434,440,446,453,458,467,477,483,489,496,499,502,507,511,515,518,520,523,526,528,531,534,537,542,545,549,551,553,554,556,558,560,562,564,566,568,570,572,574,575,577,578,580,582,583,585,586,587,587,589,590,591,591,592,593,594,595,595,596,596,597,597,598,598,599,599,600,600,601,601,601,602,602,602,603,603,603,604,604,604];
  const ICO = {
    fs: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"/></svg>',
    share: '<svg viewBox="0 0 24 24" fill="currentColor"><circle cx="18" cy="5" r="2.6"/><circle cx="6" cy="12" r="2.6"/><circle cx="18" cy="19" r="2.6"/><path d="M8 11l8-5M8 13l8 5" stroke="currentColor" stroke-width="1.6"/></svg>',
    mark: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"><path d="M6 3h12v18l-6-4-6 4z"/></svg>',
    playc: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="9"/><path d="M10 8.5v7l6-3.5z" fill="currentColor"/></svg>',
    play: '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M8 5.4v13.2L19 12z"/></svg>',
    mic: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5.5 11a6.5 6.5 0 0 0 13 0M12 17.5V21"/></svg>',
    book: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"><path d="M4 5.5C7 4 9.5 4.2 12 6c2.5-1.8 5-2 8-.5V19c-3-1.5-5.5-1.3-8 .5-2.5-1.8-5-2-8-.5z"/><path d="M12 6v13.5"/></svg>'
  };

  /* surah-level bits of the reading view: pill tabs, prev/next surah, tafsir + translation cards */
  let mode = 'read', cardsToken = 0;
  const surahAr = (n) => { const x = QURAN_DATA && QURAN_DATA.surahs[n - 1]; return x ? x.ar.replace(/^\s*سُورَةُ\s*|^\s*سورة\s*/, '') : ''; };
  const surahLabel = (n) => (n < 1 || n > 114 ? '' : (isAr() ? surahAr(n) : QURAN_DATA.surahs[n - 1].en));
  function refreshNav() {
    const c = cur(); const mid = document.getElementById('mpMid'); if (!mid) return;
    mid.textContent = surahLabel(c.s);
    const ps = document.getElementById('mpPS'), ns = document.getElementById('mpNS');
    const lab = (b, n) => { b.querySelector('span').textContent = surahLabel(n); b.disabled = n < 1 || n > 114; b.style.visibility = n < 1 || n > 114 ? 'hidden' : ''; };
    lab(ps, c.s - 1); lab(ns, c.s + 1);
    ps.firstChild.textContent = isAr() ? '‹ ' : '‹ '; 
  }
  async function goSurah(n) {
    if (n < 1 || n > 114) return;
    sel = null;
    if (mode === 'read') await show(START[n - 1] || 1, true);
    else { lastFirst = n + ':1'; refreshNav(); renderCards(); }
  }
  function setMode(m) {
    mode = m;
    document.querySelectorAll('.mp-seg button').forEach((b) => b.classList.toggle('on', b.dataset.m === m));
    const read = m === 'read';
    ['mpBody', 'mpAct', 'mpInfoRow'].forEach((id) => { const e = document.getElementById(id); if (e) e.hidden = !read; });
    const bk = document.querySelector('.mp-nav .mp-pg'); if (bk) bk.style.display = read ? '' : 'none';
    const cd = document.getElementById('mpCards'); cd.hidden = read;
    if (!read) renderCards(); else show(page, false);
  }
  function stripBism(t) {
    const norm = (w) => w.replace(/[\u064B-\u065F\u0670\u06D6-\u06ED\u0640]/g, '').replace(/ٱ/g, 'ا');
    const ws = String(t).split(/\s+/);
    if (ws.length > 4 && norm(ws.slice(0, 4).join(' ')) === 'بسم الله الرحمن الرحيم') return ws.slice(4).join(' ');
    return t;
  }
  async function renderCards() {
    const cd = document.getElementById('mpCards'); if (!cd) return;
    const tok = ++cardsToken, c = cur(), sur = QURAN_DATA.surahs[c.s - 1];
    const banner = `<div class="mp-cbanner">سُورَةُ ${esc(surahAr(c.s))}</div>`;
    const bism = c.s !== 1 && c.s !== 9 ? `<div class="mp-bism">بِسْمِ ٱللَّهِ ٱلرَّحْمَـٰنِ ٱلرَّحِيمِ</div>` : '';
    let texts = null, en = mode === 'tr';
    if (!en) {
      cd.innerHTML = banner + `<div class="mp-card"><div class="mp-cmsg">${T('بيحمّل…', 'Loading…')}</div></div>`;
      try { texts = window.PTTafsir && PTTafsir.load ? (await PTTafsir.load(false)) || (await PTTafsir.load(true)) : null; } catch (e) { texts = null; }
      if (tok !== cardsToken) return;
      if (!texts) {
        cd.innerHTML = banner + `<div class="mp-card"><div class="mp-cmsg">${T('التفسير غير محمّل. التحميل مرة واحدة (حوالي ٣ ميجا) وبعدها يشتغل بدون نت.', 'Tafsir is not downloaded yet. One download (about 3 MB), then it works offline.')}<br><button id="mpTdl">${T('حمّل التفسير', 'Download tafsir')}</button></div></div>`;
        document.getElementById('mpTdl').onclick = async () => { try { await PTTafsir.load(true); renderCards(); } catch (e) { cd.querySelector('.mp-cmsg').textContent = T('تعذّر التحميل. تأكد من الإنترنت.', 'Download failed. Check your connection.'); } };
        return;
      }
    }
    const tl = en && window.PTTr ? PTTr.langOf(PTTr.current()) : null;
    const trHead = en ? `<div class="mp-trh"><span>${esc(tl ? tl.native : 'English')}</span><button type="button" class="msh-link" id="mpTrPick">${T('تغيير اللغة', 'Change language')}</button></div>` : '';
    const rows = sur.ayahs.map((ay, i) => {
      const meaning = en ? ((window.PTTr && PTTr.ayah(c.s, i + 1)) || ay.en) : (texts[c.s - 1][i] || '');
      const rtl = en && tl && tl.rtl ? ' rtl' : '';
      return `<div class="mp-ay" data-a="${i + 1}"><div class="mp-ay-ar">${esc(i === 0 && c.s !== 1 && c.s !== 9 ? stripBism(ay.ar) : ay.ar)}<span class="mp-ay-n">${toAr(i + 1)}</span></div><div class="mp-ay-tx${en ? ' en' : ''}${rtl}">${esc(meaning)}</div></div>`;
    }).join('');
    cd.innerHTML = banner + `<div class="mp-card">${trHead}${bism}${rows}</div>`;
    const trPick = document.getElementById('mpTrPick');
    if (trPick) trPick.onclick = () => { if (window.PTTr) PTTr.openPicker(() => renderCards()); };
    window.scrollTo && cd.scrollIntoView && cd.scrollIntoView({ block: 'start' });
  }
  function cur() { const k = sel || lastFirst; const [s, a] = k.split(':').map(Number); return { s, a }; }
  async function mount(host, s, a, opts) {
    hooks = opts || {};
    ensureStyle(); close();
    host.className = 'mp-root mp-inline';
    host.innerHTML = `<div class="mp-seg" role="tablist"><button type="button" data-m="read" class="on">${T('القراءة', 'Read')}</button><button type="button" data-m="tafsir">${T('التفسير', 'Tafsir')}</button><button type="button" data-m="tr">${T('الترجمة', 'Translation')}</button></div>
    <div class="mp-tools">
      <button class="mp-ib" id="mpPlay" type="button" title="${T('استماع', 'Listen')}">${ICO.playc}<span>${T('استماع', 'Listen')}</span></button>
      <button class="mp-ib" id="mpMark" type="button" title="${T('علامة', 'Bookmark')}">${ICO.mark}<span></span></button>
      <button class="mp-ib" id="mpShare" type="button" title="${T('مشاركة', 'Share')}">${ICO.share}<span></span></button>
      <button class="mp-ib" id="mpRec" type="button" title="${T('تسميع', 'Recite')}">${ICO.mic}<span>${T('تسميع', 'Recite')}</span></button>
      <button class="mp-ib" id="mpTaf" type="button" title="${T('تفسير الآية', 'Tafsir')}">${ICO.book}<span>${T('تفسير', 'Tafsir')}</span></button>
      <button class="mp-ib" id="mpFs" type="button" title="${T('ملء الشاشة', 'Fullscreen')}">${ICO.fs}<span></span></button>
    </div>
    <div class="mp-nav"><button type="button" id="mpPS">‹ <span></span></button><span class="mp-mid"><span id="mpMid"></span><span class="mp-pg"><button id="mpPrev" type="button" aria-label="Previous page">›</button><input id="mpNum" type="number" min="1" max="604" inputmode="numeric" aria-label="Page"><button id="mpNext" type="button" aria-label="Next page">‹</button></span></span><button type="button" id="mpNS"><span></span> ›</button></div>
    <div class="mp-cards" id="mpCards" hidden></div>
    <div class="mp-info" id="mpInfoRow"><span id="mpTitle"></span></div><div class="mp-body" id="mpBody"></div><div class="mp-act" id="mpAct"></div>`;
    const wrap = host.closest('.mushaf-wrap'); if (wrap) wrap.classList.add('mp-wide');
    const mu = host.closest('.mushaf'); if (mu) mu.classList.add('mp-inl');
    const ctl = document.querySelector('.mushaf-ctl'); if (ctl) ctl.classList.add('mp-ctl');
    document.getElementById('mpPrev').onclick = () => show(page - (spread ? 2 : 1), true);
    document.getElementById('mpNext').onclick = () => show(page + (spread ? 2 : 1), true);
    document.getElementById('mpNum').onchange = () => show(+document.getElementById('mpNum').value || 1, true);
    document.getElementById('mpPlay').onclick = () => { if (window.qrLoadAndPlay) window.qrLoadAndPlay(cur().s - 1); };
    document.getElementById('mpRec').onclick = () => { const c = cur(); if (window.PTRecitationUI) PTRecitationUI.open(c.s, c.a); };
    document.getElementById('mpTaf').onclick = () => { const c = cur(); if (window.PTTafsir) PTTafsir.open(c.s, c.a); };
    document.querySelectorAll('.mp-seg button').forEach((b) => { b.onclick = () => setMode(b.dataset.m); });
    document.getElementById('mpPS').onclick = () => goSurah(cur().s - 1);
    document.getElementById('mpNS').onclick = () => goSurah(cur().s + 1);
    document.getElementById('mpFs').onclick = () => { const b = document.getElementById('rdImm'); if (b) b.click(); };
    document.getElementById('mpMark').onclick = () => { const c = cur(); if (typeof DB3 !== 'undefined' && DB3.bookmarks) { const i = DB3.bookmarks.findIndex((x) => x.surah === c.s && x.ayah === c.a); if (i >= 0) DB3.bookmarks.splice(i, 1); else DB3.bookmarks.push({ surah: c.s, ayah: c.a, ts: Date.now() }); if (window.save3) save3(); if (window.showToast) showToast(T(i >= 0 ? 'اتشالت العلامة' : 'اتحفظت العلامة', i >= 0 ? 'Bookmark removed' : 'Bookmarked')); } };
    document.getElementById('mpShare').onclick = () => { const c = cur(); const x = QURAN_DATA.surahs[c.s - 1], ay = x.ayahs[c.a - 1]; const txt = `${ay.ar}\n— ${x.ar} ${c.a}`; if (navigator.share) navigator.share({ text: txt }).catch(() => {}); else if (navigator.clipboard) navigator.clipboard.writeText(txt).then(() => window.showToast && showToast(T('تم النسخ', 'Copied'))); };
    mode = 'read';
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
