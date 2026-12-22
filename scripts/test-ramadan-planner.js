'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { clean, clockState, shiftDay, JUZ } = require('../js/ramadan-planner');
const quran = require('../data/quran.json');

assert.equal(JUZ.length, 30);
assert.equal(new Set(JUZ.map(String)).size, 30);
for (const [s, a] of JUZ) assert.equal(quran.surahs[s - 1].ayahs[a - 1].n, a);
assert.equal(shiftDay('2028-03-01', -1), '2028-02-29');
assert.equal(shiftDay('2026-12-31', 1), '2027-01-01');
assert.equal(shiftDay('2027-02-31', 1), '2027-02-31');
assert.deepEqual(clockState(49, '2027-01-01', 50, 600, 1000), {key:'toFajr',at:50,waterDay:'2026-12-31'});
assert.deepEqual(clockState(50, '2027-01-01', 50, 600, 1000), {key:'toIftar',at:600,waterDay:'2027-01-01'});
assert.deepEqual(clockState(600, '2027-01-01', 50, 600, 1000), {key:'toSuhoor',at:1000,waterDay:'2027-01-01'});
assert.equal(clockState(600, '2027-01-01', 50, 600, null).at,null);
assert.equal(clockState(600, '2027-01-01', null, 600, 1000).key,'noSchedule');
assert.equal(clockState(600, '2027-01-01', 900, 600, 1000).key,'noSchedule');
const raw = JSON.parse('{"lang":"__proto__","mode":"year","glasses":12,"bookmark":30,"theme":"night","habits":[{"id":"a","title":"Read lightly"}],"days":{"__proto__":{},"2027-01-01":{"fast":true,"ramadanWater":[250,500,999],"water":[500],"checked":["a","__proto__","a"],"tasks":[{"id":"1","title":"  Write  ","done":true},{"id":"1","title":"Duplicate"}],"sleep":375},"2027-02-31":{"fast":true}}}');
const v = clean(raw);
assert.deepEqual(v.days, {'2027-01-01':{fast:true,water:[500],ramadanWater:[250,500],sleep:375,tasks:[{id:'1',title:'Write',done:true}],checked:['a']}});
assert.equal(v.lang,'auto'); assert.equal(v.mode,'year'); assert.equal(v.bookmark,30);
assert.deepEqual(clean(v),v);
const state = new Map();
const context = vm.createContext({window:{PTPlanner:{clean}},localStorage:{getItem:(k)=>state.get(k),setItem:(k,x)=>state.set(k,x)},console});
const root = (f) => path.join(__dirname,'..',f);
vm.runInContext(fs.readFileSync(root('js/store3.js'),'utf8'),context);
context.window.Store3.save({prefs:{planner:v},history:{'2027-01-01':{Fajr:'done'}}});
const restored = JSON.parse(JSON.stringify(context.window.Store3.load()));
assert.deepEqual(restored.prefs.planner,v);
assert.equal(restored.history['2027-01-01'].Fajr,'done');
assert.match(fs.readFileSync(root('prayer-times.html'),'utf8'), /ramadan-planner\.js[\s\S]+store3\.js/);
for (const pipeline of ['scripts/build-www.js','scripts/build-web.js']) {
  const code = fs.readFileSync(root(pipeline),'utf8');
  assert.match(code,/ramadan-planner\.css/); assert.match(code,/ramadan-planner\.js/);
}
console.log('PASS offline planner: Quran index, prayer-time boundaries, night log rollover, validation, backup, and build wiring');
