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
    return { lines, first: verses[0].verse_key, count: verses.length };
  }

  const mem = {};
  async function loadPage(p, download) {
    if (mem[p]) return mem[p];
    let v = null;
    try { v = await idbGet('mushaf-v1-' + p); } catch (e) { /* private mode */ }
    if (v) return (mem[p] = v);
    if (!download) return null;
    const r = await fetch(`https://api.quran.com/api/v4/verses/by_page/${p}?words=true&word_fields=text_uthmani,line_number&per_page=50`);
    if (!r.ok) throw new Error('HTTP ' + r.status);
    v = layout(await r.json());
    try { await idbPut('mushaf-v1-' + p, v); } catch (e) { /* ok this session */ }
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
    st.textContent = `#mushafOv{position:fixed;inset:0;z-index:9100;background:var(--bg,#fbf7ec);color:var(--fg,#1d2b24);display:flex;flex-direction:column}
#mushafOv .mp-bar{display:flex;gap:8px;align-items:center;justify-content:space-between;padding:8px 12px;border-bottom:1px solid rgba(128,128,128,.25)}
#mushafOv .mp-bar button,#mushafOv .mp-act button{border:0;border-radius:10px;padding:8px 12px;background:rgba(128,128,128,.18);color:inherit;font:inherit}
#mushafOv .mp-bar input{width:64px;text-align:center;border-radius:8px;border:1px solid rgba(128,128,128,.4);padding:6px;background:transparent;color:inherit}
#mushafOv .mp-body{flex:1;overflow:auto;padding:10px 8px;display:flex;flex-direction:column;justify-content:center}
#mushafOv .mp-line{direction:rtl;text-align:justify;text-align-last:justify;font-family:'KFGQPC Hafs','Amiri',serif;font-size:1em;line-height:1.9;white-space:nowrap}
#mushafOv .mp-line.short{text-align-last:center}
#mushafOv .mp-w{cursor:pointer}#mushafOv .mp-w.sel{background:rgba(27,138,75,.2);border-radius:6px}
#mushafOv .mp-end{font-size:.7em;opacity:.8}
#mushafOv .mp-head{direction:rtl;text-align:center;font-size:1.3em;padding:6px;margin:4px 0;border:1px solid rgba(128,128,128,.4);border-radius:10px;font-family:'KFGQPC Hafs','Amiri',serif}
#mushafOv .mp-act{display:flex;gap:8px;justify-content:center;padding:8px;border-top:1px solid rgba(128,128,128,.25)}
#mushafOv .mp-msg{text-align:center;padding:30px 12px}`;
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
    // Surah start: the first line holds no words when a surah header sits above the text.
    let html = '';
    const startsSurah = /:1$/.test(data.first) && data.lines[0].n > 1;
    if (startsSurah) {
      const sn = +data.first.split(':')[0];
      html += `<div class="mp-head">${esc(surahName(data.first))}</div>`;
      if (sn !== 1 && sn !== 9) html += `<div class="mp-line short">بِسْمِ ٱللَّهِ ٱلرَّحْمَـٰنِ ٱلرَّحِيمِ</div>`;
    }
    html += data.lines.map((l) => `<div class="mp-line${l.items.length < 4 ? ' short' : ''}">${l.items.map((w) => w.end ? `<span class="mp-w mp-end" data-k="${w.k}">﴿${toAr(w.t)}﴾</span>` : `<span class="mp-w" data-k="${w.k}">${esc(w.t)}</span>`).join(' ')}</div>`).join('');
    body.innerHTML = html;
    body.scrollTop = 0;
    // fit the widest line to the screen so no word is cut off
    body.style.fontSize = '20px';
    let widest = 1; body.querySelectorAll('.mp-line').forEach((l) => { widest = Math.max(widest, l.scrollWidth); });
    const avail = body.clientWidth - 28;
    body.style.fontSize = Math.max(8, Math.min(34, Math.floor(20 * avail / widest * 10) / 10)) + 'px';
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
