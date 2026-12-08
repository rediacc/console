/**
 * Controls for scripts/ci-runner/gate-timeout.ts (run with `npx tsx`): the kill timer's numbers, and the kill itself through exec.ts.
 *
 * The cases: gateTimeoutSelftest in every direction (an unmeasured slow gate is killed at its declared budget, not the 30-minute default, #4580b320); then a real gate whose shell and grandchild both ignore SIGTERM is killed at its limit with its whole process group, inside the KILL_GRACE_MS escalation to SIGKILL, and named TIMED OUT; and the control, a gate that ends inside its limit is untouched.
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import process from 'node:process';
import { execGate } from '../exec';
import { gateTimeoutMs, gateTimeoutSelftest, KILL_GRACE_MS } from '../gate-timeout';
import type { GateSpec } from '../manifest';
import { REPO_ROOT } from '../path-trace';

/** A gate that exists only in this file. */
function spec(id: string, run: string): GateSpec {
  return {
    id,
    run,
    gate: true,
    leaves: [],
    ci: {
      kind: 'local-only',
      blocker: 'BLOCKER: gate-timeout.test.ts fixture, never part of the real gate set',
    },
  };
}

let failed = 0;
function check(name: string, ok: boolean, got?: unknown): void {
  console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${ok ? '' : ` (got ${JSON.stringify(got)})`}`);
  if (!ok) failed++;
}

function alive(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return !/^\d+ \(.*\) Z/.test(fs.readFileSync(`/proc/${pid}/stat`, 'utf8'));
  } catch {
    return false;
  }
}

let pure: number | string;
try {
  pure = gateTimeoutSelftest();
} catch (e) {
  pure = (e as Error).message;
}
check('gateTimeoutSelftest passes every case', typeof pure === 'number', pure);
check(
  'an unmeasured slow gate with a 900 s budget is killed at 900 s, not at the 30-minute default',
  gateTimeoutMs({ slow: true, budgetS: 900 }, undefined) === 900_000,
  gateTimeoutMs({ slow: true, budgetS: 900 }, undefined)
);

if (process.platform !== 'win32') {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'gate-timeout-test-'));
  const pids = path.join(dir, 'pids');
  try {
    // The shell and a grandchild both ignore SIGTERM, so only the SIGKILL escalation to the group ends them.
    const limit = gateTimeoutMs({ slow: true, budgetS: 900 }, undefined, 1_500);
    const t0 = Date.now();
    const hung = await execGate(
      spec(
        'test:ignores-sigterm',
        `trap '' TERM; echo $BASHPID >> ${pids}; bash -c "trap '' TERM; echo \\$\\$ >> ${pids}; while :; do sleep 1; done" & wait; while :; do sleep 1; done`
      ),
      { cwd: REPO_ROOT, mergeOutput: false, timeoutMs: limit }
    );
    const wall = Date.now() - t0;
    await new Promise((r) => setTimeout(r, 200));
    const seen = fs.readFileSync(pids, 'utf8').split('\n').filter(Boolean).map(Number);
    const survivors = seen.filter(alive);
    check(
      'a gate ignoring SIGTERM is killed at its limit with its process group and named TIMED OUT',
      hung.timedOutMs === limit &&
        hung.code === null &&
        hung.stderr.includes('test:ignores-sigterm TIMED OUT after') &&
        seen.length === 2 &&
        survivors.length === 0 &&
        wall < limit + 2 * KILL_GRACE_MS + 2_000,
      { timedOutMs: hung.timedOutMs, code: hung.code, wall, seen, survivors }
    );
    for (const pid of survivors) process.kill(pid, 'SIGKILL');
    const quick = await execGate(spec('test:in-time', 'echo in-time'), {
      cwd: REPO_ROOT,
      mergeOutput: false,
      timeoutMs: limit,
    });
    check(
      'CONTROL: a gate that ends inside its limit is untouched',
      quick.timedOutMs === undefined && quick.code === 0,
      { timedOutMs: quick.timedOutMs, code: quick.code }
    );
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

console.log(failed === 0 ? 'gate-timeout tests: OK' : `gate-timeout tests: ${failed} FAILED`);
process.exit(failed === 0 ? 0 : 1);
