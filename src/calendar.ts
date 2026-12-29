/**
 * Calendar exceptions of a resource
 *
 * JPI keeps a resource's exceptions as one list and has no endpoint for a single day. What its PATCH does with the list
 * is not documented; it was measured against the live API for 1.1.0, and it merges by date:
 *   - a day sent is added, or takes the place of the day on that date (work time, note and category);
 *   - a day left out stays, and an empty list changes nothing;
 *   - so nothing the API accepts deletes an exception: only JPI's own screen does;
 *   - a WorkTime of null is stored as "", a day closed from end to end.
 *
 * The whole list is still sent and then read back. That is right under a merging PATCH and under a replacing one, so if
 * JPI ever changes what it does, the check says so instead of a calendar being lost. Everything that decides what is
 * sent and whether the answer can be trusted lives here.
 *
 * No network and no MCP in this file: the caller hands in how to read and write, so every rule can be tested without a
 * JPI account.
 */

export const MAX_GUIDS = 20;
export const MAX_DAYS = 60;

/** An exception as JPI returns it. Fields this file does not name are kept as they were read. */
export interface CalendarDay {
  Date?: string | null;
  WorkTime?: string | null;
  Note?: string | null;
  Category?: string | null;
}

/** An exception as it is sent: every field set, so a replaced day cannot keep an old note or category. */
export interface WantedDay {
  Date: string;
  WorkTime: string;
  Note: string;
  Category: string;
}

export interface ResourceCalendar {
  Guid?: string | null;
  Name?: string | null;
  WorktimesPerWeekday?: unknown;
  CalendarExceptions?: CalendarDay[] | null;
}

/** How to reach JPI. Handed in by the caller so that this file stays free of the network. */
export interface CalendarApi {
  read(guid: string): Promise<ResourceCalendar>;
  write(guid: string, exceptions: CalendarDay[]): Promise<unknown>;
}

/** A call that is refused before anything is read or written. The message says what is wrong. */
export class CalendarInputError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'CalendarInputError';
  }
}

// ============================================
// Dates
// ============================================

const DATE_FORM = /^(\d{4})-(\d{2})-(\d{2})(T00:00:00)?$/;

/** The day of a date as JPI writes it: its first ten characters. */
export function dayOf(value: unknown): string {
  return typeof value === 'string' ? value.slice(0, 10) : '';
}

/** "2027-01-31" or "2027-01-31T00:00:00" in, "2027-01-31T00:00:00" out. Anything else is refused. */
export function normaliseDate(value: unknown, what = 'Date'): string {
  if (typeof value !== 'string') {
    throw new CalendarInputError(`${what} must be text like "2027-01-31", got ${JSON.stringify(value) ?? 'nothing'}`);
  }
  const match = DATE_FORM.exec(value.trim());
  if (!match) {
    throw new CalendarInputError(`${what} "${value}" is not YYYY-MM-DD or YYYY-MM-DDT00:00:00`);
  }
  const [year, month, day] = [Number(match[1]), Number(match[2]), Number(match[3])];
  // The pattern lets 2027-02-30 through; a date that does not survive the round trip is not on the calendar.
  const probe = new Date(Date.UTC(year, month - 1, day));
  if (probe.getUTCFullYear() !== year || probe.getUTCMonth() !== month - 1 || probe.getUTCDate() !== day) {
    throw new CalendarInputError(`${what} "${value}" is not a day of the calendar`);
  }
  return `${match[1]}-${match[2]}-${match[3]}T00:00:00`;
}

// ============================================
// Work time
// ============================================

const SEGMENT_FORM = /^(\d{2}):(\d{2})-(\d{2}):(\d{2})$/;
const WORK_TIME_HELP = '"" closes the day; otherwise segments like "08:00-12:00 13:00-17:00"; all day is "00:00-24:00"';

