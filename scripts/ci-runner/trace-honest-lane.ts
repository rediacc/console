#!/usr/bin/env tsx
/**
 * trace-honest-lane: check:ci-gate-paths-honest as one CI job can run it, on a pull request whose change set selects most of the estate.
 *
 * WHY. `trace-honest.ts --quick` on a branch 10,600 commits long selected 300 of 302 gates (run 51546866952, 2026-12-24). The job has four cores and 15 minutes: one trace of check:test-cli took 422 s of the 600 s budget, was red for want of the renet submodule and the tofu binary the job never installs, and 269 gates were reported unjudged. A trace says something about a gate only in the setup that gate runs in, so this splits the selection by what this checkout can answer.
 *
 * TRACED HERE, all of them, `--jobs` wide under one wall budget: every selected gate that is not named below. A gate the budget leaves is a failure, as in trace-honest itself.
 *
 * NOT JUDGED HERE, printed one line each with the reason on every run, red or green:
 *   - a gate that declares a path inside a submodule this checkout does not hold: its trace would read a tree that is not there;
 *   - a gate whose runtime only its own job installs (SETUP_ELSEWHERE);
 *   - a gate whose recorded trace (trace-ledger.ts) is longer than LONG_TRACE_S: one of them spends the budget of all the others.
 * On GitHub nothing re-traces those on a pull request. They are proved by the full `--quick` run in `npm run ci:quick`, which holds every submodule and has no such split, and whose receipt every push needs (block_unverified_push).
 *
 * PARTS (`--part <i>/<n>`). One 420 s budget holds about 180 of 261 gates (run 52009317304, 2026-12-26: 79 left), so the CI job is a matrix and each leg traces one part. The parts are dealt by the recorded trace seconds over EVERY candidate this checkout can answer for, not over the selection, so the part of a gate follows from committed files alone and two legs cannot disagree on it. A leg prints how many selected gates belong to the other parts and says nothing about them.
 *
 * The judge stays trace-honest.ts: this file only reads its `--list` and names the gates it then traces, so it is no part of the judge key (trace-receipt.ts JUDGE_CODE).
 *
 * Usage: tsx scripts/ci-runner/trace-honest-lane.ts --base <ref> [--part <i>/<n>] [--jobs N] [--budget-s N]
 */
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import process from 'node:process';
import { isEntryPoint } from '../lib/entry-point.js';
import { REPO_ROOT } from '../lib/repo-root.js';
import { declaredSubmodules } from '../lib/submodule-presence.js';
import { ledgerCost, rotation, rotationIndex } from './trace-honest.js';
import { TRACE_LEDGER } from './trace-ledger.js';

/** A gate whose recorded trace is longer than this is not traced in the lane. */
export const LONG_TRACE_S = 300;
/** Gates that are red in this job for want of a runtime another job installs, with that runtime. */
export const SETUP_ELSEWHERE: Readonly<Record<string, string>> = {
  'check:test-shared-pq-node': 'needs Node 26, which only its own step installs',
};
/** The strace log limit of one trace, MB. trace-honest wants this much free per parallel trace beside 20 GiB, and at its 8 GiB default a runner's disk holds one trace, not four. A trace that passes it is a named failure. */
const MAX_LOG_MB = '1024';
const LOCK = 'scripts/ci-runner/gates.lock.json';
const HONEST = 'scripts/ci-runner/trace-honest.ts';

export interface LaneEntry {
  id: string;
  paths?: readonly string[];
}

/** Splits the selected ids: `here` is traced, `elsewhere` carries the reason it is not. An id the lock does not hold is traced, so trace-honest refuses it by name. */
export function splitForLane(
  selected: readonly string[],
  entries: ReadonlyMap<string, LaneEntry>,
  absent: readonly string[],
  secondsOf: (id: string) => number | undefined
): { here: string[]; elsewhere: Array<{ id: string; why: string }> } {
  const here: string[] = [];
  const elsewhere: Array<{ id: string; why: string }> = [];
  for (const id of selected) {
    const missing = absent.filter((sub) =>
      (entries.get(id)?.paths ?? []).some((p) => p === sub || p.startsWith(`${sub}/`))
    );
    const seconds = secondsOf(id) ?? 0;
    if (missing.length > 0)
      elsewhere.push({ id, why: `reads ${missing.join(', ')}, not checked out in this job` });
    else if (SETUP_ELSEWHERE[id] !== undefined) elsewhere.push({ id, why: SETUP_ELSEWHERE[id] });
    else if (seconds > LONG_TRACE_S)
      elsewhere.push({
        id,
        why: `its recorded trace is ${Math.round(seconds)} s, over ${LONG_TRACE_S} s`,
      });
    else here.push(id);
  }
  return { here, elsewhere };
}

/**
 * The selected ids of part `index` of `of`. `candidates` is what the deal is made over; a selected id that is no candidate goes to part 1, whose trace-honest run then refuses it by name.
 *
 * Throws unless the parts of the selection hold every selected id exactly once: a gate in no part would be judged by no leg while every leg is green.
 */
