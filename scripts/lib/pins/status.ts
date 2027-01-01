/**
 * What `npm run pins -- status` answers for one pin, as a module that only READS: the driver
 * context over the tree, the hold a pin's first `holds` file records, and the view the soak
 * rule and the major rule make of the releases a driver found (agent/plans/PLAN-pins-command.md
 * Design 3).
 *
 * WHY IT IS ITS OWN MODULE. scripts/pins/pins.ts is the CLI, and its bump path journals and
 * writes the tree (scripts/lib/pins/txn.ts). check:ci-pin-freshness asks the same question
 * `status` asks and writes nothing, so it imports this module rather than the CLI, and its
 * import closure holds no writer (check:ci-gate-tree-writes reads that closure).
 *
 * THE NEWER MAJORS. Every view also carries the version lines above the pin (`majors`), each
 * with the first instant of the line the source dates, whatever the view's state, so a held
 * pin still says which major its hold is holding back. A line is the first `depth` parts of a
 * version, the depth read from the `lines` table of .ci/config/pins.json (scripts/lib/pins/
 * lines.ts), so python 3.9 below 3.10 waits on a line even though both start with 3. A move
 * inside the pinned line is never one. check:ci-pin-freshness turns a line
 * whose first release is MAJOR_GRACE_DAYS old red (operator ruling 2026-10-14T20:56Z); the
 * grace lives in .ci/config/pin-major-grace.json and is read by getMajorGraceMs below.
 */
import fs from 'node:fs';
import path from 'node:path';
import {
  type DriverContext,
  driverFor,
  type Fixture,
  type Inspection,
  keyOf,
  leafCurrent,
  type Mutant,
  type Release,
} from './driver.js';
import { cmpLine, type Line, type LineMutant, lineDepthOf, lineOf } from './lines.js';
import type { PinEntry, PinRegistry } from './registry.js';
import { cmpDotted, inRange, judge, majorOf, type Verdict } from './soak.js';

/** The grace config, beside .ci/config/release-age.json. */
export const MAJOR_GRACE_CONFIG = '.ci/config/pin-major-grace.json';

/**
 * `major_grace_days` of .ci/config/pin-major-grace.json, in milliseconds. A missing file, a
 * missing key or a value that is not a positive integer THROWS: the release-age window reads
 * an absent config as "off", and an absent grace read the same way would wave every newer
 * major through, so this one fails closed.
 */
export function getMajorGraceMs(configFile: string): number {
  let parsed: unknown;
  try {
    parsed = JSON.parse(fs.readFileSync(configFile, 'utf8'));
  } catch (err) {
    throw new Error(`${configFile} is unreadable (${(err as Error).message})`);
  }
  const days =
    parsed !== null && typeof parsed === 'object'
      ? (parsed as Record<string, unknown>).major_grace_days
      : undefined;
  if (typeof days !== 'number' || !Number.isInteger(days) || days <= 0)
    throw new Error(`${configFile} carries no positive integer major_grace_days`);
  return days * 86_400_000;
}

/**
 * A release a driver dates by its version line as well as by itself. A docker tag is the case:
 * Docker Hub stamps a tag with its last push, so a floating `26-bookworm-slim` rebuilt last
 * week says nothing about when node 26 first shipped, and the docker driver supplies the
 * line's first instant from the other tags of the line (scripts/lib/pins/drivers/docker.ts).
 * Absent, the line is dated by the earliest `publishedMs` among its releases.
 */
export type LineDatedRelease = Release & { lineFirstMs?: number | null };

/** One version line above the pin (scripts/lib/pins/lines.ts). */
export interface NewerMajor {
  /** The line: its leading parts (`3.10`), the breaking line a driver named (Release.breaking.line, e.g. Go `1.27`), or the whole label when it carries no version. */
  line: string;
  /** The newest release on the line. */
  newest: string;
  /** The earliest instant the source dates on the line; null when it dates none. */
  firstMs: number | null;
  /** Some release on the line carries no date, so the line may be older than firstMs says. */
  partial: boolean;
}

/** What newerMajors needs beside the inspection. */
export interface LineOpts {
  /** True for a release a plain bump cannot take (viewOf's isMajor); only those make a line. */
  isMajor: (r: Release) => boolean;
  /** The registry depth of the pin's source (lines.ts lineDepthOf); undefined reads the defaults. */
  depth: number | undefined;
  /** The selftest's breaking-unlisted mutant. */
  ignoreBreaking?: boolean;
  /** check:ci-pin-freshness's line mutants. */
  lineMutant?: LineMutant;
}

