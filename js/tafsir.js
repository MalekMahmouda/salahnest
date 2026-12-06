'use strict';
/* ═══ Offline tafsir (التفسير الميسر) ═══
 * Optional download, not part of the base app: Al-Tafsir Al-Muyassar (King Fahd
 * Glorious Quran Printing Complex) from the free AlQuran Cloud API (no key,
 * no account). Fetched once (~3 MB), stored in IndexedDB, then read fully
 * offline. Tap an ayah in the reader -> "Tafsir".
 */
(function () {
  const URL_ = 'https://api.alquran.cloud/v1/quran/ar.muyassar';
  const DB = 'ptpacks', STORE = 'kv', KEY = 'tafsir-muyassar-v1';
  const isAr = () => (typeof S !== 'undefined' && S.lang === 'ar');
  const T = (ar, en) => (isAr() ? ar : en);
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

  function idb() {
    return new Promise((res, rej) => {
      const r = indexedDB.open(DB, 1);
      r.onupgradeneeded = () => r.result.createObjectStore(STORE);
      r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error);
    });
  }
  async function idbGet(k) { const d = await idb(); return new Promise((res, rej) => { const q = d.transaction(STORE).objectStore(STORE).get(k); q.onsuccess = () => res(q.result); q.onerror = () => rej(q.error); }); }
  async function idbPut(k, v) { const d = await idb(); return new Promise((res, rej) => { const t = d.transaction(STORE, 'readwrite'); t.objectStore(STORE).put(v, k); t.oncomplete = res; t.onerror = () => rej(t.error); }); }

  /* Pure: API payload -> [[ayah text, ...] per surah]. The API repeats the ayah
     in parentheses at the start of each entry; drop it, keep the explanation. */
  function compact(payload) {
    const surahs = payload && payload.data && payload.data.surahs;
    if (!Array.isArray(surahs) || surahs.length !== 114) throw new Error('bad tafsir payload');
    return surahs.map((s) => s.ayahs.map((a) => String(a.text || '').replace(/^\s*\([^)]*\)\s*/, '').trim()));
  }

  let cache = null;
  async function load(download) {
    if (cache) return cache;
    let v = null;
    try { v = await idbGet(KEY); } catch (e) { /* private mode */ }
    if (v) return (cache = v);
    if (!download) return null;
    const r = await fetch(URL_);
    if (!r.ok) throw new Error('HTTP ' + r.status);
    v = compact(await r.json());
    try { await idbPut(KEY, v); } catch (e) { /* still usable this session */ }
    return (cache = v);
  }

  function close() { const o = document.getElementById('tafOv'); if (o) o.remove(); }
  async function open(s, a) {
    close();
    const ov = document.createElement('div'); ov.className = 'rec-ov'; ov.id = 'tafOv';
    ov.innerHTML = '<div class="rec-box" role="dialog" aria-modal="true"><div id="tafBody"></div></div>';
    ov.addEventListener('click', (e) => { if (e.target === ov) close(); });
    document.body.appendChild(ov);
    if (window.PTRecitationUI && PTRecitationUI.ensureStyle) PTRecitationUI.ensureStyle();
    const b = document.getElementById('tafBody');
    const sur = QURAN_DATA.surahs[s - 1], ay = sur.ayahs[a - 1];
    const head = `<div class="rec-sub">${esc(isAr() ? sur.ar : sur.en)} · ${T('آية', 'ayah')} ${a}</div><div class="rec-ayah">${esc(ay.ar)}</div>`;
    const render = (txt) => {
      b.innerHTML = head + `<div dir="rtl" style="font-size:18px;line-height:2">${esc(txt)}</div>
        <div class="rec-note">${T('التفسير الميسر، مجمع الملك فهد لطباعة المصحف الشريف. يعمل بدون إنترنت بعد التحميل.', 'Al-Tafsir Al-Muyassar, King Fahd Glorious Quran Printing Complex. Works offline once downloaded.')}</div>
        <div class="rec-row"><button class="rec-btn sec" id="tafPrev">‹</button><button class="rec-btn sec" id="tafNext">›</button><button class="rec-btn sec" id="tafX">${T('إغلاق', 'Close')}</button></div>`;
      document.getElementById('tafX').onclick = close;
      document.getElementById('tafPrev').onclick = () => { if (a > 1) open(s, a - 1); };
      document.getElementById('tafNext').onclick = () => { if (a < sur.ayahs.length) open(s, a + 1); };
    };
    let data = await load(false);
    if (!data) {
      b.innerHTML = head + `<div class="rec-msg" id="tafMsg">${T('التفسير غير محمّل. التحميل مرة واحدة (حوالي ٣ ميجا) وبعدها يشتغل بدون نت.', 'Tafsir is not downloaded yet. One time, about 3 MB, then it works offline.')}</div>
        <div class="rec-row"><button class="rec-btn" id="tafDl">${T('حمّل التفسير', 'Download tafsir')}</button><button class="rec-btn sec" id="tafX">${T('إغلاق', 'Close')}</button></div>`;
      document.getElementById('tafX').onclick = close;
      await new Promise((res) => {
        document.getElementById('tafDl').onclick = async () => {
          document.getElementById('tafMsg').textContent = T('بيحمّل…', 'Downloading…');
          try { data = await load(true); res(); } catch (e) { document.getElementById('tafMsg').textContent = T('تعذّر التحميل. تأكد من الإنترنت.', 'Download failed. Check your connection.'); }
        };
      });
    }
    render(data[s - 1][a - 1] || '');
  }
  window.PTTafsir = { open, close, compact, load, isDownloaded: async () => !!(await load(false)) };
})();
