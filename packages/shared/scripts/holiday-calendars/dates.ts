/** Date resolution for the rule tokens: Western and Orthodox Easter offsets, fixed dates, weekday rules. */

export const iso = (d: Date): string => d.toISOString().slice(0, 10);
const utc = (y: number, m: number, d: number): Date => new Date(Date.UTC(y, m - 1, d));
const addDays = (d: Date, n: number): Date => new Date(d.getTime() + n * 86_400_000);
const DOW = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'] as const;

/** Western Easter Sunday (anonymous Gregorian computus). */
function easter(y: number): Date {
  const a = y % 19;
  const b = Math.floor(y / 100);
  const c = y % 100;
  const d = Math.floor(b / 4);
  const e = b % 4;
  const f = Math.floor((b + 8) / 25);
  const g = Math.floor((b - f + 1) / 3);
  const h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4);
  const k = c % 4;
  const l = (32 + 2 * e + 2 * i - h - k) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451);
  const month = Math.floor((h + l - 7 * m + 114) / 31);
  const day = ((h + l - 7 * m + 114) % 31) + 1;
  return utc(y, month, day);
}

/** Orthodox Easter Sunday (Julian computus, 13 days to the Gregorian calendar, valid 1900-2099). */
function orthodoxEaster(y: number): Date {
  const a = y % 4;
  const b = y % 7;
  const c = y % 19;
  const d = (19 * c + 15) % 30;
  const e = (2 * a + 4 * b - d + 34) % 7;
  const month = Math.floor((d + e + 114) / 31);
  const day = ((d + e + 114) % 31) + 1;
  return addDays(utc(y, month, day), 13);
}

export function resolve(token: string, y: number): string {
  const rel = /^([EO])([+-]\d+)?$/.exec(token);
  if (rel) return iso(addDays(rel[1] === 'E' ? easter(y) : orthodoxEaster(y), Number(rel[2] ?? 0)));
  const fixed = /^(\d\d)-(\d\d)$/.exec(token);
  if (fixed) return `${y}-${token}`;
  // R:MM-DD:dow = first weekday on or after the date; L:MM-DD:dow = last on or before it.
  const wk = /^([RL]):(\d\d)-(\d\d):(\w{3})$/.exec(token);
  if (wk) {
    const target = DOW.indexOf(wk[4] as (typeof DOW)[number]);
    let d = utc(y, Number(wk[2]), Number(wk[3]));
    const step = wk[1] === 'R' ? 1 : -1;
    while (d.getUTCDay() !== target) d = addDays(d, step);
    return iso(d);
  }
  // K:MM-DD = King's Day, moved back to Saturday when the date falls on a Sunday.
  const king = /^K:(\d\d)-(\d\d)$/.exec(token);
  if (king) {
    const d = utc(y, Number(king[1]), Number(king[2]));
    return iso(d.getUTCDay() === 0 ? addDays(d, -1) : d);
  }
  throw new Error(`bad rule token ${token}`);
}
