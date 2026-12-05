'use strict';
/* ═══ Recitation check (تسميع) — on-device, free, works offline after first download ═══
 * Speech-to-text runs IN THE APP: Whisper-base fine-tuned on Quran recitation
 * (tarteel-ai/whisper-base-ar-quran, ONNX build) executed by transformers.js /
 * onnxruntime-web (WASM). No account, no API key, no server, no cost, audio never
 * leaves the device. The ~140 MB model downloads once from Hugging Face's CDN and
 * is cached by the browser (Cache API) so later sessions work without internet.
 * The word-level comparison lives in shared/recitation-core.js (unit tested).
 *
 * Modes: follow (text visible, mistakes coloured), memorize (words hidden until
 * recited correctly), next (previous ayah shown, recite the one after it).
 * Mistakes are kept in localStorage ("My mistakes") and can be re-practised.
 * Machine-made: it can be wrong, and it does not judge tajweed or madd length.
 */
(function () {
  const MODEL_ID = 'eventhorizon0/tarteel-ai-onnx-whisper-base-ar-quran';
  const VENDOR = 'js/vendor/asr/';
  const MIST_KEY = 'ptrec-mistakes';
  const MAX_SEC = 30, SILENCE_SEC = 1.6, MIN_SPEECH_SEC = 0.5, RMS_ON = 0.012;

  const isAr = () => (typeof S !== 'undefined' && S.lang === 'ar');
  const T = (ar, en) => (isAr() ? ar : en);
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const arNumS = (n) => String(n).replace(/\d/g, (d) => '٠١٢٣٤٥٦٧٨٩'[d]);

  /* ── model loader (lazy, once) ── */
  let asrPromise = null;
  function loadAsr(onProgress) {
    if (asrPromise) return asrPromise;
    asrPromise = (async () => {
      let lib;
      try { lib = await import(new URL(VENDOR + 'transformers.min.js', document.baseURI).href); }
      catch (e) { throw new Error('vendor-missing'); }
      const env = lib.env;
      env.allowLocalModels = false;
      env.useBrowserCache = true;
      env.backends.onnx.wasm.wasmPaths = {
        mjs: new URL(VENDOR + 'ort-wasm-simd-threaded.mjs', document.baseURI).href,
        wasm: new URL(VENDOR + 'ort-wasm-simd-threaded.wasm', document.baseURI).href,
      };
      env.backends.onnx.wasm.numThreads = 1; // no SharedArrayBuffer / cross-origin isolation needed
      return lib.pipeline('automatic-speech-recognition', MODEL_ID, {
        dtype: { encoder_model: 'q4', decoder_model_merged: 'q4' },
        device: 'wasm',
        progress_callback: onProgress,
      });
    })();
    asrPromise.catch(() => { asrPromise = null; });
    return asrPromise;
  }

  /* ── microphone recorder at 16 kHz with silence auto-stop ── */
  async function recordUtterance({ onLevel, signal }) {
    const stream = await navigator.mediaDevices.getUserMedia({ audio: { channelCount: 1, echoCancellation: false, noiseSuppression: false, autoGainControl: false } });
    const Ctx = window.AudioContext || window.webkitAudioContext;
    let ctx;
    try { ctx = new Ctx({ sampleRate: 16000 }); } catch (e) { ctx = new Ctx(); }
    const src = ctx.createMediaStreamSource(stream);
    const proc = ctx.createScriptProcessor(4096, 1, 1);
    const chunks = []; let speechSec = 0, silentSec = 0, total = 0, started = false;
    const sink = ctx.createGain(); sink.gain.value = 0;
    src.connect(proc); proc.connect(sink); sink.connect(ctx.destination);
    return new Promise((resolve) => {
      let done = false;
      const finish = () => {
        if (done) return; done = true;
        try { proc.disconnect(); src.disconnect(); } catch (e) { /* ignore */ }
        stream.getTracks().forEach((tr) => tr.stop());
        const rate = ctx.sampleRate; ctx.close();
        const all = new Float32Array(chunks.reduce((n, c) => n + c.length, 0));
        let o = 0; chunks.forEach((c) => { all.set(c, o); o += c.length; });
        resolve({ samples: normalize(rate === 16000 ? all : resample(all, rate, 16000)), speechSec });
      };
      if (signal) signal.addEventListener('abort', finish);
      proc.onaudioprocess = (ev) => {
        const x = ev.inputBuffer.getChannelData(0);
        chunks.push(new Float32Array(x));
        let s = 0; for (let i = 0; i < x.length; i++) s += x[i] * x[i];
        const rms = Math.sqrt(s / x.length), dur = x.length / ctx.sampleRate;
        total += dur;
        if (onLevel) onLevel(rms);
        if (rms > RMS_ON) { started = true; speechSec += dur; silentSec = 0; } else if (started) silentSec += dur;
        if ((started && speechSec >= MIN_SPEECH_SEC && silentSec >= SILENCE_SEC) || total >= MAX_SEC) finish();
      };
    });
  }
  /* Browser noise suppression/AGC clipped word onsets in testing, so they are off;
     peak-normalise instead so quiet microphones still reach the model at a usable level. */
  function normalize(f) {
    let peak = 0; for (let i = 0; i < f.length; i++) { const a = Math.abs(f[i]); if (a > peak) peak = a; }
    if (peak < 0.003) return f;
    const g = Math.min(20, 0.9 / peak);
    for (let i = 0; i < f.length; i++) f[i] *= g;
    return f;
  }
  function resample(f, from, to) {
    const ratio = from / to, n = Math.floor(f.length / ratio), out = new Float32Array(n);
    for (let i = 0; i < n; i++) out[i] = f[Math.floor(i * ratio)];
    return out;
  }

  /* ── mistakes store ── */
  const loadMist = () => { try { return JSON.parse(localStorage.getItem(MIST_KEY) || '[]'); } catch (e) { return []; } };
  const saveMist = (a) => { try { localStorage.setItem(MIST_KEY, JSON.stringify(a.slice(-300))); } catch (e) { /* quota */ } };
  function logMistakes(s, a, res) {
    const bad = res.words.map((w, i) => ({ w, i })).filter((x) => x.w.status === 'wrong' || x.w.status === 'missed');
    if (!bad.length) return;
    const all = loadMist().filter((m) => !(m.s === s && m.a === a));
    all.push({ s, a, ts: Date.now(), words: bad.map((x) => ({ i: x.i, word: x.w.word, status: x.w.status, heard: x.w.heard || '' })) });
    saveMist(all);
  }
  function clearMist(s, a) { saveMist(loadMist().filter((m) => !(m.s === s && m.a === a))); }

  /* ── UI ── */
  function injectStyle() {
    if (document.getElementById('recStyle')) return;
    const st = document.createElement('style'); st.id = 'recStyle';
    st.textContent = `
.rec-ov{position:fixed;inset:0;z-index:9000;background:rgba(0,0,0,.55);display:flex;align-items:center;justify-content:center;padding:12px}
.rec-box{background:var(--card,#fff);color:var(--text,#111);border-radius:16px;max-width:640px;width:100%;max-height:92vh;overflow:auto;padding:18px;box-shadow:0 12px 40px rgba(0,0,0,.35)}
.rec-box h3{margin:0 0 4px}.rec-sub{opacity:.7;font-size:13px;margin-bottom:12px}
.rec-row{display:flex;gap:8px;flex-wrap:wrap;align-items:center;margin:8px 0}
.rec-box select,.rec-box input[type=number]{padding:6px 8px;border-radius:8px;border:1px solid rgba(128,128,128,.4);background:transparent;color:inherit}
.rec-btn{padding:9px 14px;border-radius:10px;border:0;background:var(--accent,#1a7f5a);color:#fff;font-weight:600;cursor:pointer}
.rec-btn.sec{background:rgba(128,128,128,.2);color:inherit}
.rec-btn:disabled{opacity:.5;cursor:default}
.rec-ayah{font-family:'KFGQPC Hafs','Amiri',serif;font-size:28px;line-height:2.1;direction:rtl;text-align:center;margin:12px 0}
.rec-w{padding:0 3px;border-radius:6px}
.rec-w.ok{color:#1b8a4b}.rec-w.vowel{color:#b8860b;text-decoration:underline dotted}.rec-w.wrong{color:#c0392b;background:rgba(192,57,43,.12)}.rec-w.unsure{color:#8a8a8a;text-decoration:underline dotted}.rec-w.missed{color:#d97706;background:rgba(217,119,6,.14)}
.rec-w.hide{color:transparent;background:rgba(128,128,128,.25);user-select:none}
.rec-prev{font-family:'KFGQPC Hafs','Amiri',serif;font-size:20px;direction:rtl;text-align:center;opacity:.65}
.rec-meter{height:8px;border-radius:4px;background:rgba(128,128,128,.25);overflow:hidden;margin:8px 0}.rec-meter>i{display:block;height:100%;width:0;background:var(--accent,#1a7f5a);transition:width .08s}
.rec-msg{font-size:14px;min-height:20px;margin:6px 0}
.rec-taj{margin-top:10px;border-top:1px dashed rgba(128,128,128,.35);padding-top:8px;font-size:13.5px;text-align:start}
.rec-taj.ok{opacity:.8}
.rec-taj-h{font-weight:700;margin-bottom:4px}
.rec-taj-item{margin:3px 0;line-height:1.7}
.rec-taj-item .rec-taj-w{font-family:'KFGQPC Hafs','Amiri',serif;font-size:16px}
.rec-taj-item.khafi{opacity:.85}
.rec-taj-item.jali{color:#b8860b}
.rec-taj-maddok{margin-top:6px;opacity:.7;font-size:12.5px}
.rec-note{font-size:12px;opacity:.65;margin-top:10px}
.rec-mis{font-size:14px;border-top:1px solid rgba(128,128,128,.25);padding:8px 0}`;
    document.head.appendChild(st);
  }

  function surahOptions(sel) {
    return QURAN_DATA.surahs.map((s) => `<option value="${s.n}"${s.n === sel ? ' selected' : ''}>${s.n}. ${esc(isAr() ? s.ar : s.en)}</option>`).join('');
  }

  function open(surahN, ayahN) {
    if (typeof QURAN_DATA === 'undefined' || !QURAN_DATA) { if (window.showToast) showToast(T('نص القرآن لسه بيتحمّل…', 'Quran text still loading…')); return; }
    injectStyle(); close();
    const ov = document.createElement('div'); ov.className = 'rec-ov'; ov.id = 'recOv';
    ov.innerHTML = `<div class="rec-box" role="dialog" aria-modal="true" aria-label="${T('تسميع', 'Recitation check')}"><div id="recBody"></div></div>`;
    ov.addEventListener('click', (e) => { if (e.target === ov) close(); });
    document.body.appendChild(ov);
    const st = { s: surahN || 1, a: ayahN || 1, mode: 'follow', abort: null, busy: false };
    window.__recState = st;
    renderSetup(st);
  }
  function close() {
    const st = window.__recState; if (st && st.abort) st.abort.abort();
    const ov = document.getElementById('recOv'); if (ov) ov.remove();
  }
  const body = () => document.getElementById('recBody');

  function renderSetup(st) {
    const sur = QURAN_DATA.surahs[st.s - 1];
    body().innerHTML = `
      <h3>${T('تسميع بالصوت', 'Recite & check')}</h3>
      <div class="rec-sub">${T('اقرأ الآية بصوتك والتطبيق يتابعك كلمة كلمة. كله على جهازك، بدون إنترنت بعد أول تحميل.', 'Recite and SalahNest follows you word by word. Fully on your device, offline after the first download.')}</div>
      <div class="rec-row"><label>${T('السورة', 'Surah')} <select id="recS">${surahOptions(st.s)}</select></label>
        <label>${T('من آية', 'From ayah')} <input id="recA" type="number" min="1" max="${sur.ayahs.length}" value="${st.a}" style="width:70px"></label></div>
      <div class="rec-row"><label>${T('الوضع', 'Mode')} <select id="recM">
        <option value="follow"${st.mode === 'follow' ? ' selected' : ''}>${T('الآية ظاهرة (متابعة)', 'Ayah visible (follow)')}</option>
        <option value="memorize"${st.mode === 'memorize' ? ' selected' : ''}>${T('من الحفظ (الكلمات مخفية)', 'From memory (words hidden)')}</option>
        <option value="next"${st.mode === 'next' ? ' selected' : ''}>${T('الآية التالية (اعرض السابقة بس)', 'Next ayah (previous shown only)')}</option></select></label></div>
      <div class="rec-row"><button class="rec-btn" id="recGo">${T('ابدأ التسميع', 'Start')}</button>
        <button class="rec-btn sec" id="recMis">${T('أخطائي', 'My mistakes')} (${loadMist().length})</button>
        <button class="rec-btn sec" id="recX">${T('إغلاق', 'Close')}</button></div>
      <div class="rec-note">${window.PTTajweed && PTTajweed.enabled()
        ? T('آلي وممكن يغلط. تنبيهات التجويد تقديرية وعلى جنب، ومش بديل عن شيخ.', 'Automatic and can be wrong. Tajweed hints are soft estimates shown alongside, not a substitute for a teacher.')
        : T('آلي وممكن يغلط، ومبيحكمش على طول المد ولا أحكام التجويد. مش بديل عن شيخ.', 'Automatic and can be wrong. It does not judge madd length or tajweed rules. Not a substitute for a teacher.')}</div>`;
    const $ = (id) => document.getElementById(id);
    $('recS').onchange = () => { st.s = +$('recS').value; st.a = 1; renderSetup(st); };
    $('recGo').onclick = () => { st.s = +$('recS').value; st.a = Math.max(1, Math.min(+$('recA').value || 1, QURAN_DATA.surahs[st.s - 1].ayahs.length)); st.mode = $('recM').value; startSession(st); };
    $('recMis').onclick = () => renderMistakes(st);
    $('recX').onclick = close;
  }

  function renderMistakes(st) {
    const all = loadMist().slice().reverse();
    body().innerHTML = `<h3>${T('أخطائي', 'My mistakes')}</h3>` + (all.length ? all.map((m) => {
      const sur = QURAN_DATA.surahs[m.s - 1];
      return `<div class="rec-mis"><b>${esc(isAr() ? sur.ar : sur.en)} · ${T('آية', 'ayah')} ${m.a}</b><br>${m.words.map((w) => `<span class="rec-w ${w.status}">${esc(w.word)}</span>`).join(' ')}
        <div><button class="rec-btn sec" data-s="${m.s}" data-a="${m.a}">${T('أعد المحاولة', 'Practise again')}</button></div></div>`;
    }).join('') : `<div class="rec-sub">${T('لا توجد أخطاء مسجلة.', 'No mistakes recorded.')}</div>`) +
      `<div class="rec-row"><button class="rec-btn sec" id="recBack">${T('رجوع', 'Back')}</button></div>`;
    document.getElementById('recBack').onclick = () => renderSetup(st);
    body().querySelectorAll('[data-s]').forEach((b) => { b.onclick = () => { st.s = +b.dataset.s; st.a = +b.dataset.a; st.mode = 'memorize'; startSession(st); }; });
  }

  async function startSession(st) {
    st.abort = new AbortController();
    body().innerHTML = `<h3>${T('تجهيز الذكاء الاصطناعي', 'Preparing the on-device AI')}</h3>
      <div class="rec-msg" id="recMsg">${T('بنحمّل نموذج التلاوة (مرة واحدة فقط، حوالي ١٤٠ ميجا)…', 'Downloading the recitation model (one time, about 140 MB)…')}</div>
      <div class="rec-meter"><i id="recProg"></i></div><button class="rec-btn sec" id="recX2">${T('إلغاء', 'Cancel')}</button>`;
    document.getElementById('recX2').onclick = close;
    const files = {};
    try {
      await loadAsr((p) => {
        if (p && p.file && p.total) files[p.file] = { l: p.loaded || 0, t: p.total };
        const tot = Object.values(files).reduce((n, f) => n + f.t, 0), ld = Object.values(files).reduce((n, f) => n + f.l, 0);
        const bar = document.getElementById('recProg'); if (bar && tot) bar.style.width = Math.min(100, ld / tot * 100) + '%';
      });
    } catch (e) {
      if (!document.getElementById('recMsg')) return;
      document.getElementById('recMsg').textContent = e && e.message === 'vendor-missing'
        ? T('ملفات الذكاء الاصطناعي مش موجودة في النسخة دي.', 'The AI runtime files are not part of this build.')
        : T('تعذّر تحميل النموذج. تأكد من الإنترنت وجرّب تاني.', 'Could not load the model. Check your connection and try again.');
      return;
    }
    if (!document.getElementById('recOv')) return;
    nextAyah(st);
  }

  function wordSpans(exp, res, hideAll) {
    const words = window.PTRecitation.words(exp);
    return words.map((w, i) => {
      const r = res && res.words[i];
      if (!r) return `<span class="rec-w${hideAll ? ' hide' : ''}">${esc(w)}</span>`;
      const shown = (r.status === 'wrong' || r.status === 'missed' || r.status === 'ok' || r.status === 'vowel') ? esc(w) : esc(w);
      return `<span class="rec-w ${r.status}" title="${r.heard ? esc(r.heard) : ''}">${shown}</span>`;
    }).join(' ');
  }

  async function nextAyah(st) {
    const sur = QURAN_DATA.surahs[st.s - 1];
    if (st.a > sur.ayahs.length) {
      body().innerHTML = `<h3>${T('خلصت السورة ✓', 'Surah finished ✓')}</h3><div class="rec-row"><button class="rec-btn" id="recBack">${T('رجوع', 'Back')}</button></div>`;
      document.getElementById('recBack').onclick = () => renderSetup(st); return;
    }
    const exp = sur.ayahs[st.a - 1].ar;
    const prev = st.mode === 'next' && st.a > 1 ? sur.ayahs[st.a - 2].ar : '';
    const hide = st.mode !== 'follow';
    body().innerHTML = `<div class="rec-sub">${esc(isAr() ? sur.ar : sur.en)} · ${T('آية', 'ayah')} ${isAr() ? arNumS(st.a) : st.a}/${sur.ayahs.length}</div>
      ${prev ? `<div class="rec-prev">${esc(prev)}</div>` : ''}
      <div class="rec-ayah" id="recText">${wordSpans(exp, null, hide)}</div>
      <div class="rec-meter"><i id="recLvl"></i></div><div class="rec-msg" id="recMsg">${T('اقرأ دلوقتي… هيقف تلقائي لما تسكت.', 'Recite now… it stops by itself when you pause.')}</div>
      <div class="rec-row"><button class="rec-btn" id="recStop">${T('خلصت', 'Done')}</button><button class="rec-btn sec" id="recSkip">${T('تخطي', 'Skip')}</button><button class="rec-btn sec" id="recX3">${T('إغلاق', 'Close')}</button></div>`;
    const $ = (id) => document.getElementById(id);
    $('recX3').onclick = close;
    st.abort = new AbortController();
    let skipped = false;
    $('recSkip').onclick = () => { skipped = true; st.abort.abort(); };
    $('recStop').onclick = () => st.abort.abort();
    let rec;
    try {
      rec = await recordUtterance({ onLevel: (r) => { const l = $('recLvl'); if (l) l.style.width = Math.min(100, r * 900) + '%'; }, signal: st.abort.signal });
    } catch (e) {
      if (!$('recMsg')) return;
      $('recMsg').textContent = T('مفيش إذن للميكروفون. فعّله من إعدادات الجهاز وجرّب تاني.', 'Microphone permission is off. Enable it in device settings and try again.'); return;
    }
    if (window.__PT_TEST) window.__lastRec = rec;
    if (!document.getElementById('recOv')) return;
    if (skipped) { st.a++; nextAyah(st); return; }
    if (rec.speechSec < MIN_SPEECH_SEC) {
      $('recMsg').textContent = T('مسمعتش صوت. جرّب تاني.', 'No speech heard. Try again.');
      $('recStop').textContent = T('حاول تاني', 'Try again'); $('recStop').onclick = () => nextAyah(st); return;
    }
    $('recMsg').textContent = T('بسمعك…', 'Listening to your recitation…');
    let heard = '';
    try { const asr = await loadAsr(); for (const part of window.PTRecitation.splitAtSilence(rec.samples, 24)) heard += ' ' + ((await asr(part, {})).text || ''); }
    catch (e) { $('recMsg').textContent = T('حصل خطأ في التعرّف على الصوت.', 'Speech recognition failed.'); return; }
    const res = window.PTRecitation.align(exp, heard);
    $('recText').innerHTML = wordSpans(exp, res, false);
    logMistakes(st.s, st.a, res);
    const bad = res.words.filter((w) => w.status === 'wrong' || w.status === 'missed').length;
    const soft = res.words.filter((w) => w.status === 'vowel').length;
    const unsure = res.words.filter((w) => w.status === 'unsure').length;
    if (!bad && res.extra.length === 0) clearMist(st.s, st.a);
    $('recMsg').innerHTML = (bad ? T(`${bad} كلمة محتاجة مراجعة (أحمر: غلط، برتقالي: ناقصة).`, `${bad} word(s) to review (red: wrong, orange: skipped).`)
      : T('تلاوة سليمة ✓', 'Clean recitation ✓')) + (soft ? ' ' + T(`(${soft} تنبيه على التشكيل)`, `(${soft} vowel hint(s))`) : '') + (unsure ? ' ' + T(`(${unsure} كلمة مسمعتهاش بوضوح، مش محسوبة غلط)`, `(${unsure} word(s) not heard clearly, not counted as mistakes)`) : '') + (res.extra.length ? ' ' + T('وفيه كلمات زيادة.', 'Extra words were heard.') : '');
    $('recMsg').title = heard;
    if (window.PTTajweed && PTTajweed.enabled()) {
      let taj = document.getElementById('recTaj');
      if (!taj) { taj = document.createElement('div'); taj.id = 'recTaj'; $('recMsg').after(taj); }
      taj.innerHTML = `<div class="rec-taj"><div class="rec-taj-h">${T('بنحلّل التجويد…', 'Analysing tajweed…')}</div></div>`;
      PTTajweed.analyze(rec.samples, st.s, st.a, (l, tot) => {
        if (!document.getElementById('recTaj')) return;
        taj.innerHTML = `<div class="rec-taj"><div class="rec-taj-h">${T(`بنحمّل نموذج التجويد (مرة واحدة، حوالي ${PTTajweed.MODEL_MB} ميجا)…`, `Downloading the tajweed model (one time, about ${PTTajweed.MODEL_MB} MB)…`)} ${Math.round(l / tot * 100)}%</div></div>`;
      }).then((words) => {
        if (document.getElementById('recTaj')) taj.innerHTML = words ? PTTajweed.hintHtml(words) : '';
      }).catch((e) => {
        if (!document.getElementById('recTaj')) return;
        taj.innerHTML = `<div class="rec-taj"><div class="rec-taj-h">${e && e.message === 'vendor-missing'
          ? T('ملفات التجويد مش موجودة في النسخة دي.', 'The tajweed runtime files are not part of this build.')
          : T('تعذّر تحليل التجويد دلوقتي (أول تنزيل محتاج إنترنت).', 'Tajweed analysis is unavailable right now (the first download needs internet).')}</div></div>`;
      });
    }
    $('recStop').textContent = bad ? T('أعد الآية', 'Repeat ayah') : T('الآية اللي بعدها', 'Next ayah');
    $('recStop').onclick = () => { if (!bad) st.a++; nextAyah(st); };
    $('recSkip').textContent = T('تخطي للتالية', 'Skip to next');
    $('recSkip').onclick = () => { st.a++; nextAyah(st); };
  }

  window.PTRecitationUI = { ensureStyle: injectStyle, open, close, modelId: MODEL_ID, loadAsr, _mistakes: loadMist };
})();
