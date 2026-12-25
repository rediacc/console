/**
 * The longest gap between two firings of a 5-field cron expression, in seconds.
 *
 * `backup snapshot --expected-interval` tells the account server when the next run is due, and the dead-man check
 * fires when that passes. The longest gap is the safe value: a Monday-to-Friday cron is quiet for three days over a
 * weekend, and a shorter figure would raise an alert every Saturday.
 *
 * Pure and clock-free: the result feeds the rendered unit text, which the reconciler diffs by hash, so it is computed
 * over fixed reference years and never reads the date: 2024, a leap year, with the ordinary years before and after it,
 * so that the weekdays run on over the turn of a year.
 */

const DAY = 86_400;
const REFERENCE_START = Date.UTC(2024, 0, 1) / 1000;
const REFERENCE_DAYS = 366;
const ORDINARY_YEAR_DAYS = 365;

const MONTH_NAMES = [
  'jan',
  'feb',
  'mar',
  'apr',
  'may',
  'jun',
  'jul',
  'aug',
  'sep',
  'oct',
  'nov',
  'dec',
] as const;
const DOW_NAMES = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'] as const;

function atom(raw: string, names: readonly string[], nameBase: number): number {
  const named = names.indexOf(raw.toLowerCase());
  if (named !== -1) return named + nameBase;
  const n = Number(raw);
  if (!Number.isInteger(n) || raw.trim() === '') throw new Error(`Invalid cron value "${raw}"`);
  return n;
}

interface FieldSpec {
  min: number;
  max: number;
  names?: readonly string[];
  nameBase?: number;
}

/** The inclusive bounds one comma part selects: `*`, `a`, `a/n` (a to the field maximum), `a-b`. */
function partBounds(range: string, hasStep: boolean, spec: FieldSpec): [number, number] {
  if (range === '*') return [spec.min, spec.max];
  const names = spec.names ?? [];
  const base = spec.nameBase ?? 0;
  const dash = range.indexOf('-');
  if (dash !== -1) {
    return [atom(range.slice(0, dash), names, base), atom(range.slice(dash + 1), names, base)];
  }
  const from = atom(range, names, base);
  return [from, hasStep ? spec.max : from];
}

/** The step of one comma part (1 when absent). */
function partStep(stepRaw: string | undefined, field: string): number {
  const step = stepRaw === undefined ? 1 : Number(stepRaw);
  if (!Number.isInteger(step) || step < 1) throw new Error(`Invalid cron step in "${field}"`);
  return step;
}

/** The values a cron field selects: a star, a value, a range, any of those with a step, or a comma list of them. */
function expandField(field: string, spec: FieldSpec): Set<number> {
  const out = new Set<number>();
  for (const part of field.split(',')) {
    const [range, stepRaw] = part.split('/');
    const step = partStep(stepRaw, field);
    const [from, to] = partBounds(range, stepRaw !== undefined, spec);
    if (from < spec.min || to > spec.max || from > to) {
      throw new Error(`Cron field "${field}" is out of range`);
    }
    for (let v = from; v <= to; v += step) out.add(v);
  }
  return out;
}

export interface DayRule {
  months: Set<number>;
  doms: Set<number>;
  dows: Set<number>;
  domRestricted: boolean;
  dowRestricted: boolean;
}

/** The days that the last three fields of a cron select. Throws on a field that is no cron. */
export function dayRuleOf(domF: string, monF: string, dowF: string): DayRule {
  return {
    months: expandField(monF, { min: 1, max: 12, names: MONTH_NAMES, nameBase: 1 }),
    doms: expandField(domF, { min: 1, max: 31 }),
    dows: new Set([...expandField(dowF, { min: 0, max: 7, names: DOW_NAMES })].map((d) => d % 7)),
    // Vixie cron: a field that starts with a star (`*`, `*/2`) is unrestricted for the day-of-month/day-of-week rule.
    domRestricted: !domF.startsWith('*'),
    dowRestricted: !dowF.startsWith('*'),
  };
}

function dayMatches(date: Date, rule: DayRule): boolean {
  if (!rule.months.has(date.getUTCMonth() + 1)) return false;
  const byDom = rule.doms.has(date.getUTCDate());
  const byDow = rule.dows.has(date.getUTCDay());
  // Standard cron: when both day fields are restricted, a day matches on either.
  return rule.domRestricted && rule.dowRestricted ? byDom || byDow : byDom && byDow;
}

/** The sorted firing times (seconds from the reference start) of a 5-field cron, over the reference year unless other days are given. */
function cronFireTimes(cron: string, firstDay = 0, endDay = REFERENCE_DAYS): number[] {
  const fields = cron.trim().split(/\s+/);
  if (fields.length !== 5)
    throw new Error(`Invalid cron expression: "${cron}" (expected 5 fields)`);
  const [minF, hourF, domF, monF, dowF] = fields;
  const minutes = [...expandField(minF, { min: 0, max: 59 })].sort((a, b) => a - b);
  const hours = [...expandField(hourF, { min: 0, max: 23 })].sort((a, b) => a - b);
  const rule = dayRuleOf(domF, monF, dowF);
  return fireTimes(rule, hours, minutes, firstDay, endDay);
}

/** The firing times over the reference year and the ordinary years on both sides of it. */
const threeYears = (cron: string): number[] =>
  cronFireTimes(cron, -ORDINARY_YEAR_DAYS, REFERENCE_DAYS + ORDINARY_YEAR_DAYS);

