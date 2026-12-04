'use strict';
/**
 * Tajweed hints tests:
 *  1. data/tajweed integrity — manifest, chunk sizes (web-edit limit), full 6236-ayah
 *     coverage, and that the lazy loader's chunk selection (s0 <= s <= s1) finds every ayah.
 *  2. shared/tajweed-mel.js matches the Python faster-whisper log-mel fixture.
 *  3. shared/tajweed-core.js listen() reproduces the Python engine's per-word results
 *     on recorded golden cases (clean, khafi-only, and jali notes).
 * Run: node scripts/test-tajweed.js
 */
const fs = require('fs');
const path = require('path');
const ROOT = path.join(__dirname, '..');
let failures = 0;
function ok(cond, label) {
  if (cond) console.log('ok -', label);
  else { failures++; console.error('FAIL -', label); }
}

/* ── 1. data/tajweed integrity ── */
const TDIR = path.join(ROOT, 'data', 'tajweed');
const manifest = JSON.parse(fs.readFileSync(path.join(TDIR, 'manifest.json'), 'utf8'));
ok(manifest.v === 1 && Array.isArray(manifest.chunks) && manifest.chunks.length > 0, 'manifest has chunks');
const AYAHS = [7, 286, 200, 176, 120, 165, 206, 75, 129, 109, 123, 111, 43, 52, 99, 128, 111, 110, 98, 135, 112, 78, 118, 64, 77, 227, 93, 88, 69, 60, 34, 30, 73, 54, 45, 83, 182, 88, 75, 85, 54, 53, 89, 59, 37, 35, 38, 29, 18, 45, 60, 49, 62, 55, 78, 96, 29, 22, 24, 13, 14, 11, 11, 18, 12, 12, 30, 52, 52, 44, 28, 28, 20, 56, 40, 31, 50, 40, 46, 42, 29, 19, 36, 25, 22, 17, 19, 26, 30, 20, 15, 21, 11, 8, 8, 19, 5, 8, 8, 11, 11, 8, 3, 9, 5, 4, 7, 3, 6, 3, 5, 4, 5, 6];
const seen = new Set();
const surahAyahs = new Map();
let maxChunk = 0;
for (const c of manifest.chunks) {
  const p = path.join(TDIR, c.f);
  ok(fs.existsSync(p), `chunk exists: ${c.f}`);
  const text = fs.readFileSync(p, 'utf8');
  maxChunk = Math.max(maxChunk, Buffer.byteLength(text));
  ok(c.s0 <= c.s1, `chunk range ordered: ${c.f}`);
  for (const line of text.split('\n')) {
    if (!line) continue;
    const j = JSON.parse(line);
    const key = j.s + ':' + j.a;
    ok(!seen.has(key), `no duplicate ayah ${key}`);
    seen.add(key);
    if (!surahAyahs.has(j.s)) surahAyahs.set(j.s, []);
    surahAyahs.get(j.s).push(j.a);
    ok(Array.isArray(j.w) && typeof j.p === 'string' && Array.isArray(j.sp) && Array.isArray(j.u), `fields present ${key}`);
    ok(j.sp.length === j.w.length, `spans match words ${key}`);
    ok(j.sp.every(([a, z]) => a < z && z <= [...j.p].length), `spans within phonemes ${key}`);
    ok(j.u.every((u) => u[0] < u[1] && u[1] <= [...j.p].length && u[3] >= 0 && u[3] < j.w.length), `units within range ${key}`);
  }
}
ok(maxChunk <= 240 * 1024, `every chunk ≤ 240 KB (max ${maxChunk})`);
ok(seen.size === 6236, `all 6236 ayat covered (got ${seen.size})`);
for (let s = 1; s <= 114; s++) {
  const got = (surahAyahs.get(s) || []).length;
  if (got !== AYAHS[s - 1]) { failures++; console.error(`FAIL - surah ${s} has ${got}, expected ${AYAHS[s - 1]}`); }
}
console.log('ok - per-surah ayah counts');
// Loader-equivalent check: every ayah reachable through the s0<=s<=s1 chunk selection
for (const [s, ayahs] of surahAyahs) {
  const files = new Set(manifest.chunks.filter((c) => c.s0 <= s && s <= c.s1).map((c) => c.f));
  const reachable = new Set();
  for (const c of manifest.chunks) {
    if (!files.has(c.f)) continue;
    for (const line of fs.readFileSync(path.join(TDIR, c.f), 'utf8').split('\n')) {
      if (!line) continue;
      const j = JSON.parse(line);
      if (j.s === s) reachable.add(j.a);
    }
  }
  ok(reachable.size === ayahs.length, `surah ${s} fully reachable via chunk selection`);
}

