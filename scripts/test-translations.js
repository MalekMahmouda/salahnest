'use strict';
const assert = require('assert');
global.window = {}; global.document = {}; global.indexedDB = {};
require('../js/translations.js');
const T = window.PTTr;

// catalogue: unique codes, every entry complete, English present
const codes = T.LANGS.map((l) => l.code);
assert.strictEqual(new Set(codes).size, codes.length, 'language codes must be unique');
assert.ok(T.LANGS.length >= 15, 'expected a wide language set');
T.LANGS.forEach((l) => assert.ok(l.ed && l.native && l.en && l.who, 'incomplete language meta: ' + l.code));
assert.ok(codes.includes('en') && codes.includes('ur') && codes.includes('zh') && codes.includes('fr'));

// compact(): 114 surahs, trailing verse numbers dropped, short payloads rejected
const mk = (n) => ({ data: { surahs: Array.from({ length: n }, (_, i) => ({ ayahs: [{ text: 'meaning ' + i + ' [1]' }, { text: ' plain ' }] })) } });
const c = T.compact(mk(114));
assert.strictEqual(c.length, 114);
assert.strictEqual(c[0][0], 'meaning 0');
assert.strictEqual(c[3][1], 'plain');
assert.throws(() => T.compact(mk(5)), /bad translation payload/);

// the sync reader never invents text: English is bundled, others start empty
assert.strictEqual(T.current(), 'en');
assert.strictEqual(T.ayah(1, 1), null);
assert.strictEqual(T.langOf('ur').rtl, true);
assert.strictEqual(T.langOf('fr').rtl, false);

console.log('translation pack checks passed (5)');
