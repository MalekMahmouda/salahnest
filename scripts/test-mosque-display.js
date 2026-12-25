'use strict';
const assert = require('node:assert/strict');
const { sanitize, shiftDay, timeline, phaseAt } = require('../js/tv-mode');
const ms = (s) => Date.parse(s);
const day = (date, instants) => ({ date, instants: Object.fromEntries(Object.entries(instants).map(([p, time]) => [p, ms(time)])) });
const yesterday = day('2026-12-24', { Isha:'2026-12-24T20:55:00Z' }); // 23:55 in Riyadh
const today = day('2026-12-25', { Fajr:'2026-12-25T02:11:00Z', Dhuhr:'2026-12-25T09:00:00Z', Asr:'2026-12-25T12:00:00Z', Maghrib:'2026-12-25T14:30:00Z', Isha:'2026-12-25T16:00:00Z' });
const tomorrow = day('2026-12-26', { Fajr:'2026-12-26T02:14:00Z' });
const settings = sanitize({ times:{ Dhuhr:'12:15', Asr:'14:59', Friday:'12:30' }, delays:{ Fajr:'0', Dhuhr:30, Maghrib:5, Isha:10 }, prayerMinutes:12, dhikrMinutes:6 });
const events = timeline([yesterday, today, tomorrow], settings, 'Asia/Riyadh');
const at = (time) => phaseAt(events, ms(time));
assert.equal(settings.delays.Fajr, 0);
assert.equal(settings.times.Friday, '12:30');
assert.equal(sanitize({ delays:{ Isha:121, Asr:'1.5', Fajr:false }, prayerMinutes:0, dhikrMinutes:null }).delays.Isha, null);
assert.equal(sanitize({ delays:{ Asr:'1.5' } }).delays.Asr, null);
assert.equal(sanitize({ delays:{ Fajr:false } }).delays.Fajr, null);
assert.equal(sanitize({ prayerMinutes:0 }).prayerMinutes, 10);
assert.equal(sanitize({ dhikrMinutes:null }).dhikrMinutes, 8);
assert.equal(sanitize({ times:{ Isha:'20:05' } }).times.Isha, '20:05');
assert.equal(shiftDay('2026-12-31', 1), '2027-01-01');
assert.equal(shiftDay('2026-03-01', -1), '2026-02-28');
assert.equal(at('2026-12-24T20:59:59Z').phase, 'iqama');
assert.equal(at('2026-12-24T21:05:00Z').phase, 'prayer');
assert.equal(at('2026-12-24T21:17:00Z').phase, 'dhikr');
assert.equal(at('2026-12-24T21:23:00Z').phase, 'next');
assert.equal(at('2026-12-25T02:11:00Z').phase, 'prayer'); // zero-delay iqama
assert.equal(at('2026-12-25T08:59:59Z').phase, 'next');
assert.equal(at('2026-12-25T08:59:59Z').prayer.iqama, ms('2026-12-25T09:15:00Z')); // fixed wins
assert.equal(at('2026-12-25T09:00:00Z').phase, 'iqama');
assert.equal(at('2026-12-25T09:14:59Z').phase, 'iqama');
assert.equal(at('2026-12-25T09:15:00Z').phase, 'prayer');
assert.equal(at('2026-12-25T09:26:59Z').phase, 'prayer');
assert.equal(at('2026-12-25T09:27:00Z').phase, 'dhikr');
assert.equal(at('2026-12-25T09:32:59Z').phase, 'dhikr');
assert.equal(at('2026-12-25T09:33:00Z').phase, 'next');
assert.equal(at('2026-12-25T12:00:00Z').prayer.prayer, 'Maghrib'); // invalid Asr is never used
assert.equal(events.find(e => e.prayer === 'Asr').invalid, true);
assert.equal(at('2026-12-25T22:00:00Z').prayer.adhan, ms('2026-12-26T02:14:00Z'));
const [skipped, kept] = timeline([today], sanitize({ delays:{ Maghrib:90, Isha:0 }, prayerMinutes:60 }), 'UTC').slice(-2);
assert.equal(skipped.iqama, null); // at the next adhan, rejected
assert.equal(kept.iqama, kept.adhan);
const close = day('2026-12-25', { Fajr:'2026-12-25T05:00:00Z', Dhuhr:'2026-12-25T05:15:00Z' });
const [compressed] = timeline([close], sanitize({ delays:{ Fajr:10 }, prayerMinutes:30, dhikrMinutes:30 }), 'UTC');
assert.equal(compressed.prayerEnd, ms('2026-12-25T05:15:00Z'));
assert.equal(compressed.dhikrEnd, compressed.prayerEnd);
const spring = day('2026-03-08', { Fajr:'2026-03-08T06:00:00Z' });
const [gap] = timeline([spring], sanitize({times:{Fajr:'02:30'}}), 'America/New_York');
assert.equal(gap.iqama, null);
const autumn = day('2026-11-01', { Fajr:'2026-11-01T05:40:00Z' });
const [fold] = timeline([autumn], sanitize({times:{Fajr:'01:30'}}), 'America/New_York');
assert.equal(fold.iqama, ms('2026-11-01T06:30:00Z'));
assert.equal(phaseAt([], 0).prayer, undefined);
assert.equal(timeline([today], sanitize(null), 'Asia/Riyadh').some(x => x.iqama != null), false);
console.log('Mosque display: phase boundaries, no schedule, fixed and offset iqama, migration, location midnight, DST gap/fold and overlap passed.');
