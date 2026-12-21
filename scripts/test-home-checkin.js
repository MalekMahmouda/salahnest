'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const source = (f) => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');
const context = vm.createContext({
  window: {},
  initPhase3() {},
  localStorage: { getItem: () => null },
  document: { readyState: 'loading', addEventListener() {} },
  resolveTz: () => 'Asia/Riyadh',
  locationDateKey: (at, tz) => new Intl.DateTimeFormat('sv-SE', { timeZone: tz }).format(at),
});
vm.runInContext(source('js/store3.js'), context);
context.Store3 = context.window.Store3;
context.PRAYERS = context.Store3.PRAYERS;
context.S = { lat: 24.71, lon: 46.68, cfg: { method: '4', madhab: 'shafi', offsets: {} } };
const signature = source('js/app.js').match(/^function scheduleSettingsKey\([\s\S]+?\n\}/m);
assert.ok(signature, 'matching persisted schedule uses the same settings as the renderer');
vm.runInContext(signature[0] + '\n' + source('js/pages3.js'), context);
const { historySet, fullPrayerStreak, load } = context.Store3;
const db = load();
const setAll = (day) => context.PRAYERS.forEach(p => historySet(db,day,p,'done'));
setAll('2026-03-27'); setAll('2026-03-28'); setAll('2026-03-29');
historySet(db,'2026-03-30','Fajr','missed');
assert.equal(fullPrayerStreak(db, '2026-03-30'), 3, 'a partial today preserves yesterday’s full-day streak across DST');
assert.equal(fullPrayerStreak(db, '2026-03-31'), 0, 'a partial past day breaks the streak');
setAll('2026-03-30');
assert.equal(fullPrayerStreak(db, '2026-03-30'), 4, 'completing the fifth prayer extends the streak');
assert.equal(fullPrayerStreak(db, '2026-02-30'), 0, 'invalid calendar dates are rejected');
setAll('2026-12-31'); setAll('2027-01-01');
assert.equal(fullPrayerStreak(db, '2027-01-01'), 2, 'crosses a calendar year');

const day = '2026-12-20';
const at = (iso) => Date.parse(iso);
context.S.todaySchedule = { date: day, instants: {
  Fajr: at(`${day}T02:09:00Z`), Dhuhr: at(`${day}T08:51:00Z`), Asr: at(`${day}T11:49:00Z`),
  Maghrib: at(`${day}T14:09:00Z`), Isha: at(`${day}T15:39:00Z`),
}};
context.S.todayScheduleSettings = context.scheduleSettingsKey({ ...context.S.cfg, lat: context.S.lat, lon: context.S.lon, tz: 'Asia/Riyadh' });
const state = (iso) => JSON.parse(JSON.stringify(vm.runInContext(`homeCheckinState(new Date(${JSON.stringify(iso)}))`, context)));
assert.deepEqual(state(`${day}T02:08:59Z`), { day, prayer: '', ready: true }, 'future prayers cannot be entered through quick check-in');
assert.deepEqual(state(`${day}T02:09:00Z`), { day, prayer: 'Fajr', ready: true }, 'activates exactly at the scheduled instant');
assert.deepEqual(state(`${day}T13:12:00Z`), { day, prayer: 'Asr', ready: true }, 'checks in to the last started prayer, not the next one');
assert.deepEqual(state(`${day}T21:00:00Z`), { day: '2026-12-21', prayer: '', ready: false }, 'the active location midnight rejects yesterday’s timetable');
context.S.cfg.offsets.Maghrib = 10;
assert.deepEqual(state(`${day}T15:30:00Z`), { day, prayer: '', ready: false }, 'changing offsets invalidates stale timetable');
context.S.cfg.offsets.Maghrib = 0; context.S.lon = 30;
assert.deepEqual(state(`${day}T15:30:00Z`), { day, prayer: '', ready: false }, 'changing locations invalidates stale timetable');
console.log('PASS home check-in: full streaks, calendar rollover, no future check-in, exact start and stale schedule guards');
