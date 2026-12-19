import assert from 'node:assert/strict';
import { buildTimetableModel } from '../timetable-model.mjs';

// Periods 0-8 like the user's EduPage page.
const dbi = { periods: {
  '0': { id: '0', name: '0', short: '0', starttime: '07:10', endtime: '07:55' },
  '1': { id: '1', name: '1', short: '1', starttime: '08:00', endtime: '08:45' },
  '2': { id: '2', name: '2', short: '2', starttime: '08:55', endtime: '09:40' },
  '3': { id: '3', name: '3', short: '3', starttime: '09:45', endtime: '10:30' },
  '4': { id: '4', name: '4', short: '4', starttime: '10:45', endtime: '11:30' },
  '5': { id: '5', name: '5', short: '5', starttime: '11:40', endtime: '12:25' },
  '6': { id: '6', name: '6', short: '6', starttime: '12:35', endtime: '13:20' },
  '7': { id: '7', name: '7', short: '7', starttime: '13:25', endtime: '14:10' },
  '8': { id: '8', name: '8', short: '8', starttime: '14:30', endtime: '15:15' }
} };
const L = (p, s, e, subject, extra = {}) => Object.assign({ periodId: p, start: s, end: e, subject, short: subject.slice(0, 3).toUpperCase(), room: 'R', teacher: 'T', group: '', cancelled: false, duration: 0 }, extra);
const days = {
  '2026-11-23': [ L('1', '08:00', '08:45', 'DMU'), L('2', '08:55', '11:30', 'SOXcv', { duration: 3 }), L('5', '11:40', '12:25', 'SOX') ],
  '2026-11-24': [ L('1', '08:00', '08:45', 'EPO', { cancelled: true }), L('2', '08:55', '09:40', 'DMU') ],
  '2026-11-27': [ L('1', '08:00', '14:10', 'OVY') ] // no duration given -> derived from times
};
const m = buildTimetableModel(dbi, days);
assert.equal(m.inferred, false);
assert.equal(m.periods.length, 9);
assert.equal(m.periods[0].num, '0');
const mon = m.days['2026-11-23'];
assert.equal(mon[1].periodIdx, 2);
assert.equal(mon[1].span, 3, 'SOXcv spans periods 2-4');
assert.equal(mon[2].periodIdx, 5);
assert.equal(m.days['2026-11-24'][0].cancelled, true);
assert.equal(m.days['2026-11-27'][0].span, 7, 'OVY spans periods 1-7 from times alone');

// Without dbi.periods the rows are inferred from lesson starts.
const m2 = buildTimetableModel({}, days);
assert.equal(m2.inferred, true);
assert.ok(m2.periods.length >= 3);
assert.equal(m2.days['2026-11-23'].find(l => l.subject === 'SOXcv').span >= 1, true);

// Unknown period id falls back to start time.
const m3 = buildTimetableModel(dbi, { d: [ L('zzz', '09:45', '10:30', 'MAT') ] });
assert.equal(m3.days.d[0].periodIdx, 3);
console.log('timetable-model tests passed');
