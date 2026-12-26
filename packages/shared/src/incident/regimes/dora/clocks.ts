/**
 * DORA clocks (D3 of PLAN-dora-incident-reporting), Commission Delegated Regulation (EU)
 * 2025/301 Art. 5:
 *  - initial: 4 hours from classification as major and at most 24 hours after awareness;
 *    when classification comes after those 24 hours, 4 hours from classification (5(1)(a), 5(2));
 *  - intermediate: 72 hours after the initial submission, and an update without undue
 *    delay once regular activities are recovered (5(1)(b));
 *  - final: one calendar month after the latest intermediate report (5(1)(c));
 *  - a due instant on a weekend day or public holiday of the entity's Member State moves to
 *    12:00 local on the next working day (5(4)). The final report always has this relief. The
 *    initial and intermediate ones have it only when the org has said that it may use it
 *    (`weekendRelief`), never for the kinds of entity in 5(5), and not after an authority has
 *    taken it away (5(6), `strictDeadlines`).
 * The strict instant always comes first on a clock, the relaxed one beside it with its rule.
 * Pure: every instant is derived from the input. `now` only decides the state.
 */
import { z } from 'zod';
import { compareCodeUnits } from '../../../mcp/schema.js';
import { CALENDAR_CODES, loadCalendar, resolveHolidays } from '../../calendars/index.js';
import { addCalendarMonth } from '../../clocks.js';
import type {
  RegimeClock,
  RegimeClockInput,
  RegimeClockState,
  RegimeSubmission,
} from '../types.js';

const HOUR_MS = 3_600_000;

/** Capital-city time zone of each bundled calendar state. */
const ZONES: Readonly<Record<string, string>> = {
  AT: 'Europe/Vienna',
  BE: 'Europe/Brussels',
  BG: 'Europe/Sofia',
  CY: 'Asia/Nicosia',
  CZ: 'Europe/Prague',
  DE: 'Europe/Berlin',
  DK: 'Europe/Copenhagen',
  EE: 'Europe/Tallinn',
  ES: 'Europe/Madrid',
  FI: 'Europe/Helsinki',
  FR: 'Europe/Paris',
  GR: 'Europe/Athens',
  HR: 'Europe/Zagreb',
  HU: 'Europe/Budapest',
  IE: 'Europe/Dublin',
  IS: 'Atlantic/Reykjavik',
  IT: 'Europe/Rome',
  LI: 'Europe/Vaduz',
  LT: 'Europe/Vilnius',
  LU: 'Europe/Luxembourg',
  LV: 'Europe/Riga',
  MT: 'Europe/Malta',
  NL: 'Europe/Amsterdam',
  NO: 'Europe/Oslo',
  PL: 'Europe/Warsaw',
  PT: 'Europe/Lisbon',
  RO: 'Europe/Bucharest',
  SE: 'Europe/Stockholm',
  SI: 'Europe/Ljubljana',
  SK: 'Europe/Bratislava',
};

/** Art. 5(5): the kinds of entity with no relief for the initial and the intermediate report. */
const NO_RELIEF_ENTITIES: ReadonlySet<string | undefined> = new Set([
  'credit_institution',
  'central_counterparty',
  'trading_venue',
  'nis2_entity',
]);

const IsoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);

/** Org and incident settings of the DORA regime. */
export const DoraSettingsSchema = z.strictObject({
  /** ISO 3166 alpha-2 of the entity's Member State; one of the bundled calendars. */
  memberState: z
    .string()
    .refine((c) => CALENDAR_CODES.includes(c), 'no holiday calendar for this state')
    .optional(),
  entityType: z
    .enum([
      'financial_entity',
      'credit_institution',
      'central_counterparty',
      'trading_venue',
      'nis2_entity',
    ])
    .optional(),
  /**
   * True once the org has said that it may use the relief of Art. 5(4) for the initial and the
   * intermediate report. Left out, the strict instants count.
   */
  weekendRelief: z.boolean().optional(),
  /**
   * True when an authority has taken the relief away (Art. 5(6)); it wins over `weekendRelief`.
   * A stored `false` was a default nobody chose, so it allows nothing.
   */
  strictDeadlines: z.boolean().optional(),
  contactAddress: z.string().email().optional(),
  holidayOverride: z
    .strictObject({ add: z.array(IsoDate).optional(), remove: z.array(IsoDate).optional() })
    .optional(),
});
export interface DoraSettings extends z.infer<typeof DoraSettingsSchema> {}

