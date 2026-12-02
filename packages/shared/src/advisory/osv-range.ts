/**
 * The OSV range comparator (PLAN-ai-security-fixes-mobile Design F8): decides whether an installed
 * version falls in an OSV `affected` entry. Three version orders are implemented: semver (OSV range
 * type `SEMVER`, and the npm, Go, crates.io and Hex ecosystems), dpkg (Debian and Ubuntu) and apk
 * (Alpine). Any other ecosystem, a `GIT` range or a version that does not parse yields `unknown`,
 * never `not-affected`: an unknown verdict is shown as unknown, never as safe.
 */

/** A version part the match leaves out reads as zero. */
const ZERO_PART = '0';

/** Which version order a comparison uses. */
export type VersionScheme = 'semver' | 'dpkg' | 'apk';

/** The three answers the comparator gives. */
export type RangeVerdict = 'affected' | 'not-affected' | 'unknown';

/** One OSV range event; exactly one key is set. */
export interface OsvEvent {
  introduced?: string;
  fixed?: string;
  last_affected?: string;
  limit?: string;
}

export interface OsvRange {
  type: 'SEMVER' | 'ECOSYSTEM' | 'GIT';
  events: readonly OsvEvent[];
}

/** The part of an OSV `affected` entry the comparator reads. */
export interface OsvAffected {
  package: { ecosystem: string; name: string };
  ranges?: readonly OsvRange[];
  versions?: readonly string[];
}

// ---------------------------------------------------------------------------
// semver 2.0.0
// ---------------------------------------------------------------------------

