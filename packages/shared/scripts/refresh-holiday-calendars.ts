/**
 * Yearly refresh of the bundled public-holiday calendars (D4 of PLAN-dora-incident-reporting).
 *
 * Each calendar is derived from the statutory rule of its state (a fixed date, an offset
 * from Western or Orthodox Easter, or a weekday rule), so no date is typed by hand. The
 * script writes `src/incident/calendars/<CC>.json` with the source and the retrieval date.
 *
 *   npx tsx scripts/refresh-holiday-calendars.ts --write [--years 2027,2028]
 *   npx tsx scripts/refresh-holiday-calendars.ts --check
 *
 * `--check` regenerates every file in memory and fails when a date or the `source.url`
 * differs from what the rule table expects, or the loader refuses a file; the retrieval
 * date is not compared.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { WK_EU_PUBLIC_HOLIDAYS_URL } from '../src/config/well-known.generated.js';
import { iso, resolve } from './holiday-calendars/dates.js';
import { RULES } from './holiday-calendars/rules.js';

const DIR = join(dirname(fileURLToPath(import.meta.url)), '../src/incident/calendars');
const DEFAULT_YEARS = [2026, 2027] as const;
const SOURCE_URL = WK_EU_PUBLIC_HOLIDAYS_URL;

export const CODES = Object.keys(RULES).sort((a, b) => a.localeCompare(b));

export interface DiskCalendar {
  source?: Partial<CalendarOut['source']>;
  retrievedAt?: string;
  years: CalendarOut['years'];
}

interface CalendarOut {
  country: string;
  source: { name: string; url: string };
  retrievedAt: string;
  years: Record<string, { date: string; name: string }[]>;
}

export function build(cc: string, years: readonly number[], retrievedAt: string): CalendarOut {
  const rules = RULES[cc];
  if (!rules) throw new Error(`no rules for ${cc}`);
  const out: CalendarOut['years'] = {};
  for (const y of years) {
    out[String(y)] = rules
      .map(([token, name]) => ({ date: resolve(token, y), name }))
      .sort((a, b) => a.date.localeCompare(b.date));
  }
  return {
    country: cc,
    source: {
      name: `National public-holiday statute of ${cc}, as a rule table in packages/shared/scripts/refresh-holiday-calendars.ts`,
      url: SOURCE_URL,
    },
    retrievedAt,
    years: out,
  };
}

/** The source URL a calendar's rule expects; every rule table cites the one EU public-holidays page. */
export function expectedSourceUrl(cc: string): string {
  if (!RULES[cc]) throw new Error(`no rules for ${cc}`);
  return SOURCE_URL;
}

/** A named mismatch when a calendar's `source.url` is not the one its rule expects, else null. */
export function sourceUrlMismatch(cc: string, source: { url?: string } | undefined): string | null {
  const expected = expectedSourceUrl(cc);
  if (source?.url === expected) return null;
  const found = source?.url ? `is ${source.url}` : 'is missing';
  return `${cc}: source.url ${found}, the rule table expects ${expected}`;
}

/** What `--check` refuses in one calendar read from disk: a missing source or date, a `source.url` its rule does not expect, dates the rule table does not give. */
export function checkCalendar(cc: string, disk: DiskCalendar): string[] {
  if (
    !disk.source?.url ||
    !disk.source?.name ||
    !/^\d{4}-\d{2}-\d{2}$/.test(disk.retrievedAt ?? '')
  ) {
    return [`${cc}: source or retrievedAt missing`];
  }
  const bad: string[] = [];
  const urlBad = sourceUrlMismatch(cc, disk.source);
  if (urlBad) bad.push(urlBad);
  const fresh = build(cc, Object.keys(disk.years).map(Number), disk.retrievedAt ?? '');
  if (JSON.stringify(fresh.years) !== JSON.stringify(disk.years))
    bad.push(`${cc}: dates differ from the rule table`);
  return bad;
}

function main(): void {
  const args = process.argv.slice(2);
  const yi = args.indexOf('--years');
  const years = yi >= 0 ? (args[yi + 1] ?? '').split(',').map(Number) : [...DEFAULT_YEARS];
  const today = iso(new Date());
  if (args.includes('--write')) {
    for (const cc of CODES) {
      writeFileSync(
        join(DIR, `${cc}.json`),
        `${JSON.stringify(build(cc, years, today), null, 2)}\n`
      );
    }
    console.log(`wrote ${CODES.length} calendars for ${years.join(', ')}`);
    return;
  }
  if (args.includes('--check')) {
    const bad: string[] = [];
    for (const cc of CODES) {
      let disk: DiskCalendar;
      try {
        disk = JSON.parse(readFileSync(join(DIR, `${cc}.json`), 'utf8')) as DiskCalendar;
      } catch {
        bad.push(`${cc}: file missing or unreadable`);
        continue;
      }
      bad.push(...checkCalendar(cc, disk));
    }
    if (bad.length > 0) {
      console.error(bad.join('\n'));
      process.exit(1);
    }
    console.log(`ok: ${CODES.length} calendars match their rules`);
    return;
  }
  console.error('usage: refresh-holiday-calendars.ts --write [--years 2027,2028] | --check');
  process.exit(2);
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) main();