interface LocalParts {
  date: string;
  offsetMs: number;
}

function localParts(ms: number, zone: string): LocalParts {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: zone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(new Date(ms));
  const p: Record<string, string> = {};
  for (const part of parts) p[part.type] = part.value;
  const asUtc = Date.UTC(
    Number(p.year),
    Number(p.month) - 1,
    Number(p.day),
    Number(p.hour),
    Number(p.minute),
    Number(p.second)
  );
  return { date: `${p.year}-${p.month}-${p.day}`, offsetMs: asUtc - Math.floor(ms / 1000) * 1000 };
}

/** The UTC instant of 12:00 wall time on an ISO date in the zone (noon never falls in a DST gap). */
function noonLocal(date: string, zone: string): number {
  const guess = Date.parse(`${date}T12:00:00Z`);
  const first = guess - localParts(guess, zone).offsetMs;
  return guess - localParts(first, zone).offsetMs;
}

function nextDate(date: string): string {
  return new Date(Date.parse(`${date}T00:00:00Z`) + 24 * HOUR_MS).toISOString().slice(0, 10);
}

interface Relief {
  relaxedDue: string;
  relaxedRule: string;
}

/** The relaxed instant when `strictMs` falls on a non-working local day, else undefined. */
function relief(strictMs: number, s: DoraSettings, final: boolean): Relief | undefined {
  const cc = s.memberState;
  const zone = cc ? ZONES[cc] : 'UTC';
  let date = localParts(strictMs, zone).date;
  const noYearData = new Set<string>();
  const working = (d: string): boolean => {
    const day = new Date(`${d}T00:00:00Z`).getUTCDay();
    if (day === 0 || day === 6) return false;
    if (!cc) return true;
    const h = resolveHolidays(cc, Number(d.slice(0, 4)), s.holidayOverride ?? {});
    if (h.weekendsOnly) noYearData.add(d.slice(0, 4));
    return !h.dates.has(d);
  };
  if (working(date)) return undefined;
  do date = nextDate(date);
  while (!working(date));
  const where = cc ? `${cc} (${zone}), calendar retrieved ${loadCalendar(cc).retrievedAt}` : 'UTC';
  const years = [...noYearData].sort(compareCodeUnits);
  const note = years.length > 0 ? `; no holiday data for ${years.join(', ')}, weekends only` : '';
  const who = final ? 'final report' : 'relief allowed';
  return {
    relaxedDue: new Date(noonLocal(date, zone)).toISOString(),
    relaxedRule: `Art. 5(4) 2025/301 (${who}): 12:00 on the next working day, ${where}${note}`,
  };
}

function latest(subs: readonly RegimeSubmission[], stage: string): string | undefined {
  let best: string | undefined;
  for (const s of subs) {
    if (s.stage === stage && (best === undefined || Date.parse(s.submittedAt) > Date.parse(best))) {
      best = s.submittedAt;
    }
  }
  return best;
}

function earliest(subs: readonly RegimeSubmission[], stage: string): string | undefined {
  let best: string | undefined;
  for (const s of subs) {
    if (s.stage === stage && (best === undefined || Date.parse(s.submittedAt) < Date.parse(best))) {
      best = s.submittedAt;
    }
  }
  return best;
}

function instant(iso: string): number {
  const ms = Date.parse(iso);
  if (Number.isNaN(ms)) throw new RangeError(`not an instant: ${iso}`);
  return ms;
}

function timeState(dueMs: number, now: Date, soonHours: number): RegimeClockState {
  const left = dueMs - now.getTime();
  if (left < 0) return 'overdue';
  return left <= soonHours * HOUR_MS ? 'due_soon' : 'pending';
}

interface Built {
  stage: string;
  strictMs: number;
  anchor: string;
  final: boolean;
  soonHours: number;
  /** A state that replaces the time-based one (met, not_started, update_due). */
  fixed?: RegimeClockState;
  /** An unclassified initial clock is a cap, never overdue. */
  neverOverdue?: boolean;
  noRelief?: boolean;
}

/** Whether the settings rule the relief out: the org says no, an authority did, or Art. 5(5) does. */
function reliefBarred(s: DoraSettings): boolean {
  return (
    s.weekendRelief === false || s.strictDeadlines === true || NO_RELIEF_ENTITIES.has(s.entityType)
  );
}

