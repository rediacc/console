/**
 * What the runner (exec.ts) and the trace judge (trace-honest.ts, path-trace.ts, gate-cores.ts, lease-client.ts) share: a spawn whose group dies with its runner, and the env names of a core grant.
 *
 * A FILE OF ITS OWN, and it imports nothing of this directory. trace-receipt.ts voids every trace receipt when a file the judge imports changes. While these stood in exec.ts, an edit to what the runner prints, to a time limit or to the gate spec did that: on 2026-12-24 one line more on the screen voided 219 receipts, and the next full check could not trace 300 checks in its 600 s.
 */
import { type ChildProcess, spawn } from 'node:child_process';

/** The env names of the grant contract, shared with lease-client.ts and core_lease.py. */
export const CORES_ENV = 'CI_RUNNER_CORES';
export const LEASE_HELD_ENV = 'CI_CORE_LEASE_HELD';

/**
 * The runner-death watch alone (fd 4 EOF, then `kill -KILL 0` of the shell's own group; the long account is on RUSAGE_WRAPPER in exec.ts, which is built from it), as the backgrounded shell fragment every detached spawn in scripts/ci-runner carries (PLAN-host-temp-disposal HT6, D5).
 */
export const DEATH_WATCH =
  '{ while :; do read -r -t 1 -u 4 _; __r=$?; if [ $__r -le 128 ] && [ $__r -ne 0 ]; then kill -KILL 0; fi; kill -0 $$ 2>/dev/null || exit 0; done; } </dev/null >/dev/null 2>&1 3>&- &';

/** One stdio slot of `spawnWatched`: the first three are the caller's, fd 3 is unused and fd 4 is the watch pipe. */
export type WatchedStdio = 'ignore' | 'pipe' | number;

/**
 * Spawns `cmd args` as the leader of its own process group with the runner-death watch attached, so a runner that dies by SIGKILL or the OOM killer takes the whole group with it within a second. The shell runs the command as its child (not `exec`: measured 2026-11-26, a strace exec'd over the shell never exited after its tracee did, with the watch forked beside it), reports its status, and closes fd 4 for it, so no descendant can hold the watch open. A descendant that leaves the group with setsid is outside this watch, as it is outside RUSAGE_WRAPPER's.
 */
export function spawnWatched(
  cmd: string,
  args: readonly string[],
  opts: {
    cwd: string;
    env: NodeJS.ProcessEnv;
    stdio: [WatchedStdio, WatchedStdio, WatchedStdio];
  }
): ChildProcess {
  const child = spawn(
    'bash',
    [
      '-c',
      `${DEATH_WATCH} __w=$!; "$@" 4<&-; __rc=$?; kill $__w 2>/dev/null; exit $__rc`,
      'bash',
      cmd,
      ...args,
    ],
    {
      cwd: opts.cwd,
      env: opts.env,
      stdio: [...opts.stdio, 'ignore', 'pipe'],
      detached: true,
    }
  );
  // Drained like exec.ts's own fd 4: nothing is written, and a paused pipe may never close.
  const fd4 = child.stdio[4];
  if (fd4 !== null && fd4 !== undefined && 'resume' in fd4) fd4.resume();
  return child;
}
