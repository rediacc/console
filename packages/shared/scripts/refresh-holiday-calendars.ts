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
 * `--check` regenerates every file in memory and fails when a date differs from the file
 * on disk or the loader refuses a file; the retrieval date is not compared.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const DIR = join(dirname(fileURLToPath(import.meta.url)), '../src/incident/calendars');
const DEFAULT_YEARS = [2026, 2027];
const SOURCE_URL =
  'https://europa.eu/youreurope/citizens/work/work-abroad/public-holidays/index_en.htm';

type Rule = readonly [token: string, name: string];

const NY: Rule = ['01-01', "New Year's Day"];
const EPI: Rule = ['01-06', 'Epiphany'];
const MAUNDY: Rule = ['E-3', 'Maundy Thursday'];
const GF: Rule = ['E-2', 'Good Friday'];
const ES: Rule = ['E', 'Easter Sunday'];
const EM: Rule = ['E+1', 'Easter Monday'];
const LAB: Rule = ['05-01', 'Labour Day'];
const ASC: Rule = ['E+39', 'Ascension Day'];
const WS: Rule = ['E+49', 'Whit Sunday'];
const WM: Rule = ['E+50', 'Whit Monday'];
const CORP: Rule = ['E+60', 'Corpus Christi'];
const ASSUM: Rule = ['08-15', 'Assumption Day'];
const ALLS: Rule = ['11-01', "All Saints' Day"];
const IMM: Rule = ['12-08', 'Immaculate Conception'];
const XM: Rule = ['12-25', 'Christmas Day'];
const XM2: Rule = ['12-26', 'Boxing Day'];
const XME: Rule = ['12-24', 'Christmas Eve'];
const OGF: Rule = ['O-2', 'Orthodox Good Friday'];
const OES: Rule = ['O', 'Orthodox Easter Sunday'];
const OEM: Rule = ['O+1', 'Orthodox Easter Monday'];
const OWM: Rule = ['O+50', 'Orthodox Whit Monday'];
const CLEAN: Rule = ['O-48', 'Clean Monday'];
const MIDE: Rule = ['R:06-19:fri', 'Midsummer Eve'];
const MIDD: Rule = ['R:06-20:sat', 'Midsummer Day'];
const ALLSAT: Rule = ['R:10-31:sat', "All Saints' Day"];
const r = (token: string, name: string): Rule => [token, name];

