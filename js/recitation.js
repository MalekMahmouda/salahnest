'use strict';
/* ═══ Recitation check (تسميع) — live, Tarteel-style ═══
 * The session follows the recitation word by word WHILE the user recites:
 * words light up green as they are heard, a mistake turns red and the phone
 * vibrates, hidden words (from-memory mode) appear only once recited.
 *
 * Two free engines, picked automatically:
 *  - Android app: the native SpeechRecognizer bridge (ReciteASR plugin)
 *    streams partial transcripts live. Only the microphone permission is
 *    requested — the same permission Tarteel asks for.
 *  - Web / desktop / fallback: Tarteel's open Quran Whisper model
 *    (tarteel-ai/whisper-base-ar-quran, Apache-2.0) on-device through
 *    transformers.js + onnxruntime-web. The ~140 MB model downloads once
 *    from Hugging Face and is cached for offline use. Short speech chunks
 *    are transcribed as they are recorded, so feedback is near-live.
 *
 * The word comparison lives in shared/recitation-core.js (unit tested).
 * Machine-made: it can be wrong; it does not judge tajweed or madd length.
 */
(function () {
  const MODEL_ID = 'eventhorizon0/tarteel-ai-onnx-whisper-base-ar-quran';
  const VENDOR = 'js/vendor/asr/';
  const MIST_KEY = 'ptrec-mistakes';
  const RMS_ON = 0.012;

  const isAr = () => (typeof S !== 'undefined' && S.lang === 'ar');
  const T = (ar, en) => (isAr() ? ar : en);
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const arNumS = (n) => String(n).replace(/\d/g, (d) => '٠١٢٣٤٥٦٧٨٩'[d]);
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

  /* ── whisper model loader (lazy, once) ── */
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
      env.backends.onnx.wasm.numThreads = 1;
      return lib.pipeline('automatic-speech-recognition', MODEL_ID, {
        dtype: { encoder_model: 'q4', decoder_model_merged: 'q4' },
        device: 'wasm',
        progress_callback: onProgress,
      });
    })();
    asrPromise.catch(() => { asrPromise = null; });
    return asrPromise;
  }

  /* ── native live recognizer (Android app) ── */
  function nativeAsr() {
    try {
      const C = window.Capacitor;
      if (!C || (C.isNativePlatform && !C.isNativePlatform())) return null;
      if (C.Plugins && C.Plugins.ReciteASR) return C.Plugins.ReciteASR;
      if (C.registerPlugin) return C.registerPlugin('ReciteASR');
    } catch (e) { /* not native */ }
    return null;
  }

  /* ── microphone preflight: ask first, like Tarteel does ── */
  async function ensureMic() {
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) return 'unsupported';
    try {
      const s = await navigator.mediaDevices.getUserMedia({ audio: true });
      s.getTracks().forEach((t) => t.stop());
      return 'ok';
    } catch (e) {
      if (e && (e.name === 'NotFoundError' || e.name === 'OverconstrainedError')) return 'nodevice';
      return 'denied';
    }
  }

  /* ── streaming microphone recorder (16 kHz mono) ──
     Emits speech chunks as they finish (0.7 s of quiet ends a chunk, 8 s
     forces a cut) so transcription can run while the user keeps reciting.
     Resolves when shouldStop() fires, the user aborts, or silence caps out. */
  function streamRecorder({ onLevel, onChunk, shouldStop, signal }) {
    const CHUNK_SIL = 0.7, CHUNK_MIN = 0.9, CHUNK_MAX = 8, END_SIL = 8, MAX_SEC = 150;
    return navigator.mediaDevices.getUserMedia({ audio: { channelCount: 1, echoCancellation: false, noiseSuppression: false, autoGainControl: false } }).then((stream) => {
      const Ctx = window.AudioContext || window.webkitAudioContext;
      let ctx; try { ctx = new Ctx({ sampleRate: 16000 }); } catch (e) { ctx = new Ctx(); }
      const src = ctx.createMediaStreamSource(stream);
      const proc = ctx.createScriptProcessor(4096, 1, 1);
      const sink = ctx.createGain(); sink.gain.value = 0;
      src.connect(proc); proc.connect(sink); sink.connect(ctx.destination);
      const all = []; let chunk = [];
      let speechSec = 0, chunkSpeech = 0, chunkSil = 0, total = 0, sinceSpeech = 0, anySpeech = false, stopped = false;
      const emit = () => {
        if (chunk.length && chunkSpeech >= CHUNK_MIN) {
          const c = new Float32Array(chunk.reduce((n, x) => n + x.length, 0));
          let o = 0; chunk.forEach((x) => { c.set(x, o); o += x.length; });
          onChunk(c);
        }
        chunk = []; chunkSpeech = 0; chunkSil = 0;
      };
      return new Promise((resolve) => {
        let done = false;
        const finish = () => {
          if (done) return; done = true; stopped = true;
          emit();
          try { proc.disconnect(); src.disconnect(); } catch (e) { /* ignore */ }
          stream.getTracks().forEach((tr) => tr.stop());
          const rate = ctx.sampleRate; ctx.close();
          const allFlat = new Float32Array(all.reduce((n, c) => n + c.length, 0));
          let o = 0; all.forEach((c) => { allFlat.set(c, o); o += c.length; });
          resolve({ samples: normalize(rate === 16000 ? allFlat : resample(allFlat, rate, 16000)), speechSec });
        };
        if (signal) signal.addEventListener('abort', finish);
        const poll = setInterval(() => { if (!done && shouldStop && shouldStop()) { clearInterval(poll); finish(); } }, 200);
        proc.onaudioprocess = (ev) => {
          if (done) return;
          const x = ev.inputBuffer.getChannelData(0);
          const c = new Float32Array(x); all.push(c); chunk.push(c);
          let s = 0; for (let i = 0; i < x.length; i++) s += x[i] * x[i];
          const rms = Math.sqrt(s / x.length), dur = x.length / ctx.sampleRate;
          total += dur;
          if (onLevel) onLevel(rms);
          if (rms > RMS_ON) {
            anySpeech = true; speechSec += dur; chunkSpeech += dur; chunkSil = 0; sinceSpeech = 0;
          } else { chunkSil += dur; if (anySpeech) sinceSpeech += dur; }
          if (chunkSil >= CHUNK_SIL || chunkSpeech + chunkSil >= CHUNK_MAX) emit();
          if ((anySpeech && sinceSpeech >= END_SIL) || total >= MAX_SEC || (!anySpeech && total >= 12)) { clearInterval(poll); finish(); }
        };
      });
    });
  }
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
.rec-ov{position:fixed;inset:0;z-index:9000;background:#0b1611;color:#f2ead8;display:flex;align-items:center;justify-content:center;padding:12px}
.rec-ov.live{display:block;padding:0}
.rec-box{background:var(--card,#fff);color:var(--text,#111);border-radius:16px;max-width:640px;width:100%;max-height:92vh;overflow:auto;padding:18px;box-shadow:0 12px 40px rgba(0,0,0,.35)}
.rec-box h3{margin:0 0 4px}.rec-sub{opacity:.7;font-size:13px;margin-bottom:12px}
.rec-row{display:flex;gap:8px;flex-wrap:wrap;align-items:center;margin:8px 0}
.rec-box select,.rec-box input[type=number]{padding:6px 8px;border-radius:8px;border:1px solid rgba(128,128,128,.4);background:transparent;color:inherit}
.rec-btn{padding:9px 14px;border-radius:10px;border:0;background:var(--accent,#1a7f5a);color:#fff;font-weight:600;cursor:pointer}
.rec-btn.sec{background:rgba(128,128,128,.2);color:inherit}
.rec-btn:disabled{opacity:.5;cursor:default}
.rec-meter{height:8px;border-radius:4px;background:rgba(128,128,128,.25);overflow:hidden;margin:8px 0;width:100%}.rec-meter>i{display:block;height:100%;width:0;background:#d4af37;transition:width .08s}
.rec-msg{font-size:14px;min-height:20px;margin:6px 0}
.rec-note{font-size:12px;opacity:.65;margin-top:10px}
.rec-mis{font-size:14px;border-top:1px solid rgba(128,128,128,.25);padding:8px 0}
/* live session (Tarteel-style full screen) */
.rec-top{display:flex;align-items:center;gap:10px;padding:12px 14px;border-bottom:1px solid rgba(212,175,55,.18)}
.rec-top .t{flex:1;text-align:center;font-size:14px;opacity:.85}
.rec-x{background:none;border:0;color:#e9dfc8;font-size:20px;cursor:pointer;padding:4px 8px}
.rec-chip{background:rgba(212,175,55,.14);border:1px solid rgba(212,175,55,.35);color:#e8c36a;border-radius:999px;padding:4px 10px;font-size:12px}
.rec-stage{flex:1;overflow:auto;display:flex;flex-direction:column;justify-content:center;padding:18px 20px}
.rec-prev{font-family:'KFGQPC Hafs','Amiri',serif;font-size:19px;direction:rtl;text-align:center;opacity:.5;margin-bottom:14px}
.rec-ayah{font-family:'KFGQPC Hafs','Amiri',serif;font-size:30px;line-height:2.3;direction:rtl;text-align:center;margin:8px 0}
.rec-w{padding:0 3px;border-radius:8px;transition:color .2s,background .2s}
.rec-w.dim{opacity:.42}
.rec-w.ghost{color:transparent;background:rgba(244,236,217,.10);user-select:none}
.rec-w.cur{box-shadow:0 3px 0 0 #d4af37;animation:recPulse 1.1s infinite}
@keyframes recPulse{0%,100%{box-shadow:0 3px 0 0 rgba(212,175,55,.35)}50%{box-shadow:0 3px 0 0 #d4af37}}
.rec-w.ok{color:#9be3b4}.rec-w.vowel{color:#e8c36a}.rec-w.wrong{color:#ff9b8a;background:rgba(214,69,48,.20)}
.rec-w.unsure{color:#93a49a}.rec-w.missed{color:#f0a35e;background:rgba(217,119,6,.16)}
.rec-panel{padding:12px 16px 18px;display:flex;flex-direction:column;align-items:center;gap:10px;border-top:1px solid rgba(212,175,55,.18)}
.rec-msg2{font-size:14px;min-height:20px;text-align:center;opacity:.92}
.rec-meter2{height:6px;border-radius:3px;background:rgba(244,236,217,.14);overflow:hidden;width:min(420px,80%)}.rec-meter2>i{display:block;height:100%;width:0;background:#d4af37;transition:width .08s}
.rec-microw{display:flex;align-items:center;gap:18px}
.rec-mic{width:70px;height:70px;border-radius:50%;border:0;background:#d4af37;color:#221a08;font-size:26px;cursor:pointer;box-shadow:0 0 0 0 rgba(212,175,55,.5);animation:recRing 1.6s infinite}
@keyframes recRing{0%{box-shadow:0 0 0 0 rgba(212,175,55,.45)}100%{box-shadow:0 0 0 22px rgba(212,175,55,0)}}
.rec-side{background:none;border:1px solid rgba(244,236,217,.25);color:#e9dfc8;border-radius:10px;padding:8px 12px;font-size:13px;cursor:pointer}
.rec-flash{position:absolute;inset:0;background:rgba(60,180,110,.25);pointer-events:none;opacity:0;transition:opacity .25s}
.rec-flash.on{opacity:1}`;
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
    const st = { s: surahN || 1, a: ayahN || 1, mode: 'follow', abort: null, engine: null, native: null, heard: '', wrongSet: {}, done: false };
    window.__recState = st;
    renderSetup(st);
  }
  function close() {
    const st = window.__recState;
    if (st) {
      st.done = true;
      if (st.abort) st.abort.abort();
      if (st.native) { try { st.native.cancel(); } catch (e) { /* ok */ } }
      (st._ls || []).forEach((h) => { try { Promise.resolve(h).then((x) => x && x.remove && x.remove()); } catch (e) { /* ok */ } });
    }
    const ov = document.getElementById('recOv'); if (ov) ov.remove();
  }
  const body = () => document.getElementById('recBody');

  function renderSetup(st) {
    const sur = QURAN_DATA.surahs[st.s - 1];
    body().innerHTML = `
      <h3>${T('تسميع بالصوت', 'Recite & check')}</h3>
      <div class="rec-sub">${T('اقرأ والتطبيق يتابعك كلمة كلمة لايف، زي ترتيل. على أندرويد بس بنطلب إذن الميكروفون، وعلى الويب بيشتغل على جهازك بعد تحميل مرة واحدة.', 'Recite and SalahNest follows you word by word, live, like Tarteel. On Android it only asks for the microphone; on the web it runs on your device after a one-time download.')}</div>
      <div class="rec-row"><label>${T('السورة', 'Surah')} <select id="recS">${surahOptions(st.s)}</select></label>
        <label>${T('من آية', 'From ayah')} <input id="recA" type="number" min="1" max="${sur.ayahs.length}" value="${st.a}" style="width:70px"></label></div>
      <div class="rec-row"><label>${T('الوضع', 'Mode')} <select id="recM">
        <option value="follow"${st.mode === 'follow' ? ' selected' : ''}>${T('الآية ظاهرة (متابعة)', 'Ayah visible (follow)')}</option>
        <option value="memorize"${st.mode === 'memorize' ? ' selected' : ''}>${T('من الحفظ (الكلمات مخفية)', 'From memory (words hidden)')}</option>
        <option value="next"${st.mode === 'next' ? ' selected' : ''}>${T('الآية التالية (اعرض السابقة بس)', 'Next ayah (previous shown only)')}</option></select></label></div>
      <div class="rec-row"><button class="rec-btn" id="recGo">${T('ابدأ التسميع', 'Start')}</button>
        <button class="rec-btn sec" id="recMis">${T('أخطائي', 'My mistakes')} (${loadMist().length})</button>
        <button class="rec-btn sec" id="recX">${T('إغلاق', 'Close')}</button></div>
      <div class="rec-note">${T('آلي وممكن يغلط، ومبيحكمش على طول المد ولا أحكام التجويد. مش بديل عن شيخ.', 'Automatic and can be wrong. It does not judge madd length or tajweed rules. Not a substitute for a teacher.')}</div>`;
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

  /* ── session start: microphone first (like Tarteel), then an engine ── */
  async function startSession(st) {
    st.abort = new AbortController(); st.done = false;
    body().innerHTML = `<h3>${T('التسميع', 'Recitation check')}</h3>
      <div class="rec-msg" id="recMsg">${T('بنجهّز الميكروفون…', 'Preparing the microphone…')}</div>`;
    const mic = await ensureMic();
    if (!document.getElementById('recMsg')) return;
    if (mic !== 'ok') {
      body().innerHTML = `<h3>${T('إذن الميكروفون', 'Microphone permission')}</h3>
        <div class="rec-sub">${mic === 'denied'
          ? T('التسميع محتاج يسمع صوتك، زي ترتيل بالظبط — اضغط "سماح" ووافق على إذن الميكروفون. لو رفضته قبل كده، فعّله من إعدادات التطبيق في جهازك.', 'Recitation needs to hear you, exactly like Tarteel — tap "Allow" and accept the microphone permission. If you refused it before, enable it in the app settings on your device.')
          : T('مفيش ميكروفون متاح على الجهاز ده.', 'No microphone is available on this device.')}</div>
        <div class="rec-row"><button class="rec-btn" id="recMicGo">${T('سماح', 'Allow')}</button>
        <button class="rec-btn sec" id="recMicX">${T('رجوع', 'Back')}</button></div>`;
      document.getElementById('recMicGo').onclick = () => startSession(st);
      document.getElementById('recMicX').onclick = () => renderSetup(st);
      return;
    }
    st.native = nativeAsr();
    if (st.native) {
      try {
        const av = await st.native.available();
        if (!av || av.available === false) st.native = null;
      } catch (e) { st.native = null; }
    }
    if (!st.native) {
      // web/desktop path: make sure the on-device model is ready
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
      st.engine = 'whisper';
    } else {
      st.engine = 'native';
    }
    if (!document.getElementById('recOv')) return;
    openLive(st);
  }

  /* ── live session screen ── */
  function openLive(st) {
    const ov = document.getElementById('recOv');
    ov.className = 'rec-ov live';
    ov.innerHTML = `
      <div class="rec-top"><button class="rec-x" id="recX3" aria-label="Close">✕</button>
        <span class="t" id="recWhere"></span><span class="rec-chip" id="recMode"></span></div>
      <div class="rec-stage"><div class="rec-prev" id="recPrev"></div><div class="rec-ayah" id="recText"></div></div>
      <div class="rec-flash" id="recFlash"></div>
      <div class="rec-panel">
        <div class="rec-msg2" id="recMsg"></div>
        <div class="rec-meter2"><i id="recLvl"></i></div>
        <div class="rec-microw">
          <button class="rec-side" id="recHint">${T('أظهر الكلمة', 'Reveal word')}</button>
          <button class="rec-mic" id="recStop" aria-label="${T('إيقاف وتصحيح', 'Stop and check')}">■</button>
          <button class="rec-side" id="recSkip">${T('تخطي', 'Skip')}</button>
        </div></div>`;
    document.getElementById('recX3').onclick = close;
    document.getElementById('recStop').onclick = () => finishAyah(st);
    document.getElementById('recSkip').onclick = () => { st.skip = true; finishAyah(st); };
    document.getElementById('recHint').onclick = () => revealOne(st);
    beginAyah(st);
  }

  function stopEngines(st) {
    st.done = true;
    if (st.abort) st.abort.abort();
    if (st.native && st.nativeOn) { st.nativeOn = false; try { st.native.stop(); } catch (e) { /* ok */ } }
  }

  /* The bundled text keeps the basmala inside ayah 1 of most surahs; the
     matcher drops it when the reciter starts straight at the ayah. Show the
     same word list the matcher scores, or the colours land on wrong words. */
  function displayWords(exp, heard) {
    let ws = window.PTRecitation.words(exp);
    const sk = window.PTRecitation.skeleton;
    if (ws.length > 4 && sk(ws[0]) === 'بسم' && sk(ws[1]) === 'الله' && sk(ws[2]) === 'الرحمن') {
      const g = window.PTRecitation.words(heard || '');
      const first = g.length ? sk(g[0]) : '';
      if (first.slice(0, 3) !== 'بسم') ws = ws.slice(4);
    }
    return ws;
  }

  function beginAyah(st) {
    const sur = QURAN_DATA.surahs[st.s - 1];
    if (st.a > sur.ayahs.length) {
      stopEngines(st);
      const stg = document.querySelector('#recOv .rec-stage');
      if (stg) stg.innerHTML = `<div class="rec-ayah" style="font-size:24px">${T('خلصت السورة ✓', 'Surah finished ✓')}</div>`;
      document.getElementById('recMsg').textContent = '';
      return;
    }
    st.heard = ''; st.wrongSet = {}; st.done = false; st.skip = false; st.hinted = {};
    document.getElementById('recWhere').textContent = `${isAr() ? sur.ar : sur.en} · ${T('آية', 'ayah')} ${isAr() ? arNumS(st.a) : st.a}/${isAr() ? arNumS(sur.ayahs.length) : sur.ayahs.length}`;
    document.getElementById('recMode').textContent = st.engine === 'native' ? T('لايف', 'Live') : T('على جهازك', 'On-device');
    document.getElementById('recPrev').textContent = (st.mode === 'next' && st.a > 1) ? sur.ayahs[st.a - 2].ar : '';
    renderLive(st);
    document.getElementById('recMsg').textContent = T('اقرأ… الكلمات هتنوّر وهي بتتقال.', 'Recite… the words light up as you say them.');
    if (st.engine === 'native') startNative(st); else startWhisper(st);
  }

  /* live paint: color what was heard, ghost what is still ahead */
  function renderLive(st) {
    const el = document.getElementById('recText'); if (!el) return;
    const exp = QURAN_DATA.surahs[st.s - 1].ayahs[st.a - 1].ar;
    const words = displayWords(exp, st.heard);
    const res = window.PTRecitation.align(exp, st.heard || '');
    let lastFixed = -1;
    res.words.forEach((w, i) => { if (w.status === 'ok' || w.status === 'vowel' || w.status === 'wrong' || w.status === 'missed') lastFixed = i; });
    const hide = st.mode !== 'follow';
    const html = words.map((w, i) => {
      const r = res.words[i];
      if (i > lastFixed) {
        const cls = i === lastFixed + 1 ? 'cur' : '';
        return `<span class="rec-w ${hide ? 'ghost hide' : 'dim'} ${cls}">${esc(w)}</span>`;
      }
      if (r.status === 'wrong' && !st.wrongSet[i]) {
        st.wrongSet[i] = 1;
        try { if (navigator.vibrate) navigator.vibrate(70); } catch (e) { /* no haptics */ }
      }
      return `<span class="rec-w ${r.status}" title="${r.heard ? esc(r.heard) : ''}">${esc(w)}</span>`;
    }).join(' ');
    el.innerHTML = html;
    if (!st.done && res.complete && words.length) {
      st.done = true;
      clearMist(st.s, st.a);
      try { if (navigator.vibrate) navigator.vibrate([30, 60, 30]); } catch (e) { /* ok */ }
      const fl = document.getElementById('recFlash'); if (fl) { fl.classList.add('on'); setTimeout(() => fl.classList.remove('on'), 500); }
      document.getElementById('recMsg').textContent = T('تلاوة سليمة ✓', 'Clean recitation ✓');
      stopEngines(st);
      setTimeout(() => { if (!window.__recState) return; st.a++; if (document.getElementById('recText')) beginAyah(st); }, 1100);
    }
  }

  function revealOne(st) {
    const exp = QURAN_DATA.surahs[st.s - 1].ayahs[st.a - 1].ar;
    const res = window.PTRecitation.align(exp, st.heard || '');
    let lastFixed = -1;
    res.words.forEach((w, i) => { if (w.status === 'ok' || w.status === 'vowel' || w.status === 'wrong' || w.status === 'missed') lastFixed = i; });
    const idx = lastFixed + 1;
    if (idx >= res.words.length) return;
    st.hinted[idx] = 1;
    // reveal it (counted as recited) so the session can move on
    const words = displayWords(exp, st.heard);
    st.heard = (st.heard ? st.heard + ' ' : '') + words[idx];
    renderLive(st);
  }

  /* ── engine: native Android recognizer (live partials) ── */
  async function startNative(st) {
    const p = st.native;
    st.nativeOn = true;
    // drop the previous ayah's listeners before adding new ones
    (st._ls || []).forEach((h) => { try { Promise.resolve(h).then((x) => x && x.remove && x.remove()); } catch (e) { /* ok */ } });
    st._ls = [];
    let finals = [], partial = '';
    const sync = () => { st.heard = (finals.join(' ') + ' ' + partial).trim(); if (!st.done) renderLive(st); };
    st._ls = [
      p.addListener('partial', (d) => { if (st.done) return; partial = (d && d.text) || ''; sync(); }),
      p.addListener('final', (d) => { if (st.done) return; if (d && d.text) finals.push(d.text); partial = ''; sync(); }),
      p.addListener('level', (d) => {
        const l = document.getElementById('recLvl');
        if (l && d && typeof d.db === 'number') l.style.width = Math.min(100, Math.max(0, (d.db + 2) * 10)) + '%';
      }),
      p.addListener('error', async () => {
        if (st.done) return;
        // fatal native failure: fall back to the on-device whisper engine
        st.nativeOn = false; st.engine = 'whisper'; st.done = true;
        const m = document.getElementById('recMsg');
        if (m) m.textContent = T('التعرّف اللايف مش متاح، بنحوّل للوضع المحلي…', 'Live recognition is unavailable, switching to the on-device mode…');
        try { await loadAsr(); st.done = false; startWhisper(st); }
        catch (e) { if (m) m.textContent = T('تعذّر تشغيل التسميع على الجهاز ده.', 'Recitation could not start on this device.'); }
      }),
    ];
    try { await p.start(); }
    catch (e) {
      st.nativeOn = false; st.engine = 'whisper';
      try { await loadAsr(); startWhisper(st); }
      catch (e2) {
        const m = document.getElementById('recMsg');
        if (m) m.textContent = T('تعذّر تشغيل التسميع على الجهاز ده.', 'Recitation could not start on this device.');
      }
    }
  }

  /* ── engine: on-device whisper, transcribing chunks as they arrive ── */
  async function startWhisper(st) {
    st.abort = new AbortController();
    let asr;
    try { asr = await loadAsr(); } catch (e) { return; }
    const queue = [];
    let pumping = true;
    const pump = (async () => {
      while (pumping) {
        const c = queue.shift();
        if (!c) { await sleep(150); continue; }
        try {
          const out = await asr(c, {});
          if (st.done) continue;
          const txt = (out && out.text) || '';
          if (txt.trim()) { st.heard = (st.heard ? st.heard + ' ' : '') + txt.trim(); renderLive(st); }
        } catch (e) { /* skip a bad chunk, keep listening */ }
      }
    })();
    let rec;
    try {
      rec = await streamRecorder({
        onLevel: (r) => { const l = document.getElementById('recLvl'); if (l) l.style.width = Math.min(100, r * 900) + '%'; },
        onChunk: (c) => queue.push(c),
        shouldStop: () => st.done,
        signal: st.abort.signal,
      });
    } catch (e) {
      const m = document.getElementById('recMsg');
      if (m) m.textContent = T('مفيش إذن للميكروفون. فعّله من إعدادات الجهاز وجرّب تاني.', 'Microphone permission is off. Enable it in device settings and try again.');
      pumping = false; return;
    }
    // drain the queue so the last words are scored too
    while (queue.length) await sleep(200);
    pumping = false; await pump;
    if (window.__PT_TEST) window.__lastRec = rec;
    if (!document.getElementById('recOv')) { pumping = false; return; }
    if (st.skip) { st.a++; st.done = false; beginAyah(st); return; }
    if (st.done) return; // completed mid-stream; advance already scheduled
    scoreFinal(st);
  }

  /* ── manual stop (or silence timeout): score the whole ayah ── */
  async function finishAyah(st) {
    if (st.done && st.engine === 'native') { /* already completing */ }
    if (st.engine === 'native') {
      st.done = true;
      if (st.native && st.nativeOn) { st.nativeOn = false; try { st.native.stop(); } catch (e) { /* ok */ } }
      // give the recognizer a beat to flush its last final
      await sleep(500);
      if (!document.getElementById('recText')) return;
      if (st.skip) { st.a++; st.done = false; beginAyah(st); return; }
      scoreFinal(st);
    } else {
      // recorder resolves on abort; startWhisper's tail scores (or skips)
      if (st.abort) st.abort.abort();
    }
  }

  function scoreFinal(st) {
    if (!document.getElementById('recText')) return;
    st.done = true;
    const exp = QURAN_DATA.surahs[st.s - 1].ayahs[st.a - 1].ar;
    const res = window.PTRecitation.align(exp, st.heard || '');
    const el = document.getElementById('recText');
    el.innerHTML = displayWords(exp, st.heard).map((w, i) => {
      const r = res.words[i];
      return `<span class="rec-w ${r.status}" title="${r.heard ? esc(r.heard) : ''}">${esc(w)}</span>`;
    }).join(' ');
    logMistakes(st.s, st.a, res);
    const bad = res.words.filter((w) => w.status === 'wrong' || w.status === 'missed').length;
    const soft = res.words.filter((w) => w.status === 'vowel').length;
    const unsure = res.words.filter((w) => w.status === 'unsure').length;
    if (!bad && res.extra.length === 0) clearMist(st.s, st.a);
    document.getElementById('recMsg').innerHTML = (bad ? T(`${bad} كلمة محتاجة مراجعة (أحمر: غلط، برتقالي: ناقصة).`, `${bad} word(s) to review (red: wrong, orange: skipped).`)
      : T('تلاوة سليمة ✓', 'Clean recitation ✓')) + (soft ? ' ' + T(`(${soft} تنبيه على التشكيل)`, `(${soft} vowel hint(s))`) : '') + (unsure ? ' ' + T(`(${unsure} كلمة مسمعتهاش بوضوح)`, `(${unsure} word(s) not heard clearly)`) : '');
    document.getElementById('recMsg').title = st.heard || '';
    const mic = document.getElementById('recStop');
    mic.textContent = bad ? '↻' : '→';
    mic.setAttribute('aria-label', bad ? T('أعد الآية', 'Repeat ayah') : T('الآية اللي بعدها', 'Next ayah'));
    mic.onclick = () => { if (!bad) st.a++; st.done = false; beginAyah(st); };
    document.getElementById('recSkip').onclick = () => { st.a++; st.done = false; beginAyah(st); };
  }

  window.PTRecitationUI = { ensureStyle: injectStyle, open, close, modelId: MODEL_ID, loadAsr, _mistakes: loadMist };
})();