export function cronMaxGapSeconds(cron: string): number {
  return longestGap(threeYears(cron));
}

/**
 * The longest gap as a promise about backups: infinite for a cron that cannot be computed, never fires (30 February), or
 * fires in leap years only. {@link cronMaxGapSeconds} says one year for the last two, which is the shape of a unit text.
 */
export function promisedGapSeconds(cron: string): number {
  try {
    const times = threeYears(cron);
    const isYearly = times.some((time) => time >= REFERENCE_DAYS * DAY);
    return isYearly ? longestGap(times) : Number.POSITIVE_INFINITY;
  } catch {
    return Number.POSITIVE_INFINITY;
  }
}

/**
 * The SHORTEST gap between two firings of a cron, in seconds: what the 5-minute floor on cron schedules
 * (decision O6) is measured against. A cron that fires once a year has no short gap, so it reports the
 * whole year.
 */
export function cronMinGapSeconds(cron: string): number {
  const times = cronFireTimes(cron);
  if (times.length < 2) return REFERENCE_DAYS * DAY;
  let shortest = times[0] + REFERENCE_DAYS * DAY - times[times.length - 1];
  for (let i = 1; i < times.length; i++) shortest = Math.min(shortest, times[i] - times[i - 1]);
  return shortest;
}

/** Seconds from the reference start of every firing from `firstDay` up to, and not on, `endDay`. */
function fireTimes(
  rule: DayRule,
  hours: number[],
  minutes: number[],
  firstDay: number,
  endDay: number
): number[] {
  const times: number[] = [];
  for (let d = firstDay; d < endDay; d++) {
    if (!dayMatches(new Date((REFERENCE_START + d * DAY) * 1000), rule)) continue;
    for (const h of hours) for (const m of minutes) times.push(d * DAY + h * 3600 + m * 60);
  }
  return times;
}

function longestGap(times: number[]): number {
  if (times.length < 2) return REFERENCE_DAYS * DAY;
  let longest = 0;
  for (let i = 1; i < times.length; i++) longest = Math.max(longest, times[i] - times[i - 1]);
  return longest;
}

/** How often something is backed up by all its timers together. */
export interface Rhythm {
  /** The longest time between two backups in a row, infinite where there is a year without one. */
  gapSeconds: number;
  /**
   * Counted over three years, where the turn of a week or a year hardly shows. Backups within an hour are one: many at
   * night make up for none that is missing at noon.
   */
  perWeek: number;
}

/** A field of a systemd calendar as cron writes it: `08..18` is `08-18`, and steps and lists are the same in both. */
const asCron = (field: string): string => field.replaceAll('..', '-');

const timesOfCalendar = new Map<string, number[] | undefined>();

/** The firing times of one calendar line as the units have it (cronToOnCalendar), or undefined for any other form. */
function calendarTimes(line: string): number[] | undefined {
  if (timesOfCalendar.has(line)) return timesOfCalendar.get(line);
  const [, dow = '*', month, day, hour, minute] =
    /^(?:([A-Za-z,.]+) )?\*-(\S+)-(\S+) ([^\s:]+):([^\s:]+):00$/.exec(line) ?? [];
  let times: number[] | undefined;
  try {
    if (month !== undefined) {
      const sorted = (field: string, max: number): number[] =>
        [...expandField(asCron(field), { min: 0, max })].sort((a, b) => a - b);
      // A day has to be both here, where a cron runs on either.
      const rule = { ...dayRuleOf(asCron(day), asCron(month), asCron(dow)), domRestricted: false };
      const end = REFERENCE_DAYS + ORDINARY_YEAR_DAYS;
      times = fireTimes(rule, sorted(hour, 23), sorted(minute, 59), -ORDINARY_YEAR_DAYS, end);
    }
  } catch {
    // A form that no unit of rdc has.
  }
  timesOfCalendar.set(line, times);
  return times;
}

/** The rhythm of all these calendar lines together, or undefined when one of them cannot be read or there is none. */
export function rhythmOf(calendars: string[]): Rhythm | undefined {
  const key = calendars.join('\n');
  if (!rhythms.has(key)) rhythms.set(key, countRhythm(calendars));
  return rhythms.get(key);
}

const HOUR = 3600;

/** The most of these ascending times that lie at least `seconds` from each other. */
function apart(times: number[], seconds: number): number {
  let count = 0;
  let last = Number.NEGATIVE_INFINITY;
  for (const time of times) {
    if (time - last < seconds) continue;
    count += 1;
    last = time;
  }
  return count;
}

const rhythms = new Map<string, Rhythm | undefined>();

function countRhythm(calendars: string[]): Rhythm | undefined {
  const each = calendars.map(calendarTimes);
  if (each.length === 0 || each.includes(undefined)) return undefined;
  const times = [...new Set(each.flatMap((one) => one ?? []))].sort((a, b) => a - b);
  const weeks = (REFERENCE_DAYS + 2 * ORDINARY_YEAR_DAYS) / 7;
  const isYearly = times.some((time) => time >= REFERENCE_DAYS * DAY);
  return {
    gapSeconds: isYearly ? longestGap(times) : Number.POSITIVE_INFINITY,
    perWeek: apart(times, HOUR) / weeks,
  };
}
