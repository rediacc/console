/**
 * What each gate's process tree really takes of the memory, read while it runs: the peak of its summed PSS.
 *
 * WHY PSS. The resprofile capture sums RSS, which counts a page shared by n processes n times. Node and python trees share their binary, libraries and forked heap, so the sum grows with the process count: check:ci-pytest was recorded at 22,152 MB, over the pool's whole budget of 18,260, while the memory cgroup of an entire run holding it peaked at 15,440 MB, page cache included, and nothing could run beside it (2026-12-23, pool.ts OVERSIZED_SHARE). PSS (`/proc/<pid>/smaps_rollup`) divides each page by its sharers, so the sum over a tree counts it once.
 *
 * WHAT IT COSTS. The kernel walks the process's page tables for one reading, about 3 ms each on a loaded host (456 processes in 1,345 ms), so a reading is asynchronous, comes every PSS_SAMPLE_MS at most, and waits at least PSS_COST_RATIO times what the last one took: at most a twentieth of one core.
 *
 * WHEN IT SAYS NOTHING. No figure for a gate read fewer than MIN_SAMPLES times (a short gate keeps its capture's RSS figure), for a gate holding a process this user may not read (its sum would miss that part), or off Linux. A figure is a whole tree or it is absent; the duration cache keeps the two methods apart (run.ts DurationRecord).
 */
import fs from 'node:fs';
import path from 'node:path';

const PSS_SAMPLE_MS = 4_000;
const PSS_COST_RATIO = 20;
export const MIN_SAMPLES = 3;
/** Files read at once: libuv runs four at a time by default, and the gates' own output needs the pool too. */
const READERS = 2;

export interface GateGroup {
  id: string;
  /** The gate's own process group (exec.ts LIVE); its leader has the same pid. */
  pgid: number;
}

/** Every process of each gate: its group, plus each descendant of the leader that left the group while its parent chain is alive, as startBusySampler counts them. */
export function processesOf(proc: string, gates: readonly GateGroup[]): Map<string, number[]> {
  const group = new Map<number, number>();
  const parent = new Map<number, number>();
  for (const name of fs.readdirSync(proc)) {
    if (!/^\d+$/.test(name)) continue;
    let stat: string;
    try {
      stat = fs.readFileSync(path.join(proc, name, 'stat'), 'utf8');
    } catch {
      continue; // exited between the listing and the read
    }
    const rest = stat.slice(stat.lastIndexOf(')') + 2).split(' ');
    parent.set(Number(name), Number(rest[1]));
    group.set(Number(name), Number(rest[2]));
  }
  const idOf = new Map(gates.map((g) => [g.pgid, g.id]));
  const out = new Map<string, number[]>(gates.map((g) => [g.id, []]));
  for (const [pid, grp] of group) {
    let owner = idOf.get(grp);
    let at = parent.get(pid);
    for (let hop = 0; owner === undefined && at !== undefined && at > 1 && hop < 64; hop += 1) {
      owner = idOf.get(at);
      at = parent.get(at);
    }
    if (owner !== undefined) out.get(owner)?.push(pid);
  }
  return out;
}

/** One process's PSS in kB: 0 once it has gone (a zombie holds no memory), undefined when it lives and its figure cannot be read: no permission, or a file with no Pss line. */
async function pssKb(proc: string, pid: number): Promise<number | undefined> {
  let text: string;
  try {
    text = await fs.promises.readFile(path.join(proc, String(pid), 'smaps_rollup'), 'utf8');
  } catch (e) {
    const code = (e as NodeJS.ErrnoException).code;
    return code === 'ENOENT' || code === 'ESRCH' ? 0 : undefined;
  }
  const m = /^Pss:\s+(\d+) kB$/m.exec(text);
  return m === null ? undefined : Number(m[1]);
}

/** Each gate's summed PSS now, in MB; undefined for a gate with a process that could not be read. */
export async function readPss(
  proc: string,
  gates: readonly GateGroup[]
): Promise<Map<string, number | undefined>> {
  const sum = new Map<string, number | undefined>();
  const queue: [string, number][] = [];
  for (const [id, pids] of processesOf(proc, gates)) {
    // A gate that ended since the caller listed it has no process, and no reading.
    if (pids.length > 0) sum.set(id, 0);
    for (const pid of pids) queue.push([id, pid]);
  }
  const reader = async (): Promise<void> => {
    for (let next = queue.pop(); next !== undefined; next = queue.pop()) {
      const kb = await pssKb(proc, next[1]);
      const had = sum.get(next[0]);
      sum.set(next[0], had === undefined || kb === undefined ? undefined : had + kb / 1024);
    }
  };
  await Promise.all(Array.from({ length: READERS }, reader));
  return sum;
}

/** Peaks over the readings of one run. */
export class PssPeaks {
  private readonly peak = new Map<string, { mb: number; samples: number }>();
  private readonly partial = new Set<string>();

  add(reading: ReadonlyMap<string, number | undefined>): void {
    for (const [id, mb] of reading) {
      if (mb === undefined) {
        this.partial.add(id);
        continue;
      }
      const had = this.peak.get(id);
      this.peak.set(id, { mb: Math.max(had?.mb ?? 0, mb), samples: (had?.samples ?? 0) + 1 });
    }
  }

  /** The gate's peak in whole MB, or undefined when the readings cannot carry a figure (the header names when). */
  of(id: string): number | undefined {
    const p = this.peak.get(id);
    if (p === undefined || p.samples < MIN_SAMPLES || p.mb <= 0 || this.partial.has(id))
      return undefined;
    return Math.max(1, Math.round(p.mb));
  }
}

/** Reads every live gate's PSS until `stop`. Unreferenced, so it never keeps the runner alive, and silent off Linux. A reading that fails is skipped, the next one is taken on time, and the first failure goes to `say`. */
export function startPssSampler(
  live: () => readonly GateGroup[],
  proc = '/proc',
  everyMs = PSS_SAMPLE_MS,
  say?: (message: string) => void
): { peakMb: (id: string) => number | undefined; stop: () => void } {
  const peaks = new PssPeaks();
  let timer: NodeJS.Timeout | undefined;
  // No /proc to list: this host has no figure to give, and the captures stand.
  let stopped = !fs.existsSync(proc);
  let failed = false;
  const arm = (ms: number): void => {
    if (stopped) return;
    timer = setTimeout(() => void take(), ms);
    timer.unref();
  };
  const take = async (): Promise<void> => {
    const began = Date.now();
    try {
      const gates = live();
      if (gates.length > 0) peaks.add(await readPss(proc, gates));
    } catch (e) {
      if (!failed)
        say?.(
          `a memory reading of the running gates failed and was skipped; sampling goes on: ${e instanceof Error ? e.message : String(e)}`
        );
      failed = true;
    }
    arm(Math.max(everyMs, PSS_COST_RATIO * (Date.now() - began)));
  };
  arm(Math.min(1_000, everyMs));
  return {
    peakMb: (id) => peaks.of(id),
    stop: () => {
      stopped = true;
      clearTimeout(timer);
    },
  };
}
