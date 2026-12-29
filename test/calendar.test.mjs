// Tests of src/calendar.ts, run against the build: `npm test` compiles first.
// The API here is a stand-in held in memory. Nothing in this file reaches JPI.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  MAX_GUIDS,
  MAX_DAYS,
  CalendarInputError,
  dayOf,
  normaliseDate,
  checkWorkTime,
  parseGuids,
  parseDays,
  parseDates,
  isDryRun,
  duplicateDays,
  mergeDays,
  WEEKDAYS,
  weekdayOf,
  weekdayHours,
  resetDays,
  RESET_NOTE,
  LEFT_IN_JPI,
  inRange,
  verifySet,
  listCalendarExceptions,
  setCalendarExceptions,
  resetCalendarExceptions
} from '../dist/calendar.js';

const A = '11111111-1111-1111-1111-111111111111';
const B = '22222222-2222-2222-2222-222222222222';
const C = '33333333-3333-3333-3333-333333333333';

const DAY_SHIFT = '08:10-10:00 10:10-12:00 13:00-15:00 15:10-17:30';
const HALF_DAY = '08:10-12:00';

/** The hours of a normal week: five full days, a half Saturday, a closed Sunday. */
function week() {
  return [
    { DayOfWeek: 'Monday', WorkTime: DAY_SHIFT },
    { DayOfWeek: 'Tuesday', WorkTime: DAY_SHIFT },
    { DayOfWeek: 'Wednesday', WorkTime: DAY_SHIFT },
    { DayOfWeek: 'Thursday', WorkTime: DAY_SHIFT },
    { DayOfWeek: 'Friday', WorkTime: DAY_SHIFT },
    { DayOfWeek: 'Saturday', WorkTime: HALF_DAY },
    { DayOfWeek: 'Sunday', WorkTime: '' }
  ];
}

/**
 * A calendar as JPI returns one: sorted, "nothing" held as "" in one record and null in the next.
 * The days are a Friday, a Saturday, a Monday, a Saturday and a Tuesday.
 */
function existing() {
  return [
    { Date: '2027-01-01T00:00:00', WorkTime: '', Note: 'New Year', Category: '' },
    { Date: '2027-01-09T00:00:00', WorkTime: '08:00-12:00', Note: 'half day', Category: null },
    { Date: '2027-02-15T00:00:00', WorkTime: '', Note: 'service', Category: 'Maintenance' },
    { Date: '2027-03-06T00:00:00', WorkTime: '00:00-24:00', Note: '', Category: 'Extra Time' },
    { Date: '2027-04-13T00:00:00', WorkTime: '', Note: null, Category: 'Vacation' }
  ];
}

function wanted(days) {
  return parseDays(days);
}

/**
 * A stand-in for JPI.
 *
 * `patch` is what its PATCH does with the list. "merge" is what the live API was measured to do and is the default
 * here: a day sent is added or overwrites the day on that date, a day left out stays (so an empty list changes
 * nothing), a WorkTime of null is kept as "" with no note and no category, and the days come back sorted by date.
 * "replace" keeps only the list that was sent: not what JPI does today, and the tools must be right under it too.
 *
 * `fault` breaks it on purpose: lossy = the first day that was sent back unchanged is dropped; rewrite = every work
 * time sent comes back as another; ignore = the write is accepted and nothing is stored; refuse = the write fails.
 */
function fakeApi(calendars, { patch = 'merge', fault = null } = {}) {
  const calls = [];
  const dayOfEntry = (entry) => entry.Date.slice(0, 10);
  const stored = (day) => (day.WorkTime === null || day.WorkTime === undefined ? { Date: day.Date, WorkTime: '' } : structuredClone(day));
  return {
    calls,
    calendars,
    writes: () => calls.filter((call) => call[0] === 'write'),
    async read(guid) {
      calls.push(['read', guid]);
      const calendar = calendars[guid];
      if (!calendar) {
        throw Object.assign(new Error('JPI API Error: 404 Not Found'), { status: 404, body: 'no such resource' });
      }
      return structuredClone({
        Guid: guid,
        Name: calendar.Name,
        ...(calendar.week === null ? {} : { WorktimesPerWeekday: calendar.week ?? week() }),
        ...(calendar.noList ? {} : { CalendarExceptions: calendar.exceptions }),
        LoadData: [{ Date: '2027-01-01T00:00:00', Capacity: 0, Load: 0, Idle: 0 }]
      });
    },
    async write(guid, list) {
      calls.push(['write', guid, structuredClone(list)]);
      const calendar = calendars[guid];
      if (fault === 'refuse') {
        throw Object.assign(new Error('JPI API Error: 500 Internal Server Error'), { status: 500, body: { Message: 'boom' } });
      }
      if (fault === 'ignore') return;
      const before = new Set(calendar.exceptions.map((entry) => JSON.stringify(entry)));
      const unchanged = list.find((day) => before.has(JSON.stringify(day)));
      if (patch === 'replace') calendar.exceptions = list.map(stored);
      else {
        for (const day of list) {
          const at = calendar.exceptions.findIndex((entry) => dayOfEntry(entry) === dayOfEntry(day));
          if (at >= 0) calendar.exceptions[at] = stored(day);
          else calendar.exceptions.push(stored(day));
        }
      }
      if (fault === 'lossy' && unchanged) {
        calendar.exceptions = calendar.exceptions.filter((entry) => dayOfEntry(entry) !== dayOfEntry(unchanged));
      }
      if (fault === 'rewrite') {
        for (const day of list) {
          if (day.WorkTime) calendar.exceptions.find((entry) => dayOfEntry(entry) === dayOfEntry(day)).WorkTime = '08:00-17:00';
        }
      }
      calendar.exceptions.sort((a, b) => (a.Date < b.Date ? -1 : a.Date > b.Date ? 1 : 0));
    }
  };
}

function refused(fn, pattern) {
  assert.throws(fn, (error) => {
    assert.ok(error instanceof CalendarInputError, `a ${error?.name} was thrown: ${error?.message}`);
    assert.match(error.message, pattern);
    return true;
  });
}

// ============================================
// Dates
// ============================================

test('a date is taken as YYYY-MM-DD or YYYY-MM-DDT00:00:00 and stored with the time', () => {
  assert.equal(normaliseDate('2027-01-05'), '2027-01-05T00:00:00');
  assert.equal(normaliseDate('2027-01-05T00:00:00'), '2027-01-05T00:00:00');
  assert.equal(normaliseDate('2028-02-29'), '2028-02-29T00:00:00');
  assert.equal(dayOf('2027-01-05T00:00:00'), '2027-01-05');
  assert.equal(dayOf(null), '');
});

