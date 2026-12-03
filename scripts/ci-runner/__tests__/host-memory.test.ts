/**
 * Controls for scripts/lib/host-memory.mjs (run with `npx tsx`): the worker cap derivation and the cgroup headroom the ci runner and the vitest configs plan into.
 *
 * The cases: the cap is half the cores on a roomy host and the memory share on a tight one, never below one; a scope's memory.high under a roomy MemAvailable wins; a looser ancestor limit does not; no finite limit is no headroom; a host with no cgroup file is no headroom.
 */
import process from 'node:process';
import {
  cgroupHeadroomMb,
  memoryBudgetMb,
  parseMemAvailableMb,
  WORKER_MB,
  workerCap,
} from '../../lib/host-memory.mjs';

let failed = 0;
function check(name: string, ok: boolean, got?: unknown): void {
  console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${ok ? '' : ` (got ${JSON.stringify(got)})`}`);
  if (!ok) failed++;
}

const GIB = 1024;
const BYTES = 1024 * 1024;

// The worker cap.
const roomy = workerCap({ cores: 24, memMb: 48 * GIB });
check('a roomy 24-thread host gets half its cores', roomy === 12, roomy);
const tight = workerCap({ cores: 24, memMb: 4 * GIB });
check('a host with 4 GB left gets 4 workers at 512 MB and a 50% share', tight === 4, tight);
// Control: the same tight host with the cores-only rule vitest uses by default would start 23.
check('control: the memory term is what cut it, not the cores', tight < Math.floor(24 / 2));
check('never below one', workerCap({ cores: 1, memMb: 100 }) === 1);
check(
  'a larger per-worker size halves the cap',
  workerCap({ cores: 24, memMb: 4 * GIB, workerMb: 2 * WORKER_MB }) === 2
);

check(
  'MemAvailable parses from meminfo text',
  parseMemAvailableMb('MemTotal: 1 kB\nMemAvailable:   2097152 kB\n') === 2 * GIB
);
check('no MemAvailable line is undefined', parseMemAvailableMb('MemTotal: 1 kB\n') === undefined);

// The cgroup headroom, from a fake filesystem.
function fs(files: Record<string, string>): (p: string) => string {
  return (p) => {
    if (p in files) return files[p];
    throw new Error(`ENOENT ${p}`);
  };
}
const SCOPE = '/user.slice/user-1000.slice/user@1000.service/app.slice/run-x.scope';
const SVC = '/sys/fs/cgroup/user.slice/user-1000.slice/user@1000.service';
const host = {
  '/proc/self/cgroup': `0::${SCOPE}\n`,
  '/proc/meminfo': `MemAvailable: ${40 * GIB * 1024} kB\n`,
  [`/sys/fs/cgroup${SCOPE}/memory.high`]: String(18 * GIB * BYTES),
  [`/sys/fs/cgroup${SCOPE}/memory.max`]: String(22 * GIB * BYTES),
  [`/sys/fs/cgroup${SCOPE}/memory.current`]: String(2 * GIB * BYTES),
  [`${SVC}/memory.high`]: 'max',
  [`${SVC}/memory.max`]: String(50 * GIB * BYTES),
  [`${SVC}/memory.current`]: String(10 * GIB * BYTES),
};
const room = cgroupHeadroomMb(fs(host));
check('the scope memory.high less current is the headroom', room === 16 * GIB, room);
const budget = memoryBudgetMb(fs(host));
check('the headroom under the scope wins over a roomy MemAvailable', budget === 16 * GIB, budget);
// Control: without the scope's limits the looser ancestor (50 GB max, 10 used) is the headroom, and MemAvailable (30) is the budget.
const loose: Record<string, string> = {
  ...host,
  '/proc/meminfo': `MemAvailable: ${30 * GIB * 1024} kB\n`,
};
delete loose[`/sys/fs/cgroup${SCOPE}/memory.high`];
delete loose[`/sys/fs/cgroup${SCOPE}/memory.max`];
check(
  'control: an ancestor limit is read when the scope has none',
  cgroupHeadroomMb(fs(loose)) === 40 * GIB
);
check(
  'control: MemAvailable is the budget when it is smaller',
  memoryBudgetMb(fs(loose)) === 30 * GIB
);
const unlimited = { '/proc/self/cgroup': '0::/\n', '/sys/fs/cgroup/memory.max': 'max' };
check('no finite limit on the path is no headroom', cgroupHeadroomMb(fs(unlimited)) === undefined);
check('no /proc/self/cgroup is no headroom', cgroupHeadroomMb(fs({})) === undefined);

process.exit(failed === 0 ? 0 : 1);
