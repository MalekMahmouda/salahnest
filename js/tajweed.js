'use strict';
/* ═══ Tajweed hints (تنبيهات التجويد) — optional, on-device, free, offline after one download ═══
 * OFF by default; enabled from Settings → Recitation. When on, each recitation in
 * the Recite feature is ALSO analysed for tajweed: the tajweed-v2 acoustic model
 * (Hisnlabs/tajweed-v2, Apache-2.0) writes the recitation in the Quran phonetic
 * script, and the bundled rule engine (shared/tajweed-core.js, a JS port of the
 * model's imam.py) turns that into gentle per-word hints. Everything runs in the
 * app with onnxruntime-web WASM; audio never leaves the device. The 23 MB int8
 * model downloads once from Hugging Face's CDN and is cached (Cache API).
 * The expected phonetic script per ayah ships in data/tajweed/ (generated offline
 * with quran-transcript from the Tanzil Uthmani text; Hafs, one breath per ayah).
 *
 * Honest limits, told to the user too: hints are machine-made and approximate,
 * madd lengths within ±1 count are not flagged, and a teacher remains the reference.
 */
(function () {
  const MODEL_URL = 'https://huggingface.co/Hisnlabs/tajweed-v2/resolve/main/onnx/model-int8.onnx';
  const CACHE_NAME = 'salahnest-tajweed-v1';
  const VENDOR = 'js/vendor/asr/';
  const REFS = 'data/tajweed/';
  const LEAD = 6400; // 0.4 s of silence each end, as in inference.py
  const MODEL_MB = 23;
  // Quran phonetic script symbols, index-aligned with the model's 43 outputs (config.json)
  const PHONEMES = ['ء', 'ب', 'ت', 'ث', 'ج', 'ح', 'خ', 'د', 'ذ', 'ر', 'ز', 'س', 'ش', 'ص', 'ض', 'ط', 'ظ', 'ع', 'غ', 'ف', 'ق', 'ك', 'ل', 'م', 'ن', 'ه', 'و', 'ي', 'ا', 'ۦ', 'ۥ', 'َ', 'ُ', 'ِ', '۪', 'ـ', 'ٲ', 'ڇ', 'ں', '۾', 'ۜ', 'ؙ'];
  const MADD_NAME = {
    MonfaselMaddRule: ['المد المنفصل', 'munfasil madd'],
    MottaselMaddRule: ['المد المتصل', 'muttasil madd'],
    MottaselMaddPauseRule: ['المد المتصل وقفا', 'muttasil madd at a stop'],
    LazemMaddRule: ['المد اللازم', 'lazim madd'],
    AaredMaddRule: ['المد العارض للسكون', 'ʿarid madd'],
    LeenMaddRule: ['مد اللين', 'lin madd'],
  };
  const COUNTS_AR = { 2: 'حركتان', 4: '٤ حركات', 6: '٦ حركات' };

  const isAr = () => (typeof S !== 'undefined' && S.lang === 'ar');
  const T = (ar, en) => (isAr() ? ar : en);
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

  const enabled = () => (typeof S !== 'undefined' && !!(S.cfg && S.cfg.tajw));

  /* ── onnxruntime-web (separate small ESM bundle; same vendored wasm as the recitation ASR) ── */
  let ortP = null;
  function loadOrt() {
    if (ortP) return ortP;
    ortP = (async () => {
      let lib;
      try { lib = await import(new URL(VENDOR + 'ort.wasm.bundle.min.mjs', document.baseURI).href); }
      catch (e) { throw new Error('vendor-missing'); }
      lib.env.wasm.wasmPaths = {
        mjs: new URL(VENDOR + 'ort-wasm-simd-threaded.mjs', document.baseURI).href,
        wasm: new URL(VENDOR + 'ort-wasm-simd-threaded.wasm', document.baseURI).href,
      };
      lib.env.wasm.numThreads = 1; // no SharedArrayBuffer / cross-origin isolation needed
      return lib;
    })();
    ortP.catch(() => { ortP = null; });
    return ortP;
  }

  /* ── model + refs download with Cache-API persistence (offline afterwards) ── */
  async function cacheGet(url, asText) {
    try {
      const hit = await (await caches.open(CACHE_NAME)).match(url);
      if (hit) return asText ? hit.text() : hit.arrayBuffer();
    } catch (e) { /* Cache API unavailable (e.g. file://) — fall through to network */ }
    return null;
  }
  async function cachePut(url, body) {
    try { await (await caches.open(CACHE_NAME)).put(url, new Response(body, { headers: { 'Content-Type': 'application/octet-stream' } })); }
    catch (e) { /* quota or unsupported — the next session simply downloads again */ }
  }
  async function fetchBytes(url, onProgress) {
    const hit = await cacheGet(url, false);
    if (hit) return hit;
    const res = await fetch(url);
    if (!res.ok) throw new Error('download-failed');
    const total = +res.headers.get('content-length') || 0;
    let buf;
    if (res.body && res.body.getReader) {
      const reader = res.body.getReader();
      const parts = []; let loaded = 0;
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        parts.push(value); loaded += value.length;
        if (onProgress && total) onProgress(loaded, total);
      }
      buf = new Uint8Array(loaded);
      let o = 0; for (const p of parts) { buf.set(p, o); o += p.length; }
    } else {
      buf = new Uint8Array(await res.arrayBuffer());
    }
    await cachePut(url, buf.slice().buffer);
    return buf.buffer;
  }
  async function fetchText(url) {
    const hit = await cacheGet(url, true);
    if (hit !== null) return hit;
    const res = await fetch(url);
    if (!res.ok) throw new Error('refs-missing');
    const text = await res.text();
    await cachePut(url, text);
    return text;
  }

  let sessP = null;
  function loadSession(onProgress) {
    if (sessP) return sessP;
    sessP = (async () => {
      const ort = await loadOrt();
      const buf = await fetchBytes(MODEL_URL, onProgress);
      return ort.InferenceSession.create(buf, { executionProviders: ['wasm'] });
    })();
    sessP.catch(() => { sessP = null; });
    return sessP;
  }

  /* ── expected phonetic script per ayah (data/tajweed/, chunked ≤ 240 KB) ── */
  let manifestP = null;
  const chunkP = new Map();   // file -> Promise<text>
  const surahRefs = new Map(); // surah -> Map(ayah -> ref)
  function manifest() {
    if (!manifestP) manifestP = fetchText(REFS + 'manifest.json').then((t) => JSON.parse(t));
    manifestP.catch(() => { manifestP = null; });
    return manifestP;
  }
  function chunkText(file) {
    if (!chunkP.has(file)) chunkP.set(file, fetchText(REFS + file));
    return chunkP.get(file);
  }
  const expand = (j) => ({
    words: j.w, phonemes: j.p, spans: j.sp,
    units: j.u.map((u) => ({ s: u[0], e: u[1], kind: u[2], word: u[3], golden: u[4], allowed: u[5], rule: u[6], char: u[7] })),
  });
  async function loadRef(s, a) {
    let sm = surahRefs.get(s);
    if (!sm) {
      const m = await manifest();
      const files = m.chunks.filter((c) => c.s0 <= s && s <= c.s1).map((c) => c.f);
      sm = new Map();
      for (const f of files) {
        for (const line of (await chunkText(f)).split('\n')) {
          if (!line) continue;
          const j = JSON.parse(line);
          if (j.s === s) sm.set(j.a, expand(j));
        }
      }
      surahRefs.set(s, sm);
    }
    return sm.get(a) || null;
  }

  /* ── hear + judge one ayah (Hafs, one breath) ── */
  async function analyze(samples, s, a, onProgress) {
    if (!window.PTTajweedMel || !window.TajweedCore) throw new Error('vendor-missing');
    const ref = await loadRef(s, a);
    if (!ref) return null;
    const [session, ort] = await Promise.all([loadSession(onProgress), loadOrt()]);
    const audio = new Float32Array(samples.length + 2 * LEAD);
    audio.set(samples, LEAD);
    const { mel, frames } = window.PTTajweedMel.logMel(audio);
    const crop = Math.min(3000, frames & ~1);
    const inp = new Float32Array(80 * crop);
    for (let i = 0; i < 80; i++) inp.set(mel.subarray(i * frames, i * frames + crop), i * crop);
    const res = await session.run({
      mel: new ort.Tensor('float32', inp, [1, 80, crop]),
      riwaya: new ort.Tensor('int64', BigInt64Array.from([0n]), [1]),
    });
    const lp = res.logprobs.data, T2 = res.logprobs.dims[1], V = res.logprobs.dims[2];
    const step = audio.length / 16000 / T2;
    const ids = new Int32Array(T2);
    for (let t = 0; t < T2; t++) {
      let bi = 0, bv = -Infinity;
      for (let v = 0; v < V; v++) { const x = lp[t * V + v]; if (x > bv) { bv = x; bi = v; } }
      ids[t] = bi;
    }
    // CTC best path: blank = 0, repeats collapsed (inference.py hear())
    let heard = '', prev = 0;
    const probs = [], times = [];
    for (let t = 0; t < T2; t++) {
      const i = ids[t];
      if (i !== prev && i !== 0) { heard += PHONEMES[i - 1]; probs.push(Math.exp(lp[t * V + i])); times.push((t + 0.5) * step - 0.4); }
      prev = i;
    }
    let last = -1;
    for (let t = 0; t < T2; t++) if (ids[t] !== 0) last = t;
    times.push(last >= 0 ? (last + 1) * step - 0.4 : 0);
    return window.TajweedCore.listen(ref, heard, { probs, times, minProb: 0.3, minProbJali: 0.7 });
  }

  /* ── hint rendering (soft, advisory; never changes the word-by-word result) ── */
  function hintHtml(words) {
    const lang = isAr() ? 'ar' : 'en';
    const items = [];
    words.forEach((w) => {
      w.notes.forEach((n) => items.push({ word: w.word, sev: n.severity, text: n.msg[lang] || n.msg.en }));
    });
    const maddOk = [];
    words.forEach((w) => {
      w.madd.forEach((m) => {
        const nm = MADD_NAME[m.rule]; if (!nm) return;
        maddOk.push(isAr() ? `${nm[0]}: ${COUNTS_AR[m.heard] || m.heard} ✓` : `${nm[1]}: ${m.heard} counts ✓`);
      });
    });
    if (!items.length && !maddOk.length) {
      return `<div class="rec-taj ok">${T('التجويد: مفيش ملاحظات واضحة ✓ (تقدير آلي، مش حكم نهائي)', 'Tajweed: no clear issues heard ✓ (machine estimate, not a ruling)')}</div>`;
    }
    const lis = items.map((x) => `<div class="rec-taj-item ${x.sev === 'jali' ? 'jali' : 'khafi'}"><span class="rec-taj-w">${esc(x.word)}</span> ${esc(x.text)}</div>`).join('');
    const ok = maddOk.length ? `<div class="rec-taj-maddok">${maddOk.map(esc).join(' · ')}</div>` : '';
    return `<div class="rec-taj"><div class="rec-taj-h">${T('تنبيهات التجويد (تقديرية):', 'Tajweed hints (approximate):')}</div>${lis}${ok}</div>`;
  }

  window.PTTajweed = {
    enabled, analyze, hintHtml, MODEL_MB,
    clearCache() { try { return caches.delete(CACHE_NAME); } catch (e) { return Promise.resolve(false); } },
  };
})();
