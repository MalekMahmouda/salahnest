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
      .replace(/(?!^)[\u0627\u0670]/g, (m, off) => '') // medial alef / dagger alef: spelling varies (ملك / مالك)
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
  function similar(a, b) {
    if (a === b) return 1;
    if (!a || !b) return 0;
    if (Math.min(a.length, b.length) >= 5 && lev(a, b) <= 1) return 0.8;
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
    const exp = words(expectedText), got = words(heardText);
    const E = exp.map(skeleton), G = got.map(skeleton);
    const n = E.length, m = G.length;
    // DP: cost of aligning, sub cost 0 when similar, 1 otherwise; indel 1.
    const d = Array.from({ length: n + 1 }, () => new Array(m + 1).fill(0));
    for (let i = 0; i <= n; i++) d[i][0] = i;
    for (let j = 0; j <= m; j++) d[0][j] = j;
    for (let i = 1; i <= n; i++) {
      for (let j = 1; j <= m; j++) {
        const sub = d[i - 1][j - 1] + (similar(E[i - 1], G[j - 1]) ? 0 : 1);
        d[i][j] = Math.min(sub, d[i - 1][j] + 1, d[i][j - 1] + 1);
      }
    }
    const out = new Array(n); const extra = [];
    let i = n, j = m;
    while (i > 0 || j > 0) {
      if (i > 0 && j > 0 && d[i][j] === d[i - 1][j - 1] + (similar(E[i - 1], G[j - 1]) ? 0 : 1)) {
        const ok = similar(E[i - 1], G[j - 1]);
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
    const score = out.reduce((s, w) => s + (w.status === 'ok' ? 1 : w.status === 'vowel' ? 0.5 : 0), 0);
    return {
      words: out, extra,
      accuracy: n ? score / n : 0,
      complete: out.every((w) => w.status === 'ok' || w.status === 'vowel'),
    };
  }

  return { align, skeleton, words, lev };
}));
