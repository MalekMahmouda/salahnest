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
r = R.align(A2, 'الْحَمْدُ لِلَّهِ يَا رَبِّ الْعَالَمِينَ');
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