/** What is wrong with a WorkTime, or null when it is one JPI understands. */
export function checkWorkTime(value: unknown): string | null {
  if (typeof value !== 'string') {
    // Refused here because JPI does not refuse it: null goes in as "" and the day is closed without anyone asking.
    return `WorkTime must be text, got ${JSON.stringify(value) ?? 'nothing'}. JPI stores a WorkTime that is not text as "", which closes the whole day: ${WORK_TIME_HELP}`;
  }
  if (value === '') return null;
  if (/^ | $| {2}|[^\S ]/.test(value)) {
    return `WorkTime "${value}": segments are separated by one single space, with none at the start or the end`;
  }
  let previous: { start: number; end: number } | null = null;
  for (const segment of value.split(' ')) {
    const match = SEGMENT_FORM.exec(segment);
    if (!match) return `WorkTime segment "${segment}" is not HH:MM-HH:MM: ${WORK_TIME_HELP}`;
    const [startHour, startMinute, endHour, endMinute] = match.slice(1).map(Number);
    if (startHour === 24) return `WorkTime segment "${segment}": 24:00 can only end a segment`;
    if (startHour > 23 || startMinute > 59) {
      return `WorkTime segment "${segment}": ${match[1]}:${match[2]} is not a time of day`;
    }
    if (endHour > 24 || endMinute > 59 || (endHour === 24 && endMinute !== 0)) {
      return `WorkTime segment "${segment}": ${match[3]}:${match[4]} is not a time of day`;
    }
    const start = startHour * 60 + startMinute;
    const end = endHour * 60 + endMinute;
    if (start >= end) return `WorkTime segment "${segment}": the start must be before the end`;
    if (previous && start < previous.start) {
      return `WorkTime "${value}": segment "${segment}" is out of order, segments go from early to late`;
    }
    if (previous && start < previous.end) {
      return `WorkTime "${value}": segment "${segment}" overlaps the one before it`;
    }
    previous = { start, end };
  }
  return null;
}

// ============================================
// What a caller sent
// ============================================

function listOf(value: unknown, name: string, shape: string, limit: number): unknown[] {
  if (!Array.isArray(value)) throw new CalendarInputError(`${name} must be a list of ${shape}`);
  if (value.length === 0) throw new CalendarInputError(`${name} is empty`);
  if (value.length > limit) {
    throw new CalendarInputError(`${name} has ${value.length} entries; the limit is ${limit} in one call`);
  }
  return value;
}

/** A guid goes into the path of the request, so nothing that could change the path is let through. */
export function parseGuid(value: unknown, name = 'guid'): string {
  if (typeof value !== 'string' || !/^[A-Za-z0-9-]+$/.test(value.trim())) {
    throw new CalendarInputError(`${name} must be a resource GUID, got ${JSON.stringify(value) ?? 'nothing'}`);
  }
  return value.trim();
}

export function parseGuids(value: unknown): string[] {
  const guids = listOf(value, 'guids', 'resource GUIDs', MAX_GUIDS).map((guid, i) => parseGuid(guid, `guids[${i}]`));
  const seen = new Set<string>();
  for (const guid of guids) {
    // Compared without case: JPI answers to both spellings of one GUID, and the second pass would only repeat the first.
    if (seen.has(guid.toLowerCase())) throw new CalendarInputError(`guid ${guid} is given twice`);
    seen.add(guid.toLowerCase());
  }
  return guids;
}

const DAY_FIELDS = ['Date', 'WorkTime', 'Note', 'Category'];

function textOrBlank(value: unknown, what: string): string {
  if (value === undefined || value === null) return '';
  if (typeof value !== 'string') throw new CalendarInputError(`${what} must be text, got ${JSON.stringify(value)}`);
  return value;
}

