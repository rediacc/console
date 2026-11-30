/**
 * The shrink-only exemption file of a gate: `{ "entries": [ ... ] }` under .ci/config, a `BLOCKER:` reason on
 * every entry, and a CEILING in the gate's source equal to the entry count. check-account-no-raw-fetch,
 * check-account-live-state-leases and check-account-bounded-lists share it; check:ci-shape-duplication counted
 * the third copy of each piece (with check-account-page-reachability) on 2026-11-30.
 */
import fs from 'node:fs';
import path from 'node:path';
import process from 'node:process';
import { validateBlockerQuality } from '../../lib/blocker-validator.js';
import { NC, RED } from '../../lib/console.js';
import type { ControlCase } from '../../lib/controls.js';
import { REPO_ROOT } from '../../lib/repo-root.js';

/**
 * Read the exemption file the gate names, or the one `envVar` points at (the control seam). A missing file
 * exits 1: an absent list is not an empty one.
 */
export function loadListFile(envVar: string, defaultRel: string): { raw: unknown; rel: string } {
  const abs = process.env[envVar]
    ? path.resolve(process.env[envVar] as string)
    : path.join(REPO_ROOT, defaultRel);
  const rel = path.relative(REPO_ROOT, abs);
  if (!fs.existsSync(abs)) {
    console.error(
      `${RED}✗${NC} ${rel} is missing; it must exist, even with no entries ({ "entries": [] }).`
    );
    process.exit(1);
  }
  return { raw: JSON.parse(fs.readFileSync(abs, 'utf8')) as unknown, rel };
}

/** The `entries` array, or the one problem saying the file has the wrong shape. */
export function entriesOf(raw: unknown, file: string): unknown[] | string {
  const list = raw && typeof raw === 'object' ? (raw as { entries?: unknown }).entries : undefined;
  return Array.isArray(list) ? list : `${file}: expected { "entries": [ ... ] }`;
}

/**
 * Read every entry of an exemption file through `one`, which answers the parsed entry or the problem with it
 * (a string). A file of the wrong shape is one problem and no entries.
 */
export function readEntries<T>(
  raw: unknown,
  file: string,
  one: (ent: Record<string, unknown>, index: number) => T | string
): { problems: string[]; entries: T[] } {
  const problems: string[] = [];
  const entries: T[] = [];
  const list = entriesOf(raw, file);
  if (typeof list === 'string') return { problems: [list], entries };
  for (const [i, e] of list.entries()) {
    const got = one((e && typeof e === 'object' ? e : {}) as Record<string, unknown>, i);
    if (typeof got === 'string') problems.push(got);
    else entries.push(got);
  }
  return { problems, entries };
}

/**
 * The entry's reason when it starts `BLOCKER:` and passes the shared quality validator, else the problem.
 * `want` finishes the sentence "reason must start with BLOCKER: and ...".
 */
export function blockerReason(
  id: string,
  raw: unknown,
  file: string,
  want: string
): { reason: string } | { problem: string } {
  const reason = typeof raw === 'string' ? raw.trim() : '';
  if (!reason.startsWith('BLOCKER:'))
    return { problem: `${file} ${id}: "reason" must start with "BLOCKER:" and ${want}` };
  const bad = validateBlockerQuality(id, reason.slice('BLOCKER:'.length).trim(), file);
  return bad ? { problem: bad.message } : { reason };
}

/** The shrink-only ratchet: more entries than CEILING fails with `fix`, fewer fails until CEILING is lowered. */
export function ceilingProblems(
  count: number,
  ceiling: number,
  file: string,
  gate: string,
  fix: string
): string[] {
  if (count > ceiling)
    return [
      `${file} holds ${count} entries, above the ceiling of ${ceiling}. The list is shrink-only: ${fix}. Do not add it to the exemption file.`,
    ];
  if (count < ceiling)
    return [
      `${file} holds ${count} entries and the ceiling is still ${ceiling}. Lower CEILING in ${gate} to ${count}, so the freed slots cannot be refilled.`,
    ];
  return [];
}

/** The problem when `kind` is not one of `kinds`, else null. */
export function kindProblem(kind: unknown, kinds: readonly string[], where: string): string | null {
  return kinds.includes(kind as string)
    ? null
    : `${where}: "kind" must be one of ${kinds.join(', ')}`;
}

/** Print every problem and the run's shape line to stderr, then exit 1. */
export function exitWithProblems(problems: readonly string[], shape: string): never {
  for (const p of problems) console.error(`${RED}✗${NC} ${p}`);
  console.error(`  (${shape})`);
  process.exit(1);
}

/**
 * The controls every listed-exemption file owes, run through the gate's own reader and ratchet: the ceiling
 * fires both ways and holds at equality, a reason without BLOCKER: is refused, a well-formed entry is
 * accepted, an unknown kind is refused. `entry` builds a well-formed entry with the given fields overridden.
 */
export function listedFileControls(
  read: (raw: unknown, file: string) => { problems: string[]; entries: unknown[] },
  entry: (over: Record<string, unknown>) => Record<string, unknown>,
  goodReason: string,
  ratchet: (count: number, ceiling: number) => string[]
): ControlCase[] {
  const run = (over: Record<string, unknown>) => read({ entries: [entry(over)] }, 'f');
  const noBlocker = run({ reason: 'because' });
  const good = run({ reason: goodReason });
  const kind = run({ reason: goodReason, kind: 'allowed' });
  const cases: [string, boolean, unknown][] = [
    ['more entries than the ceiling fails', ratchet(4, 3).length === 1, null],
    ['fewer entries than the ceiling fails until it is lowered', ratchet(2, 3).length === 1, null],
    ['entries equal to the ceiling passes', ratchet(3, 3).length === 0, null],
    [
      'a reason without BLOCKER: is refused',
      noBlocker.problems.length === 1 && noBlocker.entries.length === 0,
      noBlocker,
    ],
    [
      'a well-formed entry is accepted',
      good.problems.length === 0 && good.entries.length === 1,
      good,
    ],
    ['an unknown kind is refused', kind.problems.length === 1, kind],
  ];
  return cases.map(([name, ok, detail]) => ({
    name,
    ok,
    detail: ok ? undefined : JSON.stringify(detail),
  }));
}