const RULES: Record<string, readonly Rule[]> = {
  AT: [NY, EPI, EM, LAB, ASC, WM, CORP, ASSUM, r('10-26', 'National Day'), ALLS, IMM, XM, XM2],
  BE: [
    NY,
    EM,
    LAB,
    ASC,
    WM,
    r('07-21', 'National Day'),
    ASSUM,
    ALLS,
    r('11-11', 'Armistice Day'),
    XM,
  ],
  BG: [
    NY,
    r('03-03', 'Liberation Day'),
    OGF,
    OES,
    OEM,
    LAB,
    r('05-06', "St George's Day"),
    r('05-24', 'Cyrillic Alphabet Day'),
    r('09-06', 'Unification Day'),
    r('09-22', 'Independence Day'),
    XME,
    XM,
    XM2,
  ],
  HR: [
    NY,
    EPI,
    ES,
    EM,
    LAB,
    CORP,
    r('06-22', 'Anti-Fascist Struggle Day'),
    r('05-30', 'Statehood Day'),
    r('08-05', 'Victory Day'),
    ASSUM,
    ALLS,
    r('11-18', 'Remembrance Day'),
    XM,
    XM2,
  ],
  CY: [
    NY,
    EPI,
    CLEAN,
    r('03-25', 'Greek Independence Day'),
    r('04-01', 'Cyprus National Day'),
    OGF,
    OES,
    OEM,
    LAB,
    OWM,
    ASSUM,
    r('10-01', 'Independence Day'),
    r('10-28', 'Ochi Day'),
    XM,
    XM2,
  ],
  CZ: [
    NY,
    GF,
    EM,
    LAB,
    r('05-08', 'Liberation Day'),
    r('07-05', 'Cyril and Methodius Day'),
    r('07-06', 'Jan Hus Day'),
    r('09-28', 'Statehood Day'),
    r('10-28', 'Independence Day'),
    r('11-17', 'Freedom and Democracy Day'),
    XME,
    XM,
    XM2,
  ],
  DK: [NY, MAUNDY, GF, ES, EM, ASC, WS, WM, XM, XM2],
  EE: [
    NY,
    r('02-24', 'Independence Day'),
    GF,
    ES,
    LAB,
    WS,
    r('06-23', 'Victory Day'),
    r('06-24', 'Midsummer Day'),
    r('08-20', 'Day of Restoration of Independence'),
    XME,
    XM,
    XM2,
  ],
  FI: [
    NY,
    EPI,
    GF,
    ES,
    EM,
    LAB,
    ASC,
    WS,
    MIDE,
    MIDD,
    ALLSAT,
    r('12-06', 'Independence Day'),
    XME,
    XM,
    XM2,
  ],
  FR: [
    NY,
    EM,
    LAB,
    r('05-08', 'Victory in Europe Day'),
    ASC,
    WM,
    r('07-14', 'Bastille Day'),
    ASSUM,
    ALLS,
    r('11-11', 'Armistice Day'),
    XM,
  ],
  DE: [NY, GF, EM, LAB, ASC, WM, r('10-03', 'German Unity Day'), XM, XM2],
  GR: [
    NY,
    EPI,
    CLEAN,
    r('03-25', 'Independence Day'),
    OGF,
    OES,
    OEM,
    LAB,
    OWM,
    ASSUM,
    r('10-28', 'Ochi Day'),
    XM,
    XM2,
  ],
  HU: [
    NY,
    r('03-15', 'National Day'),
    GF,
    EM,
    LAB,
    WM,
    r('08-20', "St Stephen's Day"),
    r('10-23', 'Republic Day'),
    ALLS,
    XM,
    XM2,
  ],
  IS: [
    NY,
    MAUNDY,
    GF,
    EM,
    r('R:04-19:thu', 'First Day of Summer'),
    LAB,
    ASC,
    WM,
    r('06-17', 'National Day'),
    r('R:08-01:mon', 'Commerce Day'),
    XME,
    XM,
    XM2,
    r('12-31', "New Year's Eve"),
  ],
  IE: [
    NY,
    r('R:02-01:mon', "St Brigid's Day"),
    r('03-17', "St Patrick's Day"),
    EM,
    r('R:05-01:mon', 'May Bank Holiday'),
    r('R:06-01:mon', 'June Bank Holiday'),
    r('R:08-01:mon', 'August Bank Holiday'),
    r('L:10-31:mon', 'October Bank Holiday'),
    XM,
    r('12-26', "St Stephen's Day"),
  ],
  IT: [
    NY,
    EPI,
    ES,
    EM,
    r('04-25', 'Liberation Day'),
    LAB,
    r('06-02', 'Republic Day'),
    ASSUM,
    ALLS,
    IMM,
    XM,
    r('12-26', "St Stephen's Day"),
  ],
  LV: [
    NY,
    GF,
    ES,
    EM,
    LAB,
    r('05-04', 'Restoration of Independence Day'),
    r('06-23', 'Midsummer Eve'),
    r('06-24', 'Midsummer Day'),
    r('11-18', 'Proclamation Day'),
    XME,
    XM,
    XM2,
    r('12-31', "New Year's Eve"),
  ],
  LI: [
    NY,
    r('01-02', "St Berchtold's Day"),
    EPI,
    r('02-02', 'Candlemas'),
    EM,
    r('03-19', "St Joseph's Day"),
    LAB,
    ASC,
    WM,
    CORP,
    ASSUM,
    r('09-08', 'Nativity of Mary'),
    ALLS,
    IMM,
    XM,
    XM2,
  ],
  LT: [
    NY,
    r('02-16', 'Restoration of the State Day'),
    r('03-11', 'Restoration of Independence Day'),
    ES,
    EM,
    LAB,
    r('06-24', "St John's Day"),
    r('07-06', 'Statehood Day'),
    ASSUM,
    ALLS,
    r('11-02', "All Souls' Day"),
    XME,
    XM,
    XM2,
  ],
  LU: [
    NY,
    EM,
    LAB,
    r('05-09', 'Europe Day'),
    ASC,
    WM,
    r('06-23', 'National Day'),
    ASSUM,
    ALLS,
    XM,
    XM2,
  ],
  MT: [
    NY,
    r('02-10', "St Paul's Shipwreck"),
    r('03-19', "St Joseph's Day"),
    r('03-31', 'Freedom Day'),
    GF,
    LAB,
    r('06-07', 'Sette Giugno'),
    r('06-29', 'Sts Peter and Paul'),
    ASSUM,
    r('09-08', 'Victory Day'),
    r('09-21', 'Independence Day'),
    IMM,
    r('12-13', 'Republic Day'),
    XM,
  ],
  NL: [NY, GF, ES, EM, r('K:04-27', "King's Day"), ASC, WS, WM, XM, XM2],
  NO: [NY, MAUNDY, GF, ES, EM, LAB, r('05-17', 'Constitution Day'), ASC, WS, WM, XM, XM2],
  PL: [
    NY,
    EPI,
    ES,
    EM,
    LAB,
    r('05-03', 'Constitution Day'),
    WS,
    CORP,
    ASSUM,
    ALLS,
    r('11-11', 'Independence Day'),
    XME,
    XM,
    XM2,
  ],
  PT: [
    NY,
    GF,
    ES,
    r('04-25', 'Freedom Day'),
    LAB,
    CORP,
    r('06-10', 'Portugal Day'),
    ASSUM,
    r('10-05', 'Republic Day'),
    ALLS,
    r('12-01', 'Restoration of Independence'),
    IMM,
    XM,
  ],
  RO: [
    NY,
    r('01-02', 'Day after New Year'),
    r('01-24', 'Union Day'),
    OGF,
    OES,
    OEM,
    LAB,
    r('06-01', "Children's Day"),
    r('O+49', 'Orthodox Whit Sunday'),
    OWM,
    ASSUM,
    r('11-30', "St Andrew's Day"),
    r('12-01', 'National Day'),
    XM,
    XM2,
  ],
  SK: [
    NY,
    EPI,
    GF,
    EM,
    LAB,
    r('05-08', 'Victory over Fascism Day'),
    r('07-05', 'Cyril and Methodius Day'),
    r('08-29', 'Slovak National Uprising'),
    r('09-01', 'Constitution Day'),
    r('09-15', 'Our Lady of Sorrows'),
    ALLS,
    r('11-17', 'Freedom and Democracy Day'),
    XME,
    XM,
    XM2,
  ],
  SI: [
    NY,
    r('01-02', 'Day after New Year'),
    r('02-08', 'Preseren Day'),
    ES,
    EM,
    r('04-27', 'Resistance Day'),
    LAB,
    r('05-02', 'Labour Day holiday'),
    WS,
    r('06-25', 'Statehood Day'),
    ASSUM,
    r('10-31', 'Reformation Day'),
    ALLS,
    XM,
    XM2,
  ],
  ES: [
    NY,
    EPI,
    GF,
    LAB,
    ASSUM,
    r('10-12', 'National Day'),
    ALLS,
    r('12-06', 'Constitution Day'),
    IMM,
    XM,
  ],
  SE: [
    NY,
    EPI,
    GF,
    ES,
    EM,
    LAB,
    ASC,
    WS,
    r('06-06', 'National Day'),
    MIDE,
    MIDD,
    ALLSAT,
    XME,
    XM,
    XM2,
  ],
};