export function partOfSelection(
  selected: readonly string[],
  candidates: readonly string[],
  costMs: (id: string) => number,
  index: number,
  of: number,
  deal: typeof rotation = rotation
): string[] {
  const known = new Set(candidates);
  const parts = Array.from({ length: of }, (_, k) => {
    const dealt = new Set(deal(candidates, costMs, k + 1, of));
    return selected.filter((id) => (known.has(id) ? dealt.has(id) : k === 0));
  });
  const byName = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);
  const held = parts.flat().sort(byName);
  const want = [...new Set(selected)].sort(byName);
  if (held.length !== want.length || held.some((id, k) => id !== want[k]))
    throw new Error(
      `the ${of} parts hold ${held.length} gate(s) and the selection ${want.length}, so a gate would be judged by no part or by two`
    );
  return parts[index - 1];
}

/** The ids of a `--list` output, one `<id> TAB <why>` per line. */
export function listedIds(stdout: string): string[] {
  return stdout
    .split('\n')
    .filter((l) => l.includes('\t'))
    .map((l) => l.split('\t')[0]);
}

/** Declared submodules whose directory holds no `.git` entry, which is what a checkout creates. */
function absentSubmodules(): string[] {
  return declaredSubmodules().filter((s) => !fs.existsSync(path.join(REPO_ROOT, s, '.git')));
}

function main(argv: string[]): number {
  const args = new Map<string, string>([
    ['--jobs', '4'],
    ['--budget-s', '420'],
    ['--part', '1/1'],
  ]);
  for (let i = 0; i < argv.length; i += 2) {
    const value = argv[i + 1];
    if (!['--base', '--jobs', '--budget-s', '--part'].includes(argv[i]) || value === undefined) {
      console.error(`trace-honest-lane: ${argv[i]} is not a flag with a value (see the header)`);
      return 2;
    }
    args.set(argv[i], value);
  }
  const base = args.get('--base');
  if (base === undefined) {
    console.error('trace-honest-lane: --base <ref> is required');
    return 2;
  }
  const partSpec = args.get('--part') as string;
  let part: { index: number; of: number };
  try {
    if (partSpec === 'auto') throw new Error('--part takes <i>/<n>, got auto');
    part = rotationIndex(partSpec, new Date());
  } catch (err) {
    console.error(
      `trace-honest-lane: ${(err as Error).message.replace('--rotation', '--part').replace(' or auto', '')}`
    );
    return 2;
  }
  const honest = (extra: string[], stdout: 'pipe' | 'inherit') =>
    spawnSync('npx', ['tsx', HONEST, '--mode', 'trace', ...extra], {
      cwd: REPO_ROOT,
      encoding: 'utf8',
      maxBuffer: 1 << 28,
      stdio: ['ignore', stdout, 'inherit'],
    });
  const listed = honest(['--quick', '--base', base, '--list'], 'pipe');
  if (listed.status !== 0) {
    console.error(
      `trace-honest-lane: the selection failed (rc ${listed.status}), so nothing was judged`
    );
    return 1;
  }
  // Without --quick the list is every candidate, which is what the parts are dealt over.
  const every = part.of === 1 ? listed : honest(['--list'], 'pipe');
  if (every.status !== 0) {
    console.error(
      `trace-honest-lane: listing the candidates failed (rc ${every.status}), so nothing was judged`
    );
    return 1;
  }
  const lock = JSON.parse(fs.readFileSync(path.join(REPO_ROOT, LOCK), 'utf8')) as LaneEntry[];
  const split = (ids: readonly string[]) =>
    splitForLane(
      ids,
      new Map(lock.map((e) => [e.id, e])),
      absentSubmodules(),
      (id) => TRACE_LEDGER[id]?.seconds
    );
  const { here: judged, elsewhere } = split(listedIds(listed.stdout));
  const here = partOfSelection(
    judged,
    split(listedIds(every.stdout)).here,
    ledgerCost(TRACE_LEDGER),
    part.index,
    part.of
  );
  console.log(
    `trace-honest-lane: ${judged.length + elsewhere.length} selected, ${here.length} traced here as part ${part.index}/${part.of}, ${judged.length - here.length} left to the other part(s) and not judged by this one, ${elsewhere.length} NOT JUDGED on GitHub (the push receipt's ci:quick run judges them):`
  );
  for (const e of elsewhere) console.log(`  NOT JUDGED HERE  ${e.id}: ${e.why}`);
  if (here.length === 0) {
    console.log(
      `trace-honest-lane: no selected gate is in part ${part.index}/${part.of}; nothing was traced`
    );
    return 0;
  }
  const run = honest(
    [
      ...here.flatMap((id) => ['--gate', id]),
      '--jobs',
      args.get('--jobs') as string,
      '--budget-s',
      args.get('--budget-s') as string,
      '--max-log-mb',
      MAX_LOG_MB,
    ],
    'inherit'
  );
  return run.status ?? 1;
}

if (isEntryPoint(import.meta.filename)) process.exit(main(process.argv.slice(2)));