/** The days of a set call, checked and in the form they are sent. */
export function parseDays(value: unknown): WantedDay[] {
  const days = listOf(value, 'days', '{ Date, WorkTime, Note?, Category? }', MAX_DAYS);
  const seen = new Set<string>();
  return days.map((given, i) => {
    if (typeof given !== 'object' || given === null || Array.isArray(given)) {
      throw new CalendarInputError(`days[${i}] must be { Date, WorkTime, Note?, Category? }`);
    }
    const day = given as Record<string, unknown>;
    // A misspelt field would be dropped in silence and the day written without it.
    const unknown = Object.keys(day).filter((key) => !DAY_FIELDS.includes(key));
    if (unknown.length > 0) {
      throw new CalendarInputError(`days[${i}] has ${unknown.join(', ')}; a day has only Date, WorkTime, Note and Category`);
    }
    const date = normaliseDate(day.Date, `days[${i}].Date`);
    if (seen.has(date)) throw new CalendarInputError(`Date ${dayOf(date)} is given twice; a day has one exception`);
    seen.add(date);
    // WorkTime is never guessed: a day sent without it would be closed by the default.
    const problem = checkWorkTime(day.WorkTime);
    if (problem) throw new CalendarInputError(`days[${i}] (${dayOf(date)}): ${problem}`);
    return {
      Date: date,
      WorkTime: day.WorkTime as string,
      Note: textOrBlank(day.Note, `days[${i}].Note`),
      Category: textOrBlank(day.Category, `days[${i}].Category`)
    };
  });
}

/** The dates of a reset call, as days ("2027-01-31"). */
export function parseDates(value: unknown): string[] {
  const dates = listOf(value, 'dates', 'dates like "2027-01-31"', MAX_DAYS);
  const seen = new Set<string>();
  return dates.map((given, i) => {
    const day = dayOf(normaliseDate(given, `dates[${i}]`));
    if (seen.has(day)) throw new CalendarInputError(`Date ${day} is given twice`);
    seen.add(day);
    return day;
  });
}

/** Only an explicit false writes. A client that sends its booleans as text is understood. */
export function isDryRun(value: unknown): boolean {
  return !(value === false || value === 'false');
}

// ============================================
// The list arithmetic
// ============================================

/** Dates that carry more than one exception. By-date merging and checking mean nothing on such a list. */
export function duplicateDays(list: readonly CalendarDay[]): string[] {
  const seen = new Set<string>();
  const twice = new Set<string>();
  for (const entry of list) {
    const day = dayOf(entry.Date);
    if (seen.has(day)) twice.add(day);
    seen.add(day);
  }
  return [...twice];
}

export interface Merge {
  merged: CalendarDay[];
  added: WantedDay[];
  replaced: { Date: string; was: CalendarDay; now: WantedDay }[];
}

/**
 * The list to send: a wanted day takes the place of the one on the same date, a new day goes in before the first later
 * one, and every other entry is the very object that was read, in its place.
 */
export function mergeDays(existing: readonly CalendarDay[], wanted: readonly WantedDay[]): Merge {
  const merged: CalendarDay[] = [...existing];
  const added: WantedDay[] = [];
  const replaced: Merge['replaced'] = [];
  for (const day of wanted) {
    const key = dayOf(day.Date);
    const at = merged.findIndex((entry) => dayOf(entry.Date) === key);
    if (at >= 0) {
      replaced.push({ Date: key, was: merged[at], now: day });
      merged[at] = day;
      continue;
    }
    const later = merged.findIndex((entry) => dayOf(entry.Date) > key);
    merged.splice(later < 0 ? merged.length : later, 0, day);
    added.push(day);
  }
  return { merged, added, replaced };
}

export const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'] as const;

/** The day of the week of a date, from its year, month and day alone: no clock and no time zone come into it. */
export function weekdayOf(date: unknown): string {
  const [year, month, day] = dayOf(normaliseDate(date)).split('-').map(Number);
  return WEEKDAYS[new Date(Date.UTC(year, month - 1, day)).getUTCDay()];
}

/** The resource's own hours on a weekday, or null when it has no entry with hours for it. "" is an answer: closed. */
export function weekdayHours(worktimes: unknown, weekday: string): string | null {
  if (!Array.isArray(worktimes)) return null;
  const entry = worktimes.find((candidate) => typeof candidate?.DayOfWeek === 'string' && candidate.DayOfWeek.toLowerCase() === weekday.toLowerCase());
  return entry && typeof entry.WorkTime === 'string' ? entry.WorkTime : null;
}

export const RESET_NOTE = 'Reset to the weekday hours. This entry can be deleted in JPI.';

export interface Reset {
  /** The exceptions to write: each day with the hours of its weekday. */
  days: WantedDay[];
  /** Dates that have no exception. Nothing is written for them: they already run on their weekday hours. */
  not_found: string[];
  /** Dates whose weekday has no hours on this resource, as "2027-01-17 (Sunday)". Nothing can be written for them. */
  no_hours: string[];
}

