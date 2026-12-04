'use strict';
const assert = require('assert');
global.window = {}; global.document = {}; global.indexedDB = {};
require('../js/tafsir.js');
const mk = (n) => ({ data: { surahs: Array.from({ length: n }, (_, i) => ({ ayahs: [{ text: '(آية) شرح ' + i }, { text: 'بدون قوسين' }] })) } });
const c = window.PTTafsir.compact(mk(114));
assert.strictEqual(c.length, 114); assert.strictEqual(c[0][0], 'شرح 0'); assert.strictEqual(c[3][1], 'بدون قوسين');
assert.throws(() => window.PTTafsir.compact(mk(5)), /bad tafsir/);
console.log('tafsir pack checks passed (3)');
