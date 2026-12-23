'use strict';
/* On-device Tilawa Lite recitation. Tracker highlights are not a correctness grade. */
(function () {
  const BASE = new URL('js/vendor/tilawa/', document.baseURI);
  const MIST_KEY = 'ptrec-mistakes-tilawa-v1'; // keep earlier engine's history untouched
  const ACTIVE = (st) => window.__recState === st;
  const $ = (id) => document.getElementById(id);
  const isAr = () => (typeof S !== 'undefined' && S.lang === 'ar');
  const T = (ar, en) => (isAr() ? ar : en);
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const arNumS = (n) => String(n).replace(/\d/g, (d) => '٠١٢٣٤٥٦٧٨٩'[d]);
  const num = (n) => isAr() ? arNumS(n) : n;
  const loadMist = () => {
    try {
      const data = JSON.parse(localStorage.getItem(MIST_KEY) || '[]');
      return Array.isArray(data) ? data.filter((row) => row && Number.isInteger(row.s) && row.s >= 1 && row.s <= 114 &&
        Number.isInteger(row.a) && row.a > 0 && Array.isArray(row.words)) : [];
    } catch (e) { return []; }
  };

  let engine, references, libPromise;
  const loadLib = () => {
    if (!libPromise) libPromise = import(new URL('tilawa.mjs', BASE).href).catch((e) => { libPromise = null; throw e; });
    return libPromise;
  };
  async function getEngine(lib, st) {
    if (engine) return engine;
    const response = await fetch(new URL('ref-v3.json', BASE), {signal: st.abort.signal});
    if (!response.ok) throw new Error('reference');
    const reference = await response.json();
    // Display exact indexed words from the same verified, packaged reference,
    // including the correct number of slots when an ayah starts after basmala.
    const index = new Map(reference.ayahs.map(({s, a, w}) => [`${s}:${a}`, w]));
    const instance = await lib.createTilawa({
      tier: 'lite', models: 'v3', reference,
      providers: ['wasm'], threads: 1, wasmPaths: BASE.href,
      telemetry: false, signal: st.abort.signal,
      storage: lib.cacheStorage('salahnest-tilawa-v1'),
      onProgress: ({stage, fraction}) => {
        if (!ACTIVE(st)) return;
        if (stage === 'model') $('recProg').style.width = `${Math.round(fraction * 100)}%`;
        if (stage === 'warmup') $('recMsg').textContent = T('بنجهّز النموذج على جهازك…', 'Starting the on-device model…');
      },
    });
    if (!ACTIVE(st)) { await instance.dispose(); return null; }
    references = index;
    return (engine = instance);
  }

  /* ── UI ── */
  function injectStyle() {
    if (document.getElementById('recStyle')) return;
    const st = document.createElement('style'); st.id = 'recStyle';
    st.textContent = `
.rec-ov{position:fixed;inset:0;z-index:9000;background:#0b1611;color:#f2ead8;display:flex;align-items:center;justify-content:center;padding:12px}
.rec-ov.live{display:block;padding:0}
.rec-live-layout{height:100%;display:flex;flex-direction:column;padding-block:env(safe-area-inset-top) env(safe-area-inset-bottom)}
.rec-box{background:var(--card,#fff);color:var(--text,#111);border-radius:16px;max-width:640px;width:100%;max-height:92vh;overflow:auto;padding:18px;box-shadow:0 12px 40px rgba(0,0,0,.35)}
.rec-ov[dir=rtl]{font-family:var(--font-ar,sans-serif)}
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
.rec-w.followed{color:#f2ead8;text-decoration:underline;text-decoration-color:#d4af37;text-underline-offset:.22em}.rec-w.vowel{color:#e8c36a}.rec-w.added,.rec-w.wrong{color:#b23424;background:rgba(214,69,48,.20)}
.rec-w.unsure{color:#93a49a}.rec-w.missed{color:#9b4504;background:rgba(217,119,6,.16)}
.rec-follow-note{font-size:12px;line-height:1.4;color:#d8c994;text-align:center;margin:0}.rec-retry{margin:12px 0 8px;padding:10px 12px;border:1px solid rgba(128,128,128,.3);border-radius:10px;font-size:14px}.rec-retry p{margin:4px 0}.rec-option{display:flex;align-items:start;gap:8px;font-size:14px}.rec-option input{accent-color:var(--accent,#1a7f5a)}
.rec-panel{padding:12px 16px 18px;display:flex;flex-direction:column;align-items:center;gap:10px;border-top:1px solid rgba(212,175,55,.18)}
.rec-msg2{font-size:14px;min-height:20px;text-align:center;opacity:.92}
.rec-meter2{height:6px;border-radius:3px;background:rgba(244,236,217,.14);overflow:hidden;width:min(420px,80%)}.rec-meter2>i{display:block;height:100%;width:0;background:#d4af37;transition:width .08s}
.rec-microw{display:flex;align-items:center;gap:18px}
.rec-mic{width:70px;height:70px;border-radius:50%;border:0;background:#d4af37;color:#221a08;font-size:26px;cursor:pointer;box-shadow:0 0 0 0 rgba(212,175,55,.5);animation:recRing 1.6s infinite}
@keyframes recRing{0%{box-shadow:0 0 0 0 rgba(212,175,55,.45)}100%{box-shadow:0 0 0 22px rgba(212,175,55,0)}}
.rec-side{background:none;border:1px solid rgba(244,236,217,.25);color:#e9dfc8;border-radius:10px;padding:8px 12px;font-size:13px;cursor:pointer}
@media (prefers-reduced-motion:reduce){.rec-mic,.rec-w,.rec-meter2>i{animation:none;transition:none}}`;
    document.head.appendChild(st);
  }


  function open(surahN, ayahN) {
    if (typeof QURAN_DATA === 'undefined' || !QURAN_DATA) { if (window.showToast) showToast(T('نص القرآن لسه بيتحمّل…', 'Quran text still loading…')); return; }
    injectStyle(); close();
    const ov = document.createElement('div'); ov.className = 'rec-ov'; ov.id = 'recOv'; ov.dir = isAr() ? 'rtl' : 'ltr';
    ov.innerHTML = `<div class="rec-box" role="dialog" aria-modal="true" aria-label="${T('تسميع', 'Recitation check')}"><div id="recBody"></div></div>`;
    ov.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') { e.stopPropagation(); close(); }
      if (e.key !== 'Tab') return;
      const items = [...ov.querySelectorAll('button:not(:disabled), input:not(:disabled), select:not(:disabled)')];
      if (!items.length) return;
      const edge = e.shiftKey ? items[0] : items.at(-1);
      if (document.activeElement === edge || !ov.contains(document.activeElement)) {
        e.preventDefault(); (e.shiftKey ? items.at(-1) : items[0]).focus();
      }
    });
    ov.addEventListener('click', (e) => { if (e.target === ov) close(); });
    document.body.appendChild(ov);
    const st = { s: surahN || 1, a: ayahN || 1, mode: 'follow', showReviewHints: false, opener: document.activeElement };
    window.__recState = st;
    renderSetup(st);
    loadLib().then((lib) => { st.lib = lib; }).catch(() => {});
  }
  function close() {
    const st = window.__recState;
    window.__recState = null;
    if (st) {
      st.abort?.abort();
      st.prepared?.release();
      st.session?.dispose();
      st.mic?.stop().catch(() => {});
    }
    document.getElementById('recOv')?.remove();
    st?.opener?.focus();
  }
  const body = () => document.getElementById('recBody');

  function renderSetup(st) {
    const sur = QURAN_DATA.surahs[st.s - 1];
    body().innerHTML = `
      <h3 id="recHead"></h3><div class="rec-sub" id="recIntro"></div>
      <div class="rec-row"><label><span id="recSLabel"></span> <select id="recS"></select></label>
        <label><span id="recALabel"></span> <input id="recA" type="number" min="1" style="width:70px"></label></div>
      <div class="rec-row"><label><span id="recMLabel"></span> <select id="recM"></select></label></div>
      <label class="rec-option"><input type="checkbox" id="recReviewHints"><span id="recHintsLabel"></span></label>
      <div class="rec-row"><button class="rec-btn" id="recGo"></button>
        <button class="rec-btn sec" id="recMis"></button><button class="rec-btn sec" id="recX"></button></div>
      <div class="rec-note" id="recNote"></div>`;
    const text = (id, ar, en) => { $(id).textContent = T(ar, en); };
    text('recHead', 'تسميع القرآن بالصوت', 'Quran recitation');
    text('recIntro', 'اختار سورة وآية وابدأ القراءة. صلاة نست يتابع الكلمات بصوتك على جهازك من غير ما يرفع التسجيل.', 'Choose a surah and starting ayah, then recite. SalahNest follows on your device without uploading your audio.');
    text('recSLabel', 'السورة', 'Surah');
    text('recALabel', 'من آية', 'From ayah');
    text('recMLabel', 'الوضع', 'Mode');
    text('recHintsLabel', 'اقترح آيات أعيدها لو التتبّع مش أكيد (من غير تسجيل أخطاء)', 'Suggest ayahs to retry if the check is unsure (not saved as mistakes)');
    text('recGo', 'ابدأ التسميع', 'Start');
    $('recMis').textContent = `${T('أخطائي', 'My mistakes')} (${loadMist().length})`;
    text('recX', 'إغلاق', 'Close');
    text('recNote', 'آلي وممكن يغلط، ومبيحكمش على طول المد ولا أحكام التجويد. مش بديل عن شيخ.', 'Automatic and can be wrong. It does not judge madd length or tajweed rules. Not a substitute for a teacher.');
    const option = (value, title) => {
      const node = document.createElement('option');
      node.value = value;
      node.textContent = title;
      return node;
    };
    $('recS').append(...QURAN_DATA.surahs.map(s => option(String(s.n), `${s.n}. ${isAr() ? s.ar : s.en}`)));
    $('recS').value = String(st.s);
    $('recA').max = String(sur.ayahs.length);
    $('recA').value = String(st.a);
    $('recM').append(option('follow', T('الآية ظاهرة (متابعة)', 'Ayah visible (follow)')),
      option('memorize', T('من الحفظ (الكلمات مخفية)', 'From memory (words hidden)')),
      option('next', T('الآية التالية (اعرض السابقة بس)', 'Next ayah (previous shown only)')));
    $('recM').value = st.mode;
    $('recReviewHints').checked = st.showReviewHints;
    $('recS').onchange = () => {
      st.s = +$('recS').value; st.a = 1;
      $('recA').max = QURAN_DATA.surahs[st.s - 1].ayahs.length;
      $('recA').value = 1;
    };
    $('recReviewHints').onchange = () => { st.showReviewHints = $('recReviewHints').checked; };
    $('recGo').onclick = () => { st.s = +$('recS').value; st.a = Math.max(1, Math.min(Math.trunc(+$('recA').value) || 1, QURAN_DATA.surahs[st.s - 1].ayahs.length)); st.mode = $('recM').value; startSession(st); };
    $('recMis').onclick = () => renderMistakes(st);
    $('recX').onclick = close;
    $('recS').focus();
  }

  function renderMistakes(st) {
    const all = loadMist().slice().reverse();
    const panel = body();
    const element = (tag, className, text) => {
      const node = document.createElement(tag);
      if (className) node.className = className;
      if (text !== undefined) node.textContent = text;
      return node;
    };
    const heading = element('h3', '', T('أخطائي', 'My mistakes'));
    panel.replaceChildren(heading);
    if (!all.length) panel.append(element('div', 'rec-sub', T('لا توجد أخطاء مسجلة.', 'No mistakes recorded.')));
    for (const m of all) {
      const sur = QURAN_DATA.surahs[m.s - 1];
      if (!sur || m.a > sur.ayahs.length) continue;
      const row = element('div', 'rec-mis');
      row.append(element('b', '', `${isAr() ? sur.ar : sur.en} · ${T('آية', 'ayah')} ${m.a}`), element('br'));
      for (const w of m.words) {
        if (!w || typeof w.word !== 'string' || typeof w.status !== 'string') continue;
        const status = ['followed', 'vowel', 'added', 'wrong', 'unsure', 'missed'].includes(w.status) ? w.status : 'unsure';
        const word = element('span', `rec-w ${status}`, w.word);
        word.dir = 'rtl';
        row.append(word, ' ', element('small', '', label(status)), ' ');
      }
      const retryRow = element('div');
      const retry = element('button', 'rec-btn sec', T('أعد المحاولة', 'Practise again'));
      retry.type = 'button';
      retry.onclick = () => { st.s = m.s; st.a = m.a; st.mode = 'memorize'; startSession(st); };
      retryRow.append(retry);
      row.append(retryRow);
      panel.append(row);
    }
    const actions = element('div', 'rec-row');
    const back = element('button', 'rec-btn sec', T('رجوع', 'Back'));
    back.id = 'recBack';
    back.type = 'button';
    back.onclick = () => renderSetup(st);
    actions.append(back);
    panel.append(actions);
    back.focus();
  }

  async function startSession(st) {
    st.abort?.abort();
    const abort = st.abort = new AbortController();
    body().innerHTML = `<h3>${T('التسميع', 'Recitation')}</h3>
      <div class="rec-msg" id="recMsg" role="status">${T('بنجهّز الميكروفون…', 'Preparing the microphone…')}</div>
      <div class="rec-meter" aria-hidden="true"><i id="recProg"></i></div>
      <button class="rec-btn sec" id="recCancel">${T('إلغاء', 'Cancel')}</button>`;
    $('recCancel').onclick = close;
    $('recCancel').focus();
    let stage = 'model';
    try {
      // Warm the import in setup so normal starts can prepare the audio context
      // on the click itself. If it isn't ready yet, the SDK still requests mic.
      const lib = st.lib || await loadLib();
      if (!ACTIVE(st) || abort.signal.aborted) return;
      stage = 'mic';
      st.prepared = lib.prepareMicrophone();
      await st.prepared.stream;
      if (!ACTIVE(st) || abort.signal.aborted) return;
      stage = 'model';
      $('recMsg').textContent = T('أول مرة بننزّل نموذج التلاوة (حوالي ٢٥ ميجا).', 'The first session downloads the recitation model (about 25 MB).');
      const tilawa = await getEngine(lib, st);
      if (!tilawa || !ACTIVE(st) || abort.signal.aborted) return;
      st.wordsAt = (a) => references.get(`${st.s}:${a}`) || [];
      st.to = QURAN_DATA.surahs[st.s - 1].ayahs.length;
      st.feedback = window.PTTilawaFeedback.create(st.s, st.a, st.to, st.wordsAt);
      st.hints = new Set(); st.finishing = false;
      st.session = tilawa.startMemorization({surah: st.s, fromAyah: st.a, toAyah: st.to}, {
        countSelfCorrections: false,
        minConfidence: window.PTTilawaFeedback.MIN_CONFIDENCE,
      });
      stage = 'mic';
      openLive(st);
      st.session.subscribe((e) => {
        if (!ACTIVE(st) || !st.feedback.apply(e)) return;
        renderLive(st);
      });
      const mic = await tilawa.listen(st.session, {
        prepared: st.prepared,
        onLevel(db) {
          if (!ACTIVE(st) || !st.session) return;
          st.feedback.observeAudio(st.session.now(), db);
          if ($('recLvl')) $('recLvl').style.width = `${Math.max(0, Math.min(100, (db + 60) * 2))}%`;
        },
        onError() { if (ACTIVE(st) && !st.finishing) fail(st, 'inference'); },
      });
      if (!ACTIVE(st) || abort.signal.aborted || st.session?.state !== 'active') { await mic.stop(); return; }
      st.mic = mic;
      $('recStop').disabled = false;
    } catch (e) {
      if (!ACTIVE(st) || abort.signal.aborted) return;
      fail(st, stage, e);
    }
  }

  function fail(st, stage, error) {
    st.abort?.abort();
    st.prepared?.release(); st.session?.dispose(); st.mic?.stop().catch(() => {});
    st.prepared = st.session = st.mic = null;
    const micDenied = error?.name === 'NotAllowedError' || error?.reason === 'denied';
    const message = stage === 'mic' ? (micDenied
      ? T('اسمح للميكروفون في إعدادات التطبيق أو المتصفح وجرّب تاني.', 'Allow the microphone in your app or browser settings and try again.')
      : T('مش قادرين نشغّل الميكروفون هنا. اتأكد إنه متاح وجرّب تاني.', 'The microphone could not start. Check that it is available and try again.'))
      : stage === 'model' ? T('النموذج مشتغلش. لو دي أول مرة اتأكد من الإنترنت وجرّب تاني.', 'The model did not start. If this is your first session, check your connection and try again.')
      : T('التسميع وقف قبل ما يخلّص. مسجّلناش أخطاء من المحاولة دي.', 'Recitation stopped unexpectedly. No mistakes from this attempt were saved.');
    resetBox();
    body().innerHTML = `<h3>${T('التسميع', 'Recitation')}</h3><p class="rec-msg" role="alert">${message}</p>
      <button class="rec-btn" id="recRetry">${T('رجوع', 'Back')}</button>`;
    $('recRetry').onclick = () => renderSetup(st);
    $('recRetry').focus();
  }

  function resetBox() {
    const ov = $('recOv');
    ov.className = 'rec-ov';
    if (!body()) ov.innerHTML = `<div class="rec-box" role="dialog" aria-modal="true" aria-label="${T('تسميع', 'Recitation')}"><div id="recBody"></div></div>`;
  }

  function openLive(st) {
    const ov = $('recOv');
    ov.className = 'rec-ov live';
    ov.innerHTML = `<div class="rec-live-layout" role="dialog" aria-modal="true" aria-label="${T('تسميع القرآن بالصوت', 'Quran recitation')}">
      <div class="rec-top"><button class="rec-x" id="recX3" aria-label="${T('إغلاق', 'Close')}">✕</button>
        <span class="t" id="recWhere"></span><span class="rec-chip">${T('على جهازك', 'On-device')}</span></div>
      <div class="rec-stage"><div class="rec-prev" id="recPrev"></div><div class="rec-ayah" id="recText"></div></div>
      <div class="rec-panel"><div class="rec-msg2" id="recMsg" role="status"></div>
        <p class="rec-follow-note">${T('الخط تحت الكلمة يبيّن مكان القراءة، مش معناها إن النطق اتراجع.', 'Underlining shows your place in the text. It does not mark words as correct.')}</p>
        <div class="rec-meter2" aria-hidden="true"><i id="recLvl"></i></div>
        <div class="rec-microw">
          <button class="rec-side" id="recHint">${T('أظهر الكلمة', 'Reveal word')}</button>
          <button class="rec-mic" id="recStop" disabled aria-label="${T('إنهاء ومراجعة', 'Finish and review')}">■</button>
        </div></div></div>`;
    $('recX3').onclick = close;
    $('recStop').onclick = () => finish(st);
    $('recHint').hidden = st.mode === 'follow';
    $('recHint').onclick = () => {
      const a = st.feedback.ayah;
      const i = st.wordsAt(a).findIndex((_, ix) => !st.feedback.status(a, ix) && !st.hints.has(`${a}:${ix}`));
      if (i >= 0) { st.hints.add(`${a}:${i}`); renderLive(st); }
    };
    renderLive(st);
    $('recX3').focus();
  }

  function renderLive(st) {
    const {ayah: a, tracking} = st.feedback;
    const sur = QURAN_DATA.surahs[st.s - 1];
    $('recWhere').textContent = `${isAr() ? sur.ar : sur.en} · ${T('آية', 'ayah')} ${num(a)}/${num(st.to)}`;
    $('recPrev').textContent = st.mode === 'next' && a > 1 ? st.wordsAt(a - 1).join(' ') : '';
    $('recText').innerHTML = st.wordsAt(a).map((w, i) => {
      const status = st.feedback.status(a, i);
      const hidden = !status && st.mode !== 'follow' && !st.hints.has(`${a}:${i}`);
      return `<span class="rec-w ${status || (hidden ? 'ghost' : 'dim')}"${hidden ? ' aria-hidden="true"' : ''}>${esc(w)}</span>`;
    }).join(' ');
    const message = st.finishing ? T('بنراجع اللي سمعناه…', 'Reviewing what we heard…') : tracking === 'ambiguous' || tracking === 'lost'
      ? T('مش متأكدين من المكان. كمّل القراءة.', 'Not sure of the position. Keep reciting.') : tracking === 'outside'
      ? T('ارجع للسورة اللي اخترتها.', 'Return to the surah you selected.') : T('اقرأ بصوتك عشان نتابع مكانك في الآية.', 'Recite aloud so the app can follow your place.');
    if ($('recMsg').textContent !== message) $('recMsg').textContent = message;
  }

  async function finish(st) {
    if (!st.mic || st.finishing) return;
    st.finishing = true;
    $('recStop').disabled = true;
    renderLive(st);
    try {
      await st.mic.stop();
      if (!ACTIVE(st)) return;
      const mistakes = st.feedback.results(st.session.mistakes());
      const review = st.feedback.review(mistakes, st.showReviewHints);
      st.session.dispose(); st.session = st.prepared = st.mic = null;
      if (mistakes.length) {
        const grouped = new Map();
        for (const {a, ...word} of mistakes) {
          if (!grouped.has(a)) grouped.set(a, []);
          grouped.get(a).push(word);
        }
        const history = loadMist().filter((x) => !(x.s === st.s && grouped.has(x.a)));
        for (const [a, words] of grouped) history.push({s: st.s, a, words, ts: Date.now()});
        try { localStorage.setItem(MIST_KEY, JSON.stringify(history.slice(-300))); } catch (e) { /* storage unavailable */ }
        try { navigator.vibrate?.(70); } catch (e) { /* haptics unavailable */ }
      }
      resetBox();
      body().innerHTML = `<h3>${T('مراجعة التسميع', 'Recitation review')}</h3>
        <p>${mistakes.length ? T('ملاحظات محتملة للمراجعة، مش حكم نهائي.', 'Possible mistakes to review, not a final judgment.') : review.locked
          ? T('مفيش أخطاء واضحة اتسجلت. ده مش معناه إن كل كلمة اتراجعت.', 'No clear mistakes were recorded. That does not mean every word was checked.')
          : T('مقدرناش نتابع مكانك في التلاوة بوضوح.', 'We could not follow your place clearly.')}</p>
        ${mistakes.map((m) => `<div class="rec-mis">${T('آية', 'Ayah')} ${num(m.a)} · <span dir="rtl" class="rec-w ${m.status}">${esc(m.word)}</span> · ${label(m.status)}</div>`).join('')}
        ${review.retry ? `<section class="rec-retry" aria-label="${T('إعادة المحاولة', 'Try again')}">
          ${review.incomplete ? `<strong>${T('في جزء من التلاوة مقدرناش نراجعه بثقة.', 'We could not check part of the recitation confidently.')}</strong>` : ''}
          ${review.ayahs.length ? `<p>${T('لو تحب، جرّب تقرأ من الآية دي تاني. الاقتراح مش خطأ ومش هيتسجل.', 'If you like, try again from one of these ayahs. These suggestions are not mistakes and are not saved.')}</p>
            <div class="rec-row">${review.ayahs.map((a) => `<button class="rec-btn sec" data-retry-ayah="${a}">${T('ابدأ من آية', 'Start at ayah')} ${num(a)}</button>`).join('')}</div>`
            : `<p>${T('لو فاتك جزء أو حابب تتأكد، جرّب تقرأه تاني بهدوء.', 'If you missed a part or want to double-check, try reciting that part again slowly.')}</p>`}
        </section>` : ''}
        <div class="rec-row"><button class="rec-btn" id="recAgain">${T('تسميع جديد', 'New session')}</button>
        <button class="rec-btn sec" id="recMyMistakes">${T('أخطائي', 'My mistakes')}</button>
        <button class="rec-btn sec" id="recDone">${T('إغلاق', 'Close')}</button></div>`;
      $('recAgain').onclick = () => renderSetup(st);
      body().querySelectorAll('[data-retry-ayah]').forEach((b) => { b.onclick = () => { st.a = +b.dataset.retryAyah; startSession(st); }; });
      $('recMyMistakes').onclick = () => renderMistakes(st);
      $('recDone').onclick = close;
      $('recAgain').focus();
    } catch (e) { if (ACTIVE(st)) fail(st, 'inference', e); }
  }

  function label(status) {
    return status === 'missed' ? T('تخطي محتمل هنا', 'Possible skip here') : status === 'added'
      ? T('إضافة محتملة هنا', 'Possible extra word here') : T('كلمة مختلفة محتملة', 'Possible different word');
  }

  document.querySelectorAll('[data-recitation-open]').forEach((b) => {
    b.addEventListener('click', () => open());
  });
  window.addEventListener('pagehide', () => { if (window.__recState) close(); });
  window.PTRecitationUI = { ensureStyle: injectStyle, open, close };
})();