const SEMVER_RE =
  /^v?(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(?:-([0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*))?(?:\+[0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*)?$/;

interface Semver {
  core: [bigint, bigint, bigint];
  pre: string[];
}

function parseSemver(version: string): Semver | null {
  const m = SEMVER_RE.exec(version);
  if (!m) return null;
  return {
    core: [BigInt(m[1] ?? ZERO_PART), BigInt(m[2] ?? ZERO_PART), BigInt(m[3] ?? ZERO_PART)],
    pre: m[4] ? m[4].split('.') : [],
  };
}

function compareBig(a: bigint, b: bigint): number {
  if (a === b) return 0;
  return a < b ? -1 : 1;
}

function compareText(a: string, b: string): number {
  if (a === b) return 0;
  return a < b ? -1 : 1;
}

function comparePreIdentifier(a: string, b: string): number {
  const an = /^\d+$/.test(a);
  const bn = /^\d+$/.test(b);
  if (an && bn) return compareBig(BigInt(a), BigInt(b));
  if (an) return -1;
  if (bn) return 1;
  return compareText(a, b);
}

function compareSemverParsed(a: Semver, b: Semver): number {
  for (let i = 0; i < 3; i++) {
    const c = compareBig(a.core[i] as bigint, b.core[i] as bigint);
    if (c !== 0) return c;
  }
  if (a.pre.length === 0 || b.pre.length === 0) {
    // A version without a pre-release sorts after the same core with one.
    return Math.sign(b.pre.length - a.pre.length);
  }
  const n = Math.min(a.pre.length, b.pre.length);
  for (let i = 0; i < n; i++) {
    const c = comparePreIdentifier(a.pre[i] as string, b.pre[i] as string);
    if (c !== 0) return c;
  }
  return Math.sign(a.pre.length - b.pre.length);
}

// ---------------------------------------------------------------------------
// dpkg (deb-version(7)): [epoch:]upstream[-revision]
// ---------------------------------------------------------------------------

const DPKG_RE = /^(?:(\d+):)?([0-9][A-Za-z0-9.+~:-]*?)(?:-([A-Za-z0-9.+~]+))?$/;

interface Dpkg {
  epoch: bigint;
  upstream: string;
  revision: string;
}

function parseDpkg(version: string): Dpkg | null {
  const m = DPKG_RE.exec(version);
  if (!m) return null;
  const upstream = m[2] ?? '';
  // A colon in the upstream part is legal only with an explicit epoch.
  if (m[1] === undefined && upstream.includes(':')) return null;
  return { epoch: BigInt(m[1] ?? ZERO_PART), upstream, revision: m[3] ?? '' };
}

const isDigit = (c: string | undefined): boolean => c !== undefined && c >= '0' && c <= '9';
const isAlpha = (c: string | undefined): boolean =>
  c !== undefined && ((c >= 'a' && c <= 'z') || (c >= 'A' && c <= 'Z'));

/** dpkg's character order: `~` before the end, the end before letters, letters before other marks. */
function dpkgOrder(c: string | undefined): number {
  if (c === undefined || isDigit(c)) return 0;
  if (isAlpha(c)) return c.charCodeAt(0);
  if (c === '~') return -1;
  return c.charCodeAt(0) + 256;
}

/** Compares two non-digit runs character by character in dpkg's order; the shorter one pads with the end. */
function compareDpkgText(a: string, b: string): number {
  const n = Math.max(a.length, b.length);
  for (let k = 0; k < n; k++) {
    const c = dpkgOrder(a[k]) - dpkgOrder(b[k]);
    if (c !== 0) return Math.sign(c);
  }
  return 0;
}

/**
 * dpkg's `verrevcmp`, applied to the upstream part and to the revision: the string splits into
 * alternating non-digit and digit runs, non-digit runs compare in dpkg's character order and digit
 * runs compare as integers (an absent run is empty, or zero).
 */
function verrevcmp(a: string, b: string): number {
  const pa = a.split(/(\d+)/);
  const pb = b.split(/(\d+)/);
  const n = Math.max(pa.length, pb.length);
  for (let k = 0; k < n; k++) {
    const x = pa[k] ?? '';
    const y = pb[k] ?? '';
    const c = k % 2 === 0 ? compareDpkgText(x, y) : compareBig(BigInt(x || '0'), BigInt(y || '0'));
    if (c !== 0) return c;
  }
  return 0;
}

function compareDpkgParsed(a: Dpkg, b: Dpkg): number {
  const e = compareBig(a.epoch, b.epoch);
  if (e !== 0) return e;
  const u = verrevcmp(a.upstream, b.upstream);
  if (u !== 0) return u;
  return verrevcmp(a.revision, b.revision);
}

// ---------------------------------------------------------------------------
// apk (apk-tools version.c): digits{.digits}[letter]{_suffix[n]}[~hash][-rN]
// ---------------------------------------------------------------------------

const APK_RE =
  /^(\d+(?:\.\d+)*)([a-z])?((?:_(?:alpha|beta|pre|rc|cvs|svn|git|hg|p)\d*)*)(?:~[0-9a-f]+)?(?:-r(\d+))?$/;

/** apk suffix order; the pre-release suffixes are negative and sort before the bare version. */
const APK_SUFFIX_RANK: Record<string, number> = {
  alpha: -4,
  beta: -3,
  pre: -2,
  rc: -1,
  cvs: 1,
  svn: 2,
  git: 3,
  hg: 4,
  p: 5,
};

/** apk token types in apk-tools order; a later type sorts before an earlier one when one side ends. */
const ApkToken = { Digit: 1, Letter: 2, Suffix: 3, Revision: 5, End: 6 } as const;
type ApkToken = (typeof ApkToken)[keyof typeof ApkToken];

interface Apk {
  digits: string[];
  letter: string | null;
  suffixes: { rank: number; n: bigint }[];
  revision: bigint | null;
}

function parseApk(version: string): Apk | null {
  const m = APK_RE.exec(version);
  if (!m) return null;
  const suffixes: Apk['suffixes'] = [];
  for (const s of (m[3] ?? '').split('_').filter((x) => x !== '')) {
    const sm = /^([a-z]+)(\d*)$/.exec(s);
    if (!sm) return null;
    suffixes.push({ rank: APK_SUFFIX_RANK[sm[1] as string] as number, n: BigInt(sm[2] || '0') });
  }
  return {
    digits: (m[1] as string).split('.'),
    letter: m[2] ?? null,
    suffixes,
    revision: m[4] === undefined ? null : BigInt(m[4]),
  };
}

/** The type of the token that follows the digit run, from the parsed tail. */
function apkTailToken(v: Apk, fromSuffix: number, withLetter: boolean): ApkToken {
  if (withLetter && v.letter !== null) return ApkToken.Letter;
  if (fromSuffix < v.suffixes.length) return ApkToken.Suffix;
  if (v.revision !== null) return ApkToken.Revision;
  return ApkToken.End;
}

/**
 * When the common prefix is equal and only one side goes on, apk ranks by the next token: a
 * pre-release suffix makes its side smaller, otherwise the side whose next token type comes earlier
 * in apk's order (it carries more) is the greater one.
 */
function apkByNextToken(
  a: Apk,
  at: ApkToken,
  ai: number,
  b: Apk,
  bt: ApkToken,
  bi: number
): number {
  if (at === ApkToken.Suffix && (a.suffixes[ai]?.rank ?? 0) < 0) return -1;
  if (bt === ApkToken.Suffix && (b.suffixes[bi]?.rank ?? 0) < 0) return 1;
  if (at > bt) return -1;
  if (bt > at) return 1;
  return 0;
}

function compareApkDigit(i: number, a: string, b: string): number {
  // The first component is an integer; a later one with a leading zero compares as a fraction.
  if (i > 0 && (a.startsWith('0') || b.startsWith('0'))) return compareText(a, b);
  return compareBig(BigInt(a), BigInt(b));
}

function compareApkDigits(a: Apk, b: Apk): number {
  const n = Math.min(a.digits.length, b.digits.length);
  for (let i = 0; i < n; i++) {
    const c = compareApkDigit(i, a.digits[i] as string, b.digits[i] as string);
    if (c !== 0) return c;
  }
  if (a.digits.length === b.digits.length) return 0;
  const at = a.digits.length > n ? ApkToken.Digit : apkTailToken(a, 0, true);
  const bt = b.digits.length > n ? ApkToken.Digit : apkTailToken(b, 0, true);
  return apkByNextToken(a, at, 0, b, bt, 0);
}

function compareApkLetter(a: Apk, b: Apk): number {
  if (a.letter !== null && b.letter !== null) return compareText(a.letter, b.letter);
  if (a.letter === null && b.letter === null) return 0;
  return apkByNextToken(a, apkTailToken(a, 0, true), 0, b, apkTailToken(b, 0, true), 0);
}

function compareApkSuffixes(a: Apk, b: Apk): number {
  const m = Math.min(a.suffixes.length, b.suffixes.length);
  for (let i = 0; i < m; i++) {
    const sa = a.suffixes[i] as Apk['suffixes'][number];
    const sb = b.suffixes[i] as Apk['suffixes'][number];
    const c = sa.rank === sb.rank ? compareBig(sa.n, sb.n) : Math.sign(sa.rank - sb.rank);
    if (c !== 0) return c;
  }
  if (a.suffixes.length === b.suffixes.length) return 0;
  return apkByNextToken(a, apkTailToken(a, m, false), m, b, apkTailToken(b, m, false), m);
}

function compareApkRevision(a: Apk, b: Apk): number {
  if (a.revision !== null && b.revision !== null) return compareBig(a.revision, b.revision);
  const m = a.suffixes.length;
  return apkByNextToken(a, apkTailToken(a, m, false), m, b, apkTailToken(b, m, false), m);
}

const APK_STEPS = [compareApkDigits, compareApkLetter, compareApkSuffixes, compareApkRevision];

function compareApkParsed(a: Apk, b: Apk): number {
  for (const step of APK_STEPS) {
    const c = step(a, b);
    if (c !== 0) return c;
  }
  return 0;
}

// ---------------------------------------------------------------------------
// Public surface
// ---------------------------------------------------------------------------

/** Whether `version` parses under `scheme`. */
export function isValidVersion(scheme: VersionScheme, version: string): boolean {
  if (scheme === 'semver') return parseSemver(version) !== null;
  if (scheme === 'dpkg') return parseDpkg(version) !== null;
  return parseApk(version) !== null;
}

function compareWith<T>(
  parse: (v: string) => T | null,
  cmp: (a: T, b: T) => number,
  a: string,
  b: string
): number | null {
  const pa = parse(a);
  const pb = parse(b);
  if (pa === null || pb === null) return null;
  return cmp(pa, pb);
}

const COMPARATORS: Record<VersionScheme, (a: string, b: string) => number | null> = {
  semver: (a, b) => compareWith(parseSemver, compareSemverParsed, a, b),
  dpkg: (a, b) => compareWith(parseDpkg, compareDpkgParsed, a, b),
  apk: (a, b) => compareWith(parseApk, compareApkParsed, a, b),
};

/** Compares two versions under `scheme`: -1, 0 or 1, or null when either does not parse. */
export function compareVersions(scheme: VersionScheme, a: string, b: string): -1 | 0 | 1 | null {
  const c = COMPARATORS[scheme](a, b);
  return c === null ? null : (Math.sign(c) as -1 | 0 | 1);
}

const SEMVER_ECOSYSTEMS = new Set(['npm', 'Go', 'crates.io', 'Hex']);

/**
 * The version order of an OSV ecosystem (`Debian:12`, `Ubuntu:22.04:LTS`, `Alpine:v3.19`, `npm`),
 * or null when this comparator does not implement it.
 */
export function schemeForEcosystem(ecosystem: string): VersionScheme | null {
  const base = ecosystem.split(':')[0] ?? '';
  if (base === 'Debian' || base === 'Ubuntu') return 'dpkg';
  if (base === 'Alpine') return 'apk';
  if (SEMVER_ECOSYSTEMS.has(base)) return 'semver';
  return null;
}

type EventKind = 'introduced' | 'fixed' | 'last_affected' | 'limit';

function eventOf(e: OsvEvent): { kind: EventKind; version: string } | null {
  const set = (['introduced', 'fixed', 'last_affected', 'limit'] as const).filter(
    (k) => e[k] !== undefined
  );
  if (set.length !== 1) return null;
  const kind = set[0] as EventKind;
  return { kind, version: e[kind] as string };
}

/** The range's events, or null when one is malformed or does not parse under `scheme`. */
function parseRangeEvents(
  scheme: VersionScheme,
  range: OsvRange
): { kind: EventKind; version: string }[] | null {
  const events: { kind: EventKind; version: string }[] = [];
  for (const raw of range.events) {
    const e = eventOf(raw);
    if (!e) return null;
    const zero = e.kind === 'introduced' && e.version === '0';
    if (!zero && !isValidVersion(scheme, e.version)) return null;
    events.push(e);
  }
  return events;
}

/** Version order with OSV's `"0"` (before every version) folded in. */
function compareWithZero(scheme: VersionScheme, a: string, b: string): number {
  if (a === '0' || b === '0') return Number(b === '0') - Number(a === '0');
  return compareVersions(scheme, a, b) ?? 0;
}

/** The state after one event: affected or not, or `stop` when a limit ends the walk. */
function applyEvent(kind: EventKind, c: number, affected: boolean): boolean | 'stop' {
  if (kind === 'limit') return c >= 0 ? 'stop' : affected;
  if (kind === 'introduced') return c >= 0 ? true : affected;
  if (kind === 'fixed') return c >= 0 ? false : affected;
  return c > 0 ? false : affected;
}

/**
 * Evaluates one range per the OSV schema's algorithm: events sorted by version (`introduced: "0"`
 * first), an `introduced` at or below the version opens the range, a `fixed` at or below it closes
 * it, a `last_affected` below it closes it, and a `limit` at or below it ends the walk.
 */
function evaluateRange(scheme: VersionScheme, version: string, range: OsvRange): RangeVerdict {
  const events = parseRangeEvents(scheme, range);
  if (events === null) return 'unknown';
  events.sort((x, y) => compareWithZero(scheme, x.version, y.version));
  let affected = false;
  for (const e of events) {
    const next = applyEvent(e.kind, compareWithZero(scheme, version, e.version), affected);
    if (next === 'stop') break;
    affected = next;
  }
  return affected ? 'affected' : 'not-affected';
}

/** The version order a range uses: SEMVER ranges always semver, GIT none, ECOSYSTEM the ecosystem's. */
function rangeScheme(range: OsvRange, ecosystemScheme: VersionScheme | null): VersionScheme | null {
  if (range.type === 'SEMVER') return 'semver';
  if (range.type === 'GIT') return null;
  return ecosystemScheme;
}

/** One range's verdict for `version`; unknown when the range or the version cannot be evaluated. */
function rangeVerdict(
  version: string,
  range: OsvRange,
  ecosystemScheme: VersionScheme | null
): RangeVerdict {
  const scheme = rangeScheme(range, ecosystemScheme);
  if (scheme === null || !isValidVersion(scheme, version)) return 'unknown';
  return evaluateRange(scheme, version, range);
}

/**
 * Whether `version` is affected by one OSV `affected` entry. A listed version is affected outright;
 * otherwise any range that holds it makes it affected. A range that cannot be evaluated (a `GIT`
 * range, an unknown ecosystem, an unparsable event or version) makes the answer `unknown` unless
 * another range already says `affected`. An entry with neither ranges nor versions is unknown.
 */
export function isVersionAffected(version: string, affected: OsvAffected): RangeVerdict {
  if (affected.versions?.includes(version)) return 'affected';
  const ranges = affected.ranges ?? [];
  if (ranges.length === 0) return (affected.versions ?? []).length > 0 ? 'not-affected' : 'unknown';
  const ecosystemScheme = schemeForEcosystem(affected.package.ecosystem);
  const verdicts = ranges.map((r) => rangeVerdict(version, r, ecosystemScheme));
  if (verdicts.includes('affected')) return 'affected';
  return verdicts.includes('unknown') ? 'unknown' : 'not-affected';
}
