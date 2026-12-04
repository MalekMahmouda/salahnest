'use strict';
/* ═══ Word by word meanings ═══
 * Optional download per surah (free Quran.com API v4, no key), cached in
 * IndexedDB, then offline. Tap an ayah in the reader -> "Word by word".
 * Meanings are English with transliteration (the source has no Arabic gloss).
 */
(function () {
  const DB = 'ptpacks', STORE = 'kv';
  const isAr = () => (typeof S !== 'undefined' && S.lang === 'ar');
  const T = (ar, en) => (isAr() ? ar : en);
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const key = (s) => 'wbw-en-v1-' + s;
  function idb() { return new Promise((res, rej) => { const r = indexedDB.open(DB, 1); r.onupgradeneeded = () => r.result.createObjectStore(STORE); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); }); }
  async function idbGet(k) { const d = await idb(); return new Promise((res, rej) => { const q = d.transaction(STORE).objectStore(STORE).get(k); q.onsuccess = () => res(q.result); q.onerror = () => rej(q.error); }); }
  async function idbPut(k, v) { const d = await idb(); return new Promise((res, rej) => { const t = d.transaction(STORE, 'readwrite'); t.objectStore(STORE).put(v, k); t.oncomplete = res; t.onerror = () => rej(t.error); }); }

  /* Pure: API payload -> per ayah (index = ayah number - 1): [[arabic, meaning, transliteration], ...] */
  function compact(payload) {
    const verses = payload && payload.verses;
    if (!Array.isArray(verses) || !verses.length) throw new Error('bad word payload');
    const out = [];
    for (const v of verses) {
      const n = Number(String(v.verse_key).split(':')[1]);
      out[n - 1] = (v.words || []).filter((w) => w.char_type_name === 'word')
        .map((w) => [w.text_uthmani || w.text || '', (w.translation && w.translation.text) || '', (w.transliteration && w.transliteration.text) || '']);
    }
    for (let i = 0; i < out.length; i++) if (!out[i]) throw new Error('missing ayah ' + (i + 1));
    return out;
  }
  const mem = {};
  async function load(s, download) {
    if (mem[s]) return mem[s];
    let v = null;
    try { v = await idbGet(key(s)); } catch (e) { /* private mode */ }
    if (v) return (mem[s] = v);
    if (!download) return null;
    const r = await fetch(`https://api.quran.com/api/v4/verses/by_chapter/${s}?words=true&word_fields=text_uthmani&language=en&per_page=300`);
    if (!r.ok) throw new Error('HTTP ' + r.status);
    v = compact(await r.json());
    try { await idbPut(key(s), v); } catch (e) { /* ok this session */ }
    return (mem[s] = v);
  }

  function close() { const o = document.getElementById('wbwOv'); if (o) o.remove(); }
  async function open(s, a) {
    close();
    if (window.PTRecitationUI && PTRecitationUI.ensureStyle) PTRecitationUI.ensureStyle();
    const ov = document.createElement('div'); ov.className = 'rec-ov'; ov.id = 'wbwOv';
    ov.innerHTML = '<div class="rec-box" role="dialog" aria-modal="true"><div id="wbwBody"></div></div>';
    ov.addEventListener('click', (e) => { if (e.target === ov) close(); });
    document.body.appendChild(ov);
    const b = document.getElementById('wbwBody');
    const sur = QURAN_DATA.surahs[s - 1];
    const head = `<div class="rec-sub">${esc(isAr() ? sur.ar : sur.en)} · ${T('آية', 'ayah')} ${a}</div>`;
    let data = await load(s, false);
    if (!data) {
      b.innerHTML = head + `<div class="rec-msg" id="wbwMsg">${T('معاني الكلمات للسورة دي مش محمّلة. تحميل مرة واحدة وبعدها بدون نت.', 'Word meanings for this surah are not downloaded. One time, then offline.')}</div>
        <div class="rec-row"><button class="rec-btn" id="wbwDl">${T('حمّل', 'Download')}</button><button class="rec-btn sec" id="wbwX">${T('إغلاق', 'Close')}</button></div>`;
      document.getElementById('wbwX').onclick = close;
      await new Promise((res) => {
        document.getElementById('wbwDl').onclick = async () => {
          document.getElementById('wbwMsg').textContent = T('بيحمّل…', 'Downloading…');
          try { data = await load(s, true); res(); } catch (e) { document.getElementById('wbwMsg').textContent = T('تعذّر التحميل. تأكد من الإنترنت.', 'Download failed. Check your connection.'); }
        };
      });
    }
    const ws = data[a - 1] || [];
    b.innerHTML = head + `<div class="wbw-grid" dir="rtl" style="display:flex;flex-wrap:wrap;gap:10px;justify-content:center;margin:10px 0">${ws.map((w) =>
      `<div style="text-align:center;min-width:64px;padding:6px 8px;border-radius:10px;background:rgba(128,128,128,.12)"><div style="font-family:'KFGQPC Hafs','Amiri',serif;font-size:26px;line-height:1.8">${esc(w[0])}</div><div dir="ltr" style="font-size:12px;opacity:.7">${esc(w[2])}</div><div dir="ltr" style="font-size:13px">${esc(w[1])}</div></div>`).join('')}</div>
      <div class="rec-note">${T('المعاني بالإنجليزي مع النطق. المصدر: Quran.com.', 'Meanings from Quran.com (English with transliteration). Works offline once downloaded.')}</div>
      <div class="rec-row"><button class="rec-btn sec" id="wbwPrev">‹</button><button class="rec-btn sec" id="wbwNext">›</button><button class="rec-btn sec" id="wbwX">${T('إغلاق', 'Close')}</button></div>`;
    document.getElementById('wbwX').onclick = close;
    document.getElementById('wbwPrev').onclick = () => { if (a > 1) open(s, a - 1); };
    document.getElementById('wbwNext').onclick = () => { if (a < sur.ayahs.length) open(s, a + 1); };
  }
  window.PTWords = { open, close, compact };
})();
