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
assert.equal(f.status(1,0), 'followed');
assert.equal(f.status(1,1), 'followed');
assert.equal(f.status(1,2), '');
f.apply(pos('locked',loc(1,1),loc(1,3), {hold:'start'}));
assert.equal(f.status(1,2), '');
f.apply(pos('locked',loc(3,1),loc(3,1), {withdrawn:[loc(1,2)]}));
assert.equal(f.ayah, 3);
assert.equal(f.status(1,1), '');
assert.equal(f.status(2,0), '');
assert.equal(f.status(3,0), 'followed');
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

const fresh = () => create(112, 1, 3, words);
const lock = (x, a = 1, w = 2, timeMs = 1000) => x.apply(pos('locked', loc(a,1), loc(a,w), {timeMs}));
const candidate = (x, id, state, timeMs, location = loc(1,2), confidence = 0.72) =>
  x.apply({...issue(id, state, 'omitted_word', location, confidence), timeMs});
const stable = (x, id = 'retry', location = loc(1,2)) => {
  candidate(x,id,'suspected',1100,location);
  candidate(x,id,'uncertain',1900,location);
};
let q = fresh();
assert.deepEqual(q.review([],true), {locked:false,incomplete:false,retry:true,ayahs:[]});
lock(q);
assert.deepEqual(q.review([],true), {locked:true,incomplete:false,retry:true,ayahs:[]}, 'no event: general retry, never guessed verse');
stable(q);
assert.deepEqual(q.review([],false), {locked:true,incomplete:true,retry:true,ayahs:[]}, 'the per-ayah hint is opt-in');
assert.deepEqual(q.review([],true), {locked:true,incomplete:true,retry:true,ayahs:[1]});
assert.deepEqual(q.results([issue('retry','uncertain')]), [], 'even a terminal, well located hint cannot enter history');
assert.deepEqual(q.review([{a:1}],true).ayahs, [], 'do not duplicate a confirmed warning with a hint');
candidate(q,'retry','resolved',2000);
assert.deepEqual(q.review([],true).ayahs, [], 'a resolved candidate is gone');
for (const reset of [
  (x) => x.apply(pos('lost',null,null,{timeMs:2000})),
  (x) => x.apply(pos('locked',loc(2,1),loc(2,1),{timeMs:2000,relocated:{from:loc(1,2),to:loc(2,1)}})),
  (x) => x.apply(pos('locked',loc(1,1),loc(1,1),{timeMs:2000,withdrawn:[loc(1,2)]})),
]) {
  q = fresh(); lock(q); stable(q); reset(q);
  assert.deepEqual(q.review([],true).ayahs, []);
}
q = fresh(); lock(q); stable(q); q.apply(pos('lost',null,null,{timeMs:2000})); lock(q,2,1,3000);
assert.deepEqual(q.review([],true), {locked:true,incomplete:true,retry:true,ayahs:[]});
q = fresh(); lock(q);
candidate(q,'flicker','suspected',1100); candidate(q,'flicker','uncertain',1699);
candidate(q,'unanchored','suspected',1100,loc(3,1)); candidate(q,'unanchored','uncertain',2000,loc(3,1));
candidate(q,'weak','suspected',1100); candidate(q,'weak','uncertain',3000,loc(1,2),0.59);
assert.deepEqual(q.review([],true).ayahs, []);
for (let t=1020;t<=6020;t+=20) q.observeAudio(t,-75);
assert.equal(q.review([],true).incomplete,false,'normal silence/early stop is not loss');
for (let t=6040;t<=9740;t+=20) q.observeAudio(t,-20);
assert.equal(q.review([],true).incomplete,true,'sustained voiced audio without advancing offers general retry');
console.log('Verified neutral follow status, optional persistent guidance, lost lock, withdrawals, silence, and no hint persistence.');
