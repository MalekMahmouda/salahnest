'use strict';
const assert = require('assert');
const R = require('../shared/recitation-core.js');
let n = 0; const ok = (c, m) => { assert(c, m); n++; };
const A2 = 'ٱلْحَمْدُ لِلَّهِ رَبِّ ٱلْعَـٰلَمِينَ';
// 1 perfect recitation (model output uses different alef/diacritic style)
let r = R.align(A2, 'الْحَمْدُ لِلَّهِ رَبِّ الْعَالَمِينَ');
ok(r.complete && r.accuracy === 1, 'perfect recitation is complete: ' + JSON.stringify(r.words.map((w) => w.status)));
// 2 skipped word
r = R.align(A2, 'الْحَمْدُ لِلَّهِ الْعَالَمِينَ');
ok(r.words[2].status === 'missed' && !r.complete, 'skipped word flagged');
ok(r.words[0].status === 'ok' && r.words[3].status === 'ok', 'neighbours stay ok');
// 3 wrong word
r = R.align(A2, 'الْحَمْدُ لِلَّهِ مَالِكِ الْعَالَمِينَ');
ok(r.words[2].status === 'wrong' && r.words[2].heard === 'مَالِكِ', 'wrong word flagged with heard text');
// 4 extra word
r = R.align(A2, 'الْحَمْدُ لِلَّهِ الْكَرِيمِ رَبِّ الْعَالَمِينَ');
ok(r.extra.length === 1 && r.complete, 'extra word reported, rest ok');
// 5 vowel-only difference is a soft hint, not a failure
r = R.align(A2, 'الْحَمْدَ لِلَّهِ رَبِّ الْعَالَمِينَ');
ok(r.words[0].status === 'vowel' && r.complete && r.accuracy < 1, 'harakat difference is soft');
// 6 empty heard -> everything missed
r = R.align(A2, '');
ok(r.words.every((w) => w.status === 'missed') && r.accuracy === 0, 'silence = all missed');
// 7 different ayah entirely
r = R.align(A2, 'الرَّحْمَنِ الرَّحِيمِ');
ok(!r.complete && r.accuracy < 0.3, 'wrong ayah scores low');
// 8 reordered words
r = R.align(A2, 'رَبِّ الْعَالَمِينَ الْحَمْدُ لِلَّهِ');
ok(!r.complete, 'reordering is not complete');
console.log('recitation core: ' + n + '/' + n + ' checks passed');
// leniency: basmala is optional, split/merged words and clipped particles are not mistakes
{
  const B = 'بِسْمِ ٱللَّهِ ٱلرَّحْمَٰنِ ٱلرَّحِيمِ ٱلرَّحْمَٰنُ';
  const r1 = R.align(B, 'الرَّحْمَنُ'); ok(r1.complete, 'basmala not required before ayah 1');
  const r2 = R.align('إِذْ قَالَ يُوسُفُ لِأَبِيهِ يَا أَبَتِ إِنِّي رَأَيْتُ', 'إِذْ قَالَ يُوسُفُ لِأَبِيهِ أَبَتِ إِنِّي رَأَيْتُ'); ok(r2.complete, 'clipped particle tolerated');
  const long = 'لَا يُكَلِّفُ اللَّهُ نَفْسًا إِلَّا وُسْعَهَا لَهَا مَا كَسَبَتْ';
  const r3 = R.align(long, 'لَا يُكَلِّفُ اللَّهُ إِلَّا وُسْعَهَا لَهَا مَا كَسَبَتْ'); ok(r3.words.filter((w) => w.status === 'unsure').length === 1 && r3.complete, 'lone dropped word is "unsure", not a mistake');
  const r4 = R.align(long, 'لَا يُكَلِّفُ اللَّهُ مَا كَسَبَتْ'); ok(!r4.complete, 'several skipped words still flagged');
  const parts = R.splitAtSilence(new Float32Array(16000 * 60).fill(0.1), 24); ok(parts.length >= 3 && parts.every((p) => p.length <= 24 * 16000), 'long audio is split into <=24 s parts');
}
console.log('leniency checks passed');
