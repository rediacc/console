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
 * The judge stays trace-honest.ts: this file only reads its `--list` and names the gates it then traces, so it is no part of the judge key (trace-receipt.ts JUDGE_CODE).
 *
 * Usage: tsx scripts/ci-runner/trace-honest-lane.ts --base <ref> [--jobs N] [--budget-s N]
 */
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import process from 'node:process';
import { isEntryPoint } from '../lib/entry-point.js';
import { REPO_ROOT } from '../lib/repo-root.js';
import { declaredSubmodules } from '../lib/submodule-presence.js';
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
  ]);
  for (let i = 0; i < argv.length; i += 2) {
    const value = argv[i + 1];
    if (!['--base', '--jobs', '--budget-s'].includes(argv[i]) || value === undefined) {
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
  const lock = JSON.parse(fs.readFileSync(path.join(REPO_ROOT, LOCK), 'utf8')) as LaneEntry[];
  const { here, elsewhere } = splitForLane(
    listedIds(listed.stdout),
    new Map(lock.map((e) => [e.id, e])),
    absentSubmodules(),
    (id) => TRACE_LEDGER[id]?.seconds
  );
  console.log(
    `trace-honest-lane: ${here.length + elsewhere.length} selected, ${here.length} traced here, ${elsewhere.length} NOT JUDGED on GitHub (the push receipt's ci:quick run judges them):`
  );
  for (const e of elsewhere) console.log(`  NOT JUDGED HERE  ${e.id}: ${e.why}`);
  if (here.length === 0) return 0;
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