test('a date in any other form is refused', () => {
  for (const bad of ['2027-1-5', '05/01/2027', '2027-01-05T08:00:00', '2027-01-05T00:00:00Z', '2027-01-05 00:00:00', 'tomorrow', '']) {
    refused(() => normaliseDate(bad), /is not YYYY-MM-DD or YYYY-MM-DDT00:00:00/);
  }
  for (const bad of [20270105, null, undefined, {}]) {
    refused(() => normaliseDate(bad), /must be text/);
  }
});

test('a date that is not on the calendar is refused', () => {
  for (const bad of ['2027-02-30', '2027-02-29', '2027-13-01', '2027-00-10', '2027-04-31', '2027-01-00']) {
    refused(() => normaliseDate(bad), /is not a day of the calendar/);
  }
});

// ============================================
// Work time
// ============================================

test('the work times JPI understands pass', () => {
  for (const good of ['', '00:00-24:00', DAY_SHIFT, '08:00-12:00 13:00-17:00', '08:00-12:00 12:00-17:00', '17:30-21:00', '00:00-00:01', '23:59-24:00']) {
    assert.equal(checkWorkTime(good), null, good);
  }
});

test('a work time that is not text is refused', () => {
  for (const bad of [null, undefined, 8, [], { from: '08:00' }]) {
    assert.match(checkWorkTime(bad), /WorkTime must be text/);
  }
});

test('a work time of null is refused because JPI would store it as a closed day', () => {
  // Measured on the live API: WorkTime null goes in as "", note and category are dropped, and the day is closed.
  // It is never a way to remove an exception, so it must not get as far as a request.
  for (const bad of [null, undefined]) {
    assert.match(checkWorkTime(bad), /JPI stores a WorkTime that is not text as "", which closes the whole day/);
    refused(() => parseDays([{ Date: '2027-01-16', WorkTime: bad }]), /days\[0\] \(2027-01-16\): WorkTime must be text.*closes the whole day/);
  }
});

test('a work time with stray or doubled spaces is refused', () => {
  for (const bad of [' 08:00-12:00', '08:00-12:00 ', '08:00-12:00  13:00-17:00', '08:00-12:00\t13:00-17:00', '08:00-12:00\n13:00-17:00', ' ']) {
    assert.match(checkWorkTime(bad), /one single space/, JSON.stringify(bad));
  }
});

test('a segment that is not HH:MM-HH:MM is refused', () => {
  for (const bad of ['8:00-12:00', '08:00', '08:00-12:00,13:00-17:00', '08.00-12.00', '0800-1200', '08:00-12:00-13:00', '08:00 - 12:00', 'closed', '08:00-12:0']) {
    assert.match(checkWorkTime(bad), /is not HH:MM-HH:MM/, bad);
  }
});

test('a time that is not a time of day is refused', () => {
  assert.match(checkWorkTime('25:00-26:00'), /25:00 is not a time of day/);
  assert.match(checkWorkTime('08:60-09:00'), /08:60 is not a time of day/);
  assert.match(checkWorkTime('08:00-12:75'), /12:75 is not a time of day/);
  assert.match(checkWorkTime('08:00-25:00'), /25:00 is not a time of day/);
  assert.match(checkWorkTime('08:00-24:30'), /24:30 is not a time of day/);
});

test('24:00 is refused as a start', () => {
  assert.match(checkWorkTime('24:00-24:00'), /24:00 can only end a segment/);
  assert.match(checkWorkTime('08:00-12:00 24:00-24:00'), /24:00 can only end a segment/);
});

test('a segment that does not start before it ends is refused', () => {
  assert.match(checkWorkTime('12:00-08:00'), /the start must be before the end/);
  assert.match(checkWorkTime('08:00-08:00'), /the start must be before the end/);
  assert.match(checkWorkTime('22:00-06:00'), /the start must be before the end/);
});

test('segments out of order are refused', () => {
  assert.match(checkWorkTime('13:00-17:00 08:00-12:00'), /out of order/);
});

test('segments that overlap are refused', () => {
  assert.match(checkWorkTime('08:00-12:00 11:00-15:00'), /overlaps the one before it/);
  assert.match(checkWorkTime('08:00-12:00 08:00-10:00'), /overlaps the one before it/);
  assert.match(checkWorkTime('00:00-24:00 08:00-12:00'), /overlaps the one before it/);
});

// ============================================
// What a caller sent
// ============================================

test('days are checked and put in the form that is sent', () => {
  assert.deepEqual(
    parseDays([
      { Date: '2027-01-16', WorkTime: '08:00-17:00', Note: 'overtime', Category: 'Extra Time' },
      { Date: '2027-01-17T00:00:00', WorkTime: '' }
    ]),
    [
      { Date: '2027-01-16T00:00:00', WorkTime: '08:00-17:00', Note: 'overtime', Category: 'Extra Time' },
      { Date: '2027-01-17T00:00:00', WorkTime: '', Note: '', Category: '' }
    ]
  );
});

test('a category is passed through unchanged, whatever it is', () => {
  for (const category of ['Vacation', 'Maintenance', 'Extra Time', 'Sick leave', 'Miscellaneous', 'something new', ' padded ']) {
    assert.equal(parseDays([{ Date: '2027-01-16', WorkTime: '', Category: category }])[0].Category, category);
  }
  assert.equal(parseDays([{ Date: '2027-01-16', WorkTime: '', Category: null, Note: null }])[0].Category, '');
});