/** The line of the pinned version, or null when it carries no version. Pure. */
export function currentLineOf(
  insp: Inspection,
  o: Pick<LineOpts, 'depth' | 'lineMutant'>
): Line | null {
  return insp.current === null ? null : lineOf(insp.current, o.depth, o.lineMutant);
}

/**
 * The version lines above `insp.current`, newest first. Only a release a plain bump cannot take
 * makes a line (a patch or an in-range minor is a STALE pin, not a waiting major); those are
 * grouped by their line at the source's depth (lines.ts), and a release on the pinned line is no
 * line above it, so a docker move inside its own line (nginx 1.31.9 to 1.31.10) is never aged.
 * A line a driver marks breaking (Release.breaking) keeps the line it names. Pure.
 */
export function newerMajors(insp: Inspection, o: LineOpts): NewerMajor[] {
  const cur = currentLineOf(insp, o);
  const lines = new Map<string, NewerMajor & { parts: string[] | null }>();
  for (const r of insp.releases as LineDatedRelease[]) {
    const brk = o.ignoreBreaking ? undefined : r.breaking;
    let key: string;
    let parts: string[] | null;
    if (brk) {
      key = brk.line;
      parts = brk.line.split('.');
    } else {
      if (!o.isMajor(r)) continue;
      const l = lineOf(r.version, o.depth, o.lineMutant);
      if (l !== null && cur !== null && cmpLine(l, cur) <= 0) continue;
      key = l === null ? r.version : l.key;
      parts = l === null ? null : l.parts;
    }
    // A null `lineFirstMs` is the driver saying the line's start is unknown, which must stay partial; only an absent one falls back to the release's own date.
    let at: number | null = r.publishedMs;
    if (r.lineFirstMs !== undefined) at = r.lineFirstMs;
    const line = lines.get(key) ?? {
      line: key,
      parts,
      newest: r.version,
      firstMs: null,
      partial: false,
    };
    if (at === null || Number.isNaN(at)) line.partial = true;
    else if (line.firstMs === null || at < line.firstMs) line.firstMs = at;
    lines.set(key, line);
  }
  const rank = (l: { parts: string[] | null }): Line | null =>
    l.parts === null ? null : { key: '', parts: l.parts };
  return [...lines.values()]
    .sort((a, b) => {
      const ra = rank(a);
      const rb = rank(b);
      if (ra === null || rb === null) return Number(ra === null) - Number(rb === null);
      return cmpLine(rb, ra);
    })
    .map(({ parts: _parts, ...l }) => l);
}

/** The part of a pins run a status needs: the root, the registry, the fixture seam and the clock. */
export interface StatusWorld {
  root: string;
  reg: PinRegistry;
  fixture: Fixture | null;
  mutant: Mutant | null;
  nowMs: number;
  windowMs: number;
  /** check:ci-pin-freshness's line mutants (scripts/lib/pins/lines.ts); absent outside its selftest. */
  lineMutant?: LineMutant;
}

export function contextOf(w: StatusWorld): DriverContext & { overlay: Map<string, string> } {
  const overlay = new Map<string, string>();
  return {
    root: w.root,
    reg: w.reg,
    fixture: w.fixture,
    mutant: w.mutant,
    overlay,
    read(p) {
      const hit = overlay.get(keyOf(p));
      if (hit !== undefined) return hit;
      const abs = path.join(w.root, p.repo, p.file);
      return fs.existsSync(abs) ? fs.readFileSync(abs, 'utf8') : null;
    },
  };
}

export interface Hold {
  file: string;
  key: string;
  reason: string;
  expires: string | null;
  expired: boolean;
  /** The 1-based line of the file that holds it, so a re-hold replaces it rather than adding a second. */
  line: number;
}

/**
 * The hold of an entry, read from its first `holds` file: a line whose first token is the
 * driver's key. When the key appears on more than one line, an unexpired line wins over an
 * expired one, so a hold renewed past its expiry is never shadowed by the line it replaced.
 */
