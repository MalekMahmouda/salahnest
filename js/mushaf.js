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
#mushafOv .mp-bar button,#mushafOv .mp-act button{border:0;border-radius:10px;padding:8px 12px;background:rgba(233,223,200,.14);color:inherit;font:inherit}
#mushafOv .mp-bar input{width:64px;text-align:center;border-radius:8px;border:1px solid rgba(233,223,200,.4);padding:6px;background:transparent;color:inherit}
#mushafOv .mp-body{flex:1;overflow-x:hidden;overflow-y:auto;min-width:0;padding:10px 10px 12px;display:flex;justify-content:center;align-items:stretch;background:#f6f2e8}
#mushafOv .mp-book{min-width:0;box-sizing:border-box;display:flex;flex-direction:row-reverse;gap:0;width:100%;max-width:1060px;margin:0 auto;background:#fcf9f1;border:1px solid #d8cfb9;box-shadow:0 2px 14px rgba(80,62,30,.12)}
#mushafOv .mp-sheet{flex:1;min-width:0;display:flex;flex-direction:column;padding:0 14px 8px;position:relative;background:#fcf9f1;font-size:20px}
#mushafOv .mp-sheet+.mp-sheet{border-right:1px solid #d8cfb9}
#mushafOv .mp-tabs{display:flex;flex-direction:row;direction:rtl;justify-content:flex-start;margin:0 0 10px;font-family:'Amiri','KFGQPC Hafs',serif}
#mushafOv .mp-tab{font-size:.62em;padding:.25em 1.1em;border:1px solid #cfc3a3;border-top:0;background:#f3ecd9;color:#4a3d22}
#mushafOv .mp-tab+.mp-tab{border-right:0}
#mushafOv .mp-lines{min-width:0;flex:1;display:flex;flex-direction:column;justify-content:space-between;min-height:0}
#mushafOv .mp-line{direction:rtl;text-align:justify;text-align-last:justify;font-family:'KFGQPC Hafs','Amiri',serif;font-size:1em;line-height:1.75;white-space:nowrap}
#mushafOv .mp-line.short{text-align-last:center}
#mushafOv .mp-w{cursor:pointer}#mushafOv .mp-w.sel{background:rgba(154,123,69,.28);border-radius:6px}
#mushafOv .mp-end{display:inline-flex;align-items:center;justify-content:center;min-width:1.55em;height:1.55em;border-radius:50%;border:1.6px solid #8b6b3a;color:#5a4220;font-size:.56em;vertical-align:middle;padding:0 .1em;margin:0 .2em;background:#fdf9ec;font-family:inherit;box-shadow:inset 0 0 0 1.5px #fdf9ec,inset 0 0 0 2.4px #c9ad78}
#mushafOv .mp-head{direction:rtl;text-align:center;font-size:1.2em;padding:5px 10px;margin:4px 0;border:2px solid #8b6b3a;font-family:'KFGQPC Hafs','Amiri',serif;color:#4a3412;background:linear-gradient(#f4ead0,#efe2bf);box-shadow:inset 0 0 0 3px #fcf9f1,inset 0 0 0 4px #b8975b}
#mushafOv .mp-pn{text-align:center;font-size:.6em;color:#7b6a45;padding-top:4px;font-family:'Amiri',serif}
#mushafOv .mp-frame{flex:1;display:flex;flex-direction:column;min-height:0;padding:12px;border:3px solid #7d5f33;background:repeating-linear-gradient(45deg,rgba(125,95,51,.55) 0 1.5px,transparent 1.5px 7px),repeating-linear-gradient(-45deg,rgba(125,95,51,.55) 0 1.5px,transparent 1.5px 7px),#e8d7ad;box-shadow:inset 0 0 0 2px #fcf9f1,inset 0 0 0 4px #7d5f33}
#mushafOv .mp-banner{direction:rtl;text-align:center;margin:0 auto 12px;width:70%;padding:.35em 0;font-size:1.15em;font-family:'KFGQPC Hafs','Amiri',serif;color:#4a3412;background:#fcf9f1;border:2px solid #7d5f33;box-shadow:inset 0 0 0 3px #e8d7ad}
#mushafOv .mp-oval{flex:1;min-height:0;display:flex;flex-direction:column;justify-content:center;padding:6% 12%;border-radius:50%;background:#fcf9f1;border:3px solid #7d5f33;box-shadow:inset 0 0 0 3px #e8d7ad,inset 0 0 0 5px #7d5f33}
#mushafOv .mp-oval .mp-lines{flex:0 1 auto;gap:.9em;justify-content:center}
#mushafOv .mp-act{display:flex;gap:8px;justify-content:center;padding:8px;border-top:1px solid rgba(92,77,31,.3);background:#f4ecd6}
#mushafOv .mp-act button{background:rgba(92,77,31,.12);color:#231d10}
#mushafOv .mp-msg{text-align:center;padding:30px 12px;width:100%}
#mushafOv .mp-msg button{border:0;border-radius:10px;padding:8px 14px;background:#0b1611;color:#e9dfc8;font:inherit}`;
    document.head.appendChild(st);
  }
  function surahName(k) { const s = QURAN_DATA && QURAN_DATA.surahs[+k.split(':')[0] - 1]; return s ? s.ar : ''; }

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
      inner = `<div class="mp-frame"><div class="mp-banner">سُورَةُ ${esc(surahName(data.first))}</div><div class="mp-oval"><div class="mp-lines">${bism}${lines}</div></div></div>`;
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
    spread = window.innerWidth >= 820;
    page = Math.max(1, Math.min(604, p)); sel = null;
    if (spread && page % 2 === 0) page -= 1;
    const body = document.getElementById('mpBody'); if (!body) return;
    document.getElementById('mpNum').value = page;
    document.getElementById('mpAct').innerHTML = '';
    const pages = spread && page < 604 ? [page, page + 1] : [page];
    let datas = await Promise.all(pages.map((q) => getData(q, false)));
    if (datas.some((d) => !d)) {
      if (!download) {
        body.innerHTML = `<div class="mp-msg">${T('الصفحة دي مش محمّلة. بتتحمّل مرة واحدة وبعدها بدون نت.', 'This page is not saved yet. It downloads once, then works offline.')}<br><br><button id="mpDl">${T('حمّل الصفحة', 'Download page')}</button></div>`;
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
    document.getElementById('mpTitle').textContent = T('صفحة ', 'Page ') + (isAr() ? toAr(page) : page) + (pages.length > 1 ? '–' + (isAr() ? toAr(page + 1) : page + 1) : '') + ' / ' + (isAr() ? toAr(604) : 604);
  }
  function pick(k) {
    sel = k;
    document.querySelectorAll('#mushafOv .mp-w').forEach((e) => e.classList.toggle('sel', e.dataset.k === k));
    const [s, a] = k.split(':').map(Number);
    const act = document.getElementById('mpAct');
    act.innerHTML = `<span style="align-self:center;opacity:.7">${esc(surahName(k))} ${a}</span>
      <button data-x="tafsir">📖 ${T('تفسير', 'Tafsir')}</button><button data-x="words">🔤 ${T('كلمة بكلمة', 'Words')}</button><button data-x="rec">🎙 ${T('تسميع', 'Recite')}</button>`;
    act.querySelector('[data-x=tafsir]').onclick = () => window.PTTafsir && PTTafsir.open(s, a);
    act.querySelector('[data-x=words]').onclick = () => window.PTWords && PTWords.open(s, a);
    act.querySelector('[data-x=rec]').onclick = () => window.PTRecitationUI && PTRecitationUI.open(s, a);
  }

  async function open(s, a) {
    close(); ensureStyle();
    const ov = document.createElement('div'); ov.id = 'mushafOv'; ov.setAttribute('role', 'dialog'); ov.setAttribute('aria-modal', 'true');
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
    if (s && a) { const el = document.querySelector(`#mushafOv .mp-w[data-k="${s}:${a}"]`); if (el) pick(`${s}:${a}`); }
  }
  window.PTMushaf = { open, close, layout };
})();