test('days that cannot be used are refused with the reason', () => {
  refused(() => parseDays('2027-01-16'), /days must be a list/);
  refused(() => parseDays(undefined), /days must be a list/);
  refused(() => parseDays([]), /days is empty/);
  refused(() => parseDays(['2027-01-16']), /days\[0\] must be \{ Date, WorkTime/);
  refused(() => parseDays([{ Date: '16/01/2027', WorkTime: '' }]), /days\[0\]\.Date "16\/01\/2027" is not YYYY-MM-DD/);
  refused(() => parseDays([{ WorkTime: '' }]), /days\[0\]\.Date must be text/);
  refused(() => parseDays([{ Date: '2027-01-16' }]), /days\[0\] \(2027-01-16\): WorkTime must be text/);
  refused(() => parseDays([{ Date: '2027-01-16', WorkTime: '8-17' }]), /days\[0\] \(2027-01-16\): WorkTime segment "8-17" is not HH:MM-HH:MM/);
  refused(() => parseDays([{ Date: '2027-01-16', WorkTime: '', Note: 5 }]), /days\[0\]\.Note must be text/);
  refused(() => parseDays([{ Date: '2027-01-16', WorkTime: '', Category: ['Vacation'] }]), /days\[0\]\.Category must be text/);
  refused(() => parseDays([{ Date: '2027-01-16', WorkTime: '', Notes: 'typo' }]), /days\[0\] has Notes; a day has only Date, WorkTime, Note and Category/);
});

test('the same date twice in one call is refused, whichever form it is written in', () => {
  refused(
    () => parseDays([{ Date: '2027-01-16', WorkTime: '' }, { Date: '2027-01-16T00:00:00', WorkTime: '08:00-12:00' }]),
    /Date 2027-01-16 is given twice/
  );
  refused(() => parseDates(['2027-01-16', '2027-01-17', '2027-01-16T00:00:00']), /Date 2027-01-16 is given twice/);
});

test('60 days pass and 61 are refused', () => {
  const days = Array.from({ length: MAX_DAYS + 1 }, (_, i) => {
    const date = new Date(Date.UTC(2027, 0, 1 + i)).toISOString().slice(0, 10);
    return { Date: date, WorkTime: '' };
  });
  assert.equal(MAX_DAYS, 60);
  assert.equal(parseDays(days.slice(0, 60)).length, 60);
  refused(() => parseDays(days), /days has 61 entries; the limit is 60/);
  assert.equal(parseDates(days.slice(0, 60).map((day) => day.Date)).length, 60);
  refused(() => parseDates(days.map((day) => day.Date)), /dates has 61 entries; the limit is 60/);
});

test('dates to reset come back as days, and a bad one is refused', () => {
  assert.deepEqual(parseDates(['2027-01-16', '2027-01-17T00:00:00']), ['2027-01-16', '2027-01-17']);
  refused(() => parseDates(['2027-01-16', 'next friday']), /dates\[1\] "next friday" is not YYYY-MM-DD/);
  refused(() => parseDates([]), /dates is empty/);
  refused(() => parseDates('2027-01-16'), /dates must be a list/);
});

test('20 guids pass and 21 are refused', () => {
  const guids = Array.from({ length: MAX_GUIDS + 1 }, (_, i) => `00000000-0000-0000-0000-${String(i).padStart(12, '0')}`);
  assert.equal(MAX_GUIDS, 20);
  assert.equal(parseGuids(guids.slice(0, 20)).length, 20);
  refused(() => parseGuids(guids), /guids has 21 entries; the limit is 20/);
});

test('guids that cannot be used are refused', () => {
  refused(() => parseGuids([]), /guids is empty/);
  refused(() => parseGuids(A), /guids must be a list/);
  refused(() => parseGuids([A, 7]), /guids\[1\] must be a resource GUID/);
  refused(() => parseGuids([`${A}/../jobs`]), /guids\[0\] must be a resource GUID/);
  refused(() => parseGuids(['']), /guids\[0\] must be a resource GUID/);
  refused(() => parseGuids([A, B, A.toUpperCase()]), /is given twice/);
});

test('only an explicit false is not a dry run', () => {
  for (const value of [undefined, null, true, 'true', '', 0, 'no', 'False ']) assert.equal(isDryRun(value), true, String(value));
  assert.equal(isDryRun(false), false);
  assert.equal(isDryRun('false'), false);
});

// ============================================
// Merge
// ============================================

test('merge keeps untouched days identical and in order, replaces the same date, adds a new one', () => {
  const before = existing();
  const snapshot = JSON.stringify(before);
  const days = wanted([
    { Date: '2027-02-15', WorkTime: '08:00-12:00', Note: 'service, morning only', Category: 'Maintenance' },
    { Date: '2027-01-16', WorkTime: '08:00-17:00', Note: 'overtime', Category: 'Extra Time' },
    { Date: '2027-12-31', WorkTime: '' }
  ]);

  const { merged, added, replaced } = mergeDays(before, days);

  assert.equal(JSON.stringify(before), snapshot, 'the list that was read is not altered');
  assert.deepEqual(merged.map((day) => dayOf(day.Date)), ['2027-01-01', '2027-01-09', '2027-01-16', '2027-02-15', '2027-03-06', '2027-04-13', '2027-12-31']);

  // Untouched: the very objects that were read, so what is sent is what was read, byte for byte.
  const untouched = merged.filter((day) => !days.includes(day));
  assert.equal(untouched.length, 4);
  for (const day of untouched) assert.ok(before.includes(day));
  assert.equal(JSON.stringify(untouched), JSON.stringify([before[0], before[1], before[3], before[4]]));

  assert.deepEqual(added.map((day) => day.Date), ['2027-01-16T00:00:00', '2027-12-31T00:00:00']);
  assert.equal(replaced.length, 1);
  assert.equal(replaced[0].Date, '2027-02-15');
  assert.equal(replaced[0].was, before[2]);
  assert.deepEqual(replaced[0].now, { Date: '2027-02-15T00:00:00', WorkTime: '08:00-12:00', Note: 'service, morning only', Category: 'Maintenance' });
  assert.equal(merged[3], replaced[0].now);
});

test('a replaced day does not keep its old note or category', () => {
  const { merged } = mergeDays(existing(), wanted([{ Date: '2027-04-13', WorkTime: DAY_SHIFT }]));
  assert.deepEqual(merged[4], { Date: '2027-04-13T00:00:00', WorkTime: DAY_SHIFT, Note: '', Category: '' });
});

test('merge into an empty calendar, and into one that is not sorted', () => {
  const days = wanted([{ Date: '2027-05-02', WorkTime: '' }, { Date: '2027-05-01', WorkTime: '' }]);
  assert.deepEqual(mergeDays([], days).merged.map((day) => dayOf(day.Date)), ['2027-05-01', '2027-05-02']);

  const unsorted = [existing()[4], existing()[0], existing()[2]];
  const { merged } = mergeDays(unsorted, wanted([{ Date: '2027-03-01', WorkTime: '' }]));
  assert.deepEqual(merged.filter((day) => unsorted.includes(day)), unsorted, 'the order that was read stays');
  assert.equal(merged.length, 4);
});

// ============================================
// Reset: the weekday and its hours
// ============================================

test('the day of the week comes from the date alone', () => {
  assert.deepEqual(WEEKDAYS, ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']);
  const known = {
    '2026-12-31': 'Thursday',
    '2027-01-01': 'Friday',
    '2027-01-02': 'Saturday',
    '2027-01-03': 'Sunday',
    '2027-01-04': 'Monday',
    '2027-02-28': 'Sunday',
    '2027-03-01': 'Monday',
    '2028-02-29': 'Tuesday',
    '2028-03-01': 'Wednesday',
    '2000-01-01': 'Saturday'
  };
  for (const [date, weekday] of Object.entries(known)) {
    assert.equal(weekdayOf(date), weekday, date);
    assert.equal(weekdayOf(`${date}T00:00:00`), weekday, date);
  }
  refused(() => weekdayOf('2027-02-30'), /is not a day of the calendar/);
});

test('the day of the week does not drift with the time zone of the machine', () => {
  const was = process.env.TZ;
  try {
    // From fourteen hours ahead of UTC to eleven behind: midnight of a date is a different day in between.
    for (const zone of ['Pacific/Kiritimati', 'Asia/Bangkok', 'UTC', 'America/Los_Angeles', 'Pacific/Pago_Pago']) {
      process.env.TZ = zone;
      assert.equal(weekdayOf('2027-01-03'), 'Sunday', zone);
      assert.equal(weekdayOf('2027-01-04'), 'Monday', zone);
      assert.equal(weekdayOf('2027-03-28'), 'Sunday', zone);
      assert.equal(weekdayOf('2027-11-07'), 'Sunday', zone);
      assert.equal(normaliseDate('2027-01-03'), '2027-01-03T00:00:00', zone);
    }
  } finally {
    if (was === undefined) delete process.env.TZ;
    else process.env.TZ = was;
  }
});

test('the weekday hours are the resource\'s own, and "" is an answer', () => {
  assert.equal(weekdayHours(week(), 'Monday'), DAY_SHIFT);
  assert.equal(weekdayHours(week(), 'Saturday'), HALF_DAY);
  assert.equal(weekdayHours(week(), 'Sunday'), '', 'a closed weekday is closed, not unknown');
  assert.equal(weekdayHours(week(), 'sunday'), '');
  assert.equal(weekdayHours([{ DayOfWeek: 'Monday', WorkTime: '7:30-16:00' }], 'Monday'), '7:30-16:00', 'copied as read, not judged');
});

test('a weekday without an entry, or with an entry that has no hours, is unknown', () => {
  const noSunday = week().filter((entry) => entry.DayOfWeek !== 'Sunday');
  assert.equal(weekdayHours(noSunday, 'Sunday'), null);
  assert.equal(weekdayHours([{ DayOfWeek: 'Sunday', WorkTime: null }], 'Sunday'), null);
  assert.equal(weekdayHours([{ DayOfWeek: 'Sunday' }], 'Sunday'), null);
  assert.equal(weekdayHours([null, 'Sunday', { WorkTime: '' }], 'Sunday'), null);
  for (const nothing of [undefined, null, [], {}, 'Sunday']) assert.equal(weekdayHours(nothing, 'Sunday'), null);
});

test('reset gives each day that has an exception the hours of its weekday, and names what was not there', () => {
  const before = existing();
  const snapshot = JSON.stringify(before);

  const { days, not_found, no_hours } = resetDays(before, ['2027-01-09', '2027-06-01', '2027-04-13', '2027-02-15T00:00:00'], week());

  assert.equal(JSON.stringify(before), snapshot);
  assert.deepEqual(days, [
    { Date: '2027-01-09T00:00:00', WorkTime: HALF_DAY, Note: RESET_NOTE, Category: '' },
    { Date: '2027-04-13T00:00:00', WorkTime: DAY_SHIFT, Note: RESET_NOTE, Category: '' },
    { Date: '2027-02-15T00:00:00', WorkTime: DAY_SHIFT, Note: RESET_NOTE, Category: '' }
  ]);
  assert.deepEqual(not_found, ['2027-06-01']);
  assert.deepEqual(no_hours, []);
  assert.match(RESET_NOTE, /deleted in JPI/);
});

test('reset of a Sunday whose weekday hours are "" leaves the day closed', () => {
  const overtime = [{ Date: '2027-01-17T00:00:00', WorkTime: '08:00-12:00', Note: 'overtime', Category: 'Extra Time' }];
  const { days, no_hours } = resetDays(overtime, ['2027-01-17'], week());
  assert.deepEqual(days, [{ Date: '2027-01-17T00:00:00', WorkTime: '', Note: RESET_NOTE, Category: '' }]);
  assert.deepEqual(no_hours, []);
});

test('reset of days that have no exception writes nothing', () => {
  const { days, not_found, no_hours } = resetDays(existing(), ['2027-06-01', '2027-06-06'], []);
  assert.deepEqual(days, []);
  assert.deepEqual(not_found, ['2027-06-01', '2027-06-06']);
  assert.deepEqual(no_hours, [], 'a day that is not reset needs no weekday hours');
});

test('reset names the days whose weekday has no hours on the resource', () => {
  const noSaturday = week().filter((entry) => entry.DayOfWeek !== 'Saturday');
  const { days, no_hours } = resetDays(existing(), ['2027-01-09', '2027-02-15', '2027-03-06'], noSaturday);
  assert.deepEqual(no_hours, ['2027-01-09 (Saturday)', '2027-03-06 (Saturday)']);
  assert.deepEqual(days.map((day) => day.Date), ['2027-02-15T00:00:00']);
});

// ============================================
// Range
// ============================================

test('the range includes both ends, either end may be left out, and the result is sorted', () => {
  const list = [existing()[3], existing()[0], existing()[4], existing()[1], existing()[2]];
  const days = (from, to) => inRange(list, from, to).map((day) => dayOf(day.Date));

  assert.deepEqual(days(), ['2027-01-01', '2027-01-09', '2027-02-15', '2027-03-06', '2027-04-13']);
  assert.deepEqual(days('2027-01-09', '2027-03-06'), ['2027-01-09', '2027-02-15', '2027-03-06']);
  assert.deepEqual(days('2027-01-10T00:00:00', '2027-03-05T00:00:00'), ['2027-02-15']);
  assert.deepEqual(days('2027-03-06'), ['2027-03-06', '2027-04-13']);
  assert.deepEqual(days(undefined, '2027-01-01'), ['2027-01-01']);
  assert.deepEqual(days('2027-02-15', '2027-02-15'), ['2027-02-15']);
  assert.deepEqual(days('2028-01-01'), []);
  assert.equal(list[0].Date, '2027-03-06T00:00:00', 'the list handed in keeps its order');
});

test('a range that cannot be used is refused', () => {
  refused(() => inRange(existing(), '2027-03-01', '2027-01-01'), /from 2027-03-01 is after to 2027-01-01/);
  refused(() => inRange(existing(), 'January'), /from "January" is not YYYY-MM-DD/);
  refused(() => inRange(existing(), undefined, '2027-02-31'), /to "2027-02-31" is not a day of the calendar/);
});

// ============================================
// Verification
// ============================================

const SET = [
  { Date: '2027-02-15', WorkTime: '08:00-12:00', Note: 'service, morning only', Category: 'Maintenance' },
  { Date: '2027-01-16', WorkTime: '08:00-17:00', Note: 'overtime', Category: 'Extra Time' }
];

test('a set that came back as sent is verified', () => {
  const days = wanted(SET);
  const after = structuredClone(mergeDays(existing(), days).merged);
  const verdict = verifySet(existing(), days, after);
  assert.equal(verdict.verified, true);
  assert.equal(verdict.problem, undefined);
});

test('"" and null are the same nothing, and the order that comes back does not matter', () => {
  const days = wanted([{ Date: '2027-01-16', WorkTime: '' }]);
  const after = structuredClone(mergeDays(existing(), days).merged).reverse();
  for (const day of after) {
    for (const field of ['WorkTime', 'Note', 'Category']) {
      if (day[field] === '') day[field] = null;
      else if (day[field] === null) day[field] = '';
    }
  }
  assert.equal(verifySet(existing(), days, after).verified, true);
});

test('verification catches a lost day', () => {
  const days = wanted(SET);
  const after = structuredClone(mergeDays(existing(), days).merged).filter((day) => dayOf(day.Date) !== '2027-03-06');
  const verdict = verifySet(existing(), days, after);
  assert.equal(verdict.verified, false);
  assert.deepEqual(verdict.lost, ['2027-03-06']);
  assert.match(verdict.problem, /LOST, not touched by this call and now gone: 2027-03-06/);
});

test('verification catches every other day being lost, as a replacing PATCH would do to a list of one', () => {
  const days = wanted(SET);
  const verdict = verifySet(existing(), days, structuredClone(days));
  assert.equal(verdict.verified, false);
  assert.deepEqual(verdict.lost, ['2027-01-01', '2027-01-09', '2027-03-06', '2027-04-13']);
  assert.deepEqual(verdict.missing, []);
});

test('verification catches a changed day', () => {
  const days = wanted(SET);
  for (const [field, value] of [['WorkTime', '08:00-12:00'], ['Note', 'someone else wrote this'], ['Category', 'Sick leave']]) {
    const after = structuredClone(mergeDays(existing(), days).merged);
    after.find((day) => dayOf(day.Date) === '2027-01-01')[field] = value;
    const verdict = verifySet(existing(), days, after);
    assert.equal(verdict.verified, false, field);
    assert.deepEqual(verdict.changed, ['2027-01-01']);
    assert.match(verdict.problem, /not touched by this call and now different: 2027-01-01/);
    assert.match(verdict.problem, new RegExp(`2027-01-01: ${field} sent `));
  }
});

test('verification catches a missing wanted day', () => {
  const days = wanted(SET);
  const verdict = verifySet(existing(), days, existing());
  assert.equal(verdict.verified, false);
  assert.deepEqual(verdict.missing, ['2027-01-16']);
  assert.deepEqual(verdict.differ, ['2027-02-15'], 'the day that was to be replaced still reads as before');
  assert.match(verdict.problem, /wanted but not there: 2027-01-16/);
  assert.match(verdict.problem, /wanted but read back differently: 2027-02-15/);
});

test('verification catches a wanted day that reads back differently', () => {
  const days = wanted(SET);
  for (const [field, value] of [['WorkTime', '08:00-16:00'], ['Note', ''], ['Category', '']]) {
    const after = structuredClone(mergeDays(existing(), days).merged);
    after.find((day) => dayOf(day.Date) === '2027-01-16')[field] = value;
    const verdict = verifySet(existing(), days, after);
    assert.equal(verdict.verified, false, field);
    assert.deepEqual(verdict.differ, ['2027-01-16']);
    assert.deepEqual(verdict.changed, []);
  }
});

test('verification catches a day nobody asked for, and a date that is there twice', () => {
  const days = wanted(SET);
  const extra = structuredClone(mergeDays(existing(), days).merged);
  extra.push({ Date: '2027-07-07T00:00:00', WorkTime: '', Note: '', Category: '' });
  assert.deepEqual(verifySet(existing(), days, extra).unexpected, ['2027-07-07']);
  assert.equal(verifySet(existing(), days, extra).verified, false);

  const twice = structuredClone(mergeDays(existing(), days).merged);
  twice.push(structuredClone(twice[0]));
  const verdict = verifySet(existing(), days, twice);
  assert.equal(verdict.verified, false);
  assert.deepEqual(verdict.changed, ['2027-01-01']);
  assert.match(verdict.problem, /2027-01-01: is there 2 times/);
});

test('a reset that came back with the weekday hours is verified', () => {
  const { days } = resetDays(existing(), ['2027-01-09', '2027-04-13'], week());
  const after = structuredClone(mergeDays(existing(), days).merged);
  assert.equal(after.length, 5, 'the entries stay: nothing is removed');
  assert.equal(verifySet(existing(), days, after).verified, true);
});

test('verification of a reset catches a day that still has its old hours', () => {
  const { days } = resetDays(existing(), ['2027-01-09', '2027-04-13'], week());
  const verdict = verifySet(existing(), days, existing());
  assert.equal(verdict.verified, false);
  assert.deepEqual(verdict.differ, ['2027-01-09', '2027-04-13']);
  assert.match(verdict.problem, /wanted but read back differently: 2027-01-09, 2027-04-13/);
  assert.match(verdict.problem, /2027-01-09: WorkTime sent "08:10-12:00" read "08:00-12:00"/);
});

test('verification of a reset catches a day that is gone, a lost day and a changed day', () => {
  const { days } = resetDays(existing(), ['2027-01-09'], week());
  const after = structuredClone(mergeDays(existing(), days).merged);
  after.find((day) => dayOf(day.Date) === '2027-03-06').WorkTime = '';
  const verdict = verifySet(existing(), days, after.filter((day) => !['2027-01-01', '2027-01-09'].includes(dayOf(day.Date))));
  assert.equal(verdict.verified, false);
  assert.deepEqual(verdict.missing, ['2027-01-09']);
  assert.deepEqual(verdict.lost, ['2027-01-01']);
  assert.deepEqual(verdict.changed, ['2027-03-06']);
});

test('duplicate dates in a calendar are found', () => {
  assert.deepEqual(duplicateDays(existing()), []);
  assert.deepEqual(duplicateDays([...existing(), { Date: '2027-01-09T00:00:00', WorkTime: '' }]), ['2027-01-09']);
});

// ============================================
// The three tools, against the stand-in
// ============================================

function shop() {
  return {
    [A]: { Name: 'Machine A', exceptions: existing() },
    [B]: { Name: 'Operator 1', exceptions: existing().slice(0, 2) },
    [C]: { Name: 'Operator 2', exceptions: [] }
  };
}

test('list returns the weekday hours and the exceptions in range, and never LoadData', async () => {
  const calendars = shop();
  calendars[A].exceptions.reverse();
  const api = fakeApi(calendars);

  const all = await listCalendarExceptions(api, { guid: A });
  assert.deepEqual(Object.keys(all), ['Guid', 'Name', 'WorktimesPerWeekday', 'total', 'exceptions']);
  assert.equal(all.Guid, A);
  assert.equal(all.Name, 'Machine A');
  assert.deepEqual(all.WorktimesPerWeekday, week());
  assert.equal(all.total, 5);
  assert.deepEqual(all.exceptions, existing());
  assert.ok(!JSON.stringify(all).includes('LoadData'));

  const some = await listCalendarExceptions(api, { guid: A, from: '2027-02-01', to: '2027-03-06' });
  assert.equal(some.total, 5);
  assert.deepEqual(some.exceptions.map((day) => dayOf(day.Date)), ['2027-02-15', '2027-03-06']);
  assert.deepEqual(api.writes(), []);
});

test('list refuses a bad range before asking JPI, and lets a JPI error through', async () => {
  const api = fakeApi(shop());
  await assert.rejects(listCalendarExceptions(api, { guid: A, from: '2027-03-01', to: '2027-01-01' }), /from 2027-03-01 is after to 2027-01-01/);
  await assert.rejects(listCalendarExceptions(api, {}), /guid must be a resource GUID/);
  assert.deepEqual(api.calls, []);
  await assert.rejects(listCalendarExceptions(api, { guid: '44444444-4444-4444-4444-444444444444' }), /404 Not Found/);
});

test('set is a dry run unless told otherwise: the same shape, and nothing is written', async () => {
  const api = fakeApi(shop());
  const snapshot = JSON.stringify(api.calendars);

  const result = await setCalendarExceptions(api, { guids: [A, C], days: SET });

  assert.equal(result.dry_run, true);
  assert.deepEqual(api.writes(), []);
  assert.equal(JSON.stringify(api.calendars), snapshot);
  assert.deepEqual(result.written_guids, []);
  assert.match(result.next, /dry_run: false/);
  assert.deepEqual(Object.keys(result.results[0]), ['Guid', 'Name', 'before_total', 'after_total', 'added', 'replaced', 'written', 'verified']);

  const [machine, operator] = result.results;
  assert.deepEqual([machine.Guid, machine.Name, machine.before_total, machine.after_total], [A, 'Machine A', 5, 6]);
  assert.deepEqual(machine.added.map((day) => day.Date), ['2027-01-16T00:00:00']);
  assert.deepEqual(machine.replaced.map((entry) => entry.Date), ['2027-02-15']);
  assert.deepEqual(machine.replaced[0].was, existing()[2]);
  assert.equal(machine.replaced[0].now.WorkTime, '08:00-12:00');
  assert.deepEqual([machine.written, machine.verified], [false, false]);
  assert.deepEqual([operator.before_total, operator.after_total, operator.added.length, operator.replaced.length], [0, 2, 2, 0]);
});

test('set writes the whole merged list, reads it back and verifies', async () => {
  const api = fakeApi(shop());

  const result = await setCalendarExceptions(api, { guids: [A, B, C], days: SET, dry_run: false });

  assert.equal(result.dry_run, false);
  assert.deepEqual(result.written_guids, [A, B, C]);
  assert.equal(result.stopped_at, undefined);
  assert.equal(result.next, undefined);
  for (const row of result.results) {
    assert.deepEqual([row.written, row.verified, row.problem], [true, true, undefined], row.Name);
  }
  assert.deepEqual(result.results.map((row) => [row.before_total, row.after_total]), [[5, 6], [2, 4], [0, 2]]);
  assert.deepEqual(api.calls.map((call) => `${call[0]} ${call[1]}`), [`read ${A}`, `write ${A}`, `read ${A}`, `read ${B}`, `write ${B}`, `read ${B}`, `read ${C}`, `write ${C}`, `read ${C}`]);

  // What went to JPI for the first resource: all six days, the four untouched ones exactly as they were read.
  const sent = api.writes()[0][2];
  assert.deepEqual(sent.map((day) => dayOf(day.Date)), ['2027-01-01', '2027-01-09', '2027-01-16', '2027-02-15', '2027-03-06', '2027-04-13']);
  const before = existing();
  assert.equal(JSON.stringify([sent[0], sent[1], sent[4], sent[5]]), JSON.stringify([before[0], before[1], before[3], before[4]]));
  assert.deepEqual(sent[2], { Date: '2027-01-16T00:00:00', WorkTime: '08:00-17:00', Note: 'overtime', Category: 'Extra Time' });
});

test('set is right under the merging PATCH that JPI has, and would be under a replacing one', async () => {
  for (const mode of ['merge', 'replace']) {
    const api = fakeApi(shop(), { patch: mode });
    const result = await setCalendarExceptions(api, { guids: [A], days: SET, dry_run: false });
    assert.deepEqual([result.results[0].written, result.results[0].verified], [true, true], mode);
    assert.equal(api.calendars[A].exceptions.length, 6, mode);
    for (const day of existing().filter((entry) => dayOf(entry.Date) !== '2027-02-15')) {
      assert.ok(api.calendars[A].exceptions.some((kept) => JSON.stringify(kept) === JSON.stringify(day)), `${mode}: ${day.Date} is kept as it was`);
    }
  }
});

test('set stops before the next resource when a day was lost, and says which', async () => {
  const api = fakeApi(shop(), { fault: 'lossy' });

  const result = await setCalendarExceptions(api, { guids: [A, B, C], days: SET, dry_run: false });

  assert.equal(result.results.length, 1);
  const row = result.results[0];
  assert.deepEqual([row.written, row.verified], [true, false]);
  assert.match(row.problem, /LOST, not touched by this call and now gone: 2027-01-01/);
  assert.deepEqual([row.before_total, row.after_total], [5, 5]);
  assert.deepEqual(result.written_guids, [A]);
  assert.equal(result.stopped_at, A);
  assert.deepEqual(result.not_attempted, [B, C]);
  assert.ok(!api.calls.some((call) => call[1] === B || call[1] === C), 'the other resources were not even read');
});

test('set reports a wanted day that JPI stored differently', async () => {
  const api = fakeApi({ [C]: { Name: 'Operator 2', exceptions: [] } }, { fault: 'rewrite' });
  const result = await setCalendarExceptions(api, { guids: [C], days: [{ Date: '2027-01-16', WorkTime: '08:00-12:00 13:00-17:00' }], dry_run: false });
  const row = result.results[0];
  assert.deepEqual([row.written, row.verified], [true, false]);
  assert.match(row.problem, /wanted but read back differently: 2027-01-16/);
  assert.match(row.problem, /WorkTime sent "08:00-12:00 13:00-17:00" read "08:00-17:00"/);
});

test('a resource that cannot be read ends the run, and the ones already written are named', async () => {
  const missing = '44444444-4444-4444-4444-444444444444';
  const api = fakeApi(shop());

  const result = await setCalendarExceptions(api, { guids: [A, missing, C], days: SET, dry_run: false });

  assert.deepEqual(result.written_guids, [A]);
  assert.equal(result.stopped_at, missing);
  assert.deepEqual(result.not_attempted, [C]);
  assert.equal(result.results.length, 2);
  assert.deepEqual([result.results[1].written, result.results[1].verified], [false, false]);
  assert.match(result.results[1].problem, /could not be read, nothing was written: JPI API Error: 404 Not Found: no such resource/);
  assert.deepEqual(Object.keys(result.results[1]), ['Guid', 'Name', 'before_total', 'after_total', 'added', 'replaced', 'written', 'verified', 'problem']);
  assert.equal(api.calendars[C].exceptions.length, 0);
});

test('a refused write ends the run with what JPI said', async () => {
  const api = fakeApi(shop(), { fault: 'refuse' });
  const result = await setCalendarExceptions(api, { guids: [A, B], days: SET, dry_run: false });
  assert.deepEqual(result.written_guids, []);
  assert.equal(result.stopped_at, A);
  assert.deepEqual(result.not_attempted, [B]);
  assert.match(result.results[0].problem, /JPI refused the write: JPI API Error: 500 Internal Server Error: \{"Message":"boom"\}/);
  assert.deepEqual([result.results[0].written, result.results[0].verified], [false, false]);
});

test('an answer without the list is not taken for an empty calendar', async () => {
  const calendars = shop();
  calendars[A].noList = true;
  const api = fakeApi(calendars);
  const result = await setCalendarExceptions(api, { guids: [A, B], days: SET, dry_run: false });
  assert.deepEqual(api.writes(), []);
  assert.match(result.results[0].problem, /without a CalendarExceptions list; nothing was written/);
  assert.equal(result.stopped_at, A);
});

test('a calendar that already has two exceptions on one date is not written', async () => {
  const calendars = shop();
  calendars[A].exceptions.push({ Date: '2027-01-09T00:00:00', WorkTime: '', Note: 'again', Category: '' });
  const api = fakeApi(calendars);
  const result = await setCalendarExceptions(api, { guids: [A], days: SET, dry_run: false });
  assert.deepEqual(api.writes(), []);
  assert.match(result.results[0].problem, /more than one exception on 2027-01-09; nothing was written/);
});

test('set refuses a bad call before it reads anything', async () => {
  const api = fakeApi(shop());
  await assert.rejects(setCalendarExceptions(api, { guids: [A], days: [{ Date: '2027-01-16', WorkTime: '17:00-08:00' }], dry_run: false }), /the start must be before the end/);
  await assert.rejects(setCalendarExceptions(api, { guids: [], days: SET }), /guids is empty/);
  await assert.rejects(setCalendarExceptions(api, { guids: JSON.stringify([A]), days: SET }), /guids must be a list/);
  await assert.rejects(setCalendarExceptions(api, { days: SET }), /guids must be a list/);
  await assert.rejects(resetCalendarExceptions(api, { guids: [A], dates: ['16 Jan'] }), /is not YYYY-MM-DD/);
  await assert.rejects(resetCalendarExceptions(api, { guids: [A], dates: [] }), /dates is empty/);
  assert.deepEqual(api.calls, []);
});

test('a list of one day sent to the merging PATCH would also keep the rest, and the tool still sends all of it', async () => {
  const api = fakeApi(shop());
  await setCalendarExceptions(api, { guids: [A], days: [{ Date: '2027-01-16', WorkTime: '' }], dry_run: false });
  assert.equal(api.writes()[0][2].length, 6, 'five that were read and the new one');
  assert.equal(api.calendars[A].exceptions.length, 6);
});

test('reset is a dry run unless told otherwise', async () => {
  const api = fakeApi(shop());
  const snapshot = JSON.stringify(api.calendars);

  const result = await resetCalendarExceptions(api, { guids: [A, C], dates: ['2027-01-09', '2027-06-01'] });

  assert.equal(result.dry_run, true);
  assert.deepEqual(api.writes(), []);
  assert.equal(JSON.stringify(api.calendars), snapshot);
  assert.deepEqual(Object.keys(result), ['dry_run', 'results', 'written_guids', 'left_in_jpi', 'next']);
  assert.equal(result.left_in_jpi, LEFT_IN_JPI);
  assert.match(result.left_in_jpi, /until somebody deletes it there/);
  assert.match(result.left_in_jpi, /the API cannot delete an exception/);
  assert.match(result.next, /dry_run: false/);
  assert.deepEqual(Object.keys(result.results[0]), ['Guid', 'Name', 'before_total', 'after_total', 'reset', 'not_found', 'written', 'verified']);
  const [machine, operator] = result.results;
  assert.deepEqual([machine.before_total, machine.after_total], [5, 5], 'a reset removes nothing');
  assert.deepEqual(machine.reset, [
    { Date: '2027-01-09', was: existing()[1], now: { Date: '2027-01-09T00:00:00', WorkTime: HALF_DAY, Note: RESET_NOTE, Category: '' } }
  ]);
  assert.deepEqual(machine.not_found, ['2027-06-01']);
  assert.deepEqual([machine.written, machine.verified], [false, false]);
  assert.deepEqual(operator.reset, []);
  assert.deepEqual(operator.not_found, ['2027-01-09', '2027-06-01']);
});

test('reset writes the weekday hours into the days, reads back and verifies; nothing to reset means no write', async () => {
  const api = fakeApi(shop());

  const result = await resetCalendarExceptions(api, { guids: [A, C, B], dates: ['2027-01-09', '2027-04-13T00:00:00'], dry_run: false });

  const [machine, empty, operator] = result.results;
  assert.deepEqual([machine.written, machine.verified, machine.before_total, machine.after_total], [true, true, 5, 5]);
  assert.deepEqual(machine.reset.map((entry) => [entry.Date, entry.was.WorkTime, entry.now.WorkTime]), [
    ['2027-01-09', '08:00-12:00', HALF_DAY],
    ['2027-04-13', '', DAY_SHIFT]
  ]);
  assert.deepEqual(machine.not_found, []);
  assert.deepEqual([empty.written, empty.verified, empty.before_total, empty.after_total], [false, true, 0, 0]);
  assert.deepEqual(empty.not_found, ['2027-01-09', '2027-04-13']);
  assert.deepEqual([operator.written, operator.verified, operator.after_total], [true, true, 2]);
  assert.deepEqual(operator.not_found, ['2027-04-13']);
  assert.deepEqual(result.written_guids, [A, B]);
  assert.equal(result.stopped_at, undefined);
  assert.equal(result.left_in_jpi, LEFT_IN_JPI);
  assert.equal(api.writes().length, 2);

  // In JPI afterwards: the two entries are still listed, now with the hours of a Saturday and of a Tuesday.
  const before = existing();
  assert.deepEqual(api.calendars[A].exceptions, [
    before[0],
    { Date: '2027-01-09T00:00:00', WorkTime: HALF_DAY, Note: RESET_NOTE, Category: '' },
    before[2],
    before[3],
    { Date: '2027-04-13T00:00:00', WorkTime: DAY_SHIFT, Note: RESET_NOTE, Category: '' }
  ]);
  // What went to JPI: the whole list, the three days nobody asked about exactly as they were read.
  const sent = api.writes()[0][2];
  assert.equal(sent.length, 5);
  assert.equal(JSON.stringify([sent[0], sent[2], sent[3]]), JSON.stringify([before[0], before[2], before[3]]));
});

test('reset of an overtime Sunday closes it again, because the weekday is closed', async () => {
  const calendars = { [B]: { Name: 'Operator 1', exceptions: [{ Date: '2027-01-17T00:00:00', WorkTime: '08:00-12:00', Note: 'overtime', Category: 'Extra Time' }] } };
  const api = fakeApi(calendars);

  const result = await resetCalendarExceptions(api, { guids: [B], dates: ['2027-01-17'], dry_run: false });

  assert.deepEqual([result.results[0].written, result.results[0].verified], [true, true]);
  assert.equal(result.results[0].reset[0].now.WorkTime, '');
  assert.deepEqual(calendars[B].exceptions, [{ Date: '2027-01-17T00:00:00', WorkTime: '', Note: RESET_NOTE, Category: '' }]);
});

test('reset is right under the merging PATCH that JPI has, and would be under a replacing one', async () => {
  for (const mode of ['merge', 'replace']) {
    const api = fakeApi(shop(), { patch: mode });
    const result = await resetCalendarExceptions(api, { guids: [A], dates: ['2027-02-15'], dry_run: false });
    assert.deepEqual([result.results[0].written, result.results[0].verified], [true, true], mode);
    assert.equal(api.calendars[A].exceptions.length, 5, mode);
    assert.equal(api.calendars[A].exceptions[2].WorkTime, DAY_SHIFT, mode);
  }
});

test('a resource without hours for the weekday is refused whole, and nothing is written for it', async () => {
  const cases = {
    'no entry for Saturday': week().filter((entry) => entry.DayOfWeek !== 'Saturday'),
    'a Saturday entry without hours': week().map((entry) => (entry.DayOfWeek === 'Saturday' ? { DayOfWeek: 'Saturday', WorkTime: null } : entry)),
    'no weekday hours at all': null
  };
  for (const [label, hours] of Object.entries(cases)) {
    const calendars = shop();
    calendars[B].week = hours;
    const api = fakeApi(calendars);
    const snapshot = JSON.stringify(calendars[B].exceptions);

    // 2027-01-01 is a Friday and could be reset; 2027-01-09 is the Saturday that cannot.
    const result = await resetCalendarExceptions(api, { guids: [A, B, C], dates: ['2027-01-01', '2027-01-09'], dry_run: false });

    assert.deepEqual(result.written_guids, [A], label);
    assert.equal(result.stopped_at, B, label);
    assert.deepEqual(result.not_attempted, [C], label);
    const row = result.results[1];
    assert.deepEqual([row.written, row.verified, row.before_total, row.after_total], [false, false, 2, null], label);
    assert.deepEqual([row.reset, row.not_found], [[], []], label);
    assert.match(row.problem, /has no weekday hours for (2027-01-01 \(Friday\), )?2027-01-09 \(Saturday\), so those days cannot be reset/, label);
    assert.match(row.problem, /nothing was written for this resource/, label);
    assert.equal(JSON.stringify(calendars[B].exceptions), snapshot, label);
    assert.ok(!api.writes().some((call) => call[1] === B), label);
  }
});

test('a missing weekday does not matter for a day that is not reset', async () => {
  const calendars = shop();
  calendars[A].week = week().filter((entry) => entry.DayOfWeek !== 'Sunday');
  const api = fakeApi(calendars);
  // 2027-01-17 is a Sunday with no exception: nothing to write for it, so no hours are needed.
  const result = await resetCalendarExceptions(api, { guids: [A], dates: ['2027-01-17', '2027-02-15'], dry_run: false });
  assert.deepEqual([result.results[0].written, result.results[0].verified], [true, true]);
  assert.deepEqual(result.results[0].not_found, ['2027-01-17']);
  assert.equal(result.stopped_at, undefined);
});

test('reset says so when the day reads back with its old hours, and does not go on to the next resource', async () => {
  const api = fakeApi(shop(), { fault: 'ignore' });

  const result = await resetCalendarExceptions(api, { guids: [A, B], dates: ['2027-01-09'], dry_run: false });

  assert.equal(result.results.length, 1);
  const row = result.results[0];
  assert.deepEqual([row.written, row.verified, row.before_total, row.after_total], [true, false, 5, 5]);
  assert.match(row.problem, /wanted but read back differently: 2027-01-09/);
  assert.deepEqual(result.written_guids, [A]);
  assert.equal(result.stopped_at, A);
  assert.deepEqual(result.not_attempted, [B]);
  assert.ok(!api.calls.some((call) => call[1] === B));
});

test('reset stops when another day was lost in the write', async () => {
  const api = fakeApi(shop(), { fault: 'lossy' });
  const result = await resetCalendarExceptions(api, { guids: [A, B], dates: ['2027-01-09'], dry_run: false });
  const row = result.results[0];
  assert.deepEqual([row.written, row.verified], [true, false]);
  assert.match(row.problem, /LOST, not touched by this call and now gone: 2027-01-01/);
  assert.deepEqual(result.not_attempted, [B]);
});
