/* Tajweed hints for SalahNest: a JavaScript port of the rule engine "imam.py" from
 * Hisnlabs/tajweed-v2 (https://huggingface.co/Hisnlabs/tajweed-v2, Apache-2.0).
 * Port covers Hafs, one breath per ayah, English and Arabic messages.
 * The expected phonetic script per ayah comes from data/tajweed-ref.json, generated offline with quran-transcript. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.TajweedCore = factory();
})(typeof self !== 'undefined' ? self : this, function () {
'use strict';
// Levenshtein opcodes (equal/replace/delete/insert blocks), same shape as python-Levenshtein.
function editops(a, b, order) {
  const n = a.length, m = b.length;
  const d = [];
  for (let i = 0; i <= n; i++) { d.push(new Int32Array(m + 1)); d[i][0] = i; }
  for (let j = 0; j <= m; j++) d[0][j] = j;
  for (let i = 1; i <= n; i++) for (let j = 1; j <= m; j++) {
    const c = a[i - 1] === b[j - 1] ? 0 : 1;
    d[i][j] = Math.min(d[i - 1][j - 1] + c, d[i - 1][j] + 1, d[i][j - 1] + 1);
  }
  const ops = []; let i = n, j = m;
  while (i > 0 || j > 0) {
    for (const o of order) {
      if (o === 'M' && i > 0 && j > 0 && a[i - 1] === b[j - 1] && d[i][j] === d[i - 1][j - 1]) { i--; j--; ops.push(['equal', i, j]); break; }
      if (o === 'S' && i > 0 && j > 0 && a[i - 1] !== b[j - 1] && d[i][j] === d[i - 1][j - 1] + 1) { i--; j--; ops.push(['replace', i, j]); break; }
      if (o === 'D' && i > 0 && d[i][j] === d[i - 1][j] + 1) { i--; ops.push(['delete', i, j]); break; }
      if (o === 'I' && j > 0 && d[i][j] === d[i][j - 1] + 1) { j--; ops.push(['insert', i, j]); break; }
    }
  }
  return ops.reverse();
}
function opcodes(a, b, order = ['D', 'S', 'I', 'M']) {
  a = Array.from(a); b = Array.from(b);
  let p = 0; while (p < a.length && p < b.length && a[p] === b[p]) p++;
  let q = 0; while (q < a.length - p && q < b.length - p && a[a.length - 1 - q] === b[b.length - 1 - q]) q++;
  const core = editops(a.slice(p, a.length - q), b.slice(p, b.length - q), order).map(([t, i, j]) => [t, i + p, j + p]);
  const eo = []; for (let k = 0; k < p; k++) eo.push(['equal', k, k]);
  eo.push(...core);
  for (let k = q; k > 0; k--) eo.push(['equal', a.length - k, b.length - k]);
  const out = [];
  for (const [t, i, j] of eo) {
    const last = out[out.length - 1];
    const di = t === 'insert' ? 0 : 1, dj = t === 'delete' ? 0 : 1;
    if (last && last[0] === t && last[2] === i && last[4] === j) { last[2] += di; last[4] += dj; }
    else out.push([t, i, i + di, j, j + dj]);
  }
  return out;
}

const LONG = new Set(['ا', 'ۥ', 'ۦ']);
const ONSET = 3;
const HARAKAT = new Set(['َ', 'ُ', 'ِ']);
const TIME_SIX = 8.3, TIME_FIVE = 7.0;
const MADD = {
  NormalMaddRule: [[2], 'المد الطبيعي', 'natural madd'],
  MonfaselMaddRule: [[2, 4, 5], 'المد المنفصل', 'separated madd (munfasil)'],
  MottaselMaddRule: [[4, 5, 6], 'المد المتصل', 'joined madd (muttasil)'],
  MottaselMaddPauseRule: [[4, 5, 6], 'المد المتصل وقفا', 'joined madd at a stop'],
  LazemMaddRule: [[6], 'المد اللازم', 'necessary madd (lazim)'],
  AaredMaddRule: [[2, 4, 6], 'المد العارض للسكون', 'madd before a stop (ʿarid)'],
  LeenMaddRule: [[2, 4, 6], 'مد اللين', 'soft madd (lin)'],
  BadalMadd: [[2], 'مد البدل', 'madd after a hamza (badal)'],
  LeenHamzaMadd: [[4, 6], 'مد اللين المهموز', 'soft madd before a hamza (lin)'],
};
const COUNTS_AR = { 2: 'حركتان', 3: 'ثلاث حركات', 4: 'أربع حركات', 5: 'خمس حركات', 6: 'ست حركات' };
function counts(n, l) { if (l === 'ar') return n ? (COUNTS_AR[n] || n + ' حركات') : 'بلا مد'; return n + ' counts'; }
const T = {
  madd_short: { ar: '{name}: {heard} بدل {want}', en: '{name} too short: {heard} instead of {want}' },
  madd_long: { ar: '{name}: {heard} بدل {want}', en: '{name} too long: {heard} instead of {want}' },
  madd_missing: { ar: '{name}: المد محذوف', en: '{name} dropped: the vowel must be lengthened' },
  madd_added: { ar: 'مد زائد في غير موضعه', en: 'a vowel lengthened where there is no madd' },
  madd_uneven: { ar: '{name}: سوِّ بين المدود ({lens})', en: '{name}: keep the same length every time ({lens})' },
  ghunnah_short: { ar: 'الغنة ناقصة: أطِل الغنة حركتين', en: 'ghunnah too short: hold the nasal sound for 2 counts' },
  ikhfa_izhar: { ar: 'إخفاء: أظهرتَ النون، والصواب إخفاؤها مع الغنة', en: 'ikhfaʾ: the nun was pronounced clearly; hide it with ghunnah' },
  ikhfa_short: { ar: 'إخفاء: الغنة قصيرة', en: 'ikhfaʾ: the ghunnah is too short' },
  iqlab_missed: { ar: 'إقلاب: تُقلب النون ميمًا مخفاة مع الغنة', en: 'iqlab: the nun becomes a hidden mim with ghunnah before ب' },
  idgham_missed: { ar: 'إدغام: أظهرتَ النون، والصواب إدغامها في {letter}', en: 'idgham: the nun was pronounced; merge it into {letter}' },
  idgham_ghunnah_short: { ar: 'إدغام بغنة: الغنة ناقصة', en: 'idgham with ghunnah: the ghunnah is missing' },
  shadda_missing: { ar: 'الشدة على {letter} غير ظاهرة', en: 'the shadda on {letter} was not pronounced' },
  qalqalah_missing: { ar: 'القلقلة غير ظاهرة على {letter}', en: 'qalqalah missing on {letter}: let it bounce' },
  letter: { ar: 'نطقتَ {heard} بدل {want}', en: 'pronounced {heard} instead of {want}' },
  vowel: { ar: 'الحركة: {heard} بدل {want}', en: 'wrong vowel: {heard} instead of {want}' },
  dropped: { ar: 'سقط حرف: {want}', en: 'a sound was dropped: {want}' },
  added: { ar: 'زيادة: {heard}', en: 'an extra sound: {heard}' },
  word_missing: { ar: 'لم تُقرأ هذه الكلمة', en: 'this word was not heard' },
};
const VOWEL_NAME = { 'َ': ['فتحة', 'a (fatha)'], 'ُ': ['ضمة', 'u (damma)'], 'ِ': ['كسرة', 'i (kasra)'] };
function msg(kind, l, k) { return T[kind][l].replace(/\{(\w+)\}/g, (_, a) => { const v = k && k[a]; return v && typeof v === 'object' ? v[l] : (v === undefined ? '' : v); }); }
const nameL = (m, l) => (l === 'ar' ? m[1] : m[2]);
function stripLen(s) {
  const out = [];
  for (const c of s) { if (out.length && out[out.length - 1] === c) continue; out.push(c); }
  return out.filter((c) => !LONG.has(c) && !'ںڇ۾'.includes(c)).join('');
}
const sub = (s, a, b) => Array.from(s).slice(a, b).join('');
const count = (s, ch) => Array.from(s).filter((c) => c === ch).length;

function boundaries(ref, heard) {
  const R = Array.from(ref), H = Array.from(heard);
  const b = new Array(R.length + 1).fill(0);
  for (const [, i1, i2, j1, j2] of opcodes(R, H)) {
    for (let k = i1; k <= i2; k++) b[k] = j1 + (i2 > i1 ? Math.round(((k - i1) * (j2 - j1)) / (i2 - i1)) : 0);
  }
  b[R.length] = H.length;
  return b;
}
// Python round() is banker's rounding; match it
function pyRound(x) { const f = Math.floor(x), d = x - f; if (d > 0.5) return f + 1; if (d < 0.5) return f; return f % 2 === 0 ? f : f + 1; }
function runOf(heard, a, b, c) {
  let k = -1; for (let x = a; x < b; x++) if (heard[x] === c) { k = x; break; }
  if (k < 0) return [0, a, a];
  let s = k, e = k;
  while (s > 0 && heard[s - 1] === c) s--;
  while (e < heard.length && heard[e] === c) e++;
  return [e - s, s, e];
}
function dur(heard, times, s, e) {
  const a = s && HARAKAT.has(heard[s - 1]) ? times[s - 1] : times[s];
  return Math.max(0, times[Math.min(e, times.length - 1)] - a);
}
function tempoUnit(ref, heard, b, times) {
  if (!times || times.length !== heard.length + 1) return null;
  const last = ref.words.length - 1;
  const nat = [];
  for (const u of ref.units) {
    if (u.kind === 'madd' && u.rule === 'NormalMaddRule' && u.word !== last) {
      const [n, s, e] = runOf(heard, Math.max(0, b[u.s] - 1), Math.min(heard.length, b[u.e] + 1), u.char);
      if (n >= 1 && n <= 3) nat.push(dur(heard, times, s, e));
    }
  }
  const src = nat.filter((d) => d > 0.08 && d < 2.0);
  if (src.length < 2) return null;
  const srt = src.slice().sort((x, y) => x - y);
  return srt[Math.floor(srt.length / 2)] / 2;
}

// ref: {words, phonemes, spans:[[s,e]..], units:[{s,e,kind,word,golden,allowed,rule,char}]}  (one breath = one ayah)
// heard: phonetic script from the model; probs/times per heard symbol (times has one extra: the end of the last).
function listen(ref, heard, opt) {
  opt = opt || {};
  const langs = opt.langs || ['en', 'ar'];
  const probs = opt.probs, times = opt.times;
  const minProb = opt.minProb === undefined ? 0.3 : opt.minProb;
  const jaliThr = opt.minProbJali === undefined ? 0.7 : opt.minProbJali;
  heard = heard.replace(/ /g, '');
  const P = ref.phonemes;
  const b = boundaries(P, heard);
  const notes = ref.words.map(() => []);
  const covered = new Array(P.length).fill(false);
  let pos = null, span = [0, 0];
  const unsure = (hs, he, thr) => {
    if (!probs || !probs.length) return false;
    const seg = probs.slice(Math.max(0, hs - 1), Math.min(probs.length, he + 1));
    return seg.length > 0 && Math.min(...seg) < (thr === undefined ? minProb : thr);
  };
  const mk = (kind, k) => { const o = {}; for (const l of langs) o[l] = msg(kind, l, k); return o; };
  const add = (w, rule, sev, exp, got, kind, k) => {
    if (unsure(span[0], span[1])) return;
    notes[w].push({ rule, severity: sev, expected: exp, heard: got, pos, msg: mk(kind, k) });
  };
  const moreNun = (u, hs, he) => count(sub(heard, Math.max(0, hs - 2), he), 'ن') > count(sub(P, Math.max(0, u.s - 2), u.e), 'ن');
  const maddSeen = {}, maddHeard = ref.words.map(() => []);
  const unit = tempoUnit(ref, heard, b, times);
  for (const u of ref.units) {
    for (let x = u.s; x < u.e; x++) covered[x] = true;
    const hs = b[u.s], he = b[u.e];
    pos = u.s; span = [hs, he];
    if (u.kind === 'madd') {
      let [n, rs, re] = runOf(heard, Math.max(0, hs - 1), Math.min(heard.length, he + 1), u.char);
      if (u.rule.startsWith('Leen') && n > 0) n += 1;
      const sym = n; let allowed = u.allowed;
      let shown = n ? (n <= 3 ? 2 : n <= 5 ? 4 : 6) : 0;
      if (unit && (n === 4 || n === 5)) {
        const tc = dur(heard, times, rs, re) / unit;
        n = tc >= TIME_SIX ? 6 : tc >= TIME_FIVE ? 5 : 4;
        shown = tc >= TIME_SIX ? 6 : 4;
      }
      const name = MADD[u.rule];
      let near = allowed[0]; for (const a of allowed) if (Math.abs(a - n) < Math.abs(near - n)) near = a;
      (maddSeen[u.rule] = maddSeen[u.rule] || []).push([u.word, sym]);
      if (shown && u.rule !== 'NormalMaddRule') maddHeard[u.word].push({ rule: u.rule, heard: shown });
      const nm = {}; for (const l of langs) nm[l] = nameL(name, l);
      if (n === 0 && !u.rule.startsWith('Leen')) add(u.word, u.rule, 'jali', u.golden, 0, 'madd_missing', { name: nm });
      else if (Math.abs(n - near) > 1 && !unsure(hs, he)) {
        const long = n > near;
        const want = allowed.includes(u.golden) ? u.golden : near;
        const k = { name: nm, heard: {}, want: {} };
        for (const l of langs) { k.heard[l] = counts(n, l); k.want[l] = counts(want, l); }
        notes[u.word].push({ rule: u.rule, severity: 'khafi', expected: allowed, heard: n, pos: u.s, msg: mk(long ? 'madd_long' : 'madd_short', k) });
      }
    } else if (u.kind === 'qalqalah') {
      if (!sub(heard, Math.max(0, hs - 1), he + 1).includes('ڇ')) add(u.word, 'qalqalah', 'khafi', 'ڇ', '', 'qalqalah_missing', { letter: u.s ? P[u.s - 1] : '' });
    } else if (u.kind === 'ikhfa') {
      const [n] = runOf(heard, hs, Math.max(he, hs + 1), 'ں');
      if (n === 0 && sub(heard, hs, he + 1).includes('ن')) add(u.word, 'ikhfa', 'khafi', u.golden, 0, 'ikhfa_izhar');
      else if (n && n < u.golden - 1) add(u.word, 'ikhfa', 'khafi', u.golden, n, 'ikhfa_short');
    } else if (u.kind === 'iqlab') {
      if (!sub(heard, Math.max(0, hs - 1), he + 1).includes('۾')) add(u.word, 'iqlab', 'khafi', u.golden, 0, 'iqlab_missed');
    } else if (u.kind === 'ghunnah' || u.kind === 'idgham_ghunnah') {
      const [n] = runOf(heard, Math.max(0, hs - 1), Math.min(heard.length, he + 1), u.char);
      if (u.kind === 'idgham_ghunnah' && u.char !== 'ن' && moreNun(u, hs, he)) add(u.word, 'idgham', 'khafi', u.golden, n, 'idgham_missed', { letter: u.char });
      else if (n < u.golden) add(u.word, u.kind, 'khafi', u.golden, n, u.kind === 'ghunnah' ? 'ghunnah_short' : 'idgham_ghunnah_short');
    } else if (u.kind === 'shadda' || u.kind === 'idgham') {
      const [n] = runOf(heard, Math.max(0, hs - 1), Math.min(heard.length, he + 1), u.char);
      if (u.kind === 'idgham' && moreNun(u, hs, he)) add(u.word, 'idgham', 'khafi', 2, n, 'idgham_missed', { letter: u.char });
      else if (n === 1) add(u.word, 'shadda', 'jali', 2, 1, 'shadda_missing', { letter: u.char });
    }
  }
  for (const [tag, i1, i2, j1, j2] of opcodes(P, heard)) {
    if (tag === 'equal') continue;
    const exp = sub(P, i1, i2), got = sub(heard, j1, j2);
    const gs = new Set(Array.from(got)), es = new Set(Array.from(exp));
    const okSet = new Set([...es, ...LONG, 'ڇ', 'ں', '۾', 'ن', 'م']);
    if (i2 > i1 && covered.slice(i1, i2).every(Boolean) && (!got || [...gs].every((c) => okSet.has(c)))) continue;
    if (tag === 'insert' && ref.units.some((u) => u.kind === 'madd' && u.s <= i1 && i1 <= u.e && [...gs].every((c) => c === u.char))) continue;
    let w = ref.spans.findIndex(([a, z]) => a <= i1 && i1 < z); if (w < 0) w = ref.words.length - 1;
    pos = i1; span = [j1, j2];
    if (i1 < ONSET) continue;
    const eCore = stripLen(exp), gCore = stripLen(got);
    if (eCore === gCore) continue;
    if (unsure(j1, j2, jaliThr)) continue;
    if (tag === 'replace' && eCore.length === 1 && gCore.length === 1 && HARAKAT.has(eCore) && HARAKAT.has(gCore)) {
      const k = { want: {}, heard: {} };
      langs.forEach((l) => { const i = l === 'ar' ? 0 : 1; k.want[l] = VOWEL_NAME[eCore][i]; k.heard[l] = VOWEL_NAME[gCore][i]; });
      notes[w].push({ rule: 'vowel', severity: 'jali', expected: exp, heard: got, pos: i1, msg: mk('vowel', k) });
    } else if (tag === 'replace') add(w, 'letter', 'jali', exp, got, 'letter', { want: exp, heard: got });
    else if (tag === 'delete') {
      if ([...es].every((c) => LONG.has(c) || HARAKAT.has(c)) && exp.length === 1) continue;
      add(w, 'dropped', 'jali', exp, '', 'dropped', { want: exp });
    } else if (tag === 'insert') {
      if (i1 === 0 || i1 === P.length) continue;
      if ([...gs].every((c) => LONG.has(c))) { if (got.length >= 2) add(w, 'madd_added', 'khafi', '', got, 'madd_added'); continue; }
      if (got.length === 1 && HARAKAT.has(got)) continue;
      add(w, 'added', 'jali', '', got, 'added', { heard: got });
    }
  }
  ref.spans.forEach(([a, z], k) => {
    if (z > a && b[z] - b[a] <= Math.max(0, Math.floor((z - a) / 4))) notes[k] = [{ rule: 'word', severity: 'jali', expected: sub(P, a, z), heard: sub(heard, b[a], b[z]), pos: a, msg: mk('word_missing') }];
  });
  for (const rule of Object.keys(maddSeen)) {
    const seen = maddSeen[rule];
    if (['MonfaselMaddRule', 'MottaselMaddRule', 'AaredMaddRule', 'BadalMadd'].includes(rule) && seen.length >= 2) {
      const lens = seen.map((x) => x[1]).filter(Boolean);
      if (lens.length && Math.max(...lens) - Math.min(...lens) >= 2) {
        const mean = pyRound(lens.reduce((x, y) => x + y, 0) / lens.length);
        let best = seen[0]; for (const s of seen) if (Math.abs(s[1] - mean) > Math.abs(best[1] - mean)) best = s;
        const nm = {}; langs.forEach((l) => { nm[l] = nameL(MADD[rule], l); });
        notes[best[0]].push({ rule: rule + ':uneven', severity: 'khafi', expected: 'same', heard: lens, pos: null, msg: mk('madd_uneven', { name: nm, lens: lens.join(' / ') }) });
      }
    }
  }
  return ref.words.map((w, k) => ({ word: w, ok: notes[k].length === 0, notes: notes[k], madd: maddHeard[k] }));
}

return { listen, opcodes };
});
