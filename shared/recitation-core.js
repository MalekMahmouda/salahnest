'use strict';
/**
 * Recitation check core (pure, no DOM, no network): compares what the speech
 * model heard with the expected ayah text and reports, per expected word,
 * whether it was recited correctly, replaced, or skipped, plus extra words.
 * Used by js/recitation.js in the app and by scripts/test-recitation.js.
 *
 * Two levels, like a gentle tutor:
 *  - "wrong"/"missed" words: the letters differ (consonant skeleton).
 *  - "vowel" warning: same letters but different harakat (soft hint, because
 *    a tiny on-device model is less reliable on vowels than on letters).
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.PTRecitation = factory();
}(typeof self !== 'undefined' ? self : this, function () {
  const HARAKAT = /[\u0610-\u061A\u064B-\u065F\u0670\u06D6-\u06ED\u08D3-\u08FF]/g;
  const TATWEEL = /\u0640/g;

  function skeleton(w) {
    return String(w || '')
      .replace(TATWEEL, '')
      .replace(/(?!^)[\u0627\u0670\u0671]/g, '') // medial alef / dagger alef: spelling varies (ملك / مالك)
      .replace(HARAKAT, '')
      .replace(/[\u0622\u0623\u0625\u0671\u0672\u0673]/g, '\u0627') // alef forms
      .replace(/\u0649/g, '\u064A')    // alef maqsura -> ya
      .replace(/\u0629/g, '\u0647')    // ta marbuta -> ha
      .replace(/[\u0624]/g, '\u0648')  // hamza on waw
      .replace(/[\u0626]/g, '\u064A')  // hamza on ya
      .replace(/\u0621/g, '')          // bare hamza: models drop/keep it freely
      .replace(/\u0627(?=\u0627)/g, '') // collapsed doubled alef
      .replace(/[^\u0621-\u064A]/g, '');
  }
  function harakat(w) {
    // Short vowels, tanween and shadda only. Sukun, dagger alef and small
    // Quranic marks are spelling conventions a speech model writes differently.
    return (String(w || '').normalize('NFD').match(/[\u064B-\u0651]/g) || []).join('');
  }
  function words(text) {
    return String(text || '').replace(/[\u06D6-\u06DC\u06DE-\u06E4\u06E7\u06E8\u06EA-\u06ED]/g, ' ')
      .split(/\s+/).filter(Boolean);
  }

  function lev(a, b) {
    const m = a.length, n = b.length;
    if (!m) return n; if (!n) return m;
    let prev = new Array(n + 1);
    for (let j = 0; j <= n; j++) prev[j] = j;
    for (let i = 1; i <= m; i++) {
      const cur = [i];
      for (let j = 1; j <= n; j++) {
        cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      }
      prev = cur;
    }
    return prev[n];
  }
  /* Two skeleton words "match" when identical, or (for words of 4+ letters)
     within one letter: absorbs a model slip without hiding a real mistake. */
  function similar(a, b, strict) {
    if (a === b) return 1;
    if (!a || !b) return 0;
    const L = Math.min(a.length, b.length), d = lev(a, b);
    if (L >= 3 && d <= 1) return 0.8;
    if (L >= 6 && d <= 2 && !strict) return 0.7;
    // one side has an extra leading/trailing bit (a particle like يا, a clipped ending)
    if (L >= 3 && !strict) {
      const S = a.length < b.length ? a : b, G = a.length < b.length ? b : a;
      if (G.length - S.length <= 2 && (G.startsWith(S) || G.endsWith(S))) return 0.7;
    }
    return 0;
  }

  /**
   * align(expectedText, heardText) → {
   *   words: [{ word, status: 'ok'|'vowel'|'wrong'|'missed', heard? }],
   *   extra: [heard words with no expected counterpart],
   *   accuracy: 0..1 (ok + 0.5 vowel over expected words), complete: bool
   * }
   */
  function align(expectedText, heardText) {
    let exp = words(expectedText);
    const got = words(heardText);
    // The data stores the basmala in front of ayah 1 of most surahs. A reciter
    // who starts straight at the ayah must not be marked as skipping it.
    if (exp.length > 4 && skeleton(exp[0]) === 'بسم' && skeleton(exp[1]) === 'الله' && skeleton(exp[2]) === 'الرحمن') {
      const first = got.length ? skeleton(got[0]) : '';
      if (first.slice(0, 3) !== 'بسم') exp = exp.slice(4);
    }
    const E = exp.map(skeleton), G = got.map(skeleton);
    const n = E.length, m = G.length;
    const INF = 1e9;
    const d = Array.from({ length: n + 1 }, () => new Array(m + 1).fill(INF));
    d[0][0] = 0;
    for (let i = 0; i <= n; i++) d[i][0] = i;
    for (let j = 0; j <= m; j++) d[0][j] = j;
    const sim = (i, j) => (i > 0 && j > 0 ? similar(E[i - 1], G[j - 1]) : 0);
    const simG2 = (i, j) => (i > 0 && j > 1 ? similar(E[i - 1], G[j - 2] + G[j - 1], true) : 0); // heard split a word
    const simE2 = (i, j) => (i > 1 && j > 0 ? similar(E[i - 2] + E[i - 1], G[j - 1], true) : 0); // heard merged two words
    for (let i = 1; i <= n; i++) {
      for (let j = 1; j <= m; j++) {
        let best = Math.min(d[i - 1][j - 1] + (sim(i, j) ? 0 : 1), d[i - 1][j] + 1, d[i][j - 1] + 1);
        if (simG2(i, j)) best = Math.min(best, d[i - 1][j - 2]);
        if (simE2(i, j)) best = Math.min(best, d[i - 2][j - 1]);
        d[i][j] = best;
      }
    }
    const out = new Array(n); const extra = [];
    let i = n, j = m;
    while (i > 0 || j > 0) {
      if (i > 0 && j > 1 && simG2(i, j) && d[i][j] === d[i - 1][j - 2]) {
        out[i - 1] = { word: exp[i - 1], status: 'ok', heard: got[j - 2] + ' ' + got[j - 1] };
        i--; j -= 2;
      } else if (i > 1 && j > 0 && simE2(i, j) && d[i][j] === d[i - 2][j - 1]) {
        out[i - 1] = { word: exp[i - 1], status: 'ok', heard: got[j - 1] };
        out[i - 2] = { word: exp[i - 2], status: 'ok', heard: got[j - 1] };
        i -= 2; j--;
      } else if (i > 0 && j > 0 && d[i][j] === d[i - 1][j - 1] + (sim(i, j) ? 0 : 1)) {
        const ok = sim(i, j);
        let status = ok ? 'ok' : 'wrong';
        if (ok === 1 && harakat(exp[i - 1]) !== harakat(got[j - 1]) && harakat(got[j - 1])) status = 'vowel';
        out[i - 1] = { word: exp[i - 1], status, heard: got[j - 1] };
        i--; j--;
      } else if (i > 0 && d[i][j] === d[i - 1][j] + 1) {
        out[i - 1] = { word: exp[i - 1], status: 'missed' };
        i--;
      } else {
        extra.unshift(got[j - 1]); j--;
      }
    }
    // Leniency: a tiny model drops words now and then. A lone dropped word
    // inside an otherwise matched ayah is shown as 'unsure' (not heard
    // clearly), not as a mistake. Two or more in a row, or too many, stay
    // 'missed' so a skipped part is still caught.
    // A 'wrong' word that is only a few letters off what was expected is far
    // more likely a model slip than a real mistake: soft 'unsure' too.
    for (let k = 0; k < n; k++) {
      if (out[k].status === 'wrong' && out[k].heard) {
        const a = skeleton(out[k].word), b = skeleton(out[k].heard);
        if (Math.min(a.length, b.length) >= 4 && lev(a, b) / Math.max(a.length, b.length) <= 0.4) out[k].status = 'unsure';
      }
    }
    const missedCount = out.filter((w) => w.status === 'missed').length;
    if (n >= 5 && missedCount <= Math.max(1, Math.floor(n * 0.15))) {
      for (let k = 0; k < n; k++) {
        if (out[k].status === 'missed' && !(out[k - 1] && out[k - 1].status === 'missed') && !(out[k + 1] && out[k + 1].status === 'missed')) out[k].status = 'unsure';
      }
    }
    // One-letter leftovers (a stray يا, a clipped letter) are not extra words.
    const extraKept = extra.filter((e) => skeleton(e).length > 1);
    const score = out.reduce((s, w) => s + (w.status === 'ok' ? 1 : w.status === 'vowel' ? 0.5 : w.status === 'unsure' ? 0.75 : 0), 0);
    return {
      words: out, extra: extraKept,
      accuracy: n ? score / n : 0,
      complete: out.every((w) => w.status === 'ok' || w.status === 'vowel' || w.status === 'unsure'),
    };
  }

  /* Cut long audio (16 kHz mono) into pieces of at most `maxSec`, each cut at
     the quietest 200 ms window in the last part of the piece, so a word is not
     sliced in half (fixed 30 s windows garbled long ayat). */
  function splitAtSilence(samples, maxSec, sr) {
    sr = sr || 16000; maxSec = maxSec || 24;
    const max = maxSec * sr, win = Math.floor(0.2 * sr);
    if (samples.length <= max) return [samples];
    const parts = []; let start = 0;
    while (samples.length - start > max) {
      const lo = start + Math.floor(max * 0.6), hi = start + max - win;
      let best = lo, bestE = Infinity;
      for (let p = lo; p <= hi; p += Math.floor(win / 4)) {
        let e = 0; for (let k = p; k < p + win; k += 8) e += samples[k] * samples[k];
        if (e < bestE) { bestE = e; best = p + (win >> 1); }
      }
      parts.push(samples.subarray(start, best)); start = best;
    }
    parts.push(samples.subarray(start));
    return parts;
  }

  return { align, skeleton, words, lev, splitAtSilence };
}));