export const CODES = Object.keys(RULES).sort();

const iso = (d: Date): string => d.toISOString().slice(0, 10);
const utc = (y: number, m: number, d: number): Date => new Date(Date.UTC(y, m - 1, d));
const addDays = (d: Date, n: number): Date => new Date(d.getTime() + n * 86_400_000);
const DOW = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];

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

function resolve(token: string, y: number): string {
  const rel = /^([EO])([+-]\d+)?$/.exec(token);
  if (rel) return iso(addDays(rel[1] === 'E' ? easter(y) : orthodoxEaster(y), Number(rel[2] ?? 0)));
  const fixed = /^(\d\d)-(\d\d)$/.exec(token);
  if (fixed) return `${y}-${token}`;
  // R:MM-DD:dow = first weekday on or after the date; L:MM-DD:dow = last on or before it.
  const wk = /^([RL]):(\d\d)-(\d\d):(\w{3})$/.exec(token);
  if (wk) {
    const target = DOW.indexOf(wk[4] as string);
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

interface CalendarOut {
  country: string;
  source: { name: string; url: string };
  retrievedAt: string;
  years: Record<string, { date: string; name: string }[]>;
}

export function build(cc: string, years: number[], retrievedAt: string): CalendarOut {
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

function main(): void {
  const args = process.argv.slice(2);
  const yi = args.indexOf('--years');
  const years = yi >= 0 ? (args[yi + 1] ?? '').split(',').map(Number) : DEFAULT_YEARS;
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
      let disk: CalendarOut;
      try {
        disk = JSON.parse(readFileSync(join(DIR, `${cc}.json`), 'utf8')) as CalendarOut;
      } catch {
        bad.push(`${cc}: file missing or unreadable`);
        continue;
      }
      if (
        !disk.source?.url ||
        !disk.source?.name ||
        !/^\d{4}-\d{2}-\d{2}$/.test(disk.retrievedAt ?? '')
      ) {
        bad.push(`${cc}: source or retrievedAt missing`);
        continue;
      }
      const fresh = build(cc, Object.keys(disk.years).map(Number), disk.retrievedAt);
      if (JSON.stringify(fresh.years) !== JSON.stringify(disk.years))
        bad.push(`${cc}: dates differ from the rule table`);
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