/* ── 2. log-mel fixture (faster-whisper FeatureExtractor equivalent) ── */
const mel = require(path.join(ROOT, 'shared', 'tajweed-mel.js'));
const fix = JSON.parse(fs.readFileSync(path.join(__dirname, 'fixtures', 'tajweed-mel.json'), 'utf8'));
{
  // Same LCG as the Python fixture generator; exact (mod 2^31) 64-bit-free arithmetic.
  let x = fix.seed;
  const audio = new Float32Array(fix.samples);
  for (let i = 0; i < fix.samples; i++) {
    const xh = Math.floor(x / 65536), xl = x % 65536;
    x = (((xh * 1103515245) % 2147483648) * 65536 + xl * 1103515245 + 12345) % 2147483648;
    audio[i] = (x / 2147483648) * 0.6 - 0.3;
  }
  const padded = new Float32Array(fix.samples + 12800);
  padded.set(audio, 6400);
  const { mel: got, frames } = mel.logMel(padded);
  const crop = Math.min(3000, frames & ~1);
  ok(crop === fix.frames, `mel frame count ${crop} === fixture ${fix.frames}`);
  let maxd = 0;
  for (let b = 0; b < 80; b++) for (let f = 0; f < crop; f++) {
    maxd = Math.max(maxd, Math.abs(got[b * frames + f] - fix.mel[b][f]));
  }
  ok(maxd < 2e-3, `mel matches Python fixture (max diff ${maxd.toExponential(2)})`);
}

/* ── 3. listen() golden cases ── */
const TC = require(path.join(ROOT, 'shared', 'tajweed-core.js'));
const cases = JSON.parse(fs.readFileSync(path.join(__dirname, 'fixtures', 'tajweed-listen.json'), 'utf8'));
ok(cases.length === 3, 'three golden cases (clean / khafi / jali)');
for (const g of cases) {
  const ref = {
    words: g.ref.w, phonemes: g.ref.p, spans: g.ref.sp,
    units: g.ref.u.map((u) => ({ s: u[0], e: u[1], kind: u[2], word: u[3], golden: u[4], allowed: u[5], rule: u[6], char: u[7] })),
  };
  const r = TC.listen(ref, g.heard, { probs: g.probs, times: g.times, minProb: 0.3, minProbJali: 0.7 });
  const got = JSON.stringify(r.map((y) => [y.ok, y.notes.map((n) => [n.rule, n.severity, n.msg.en, n.msg.ar]), y.madd.map((m) => [m.rule, m.heard])]));
  const want = JSON.stringify(g.expect.map((x) => [x.ok, x.notes.map((n) => [n.rule, n.sev, n.en, n.ar]), x.madd.map((m) => [m.rule, m.heard])]));
  ok(got === want, `listen() matches Python for ${g.s}:${g.a} (${g.desc})`);
}
// opcodes sanity (Levenshtein blocks)
{
  const ops = TC.opcodes('abc', 'axc');
  ok(JSON.stringify(ops) === JSON.stringify([['equal', 0, 1, 0, 1], ['replace', 1, 2, 1, 2], ['equal', 2, 3, 2, 3]]), 'opcodes replace block');
}

if (failures) { console.error(failures + ' failure(s)'); process.exit(1); }
console.log('All tajweed tests passed.');
