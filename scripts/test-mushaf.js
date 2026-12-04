'use strict';
const assert = require('assert');
global.window = {}; global.document = {}; global.indexedDB = {};
require('../js/mushaf.js');
const w = (t, n, type) => ({ char_type_name: type || 'word', text_uthmani: t, line_number: n });
const L = window.PTMushaf.layout({ verses: [
  { verse_key: '1:2', words: [w('a', 3), w('b', 3), w('', 3, 'end'), w('c', 4)] },
  { verse_key: '1:3', words: [w('d', 4), w('', 4, 'end')] }] });
assert.strictEqual(L.lines.length, 2); assert.strictEqual(L.lines[0].n, 3);
assert.strictEqual(L.lines[0].items.length, 3); assert.strictEqual(L.lines[0].items[2].end, true); assert.strictEqual(L.lines[0].items[2].t, '2');
assert.strictEqual(L.first, '1:2');
assert.throws(() => window.PTMushaf.layout({ verses: [] }), /bad page/);
console.log('mushaf layout checks passed (5)');