export function holdOf(w: StatusWorld, entry: PinEntry, key: string | null): Hold | null {
  const file = entry.holds[0];
  if (!file || key === null) return null;
  const abs = path.join(w.root, file);
  if (!fs.existsSync(abs)) return null;
  const lines = fs.readFileSync(abs, 'utf8').split('\n');
  let found: Hold | null = null;
  for (const [i, line] of lines.entries()) {
    const t = line.trim();
    if (t === '' || t.startsWith('#') || t.split(/\s+/)[0] !== key) continue;
    const inline = /#\s*(.*)$/.exec(t)?.[1] ?? '';
    const reason =
      inline ||
      (lines[i - 1]?.trim().startsWith('#') ? lines[i - 1].trim().replace(/^#\s*/, '') : '');
    const expires = /expires (\d{4}-\d\d-\d\d)/.exec(reason)?.[1] ?? null;
    const hold: Hold = {
      file,
      key,
      reason,
      expires,
      expired: expires !== null && Date.parse(`${expires}T00:00:00Z`) <= w.nowMs,
      line: i + 1,
    };
    if (!hold.expired) return hold;
    found ??= hold;
  }
  return found;
}

/** Every repo (`.` or a submodule path) an entry reads or writes: its sites, family scopes and derive outputs. */
export function repoReach(entry: PinEntry): string[] {
  const repos = new Set<string>();
  for (const s of entry.sites) repos.add(s.repo);
  for (const sc of entry.scope ?? []) repos.add(sc.repo);
  for (const d of entry.derive) for (const wr of d.writes) repos.add(wr.repo);
  return [...repos].sort((a, b) => Number(a > b) - Number(a < b));
}

/** A submodule checkout is absent when its directory is missing or empty (what a CI checkout without `submodules:` leaves of a gitlink). */
function checkoutAbsent(root: string, repo: string): boolean {
  const dir = path.join(root, repo);
  if (!fs.existsSync(dir)) return true;
  if (!fs.statSync(dir).isDirectory()) return false;
  const handle = fs.opendirSync(dir);
  try {
    return handle.readSync() === null;
  } finally {
    handle.closeSync();
  }
}

/** The submodule paths `.gitmodules` declares; a registry repo outside this set is a typo or a plain directory, never an absent submodule. */
export function declaredSubmodules(root: string): Set<string> {
  const f = path.join(root, '.gitmodules');
  if (!fs.existsSync(f)) return new Set();
  const paths = [...fs.readFileSync(f, 'utf8').matchAll(/^\s*path\s*=\s*(.+?)\s*$/gm)];
  return new Set(paths.map((m) => m[1]));
}

/** The declared submodules the entry reaches whose checkout is absent from `root`; empty for a pin whose every repo is present. */
export function absentSubmodules(root: string, entry: PinEntry): string[] {
  const declared = declaredSubmodules(root);
  return repoReach(entry).filter((r) => r !== '.' && declared.has(r) && checkoutAbsent(root, r));
}

export interface PinView {
  id: string;
  name: string;
  driver: string;
  state: 'current' | 'bumpable' | 'deferred' | 'held' | 'major-only' | 'not-compared';
  current: string | null;
  target: Release | null;
  /** The further releases of a multi-`--to` selection, planned in the same transaction as `target`. */
  also: Release[];
  /** `--to` named a version older than the pin: the move goes backward, and the run must say why (`--reason`). */
  downgrade: boolean;
  /** The selection takes a major or out-of-range release (`--major` with a selection that takes none is refused by the CLI). */
  takesMajor: boolean;
  /** Every eligible major or out-of-range release the source answered, for the `--to` line of that refusal. */
  eligibleMajors: string[];
  /** The newest release inside the window, when one is. */
  deferred: (Release & { clearsAt: number | null }) | null;
  verdict: Verdict | null;
  hold: Hold | null;
  /** The version lines above the pin, newest first, read whatever the state (empty when not compared). */
  majors: NewerMajor[];
  /** The line of the pinned version (`3.9`), null when not compared or when it carries no version. */
  currentLine: string | null;
  detail: string;
  /** Set when the pin could not be compared AND it reaches a submodule absent from the checkout: the paths, so the run reports it NOT-CHECKED instead of refusing it. */
  notChecked: string[];
}

export interface SelectOpts {
  /** Release names to take; more than one is taken together (a family whose majors only converge as a set). */
  to?: string[];
  allowMajor?: boolean;
  onlyInRange?: boolean;
  /** `--reason`: a move to an older version needs one (the refusal is the CLI's). */
  reason?: string;
}

export async function viewOf(
  w: StatusWorld,
  ctx: DriverContext,
  entry: PinEntry,
  sel: SelectOpts = {}
): Promise<PinView> {
  const base: PinView = {
    id: entry.id,
    name: entry.name,
    driver: entry.driver,
    state: 'not-compared',
    current: entry.kind === 'leaf' ? leafCurrent(entry, ctx) : null,
    target: null,
    also: [],
    downgrade: false,
    takesMajor: false,
    eligibleMajors: [],
    deferred: null,
    verdict: null,
    hold: null,
    majors: [],
    currentLine: null,
    detail: '',
    notChecked: [],
  };
  const drv = driverFor(entry, ctx);
  if (!drv) {
    base.detail = `not compared: the ${entry.driver} driver has not landed (agent/plans/PLAN-pins-command.md T4-T8)`;
    base.notChecked = absentSubmodules(w.root, entry);
    return base;
  }
  let insp: Inspection;
  try {
    insp = await drv.inspect(entry, ctx);
  } catch (err) {
    const message = (err as Error).message;
    base.detail = `not compared: ${message}`;
    // Decided from the checkout, never from the message: drivers word a missing submodule differently (go_deps says "the scan lost private/", check-deps names every path), so a filter on the text refused go-mod in run 39392415656's case. A pin whose declared submodule is absent cannot be compared whatever the error says, and its message stays in `why`.
    base.notChecked = absentSubmodules(w.root, entry);
    return base;
  }
  base.current = insp.current;
  // A release a driver marks breaking (a Go minor line) is a major whatever its leading number.
  // A docker label is `<image>:<tag>`; the version lives in the tag. Read whole, `node:26.13.1-slim` has no leading number, so a patch of the pinned line read as a major and parked behind --major (2026-11-27, image:proxy-node).
  const bareTag = (e: PinEntry, v: string): string =>
    e.driver === 'docker' && v.includes(':') ? v.slice(v.lastIndexOf(':') + 1) : v;
  const inRangeOf = (r: Release): boolean =>
    inRange(insp.current === null ? null : bareTag(entry, insp.current), bareTag(entry, r.version));
  const breaking = (r: Release): boolean =>
    r.breaking !== undefined && w.mutant !== 'breaking-is-minor';
  const isMajor = (r: Release): boolean => {
    if (breaking(r)) return true;
    // The pinned version with new content is no move at all, let alone a major (2026-11-06: node:26.13.0-slim re-pushed read as major-only).
    if (r.redigest) return false;
    const a = insp.current === null ? null : majorOf(bareTag(entry, insp.current));
    const b = majorOf(bareTag(entry, r.version));
    if (a === null || b === null || a !== b) return true;
    // A docker tag moving to a higher line at the source's depth (python 3.9 to 3.10, depth 2) is a series move the driver parks behind --major, though the leading number is the pinned one's; a patch inside the line is no major.
    if (entry.driver !== 'docker' || insp.current === null) return false;
    const depth = lineDepthOf(w.reg, entry);
    const from = lineOf(insp.current, depth, w.lineMutant);
    const to = lineOf(r.version, depth, w.lineMutant);
    return from !== null && to !== null && cmpLine(to, from) > 0;
  };
  const lineOpts: LineOpts = {
    isMajor,
    depth: lineDepthOf(w.reg, entry),
    ignoreBreaking: w.mutant === 'breaking-unlisted',
    lineMutant: w.lineMutant,
  };
  base.majors = newerMajors(insp, lineOpts);
  base.currentLine = currentLineOf(insp, lineOpts)?.key ?? null;
  base.hold = holdOf(w, entry, drv.holdKey(entry));
  const wanted = sel.to !== undefined && sel.to.length > 0 ? sel.to : null;
  // ONE --to NAMES EXACTLY THAT VERSION, EITHER WAY. A source lists only releases newer than the pin, so a target it does not list is judged against the pin: the same version is current, an older one is a downgrade (a bad bump undone by the tool, not by a hand edit of the sites), and a newer one the source did not answer falls through to the refusal below.
  if (wanted !== null && wanted.length === 1 && entry.kind === 'leaf' && entry.driver !== 'npm') {
    const target = wanted[0];
    if (
      insp.current !== null &&
      !(base.hold && !base.hold.expired) &&
      !insp.releases.some((r) => r.version === target)
    ) {
      const rel = cmpDotted(bareTag(entry, target), bareTag(entry, insp.current));
      if (
        target === insp.current ||
        (rel === 0 && bareTag(entry, target) === bareTag(entry, insp.current))
      )
        return { ...base, state: 'current', detail: 'current' };
      if (rel < 0)
        return {
          ...base,
          state: 'bumpable',
          downgrade: true,
          target: { version: target, publishedMs: null },
          // An older MAJOR is a major move like a newer one: it takes --major (and a pin whose registry safety refuses majors refuses it). The release-age window is not read: the target is older than the pin, so no too-new release is adopted.
          takesMajor: isMajor({ version: target, publishedMs: null }),
          verdict: {
            eligible: true,
            why: `a move back to ${target}, an older version`,
            clearsAt: null,
          },
          detail: `${insp.current} -> ${target} (a move back to an older version)`,
        };
    }
  }
  if (insp.releases.length === 0) return { ...base, state: 'current', detail: 'current' };
  if (base.hold && !base.hold.expired)
    return { ...base, state: 'held', detail: `held in ${base.hold.file}: ${base.hold.reason}` };

  let pool = insp.releases;
  if (wanted) {
    pool = pool.filter((r) => wanted.includes(r.version));
    const missing = wanted.filter((v) => !pool.some((r) => r.version === v));
    if (missing.length > 0)
      return {
        ...base,
        // Name what the source DID answer: without it a version-selection mismatch (an allow entry or a range moving `current`) read as a registry problem (2026-10-22).
        detail: `not compared: ${missing.join(', ')} ${missing.length > 1 ? 'are' : 'is'} not among the releases newer than ${insp.current} the source answered (it answered ${insp.releases.length}: ${insp.releases
          .slice(0, 5)
          .map((r) => r.version)
          .join(', ')}${insp.releases.length > 5 ? ', ...' : ''})`,
      };
  }
  const soak = (r: Release) => judge(entry, r, w.nowMs, w.windowMs, w.mutant === 'ignore-soak');
  base.eligibleMajors = insp.releases
    .filter((r) => isMajor(r) && soak(r).eligible)
    .map((r) => r.version);
  // A SET ENTRY (the npm family) converges only as a whole: its gate judges every member at once, so a run that takes a major takes the eligible in-range release with it (2026-10-15: oxc-parser 0.154 beside two in-range minors).
  const isSet = entry.driver === 'npm';
  const bumpable = (taken: Release[], why: string): PinView => {
    const withRange =
      isSet && taken.some(isMajor)
        ? insp.releases
            .filter((r) => !isMajor(r) && !taken.includes(r) && soak(r).eligible)
            .slice(0, 1)
        : [];
    const all = [...taken, ...withRange];
    return {
      ...base,
      state: 'bumpable',
      target: all[0],
      also: all.slice(1),
      takesMajor: all.some(isMajor),
      verdict: soak(all[0]),
      detail: `${insp.current} -> ${all.map((r) => r.version).join(' + ')}${why}`,
    };
  };
  if (wanted && wanted.length > 1) {
    if (entry.driver !== 'npm')
      return {
        ...base,
        detail: `not compared: several --to are taken together only by the npm driver, and ${entry.id} is ${entry.driver}`,
      };
    const taken: Release[] = [];
    for (const v of wanted) {
      const r = pool.find((x) => x.version === v) as Release;
      if (
        !(sel.onlyInRange
          ? !breaking(r) && (r.redigest === true || inRangeOf(r))
          : sel.allowMajor === true || !isMajor(r))
      )
        return {
          ...base,
          state: 'major-only',
          detail: `${r.version} is a major or out-of-range release; \`bump ${entry.id} --major --reason "<why>"\``,
        };
      const j = soak(r);
      if (!j.eligible)
        return {
          ...base,
          state: 'deferred',
          deferred: { ...r, clearsAt: j.clearsAt },
          verdict: j,
          detail: `${insp.current} -> ${r.version} deferred: ${j.why}`,
        };
      taken.push(r);
    }
    return bumpable(taken, '');
  }
  const admitted = pool.filter((r) =>
    sel.onlyInRange
      ? // A re-digest is the pinned version with new content: its label (`<name>:<version>@<hex>`) is no version `inRange` can read, so it is admitted by what it is, and the soak judge below still holds it inside the window.
        !breaking(r) && (r.redigest === true || inRangeOf(r))
      : sel.allowMajor === true || !isMajor(r)
  );
  for (const r of admitted) {
    const v = soak(r);
    if (v.eligible) return bumpable([r], ` (${v.why})`);
    base.deferred ??= { ...r, clearsAt: v.clearsAt };
    base.verdict ??= v;
  }
  if (base.deferred)
    return {
      ...base,
      state: 'deferred',
      detail: `${insp.current} -> ${base.deferred.version} deferred: ${base.verdict?.why}`,
    };
  const why =
    pool[0].breaking && w.mutant !== 'breaking-is-minor' ? `: ${pool[0].breaking.why}` : '';
  return {
    ...base,
    state: 'major-only',
    detail:
      entry.safety.major === 'refuse'
        ? `only a major or out-of-range release is newer (${pool[0].version}${why}); this pin refuses a major bump by its registry safety, so it moves by hand in its own change`
        : `only a major or out-of-range release is newer (${pool[0].version}${why}); \`bump ${entry.id} --major --reason "<why>"\``,
  };
}