/**
 * The API cannot delete an exception, so a day is given back its normal hours by writing them into the exception:
 * the day then plans like any other day of that weekday, and the entry stays in JPI until someone deletes it there.
 * The hours are the resource's own, copied as they were read.
 */
export function resetDays(existing: readonly CalendarDay[], dates: readonly string[], worktimes: unknown): Reset {
  const present = new Set(existing.map((entry) => dayOf(entry.Date)));
  const reset: Reset = { days: [], not_found: [], no_hours: [] };
  for (const day of dates.map(dayOf)) {
    if (!present.has(day)) {
      reset.not_found.push(day);
      continue;
    }
    const weekday = weekdayOf(day);
    const hours = weekdayHours(worktimes, weekday);
    if (hours === null) reset.no_hours.push(`${day} (${weekday})`);
    else reset.days.push({ Date: `${day}T00:00:00`, WorkTime: hours, Note: RESET_NOTE, Category: '' });
  }
  return reset;
}

/** The exceptions from `from` to `to`, both included and both optional, sorted by date. */
export function inRange(list: readonly CalendarDay[], from?: unknown, to?: unknown): CalendarDay[] {
  const given = (value: unknown) => value !== undefined && value !== null && value !== '';
  const first = given(from) ? dayOf(normaliseDate(from, 'from')) : null;
  const last = given(to) ? dayOf(normaliseDate(to, 'to')) : null;
  if (first && last && first > last) throw new CalendarInputError(`from ${first} is after to ${last}`);
  return list
    .filter((entry) => {
      const day = dayOf(entry.Date);
      return (!first || day >= first) && (!last || day <= last);
    })
    .sort((a, b) => (dayOf(a.Date) < dayOf(b.Date) ? -1 : dayOf(a.Date) > dayOf(b.Date) ? 1 : 0));
}

// ============================================
// Verification
// ============================================

export interface Verification {
  verified: boolean;
  /** Wanted days that are not there. */
  missing: string[];
  /** Wanted days that are there with another work time, note or category. */
  differ: string[];
  /** Days nobody touched that are gone. */
  lost: string[];
  /** Days nobody touched that now read differently. */
  changed: string[];
  /** Days that nobody asked for. */
  unexpected: string[];
  problem?: string;
}

const COMPARED = ['WorkTime', 'Note', 'Category'] as const;

/** JPI holds "nothing" as "" in one record and null in the next; the two are the same value. */
function blank(value: unknown): string {
  return value === undefined || value === null ? '' : String(value);
}

function difference(sent: CalendarDay, read: CalendarDay): string {
  return COMPARED.filter((field) => blank(sent[field]) !== blank(read[field]))
    .map((field) => `${field} sent ${JSON.stringify(blank(sent[field]))} read ${JSON.stringify(blank(read[field]))}`)
    .join(', ');
}

function compare(expected: readonly CalendarDay[], after: readonly CalendarDay[], asked: ReadonlySet<string>): Verification {
  const result: Verification = { verified: false, missing: [], differ: [], lost: [], changed: [], unexpected: [] };
  const notes: string[] = [];
  const expectedDays = new Set(expected.map((entry) => dayOf(entry.Date)));

  for (const entry of expected) {
    const day = dayOf(entry.Date);
    const found = after.filter((candidate) => dayOf(candidate.Date) === day);
    if (found.length === 0) {
      (asked.has(day) ? result.missing : result.lost).push(day);
      continue;
    }
    const how = found.length > 1 ? `is there ${found.length} times` : difference(entry, found[0]);
    if (how === '') continue;
    (asked.has(day) ? result.differ : result.changed).push(day);
    notes.push(`${day}: ${how}`);
  }
  for (const day of new Set(after.map((entry) => dayOf(entry.Date)))) {
    if (!expectedDays.has(day)) result.unexpected.push(day);
  }

  const parts: string[] = [];
  if (result.missing.length > 0) parts.push(`wanted but not there: ${result.missing.join(', ')}`);
  if (result.differ.length > 0) parts.push(`wanted but read back differently: ${result.differ.join(', ')}`);
  if (result.lost.length > 0) parts.push(`LOST, not touched by this call and now gone: ${result.lost.join(', ')}`);
  if (result.changed.length > 0) parts.push(`not touched by this call and now different: ${result.changed.join(', ')}`);
  if (result.unexpected.length > 0) parts.push(`there without being asked for: ${result.unexpected.join(', ')}`);
  if (parts.length === 0) {
    result.verified = true;
    return result;
  }
  result.problem = `${parts.join('; ')}${notes.length > 0 ? ` (${notes.join('; ')})` : ''}`;
  return result;
}