function finish(b: Built, s: DoraSettings, now: Date): RegimeClock {
  const strictDue = new Date(b.strictMs).toISOString();
  const reliefApplies = !b.noRelief && (b.final || (s.weekendRelief === true && !reliefBarred(s)));
  const r = reliefApplies ? relief(b.strictMs, s, b.final) : undefined;
  const effective = r ? Date.parse(r.relaxedDue) : b.strictMs;
  let state = b.fixed ?? timeState(effective, now, b.soonHours);
  if (b.neverOverdue && state === 'overdue') state = 'pending';
  // Key order is the contract: the strict instant is listed first.
  if (!r) return { stage: b.stage, strictDue, anchor: b.anchor, state };
  return {
    stage: b.stage,
    strictDue,
    relaxedDue: r.relaxedDue,
    relaxedRule: r.relaxedRule,
    anchor: b.anchor,
    state,
  };
}

/** `met` once the report is in; `not_started` while the report it counts from is not. */
function reportState(
  submitted: string | undefined,
  countsFrom: string | undefined
): RegimeClockState | undefined {
  if (submitted) return 'met';
  return countsFrom ? undefined : 'not_started';
}

/** The initial report's strict instant and its anchor (Art. 5(1)(a) and 5(2)). */
function initialStart(
  classifiedAt: string | null | undefined,
  awareMs: number
): { ms: number; anchor: string } {
  const cap = awareMs + 24 * HOUR_MS;
  if (classifiedAt) {
    const classified = instant(classifiedAt);
    const fromClass = classified + 4 * HOUR_MS;
    if (classified - awareMs > 24 * HOUR_MS || fromClass <= cap) {
      return { ms: fromClass, anchor: 'classification' };
    }
  }
  return { ms: cap, anchor: 'awareness' };
}

/** The intermediate report's clock: an update on recovery when one is due, else the 72-hour one. */
function intermediateClock(
  recoveredAt: string | null | undefined,
  initialSub: string | undefined,
  interSub: string | undefined,
  interMs: number
): Built {
  const base = { stage: 'intermediate', final: false, soonHours: 6 };
  const recovered = recoveredAt ? instant(recoveredAt) : undefined;
  // The recovery instant when an update is due for it, after the latest intermediate report.
  const updateAt =
    interSub !== undefined && recovered !== undefined && recovered > instant(interSub)
      ? recovered
      : undefined;
  if (updateAt !== undefined) {
    return { ...base, strictMs: updateAt, anchor: 'recovery', fixed: 'update_due', noRelief: true };
  }
  return {
    ...base,
    strictMs: interMs,
    anchor: initialSub ? 'initial' : 'initial_due',
    fixed: reportState(interSub, initialSub),
  };
}

export function doraClocks(input: RegimeClockInput): RegimeClock[] {
  const own = DoraSettingsSchema.parse(input.settings ?? {});
  // An open incident keeps the settings it was opened with, but a bar the org sets later counts at once.
  const barred = reliefBarred(DoraSettingsSchema.parse(input.orgSettings ?? {}));
  const s = barred ? { ...own, weekendRelief: false } : own;
  const subs = input.submissions ?? [];
  const awareMs = instant(input.awareAt);

  // Initial (Art. 5(1)(a) and 5(2)).
  const start = initialStart(input.classifiedAt, awareMs);
  const initialMs = start.ms;
  const initialSub = earliest(subs, 'initial');
  const initial = finish(
    {
      stage: 'initial',
      strictMs: initialMs,
      anchor: start.anchor,
      final: false,
      soonHours: 1,
      fixed: initialSub ? 'met' : undefined,
      neverOverdue: !input.classifiedAt && !initialSub,
    },
    s,
    input.now
  );

  // Intermediate (Art. 5(1)(b)): 72 hours after the initial submission.
  const interSub = latest(subs, 'intermediate');
  const interBaseMs = initialSub ? instant(initialSub) : initialMs;
  const interMs = interBaseMs + 72 * HOUR_MS;
  const intermediate = finish(
    intermediateClock(input.recoveredAt, initialSub, interSub, interMs),
    s,
    input.now
  );

  // Final (Art. 5(1)(c)): one month after the latest intermediate report.
  const finalSub = latest(subs, 'final');
  const finalBase = interSub ?? new Date(interMs).toISOString();
  const final = finish(
    {
      stage: 'final',
      strictMs: instant(addCalendarMonth(finalBase)),
      anchor: interSub ? 'intermediate' : 'intermediate_due',
      final: true,
      soonHours: 6,
      fixed: reportState(finalSub, interSub),
    },
    s,
    input.now
  );

  return [initial, intermediate, final];
}
