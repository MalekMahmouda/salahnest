'use strict';
/* ═══ Quran meanings in many languages ═══
 * The base app ships Arabic + one English meaning (Saheeh International) inside
 * data/quran.json. This adds the rest: each language is an optional pack from the
 * free AlQuran Cloud API (no key, no account), downloaded once into IndexedDB
 * (~1-2 MB) and then read fully offline, exactly like the tafsir pack.
 *
 * Translations are the Tanzil.net editions, served by api.alquran.cloud.
 */
(function () {
  const DB = 'ptpacks', STORE = 'kv';
  const API = 'https://api.alquran.cloud/v1/quran/';
  const KEY = (code) => 'tr-' + code + '-v1';

  /* code, edition id, native name, English name, translator credit, rtl */
  const LANGS = [
    { code: 'en', ed: 'en.sahih',        native: 'English',        en: 'English',    who: 'Saheeh International', rtl: false, bundled: true },
    { code: 'ur', ed: 'ur.jalandhry',    native: 'اردو',           en: 'Urdu',       who: 'Fateh Muhammad Jalandhry', rtl: true },
    { code: 'id', ed: 'id.indonesian',   native: 'Bahasa Indonesia', en: 'Indonesian', who: 'Indonesian Ministry of Religious Affairs', rtl: false },
    { code: 'tr', ed: 'tr.diyanet',      native: 'Türkçe',         en: 'Turkish',    who: 'Diyanet İşleri', rtl: false },
    { code: 'fa', ed: 'fa.ansarian',     native: 'فارسی',          en: 'Persian',    who: 'Hussain Ansarian', rtl: true },
    { code: 'fr', ed: 'fr.hamidullah',   native: 'Français',       en: 'French',     who: 'Muhammad Hamidullah', rtl: false },
    { code: 'es', ed: 'es.cortes',       native: 'Español',        en: 'Spanish',    who: 'Julio Cortés', rtl: false },
    { code: 'de', ed: 'de.aburida',      native: 'Deutsch',        en: 'German',     who: 'Abu Rida', rtl: false },
    { code: 'ru', ed: 'ru.kuliev',       native: 'Русский',        en: 'Russian',    who: 'Elmir Kuliev', rtl: false },
    { code: 'bn', ed: 'bn.bengali',      native: 'বাংলা',           en: 'Bengali',    who: 'Muhiuddin Khan', rtl: false },
    { code: 'hi', ed: 'hi.farooq',       native: 'हिन्दी',           en: 'Hindi',      who: 'Farooq Khan & Nadwi', rtl: false },
    { code: 'zh', ed: 'zh.jian',         native: '中文',            en: 'Chinese',    who: 'Ma Jian', rtl: false },
    { code: 'ms', ed: 'ms.basmeih',      native: 'Bahasa Melayu',  en: 'Malay',      who: 'Abdullah Basmeih', rtl: false },
    { code: 'ta', ed: 'ta.tamil',        native: 'தமிழ்',           en: 'Tamil',      who: 'Jan Trust Foundation', rtl: false },
    { code: 'pt', ed: 'pt.elhayek',      native: 'Português',      en: 'Portuguese', who: 'Samir El-Hayek', rtl: false },
    { code: 'sw', ed: 'sw.barwani',      native: 'Kiswahili',      en: 'Swahili',    who: 'Ali Muhsin Al-Barwani', rtl: false },
    { code: 'th', ed: 'th.thai',         native: 'ภาษาไทย',        en: 'Thai',       who: 'King Fahad Quran Complex', rtl: false },
    { code: 'ja', ed: 'ja.japanese',     native: '日本語',          en: 'Japanese',   who: 'Japanese translation', rtl: false },
    { code: 'ko', ed: 'ko.korean',       native: '한국어',          en: 'Korean',     who: 'Korean translation', rtl: false },
    { code: 'nl', ed: 'nl.keyzer',       native: 'Nederlands',     en: 'Dutch',      who: 'Salomo Keyzer', rtl: false },
  ];
  const byCode = {};
  LANGS.forEach((l) => { byCode[l.code] = l; });

  const isAr = () => (typeof S !== 'undefined' && S && S.lang === 'ar');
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

  /* Pure: API payload -> [[ayah text per surah]]. Some editions repeat the ayah
     number as a trailing [n]; drop it. */
  function compact(payload) {
    const surahs = payload && payload.data && payload.data.surahs;
    if (!Array.isArray(surahs) || surahs.length !== 114) throw new Error('bad translation payload');
    return surahs.map((s) => s.ayahs.map((a) => String(a.text || '').replace(/\s*\[\d+\]\s*$/, '').trim()));
  }

  const cache = {};      // code -> [[...]]
  const pending = {};    // code -> Promise

  function ready(code) { return !!cache[code]; }

  async function loadPack(code) {
    if (cache[code]) return cache[code];
    let v = null;
    try { v = await idbGet(KEY(code)); } catch (e) { /* private mode */ }
    if (v) return (cache[code] = v);
    return null;
  }

  function ensure(code) {
    if (code === 'en') return Promise.resolve(null);
    if (cache[code]) return Promise.resolve(cache[code]);
    if (pending[code]) return pending[code];
    const lang = byCode[code];
    if (!lang) return Promise.reject(new Error('unknown language'));
    pending[code] = (async () => {
      const have = await loadPack(code);
      if (have) return have;
      const r = await fetch(API + lang.ed);
      if (!r.ok) throw new Error('HTTP ' + r.status);
      const v = compact(await r.json());
      try { await idbPut(KEY(code), v); } catch (e) { /* still usable this session */ }
      cache[code] = v;
      return v;
    })().finally(() => { delete pending[code]; });
    return pending[code];
  }

  function current() {
    try { if (typeof DB3 !== 'undefined' && DB3 && DB3.prefs && DB3.prefs.trLang && byCode[DB3.prefs.trLang]) return DB3.prefs.trLang; } catch (e) { /* no store yet */ }
    return 'en';
  }
  function setCurrent(code) {
    if (!byCode[code]) return;
    try { DB3.prefs.trLang = code; if (window.save3) save3(); } catch (e) { /* ignore */ }
  }
  function nameOf(code) { const l = byCode[code] || byCode.en; return isAr() && l.code === 'en' ? l.native : l.native; }
  function langOf(code) { return byCode[code] || byCode.en; }

  /* Sync read: the meaning for one ayah in the chosen language, or null when the
     pack is not downloaded yet (callers fall back to the bundled English). */
  function ayah(s, a) {
    const code = current();
    if (code === 'en') return null;
    const pack = cache[code];
    if (!pack) return null;
    const row = pack[s - 1];
    return (row && row[a - 1]) || null;
  }

  /* ── language picker ─────────────────────────────────────────────── */
  function closePicker() { const o = document.getElementById('trOv'); if (o) o.remove(); }
  function openPicker(onPick) {
    closePicker();
    const cur = current();
    const ov = document.createElement('div');
    ov.className = 'rec-ov'; ov.id = 'trOv';
    ov.innerHTML = `<div class="rec-box" role="dialog" aria-modal="true" aria-label="${T('لغة المعنى', 'Meaning language')}">
      <div class="rec-sub">${T('لغة المعنى', 'Meaning language')}</div>
      <div class="tr-list" id="trList">${LANGS.map((l) => `
        <button class="tr-item${l.code === cur ? ' on' : ''}" data-code="${l.code}">
          <span class="tr-nm" dir="auto">${esc(l.native)}</span>
          <span class="tr-en">${esc(l.en)}</span>
          <span class="tr-st" data-st="${l.code}">${l.bundled || ready(l.code) ? '✓' : '↓'}</span>
        </button>`).join('')}</div>
      <div class="rec-note">${T('الترجمات من تنزيل عبر AlQuran Cloud. كل لغة تتحمّل مرة واحدة (١-٢ ميجا) وبعدها تشتغل بدون إنترنت.',
        'Translations from Tanzil, served by AlQuran Cloud. Each language downloads once (1-2 MB), then works offline.')}</div>
      <div class="rec-row"><button class="rec-btn sec" id="trX">${T('إغلاق', 'Close')}</button></div>
    </div>`;
    ov.addEventListener('click', (e) => { if (e.target === ov) closePicker(); });
    document.body.appendChild(ov);
    if (window.PTRecitationUI && PTRecitationUI.ensureStyle) PTRecitationUI.ensureStyle();
    document.getElementById('trX').onclick = closePicker;
    ov.querySelectorAll('.tr-item').forEach((b) => {
      b.onclick = async () => {
        const code = b.dataset.code;
        const st = ov.querySelector(`[data-st="${code}"]`);
        if (code !== 'en' && !ready(code)) {
          st.textContent = '…';
          try { await ensure(code); } catch (e) { st.textContent = '!'; return; }
        }
        setCurrent(code);
        closePicker();
        if (onPick) onPick(code);
      };
    });
  }

  window.PTTr = { LANGS, compact, ensure, ayah, current, setCurrent, nameOf, langOf, ready, openPicker, closePicker };
})();