/**
 * After a write: every day that was sent is there as sent, and no other day was lost, changed or added. A reset is
 * checked the same way, its days being the ones that carry the weekday hours.
 */
export function verifySet(before: readonly CalendarDay[], wanted: readonly WantedDay[], after: readonly CalendarDay[]): Verification {
  return compare(mergeDays(before, wanted).merged, after, new Set(wanted.map((day) => dayOf(day.Date))));
}

// ============================================
// The three tools
// ============================================

/** What JPI said, for a report that has to go on after the failure. */
function describeError(error: unknown): string {
  if (!(error instanceof Error)) return String(error);
  const body = (error as { body?: unknown }).body;
  if (body === undefined || body === null || body === '') return error.message;
  const text = typeof body === 'string' ? body : JSON.stringify(body);
  return `${error.message}: ${text.length > 400 ? `${text.slice(0, 400)}…` : text}`;
}

export async function listCalendarExceptions(api: CalendarApi, args: Record<string, unknown>): Promise<Record<string, unknown>> {
  const guid = parseGuid(args.guid);
  // The range is checked before the request, so a wrong date costs no call.
  inRange([], args.from, args.to);
  const resource = await api.read(guid);
  const all = Array.isArray(resource.CalendarExceptions) ? resource.CalendarExceptions : [];
  return {
    Guid: resource.Guid ?? guid,
    Name: resource.Name ?? null,
    WorktimesPerWeekday: resource.WorktimesPerWeekday ?? [],
    total: all.length,
    exceptions: inRange(all, args.from, args.to)
  };
}

interface Plan {
  /** The days to write on this resource. None: there is nothing to send. */
  wanted: WantedDay[];
  /** The tool's own account of the change: added and replaced, or reset and not_found. */
  report(merge: Merge): Record<string, unknown>;
}

interface Change {
  empty: Record<string, unknown>;
  /** What to write on one resource, or why nothing can be written on it. */
  plan(before: CalendarDay[], resource: ResourceCalendar): Plan | { problem: string };
  dryRunHint: string;
  /** Said with every answer, dry run or not. */
  always?: Record<string, unknown>;
}

/**
 * One resource after the other, and the first one that cannot be read, written or verified ends the run: a second
 * calendar is not sent into an API that has just shown it does not do what was expected.
 */
