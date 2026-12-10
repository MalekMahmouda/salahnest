'use strict';
const assert = require('node:assert/strict');
const {create, MIN_CONFIDENCE} = require('../shared/tilawa-feedback');
const words = (a) => ({1:['a','b','c'], 2:['d','e'], 3:['f']}[a] || []);
const loc = (ayah, word, surah = 112) => ({surah, ayah, word});
const f = create(112, 1, 3, words);
const pos = (state, start, word, rest = {}) => ({type:'position', v:1, state, observed:word ? [{span:{start}, word}] : [], ...rest});
const issue = (id, state, errorClass = 'wrong_word', location = loc(1,2), confidence = 0.98) => ({type:'checker', v:1, id, state, errorClass, location, confidence});
assert.equal(MIN_CONFIDENCE, 0.8);
f.apply(pos('ambiguous',loc(1,1),loc(1,3)));
assert.equal(f.status(1,0), '');
f.apply(pos('locked',loc(1,1),loc(1,2)));
assert.equal(f.status(1,0), 'ok');
assert.equal(f.status(1,1), 'ok');
assert.equal(f.status(1,2), '');
f.apply(pos('locked',loc(1,1),loc(1,3), {hold:'start'}));
assert.equal(f.status(1,2), '');
f.apply(pos('locked',loc(3,1),loc(3,1), {withdrawn:[loc(1,2)]}));
assert.equal(f.ayah, 3);
assert.equal(f.status(1,1), '');
assert.equal(f.status(2,0), '');
assert.equal(f.status(3,0), 'ok');
f.apply(pos('locked',loc(1,1,1),loc(1,2,1)));
assert.equal(f.tracking, 'outside');
assert.equal(f.ayah, 3);
const events = [
  {...issue('suspicion','suspected','omitted_word'), due:true},
  issue('quiet','uncertain'),
  issue('word','confirmed'),
  issue('word','resolved'),
  issue('low','confirmed','wrong_word',loc(1,1),0.79),
  issue('foreign','confirmed','wrong_word',loc(1,1,1)),
  issue('tajweed','confirmed','short_vowel'),
  issue('bound','confirmed','wrong_word',loc(1,999)),
  issue('skip','confirmed','skipped_passage',loc(2,1)),
  issue('skipdup','confirmed','omitted_word',loc(2,1)),
  issue('extra','confirmed','added_word',loc(3,1)),
  issue('tail','confirmed','wrong_word',loc(1,3)),
];
for (const event of events) f.apply(event);
assert.deepEqual(f.results(events.slice(0,-1)), [
  {a:2,i:0,word:'d',status:'missed',heard:''},
  {a:3,i:0,word:'f',status:'added',heard:''},
]);
assert.deepEqual(create(112,1,3,words).results([]), [], 'silence or a cancelled attempt has no mistakes');
console.log('Tilawa feedback: verified ambiguity, holds, withdrawals, jumps, scope, low confidence, recovered skips, deduplication and final review gating.');
