// Memory this process may still use, and the worker count that fits in it.
//
// WHY. Peak memory of a test or gate run is workers x per-worker size. vitest's default width is every core but one, so on a 24-thread host one direct `vitest run` starts 23 workers whatever memory is left, and on 2026-12-03 an agent pane's workers reached 31 GB and set off a global OOM (docs/workstation-resources.md). The heavy entries also run inside a memory-capped user scope (.ci/rediacc_ci/dev/lease_weight.py), and a pool sized to the host's free memory would overrun that scope's cap. So every width derives from the smaller of MemAvailable and the headroom left under the nearest cgroup memory limit.
//
// MEASURED. A vitest worker costs about 300 to 520 MB: check:test-cli peaked at 3.8 GB on 6 workers and 7.3 GB on 13 (about 520 MB a worker), check:ci-account-backup at 2.2 GB on 1, 6.0 GB on 14 and 8.4 GB on 24 (about 275 MB), check:ci-test-account-web at 1.5 GB on 1 and 4.3 GB on 8 (about 400 MB), all from .ci/cache/gate-durations.json. WORKER_MB takes the top of that range.
import fs from 'node:fs';
import os from 'node:os';

/** Planning size of one vitest worker, MB (the largest measured slope above). `REDIACC_VITEST_WORKER_MB` overrides it. */
export const WORKER_MB = 512;
/** Share of the memory budget a worker pool may plan into; the rest stays for the run's own main process, tsc, esbuild and everything else on the host. */
export const POOL_MEMORY_SHARE = 0.5;

const MB = 1024 * 1024;

/** MemAvailable in MB from /proc/meminfo text, undefined when absent. */
export function parseMemAvailableMb(meminfo) {
  const m = /^MemAvailable:\s+(\d+) kB/m.exec(meminfo);
  return m === null ? undefined : Number(m[1]) / 1024;
}

/** MB the kernel says can be allocated without swapping, else os.freemem() off Linux. */
export function memAvailableMb(read = (p) => fs.readFileSync(p, 'utf-8')) {
  try {
    const mb = parseMemAvailableMb(read('/proc/meminfo'));
    if (mb !== undefined) return mb;
  } catch {
    /* not Linux */
  }
  return os.freemem() / MB;
}

/**
 * The headroom in MB under the tightest cgroup v2 memory limit on this process's path: for every level from its own cgroup up to the root, the lower of `memory.high` and `memory.max` less `memory.current`, and the smallest of those. Undefined when no level carries a finite limit or the files are unreadable (cgroup v1, macOS, a container without the files).
 */
export function cgroupHeadroomMb(read = (p) => fs.readFileSync(p, 'utf-8')) {
  const rel = ownCgroupPath(read);
  if (rel === undefined) return undefined;
  let best = Number.POSITIVE_INFINITY;
  for (let dir = rel; ; dir = dir.slice(0, dir.lastIndexOf('/')) || '/') {
    best = Math.min(best, levelHeadroomMb(read, dir));
    if (dir === '/') break;
  }
  return Number.isFinite(best) ? best : undefined;
}

/** This process's cgroup v2 path ("/a/b"), or undefined when /proc/self/cgroup is unreadable or has no v2 line. */
function ownCgroupPath(read) {
  try {
    const line = read('/proc/self/cgroup')
      .split('\n')
      .find((l) => l.startsWith('0::'));
    return line === undefined ? undefined : line.slice(3).trim();
  } catch {
    return undefined;
  }
}

/** One cgroup file as a number: Infinity for "max", an empty file or an unreadable one. */
function cgroupValue(read, file) {
  try {
    const text = read(file).trim();
    return text === 'max' || text === '' ? Number.POSITIVE_INFINITY : Number(text);
  } catch {
    return Number.POSITIVE_INFINITY;
  }
}

/** Bytes of page cache at one cgroup level the kernel reclaims before it enforces the limit (memory.stat `inactive_file` + `active_file`); 0 when the file is unreadable or carries neither line. */
function reclaimableFileBytes(read, base) {
  let text;
  try {
    text = read(`${base}/memory.stat`);
  } catch {
    return 0;
  }
  let sum = 0;
  for (const key of ['inactive_file', 'active_file']) {
    const m = new RegExp(`^${key} (\\d+)$`, 'm').exec(text);
    if (m !== null) sum += Number(m[1]);
  }
  return sum;
}

/**
 * The headroom in MB at one cgroup level, Infinity when that level carries no finite limit. memory.current counts page cache, which the kernel reclaims before it enforces memory.high or memory.max, so the reclaimable file pages are subtracted from it: on 2026-12-21 a drainer scope read current 23.86 GB of which 21.8 GB was file cache, its budget fell to about 1.8 GB and heavy gates ran one at a time.
 */
function levelHeadroomMb(read, dir) {
  const base = `/sys/fs/cgroup${dir === '/' ? '' : dir}`;
  const limit = Math.min(
    cgroupValue(read, `${base}/memory.high`),
    cgroupValue(read, `${base}/memory.max`)
  );
  if (!Number.isFinite(limit)) return Number.POSITIVE_INFINITY;
  const current = cgroupValue(read, `${base}/memory.current`);
  const used = Number.isFinite(current)
    ? Math.max(0, current - reclaimableFileBytes(read, base))
    : 0;
  return Math.max(0, limit - used) / MB;
}

/** The memory this process may plan into, MB: MemAvailable, or the cgroup headroom when that is smaller. */
export function memoryBudgetMb(read) {
  const avail = memAvailableMb(read);
  const room = cgroupHeadroomMb(read);
  return room === undefined ? avail : Math.min(avail, room);
}

/** Workers that fit: half the cores, and no more than POOL_MEMORY_SHARE of `memMb` at `workerMb` each; never below 1. */
export function workerCap({ cores, memMb, workerMb = WORKER_MB }) {
  const byCores = Math.floor(cores / 2);
  const byMemory = Math.floor((POOL_MEMORY_SHARE * memMb) / workerMb);
  return Math.max(1, Math.min(byCores, byMemory));
}

/** vitest's `maxWorkers` for a run on this host now. VITEST_MAX_WORKERS (the ci runner's grant, a lease's cap) still overrides it inside vitest. */
export function vitestMaxWorkers(env = process.env) {
  const raw = Number(env.REDIACC_VITEST_WORKER_MB);
  const workerMb = Number.isFinite(raw) && raw > 0 ? raw : WORKER_MB;
  return workerCap({ cores: os.availableParallelism(), memMb: memoryBudgetMb(), workerMb });
}
