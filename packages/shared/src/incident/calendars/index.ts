/**
 * Bundled public-holiday calendars for the 30 EEA states (D4 of PLAN-dora-incident-reporting).
 * Every file carries its source and retrieval date and the loader refuses one that does not.
 * The calendars belong to the incident layer, not to one regime. A customer override adds or
 * removes dates, and a year with no data resolves to weekends only with `weekendsOnly: true`
 * so the clock can say so. Files are written by scripts/refresh-holiday-calendars.ts.
 */
import { z } from 'zod';
import { compareCodeUnits } from '../../mcp/schema.js';
import AT from './AT.json' with { type: 'json' };
import BE from './BE.json' with { type: 'json' };
import BG from './BG.json' with { type: 'json' };
import CY from './CY.json' with { type: 'json' };
import CZ from './CZ.json' with { type: 'json' };
import DE from './DE.json' with { type: 'json' };
import DK from './DK.json' with { type: 'json' };
import EE from './EE.json' with { type: 'json' };
import ES from './ES.json' with { type: 'json' };
import FI from './FI.json' with { type: 'json' };
import FR from './FR.json' with { type: 'json' };
import GR from './GR.json' with { type: 'json' };
import HR from './HR.json' with { type: 'json' };
import HU from './HU.json' with { type: 'json' };
import IE from './IE.json' with { type: 'json' };
import IS from './IS.json' with { type: 'json' };
import IT from './IT.json' with { type: 'json' };
import LI from './LI.json' with { type: 'json' };
import LT from './LT.json' with { type: 'json' };
import LU from './LU.json' with { type: 'json' };
import LV from './LV.json' with { type: 'json' };
import MT from './MT.json' with { type: 'json' };
import NL from './NL.json' with { type: 'json' };
import NO from './NO.json' with { type: 'json' };
import PL from './PL.json' with { type: 'json' };
import PT from './PT.json' with { type: 'json' };
import RO from './RO.json' with { type: 'json' };
import SE from './SE.json' with { type: 'json' };
import SI from './SI.json' with { type: 'json' };
import SK from './SK.json' with { type: 'json' };

const IsoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);

export const CalendarFileSchema = z.object({
  country: z.string().regex(/^[A-Z]{2}$/),
  source: z.object({ name: z.string().min(1), url: z.string().url() }),
  retrievedAt: IsoDate,
  years: z.record(
    z.string().regex(/^\d{4}$/),
    z.array(z.object({ date: IsoDate, name: z.string().min(1) }))
  ),
});
export interface CalendarFile extends z.infer<typeof CalendarFileSchema> {}

export interface HolidayOverride {
  add?: readonly string[];
  remove?: readonly string[];
}

export interface ResolvedHolidays {
  /** ISO dates (YYYY-MM-DD) that are public holidays after the override. */
  dates: ReadonlySet<string>;
  /** True when the bundled calendar has no data for the year: only weekends count. */
  weekendsOnly: boolean;
}

/** Parse and validate a calendar; throws when the source or the retrieval date is missing. */
export function parseCalendar(raw: unknown): CalendarFile {
  return CalendarFileSchema.parse(raw);
}

const RAW: Record<string, unknown> = {
  AT,
  BE,
  BG,
  CY,
  CZ,
  DE,
  DK,
  EE,
  ES,
  FI,
  FR,
  GR,
  HR,
  HU,
  IE,
  IS,
  IT,
  LI,
  LT,
  LU,
  LV,
  MT,
  NL,
  NO,
  PL,
  PT,
  RO,
  SE,
  SI,
  SK,
};

export const CALENDAR_CODES: readonly string[] = Object.keys(RAW).sort(compareCodeUnits);

const cache = new Map<string, CalendarFile>();

export function loadCalendar(cc: string): CalendarFile {
  const hit = cache.get(cc);
  if (hit) return hit;
  const raw = RAW[cc];
  if (raw === undefined) throw new RangeError(`no holiday calendar for ${cc}`);
  const cal = parseCalendar(raw);
  if (cal.country !== cc) throw new Error(`calendar ${cc} declares country ${cal.country}`);
  cache.set(cc, cal);
  return cal;
}

/** The holidays of one year for a state, with the customer override applied. */
export function resolveHolidays(
  cc: string,
  year: number,
  override: HolidayOverride = {}
): ResolvedHolidays {
  const entries = loadCalendar(cc).years[String(year)];
  const dates = new Set<string>((entries ?? []).map((e) => e.date));
  for (const d of override.add ?? []) if (d.startsWith(`${year}-`)) dates.add(IsoDate.parse(d));
  for (const d of override.remove ?? []) dates.delete(d);
  return { dates, weekendsOnly: entries === undefined };
}

/** True when the ISO date is neither a weekend day nor a holiday of the state. */
export function isWorkingDay(date: string, cc: string, override: HolidayOverride = {}): boolean {
  IsoDate.parse(date);
  const day = new Date(`${date}T00:00:00Z`).getUTCDay();
  if (day === 0 || day === 6) return false;
  return !resolveHolidays(cc, Number(date.slice(0, 4)), override).dates.has(date);
}
