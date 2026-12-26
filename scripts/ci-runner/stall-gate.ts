/**
 * WHAT THE LOAD GATE READS (pool.ts LoadGate): the run's own CPU stall, or the machine's load average.
 *
 * WHY NOT THE LOAD AVERAGE. Check runs have the kernel's CPU priority since 2026-12-23 (operator ruling: `rediacc.slice` at weight 10000 against 100 for the sessions), so the other work on the machine raises the load average without taking a core from a run. A gate held for it waits for nothing.
 *
 * WHAT IS READ INSTEAD. The `some avg10` figure of `cpu.pressure` in the cgroup of the run itself: the share of the last ten seconds in which a task of this run was ready and had no CPU. Work outside the run counts only as far as it takes CPU from it. The cgroup is the nearest enclosing `run-*.scope` that carries a memory limit, the one `lease_weight.py` `capped_scope` finds; never the slice above it, which holds the other check runs as well.
 *
 * WITHOUT IT. Off Linux, in CI, outside such a scope or on a kernel without PSI there is no figure, and the load average stays the reading, as before. `REDIACC_LOAD_GATE=loadavg` chooses it outright.
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { LoadGate } from './pool';

/**
 * The stall a start waits above, percent. A run's own burst of starts stalls it too, and must not hold it, so the limit sits above all but one of the readings those bursts gave: the full run of 2026-12-23T15:00Z, read every 5 s for 104 minutes, stood under 2% half the time, under 44% in 99 of 100 readings, over 60% for 20 s at the longest and over 80% in one reading, and in those used 12.6 to 15.2 of its 16 cores; its first minute had shown 40 to 67%. The load average stood over its own limit of 20 in nine of ten readings and reached 110, where the stall was under 2%. The figure is a share of time, so it does not follow the clock: this board's 65 W limit (3.0 of 5.0 GHz with every core busy) lengthens a gate, not the share it waits. Measured on 16 cores, before pool.ts let gates run beside an oversized one; a run that starts more may stall more, and the hold is bounded either way.
 */
export const STALL_LIMIT_PCT = 80;

export const LOAD_GATE_ENV = 'REDIACC_LOAD_GATE';

type ReadText = (file: string) => string;

/** The unit `systemd-run --scope` makes; `SCOPE_NAME` in lease_weight.py. */
const SCOPE_NAME = /^run-[A-Za-z0-9_.-]+\.scope$/;

/** The `cpu.pressure` file of the nearest enclosing memory-capped `run-*.scope`, or undefined. */
export function runPressureFile(read: ReadText): string | undefined {
  let own: string | undefined;
  try {
    own = read('/proc/self/cgroup')
      .split('\n')
      .find((l) => l.startsWith('0::'));
  } catch {
    return undefined;
  }
  const parts = (own?.slice(3).trim() ?? '').split('/').filter(Boolean);
  for (let depth = parts.length; depth > 0; depth -= 1) {
    if (!SCOPE_NAME.test(parts[depth - 1])) continue;
    const dir = path.posix.join('/sys/fs/cgroup', ...parts.slice(0, depth));
    try {
      const limit = read(`${dir}/memory.max`).trim();
      if (limit !== '' && limit !== 'max') return `${dir}/cpu.pressure`;
    } catch {
      /* this level carries no limit to read; an outer scope may */
    }
  }
  return undefined;
}

/** `some avg10` of a PSI file's text, percent; undefined when the text carries none. */
export function someAvg10(text: string): number | undefined {
  const m = /^some avg10=(\d+(?:\.\d+)?) /m.exec(text);
  return m === null ? undefined : Number(m[1]);
}

/** The reading part of a run's load gate. `env` and `read` are seams for the selftest. */
export function loadReading(
  env: NodeJS.ProcessEnv = process.env,
  read: ReadText = (f) => fs.readFileSync(f, 'utf8')
): Pick<LoadGate, 'read' | 'cores' | 'stall'> {
  const cores = Math.max(1, os.availableParallelism());
  const loadavg = { read: () => os.loadavg()[0], cores };
  if (env[LOAD_GATE_ENV] === 'loadavg') return loadavg;
  const file = runPressureFile(read);
  // The last figure read stands in for one that cannot be read: a failed read says nothing about the stall, so it neither ends a hold nor starts one, and the bound of the hold still ends it.
  let last: number | undefined;
  const pct = (): number | undefined => {
    if (file === undefined) return undefined;
    try {
      last = someAvg10(read(file)) ?? last;
    } catch {
      return last;
    }
    return last;
  };
  if (file === undefined || pct() === undefined) return loadavg;
  return {
    read: pct,
    cores,
    stall: {
      limitPct: STALL_LIMIT_PCT,
      source: `cpu.pressure some avg10 of ${path.posix.basename(path.posix.dirname(file))}`,
    },
  };
}
