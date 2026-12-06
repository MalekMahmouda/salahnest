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
    st.textContent = `#mushafOv{position:fixed;inset:0;z-index:9100;background:#efe6cf;color:#231d10;display:flex;flex-direction:column}
#mushafOv .mp-bar{display:flex;gap:8px;align-items:center;justify-content:space-between;padding:8px 12px;background:#0b1611;color:#e9dfc8}
#mushafOv .mp-bar button,#mushafOv .mp-act button{border:0;border-radius:10px;padding:8px 12px;background:rgba(233,223,200,.14);color:inherit;font:inherit}
#mushafOv .mp-bar input{width:64px;text-align:center;border-radius:8px;border:1px solid rgba(233,223,200,.4);padding:6px;background:transparent;color:inherit}
#mushafOv .mp-body{flex:1;overflow:hidden;padding:6px 14px 12px;display:flex;flex-direction:column;background:radial-gradient(ellipse at center,#faf4e2 0%,#f1e7cb 100%)}
#mushafOv .mp-phead{display:flex;align-items:center;justify-content:space-between;direction:rtl;font-family:'KFGQPC Hafs','Amiri',serif;color:#5c4d1f;font-size:.85em;padding:2px 4px 6px;border-bottom:2px solid #b08d2f;margin-bottom:4px}
#mushafOv .mp-hside{min-width:30%}
#mushafOv .mp-hside.l{text-align:left}
#mushafOv .mp-hside.r{text-align:right}
#mushafOv .mp-hpage{font-weight:700;color:#8a6d1f}
#mushafOv .mp-lines{flex:1;display:flex;flex-direction:column;justify-content:space-between}
#mushafOv .mp-line{direction:rtl;text-align:justify;text-align-last:justify;font-family:'KFGQPC Hafs','Amiri',serif;font-size:1em;line-height:1.65;white-space:nowrap}
#mushafOv .mp-line.short{text-align-last:center}
#mushafOv .mp-w{cursor:pointer}#mushafOv .mp-w.sel{background:rgba(176,141,47,.25);border-radius:6px}
#mushafOv .mp-end{display:inline-flex;align-items:center;justify-content:center;min-width:1.6em;height:1.6em;border-radius:50%;border:1.5px solid #b08d2f;color:#7c6116;font-size:.58em;vertical-align:middle;padding:0 .1em;margin:0 .15em;background:radial-gradient(circle,#fdf6dd 40%,#f0e2b8);font-family:inherit}
#mushafOv .mp-head{direction:rtl;text-align:center;font-size:1.25em;padding:4px 10px;margin:2px 0;border:2px solid #b08d2f;border-radius:12px;font-family:'KFGQPC Hafs','Amiri',serif;color:#5c4d1f;background:rgba(176,141,47,.08)}
#mushafOv .mp-act{display:flex;gap:8px;justify-content:center;padding:8px;border-top:1px solid rgba(92,77,31,.3);background:#f4ecd6}
#mushafOv .mp-act button{background:rgba(92,77,31,.12);color:#231d10}
#mushafOv .mp-msg{text-align:center;padding:30px 12px}
#mushafOv .mp-msg button{border:0;border-radius:10px;padding:8px 14px;background:#0b1611;color:#e9dfc8;font:inherit}`;
    document.head.appendChild(st);
  }
  function surahName(k) { const s = QURAN_DATA && QURAN_DATA.surahs[+k.split(':')[0] - 1]; return s ? s.ar : ''; }

  async function show(p, download) {
    page = Math.max(1, Math.min(604, p)); sel = null;
    const body = document.getElementById('mpBody'); if (!body) return;
    document.getElementById('mpNum').value = page;
    document.getElementById('mpAct').innerHTML = '';
    let data = await loadPage(page, false);
    if (!data) {
      if (!download) {
        body.innerHTML = `<div class="mp-msg">${T('الصفحة دي مش محمّلة. بتتحمّل مرة واحدة وبعدها بدون نت.', 'This page is not saved yet. It downloads once, then works offline.')}<br><br><button id="mpDl">${T('حمّل الصفحة', 'Download page')}</button></div>`;
        document.getElementById('mpDl').onclick = () => show(page, true);
        return;
      }
      body.innerHTML = `<div class="mp-msg">${T('بيحمّل…', 'Downloading…')}</div>`;
      try { data = await loadPage(page, true); } catch (e) { body.innerHTML = `<div class="mp-msg">${T('تعذّر التحميل. تأكد من الإنترنت.', 'Download failed. Check your connection.')}<br><br><button id="mpDl">${T('حاول تاني', 'Retry')}</button></div>`; document.getElementById('mpDl').onclick = () => show(page, true); return; }
    }
    // Page header, like the printed Madani mushaf: surah name on the right,
    // Arabic page number in the middle, juz/hizb on the left.
    const firstSurah = +data.first.split(':')[0];
    let html = `<div class="mp-phead"><span class="mp-hside r">${esc(surahName(data.first))} (${toAr(firstSurah)})</span>
      <span class="mp-hpage">${toAr(page)}</span>
      <span class="mp-hside l">${data.juz ? `الجزء ${toAr(data.juz)}${data.hizb ? ' · الحزب ' + toAr(data.hizb) : ''}` : ''}</span></div>`;
    // Surah start: the first line holds no words when a surah header sits above the text.
    const startsSurah = /:1$/.test(data.first) && data.lines[0].n > 1;
    if (startsSurah) {
      html += `<div class="mp-head">سُورَةُ ${esc(surahName(data.first))}</div>`;
      if (firstSurah !== 1 && firstSurah !== 9) html += `<div class="mp-line short">بِسْمِ ٱللَّهِ ٱلرَّحْمَـٰنِ ٱلرَّحِيمِ</div>`;
    }
    html += '<div class="mp-lines">' + data.lines.map((l) => `<div class="mp-line${l.items.length < 4 ? ' short' : ''}">${l.items.map((w) => w.end ? `<span class="mp-w mp-end" data-k="${w.k}">${toAr(w.t)}</span>` : `<span class="mp-w" data-k="${w.k}">${esc(w.t)}</span>`).join(' ')}</div>`).join('') + '</div>';
    body.innerHTML = html;
    body.scrollTop = 0;
    // fit the widest line to the screen so no word is cut off
    body.style.fontSize = '20px';
    let widest = 1; body.querySelectorAll('.mp-line').forEach((l) => { widest = Math.max(widest, l.scrollWidth); });
    const avail = body.clientWidth - 28;
    body.style.fontSize = Math.max(8, Math.min(34, Math.floor(20 * avail / widest * 10) / 10)) + 'px';
    const lc = body.querySelector('.mp-lines');
    if (lc && data.lines.length < 8) { lc.style.justifyContent = 'flex-start'; lc.style.rowGap = '1.1em'; }
    body.querySelectorAll('.mp-w').forEach((el) => el.addEventListener('click', () => pick(el.dataset.k)));
    document.getElementById('mpTitle').textContent = T('صفحة ', 'Page ') + (isAr() ? toAr(page) : page) + ' / ' + (isAr() ? toAr(604) : 604);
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
    document.getElementById('mpPrev').onclick = () => show(page - 1, true);
    document.getElementById('mpNext').onclick = () => show(page + 1, true);
    document.getElementById('mpGo').onclick = () => show(+document.getElementById('mpNum').value || 1, true);
    let x0 = null;
    const body = document.getElementById('mpBody');
    body.addEventListener('touchstart', (e) => { x0 = e.touches[0].clientX; }, { passive: true });
    body.addEventListener('touchend', (e) => { if (x0 == null) return; const dx = e.changedTouches[0].clientX - x0; x0 = null; if (Math.abs(dx) > 70) show(page + (dx > 0 ? -1 : 1), true); }, { passive: true });
    let p = 1;
    if (s) { try { p = await pageOf(s, a || 1); } catch (e) { p = 1; } }
    await show(p, true);
    if (s && a) { const el = document.querySelector(`#mushafOv .mp-w[data-k="${s}:${a}"]`); if (el) pick(`${s}:${a}`); }
  }
  window.PTMushaf = { open, close, layout };
})();