async function changeEach(api: CalendarApi, guids: string[], dryRun: boolean, change: Change): Promise<Record<string, unknown>> {
  const results: Record<string, unknown>[] = [];
  const written: string[] = [];
  let stoppedAt: string | null = null;

  for (const guid of guids) {
    const row = (name: string | null, before: number | null, after: number | null, report: Record<string, unknown>, wrote: boolean, verified: boolean, problem?: string) => {
      results.push({ Guid: guid, Name: name, before_total: before, after_total: after, ...report, written: wrote, verified, ...(problem ? { problem } : {}) });
    };

    let name: string | null = null;
    let resource: ResourceCalendar;
    let before: CalendarDay[];
    try {
      resource = await api.read(guid);
      name = resource.Name ?? null;
      // An answer without the list is not an empty calendar. Taken as one, the write would delete every exception.
      if (!Array.isArray(resource.CalendarExceptions)) {
        row(name, null, null, change.empty, false, false, 'JPI answered without a CalendarExceptions list; nothing was written');
        stoppedAt = guid;
        break;
      }
      before = resource.CalendarExceptions;
    } catch (error) {
      row(name, null, null, change.empty, false, false, `could not be read, nothing was written: ${describeError(error)}`);
      stoppedAt = guid;
      break;
    }

    const twice = duplicateDays(before);
    if (twice.length > 0) {
      row(name, before.length, null, change.empty, false, false, `has more than one exception on ${twice.join(', ')}; nothing was written. Put that right in JPI first`);
      stoppedAt = guid;
      break;
    }

    const plan = change.plan(before, resource);
    if ('problem' in plan) {
      row(name, before.length, null, change.empty, false, false, plan.problem);
      stoppedAt = guid;
      break;
    }
    const merge = mergeDays(before, plan.wanted);
    const report = plan.report(merge);
    if (dryRun) {
      row(name, before.length, merge.merged.length, report, false, false);
      continue;
    }
    if (plan.wanted.length === 0) {
      // Nothing to send; what was just read already is the wanted state.
      row(name, before.length, before.length, report, false, true);
      continue;
    }

    try {
      await api.write(guid, merge.merged);
    } catch (error) {
      row(name, before.length, null, report, false, false, `JPI refused the write: ${describeError(error)}. Read the calendar again before trying once more`);
      stoppedAt = guid;
      break;
    }
    written.push(guid);

    let after: CalendarDay[];
    try {
      const again = await api.read(guid);
      if (!Array.isArray(again.CalendarExceptions)) throw new Error('JPI answered without a CalendarExceptions list');
      after = again.CalendarExceptions;
    } catch (error) {
      row(name, before.length, null, report, true, false, `written, but could not be read back, so not verified: ${describeError(error)}`);
      stoppedAt = guid;
      break;
    }

    const verdict = verifySet(before, plan.wanted, after);
    row(name, before.length, after.length, report, true, verdict.verified, verdict.problem);
    if (!verdict.verified) {
      stoppedAt = guid;
      break;
    }
  }

  const notAttempted = stoppedAt === null ? [] : guids.slice(guids.indexOf(stoppedAt) + 1);
  return {
    dry_run: dryRun,
    results,
    written_guids: written,
    ...(stoppedAt === null ? {} : { stopped_at: stoppedAt, not_attempted: notAttempted }),
    ...(change.always ?? {}),
    ...(dryRun ? { next: change.dryRunHint } : {})
  };
}

export async function setCalendarExceptions(api: CalendarApi, args: Record<string, unknown>): Promise<Record<string, unknown>> {
  const guids = parseGuids(args.guids);
  const wanted = parseDays(args.days);
  return changeEach(api, guids, isDryRun(args.dry_run), {
    empty: { added: [], replaced: [] },
    // A set is always sent, also when every day already reads as wanted: the read-back then confirms it.
    plan: () => ({ wanted, report: ({ added, replaced }) => ({ added, replaced }) }),
    dryRunHint: 'Nothing was written. Check added and replaced (was / now), then call again with dry_run: false.'
  });
}

export const LEFT_IN_JPI =
  'A reset day keeps its entry in JPI, with the weekday hours and a note, until somebody deletes it there ' +
  '(Master data, Calendar exceptions): the API cannot delete an exception. The entry holds the hours as they were at ' +
  'the reset; if the weekday hours change later, reset the day again or delete the entry.';

export async function resetCalendarExceptions(api: CalendarApi, args: Record<string, unknown>): Promise<Record<string, unknown>> {
  const guids = parseGuids(args.guids);
  const dates = parseDates(args.dates);
  return changeEach(api, guids, isDryRun(args.dry_run), {
    empty: { reset: [], not_found: [] },
    plan: (before, resource) => {
      const { days, not_found, no_hours } = resetDays(before, dates, resource.WorktimesPerWeekday);
      if (no_hours.length > 0) {
        // Not one day of this resource is written: half a reset would leave the caller to work out which half.
        return { problem: `has no weekday hours for ${no_hours.join(', ')}, so those days cannot be reset; nothing was written for this resource` };
      }
      return { wanted: days, report: ({ replaced }) => ({ reset: replaced, not_found }) };
    },
    always: { left_in_jpi: LEFT_IN_JPI },
    dryRunHint: 'Nothing was written. Check reset (was / now) and not_found, then call again with dry_run: false.'
  });
}
