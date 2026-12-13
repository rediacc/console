/**
 * The periodic load sample of a ci:quick run (plan PLAN-ciquick-cpu.md box L0): which classes of process burn the machine's CPU while the run goes, so a high load can be pinned on the runner's own gates or on processes outside its limiter.
 *
 * Every LOAD_SAMPLE_MS the sampler reads /proc once (loadavg, plus each process's utime+stime+cutime+cstime) and emits one `load-sample` event: the 1-minute load, and per class the busy cores over the window and its share of all busy cores. A failed read emits a sample carrying `reason` and never stops the run. Linux only; elsewhere every sample carries the reason. Reads only; it changes no scheduling.
 */
import fs from 'node:fs';
import os from 'node:os';

/** 30 s: the limiter's own decisions move over minutes, a /proc walk of a few thousand processes costs tens of ms, and a 25-minute run gives about 50 rows. */
export const LOAD_SAMPLE_MS = 30_000;

export type LoadClass =
  | 'ci-gate'
  | 'lease-writer-pytest'
  | 'land-queue-drainer'
  | 'vm-qemu'
  | 'claude-pane'
  | 'other';

export interface LoadSeam {
  procRoot: string;
  clkTck: number;
  ncpu: number;
  runnerPid: number;
}

export interface LoadRow {
  class: LoadClass;
  /** Busy cores over the window (CPU seconds per wall second). */
  cores: number;
  /** This class's fraction of all busy cores in the window. */
  share: number;
  procs: number;
}

export interface LoadSample {
  load1: number | null;
  ncpu: number;
  window_ms: number;
  classes: LoadRow[];
  reason?: string;
}

export interface LoadState {
  ticks: Map<number, number>;
  at: number;
}

export const REAL_SEAM = (): LoadSeam => ({
  procRoot: '/proc',
  clkTck: 100,
  ncpu: os.availableParallelism(),
  runnerPid: process.pid,
});

/** The class of one process. `owned` holds the runner and its descendants: those are the gates the limiter counts, everything else is outside it. */
export function classify(
  p: { cgroup: string; cmdline: string; pid: number },
  owned: ReadonlySet<number>
): LoadClass {
  if (owned.has(p.pid)) return 'ci-gate';
  if (p.cgroup.includes('machine.slice') || /(^|\/)qemu-system/.test(p.cmdline)) return 'vm-qemu';
  if (/pytest/.test(p.cmdline)) return 'lease-writer-pytest';
  if (/worktree\s+land|land[-_]queue/.test(p.cmdline)) return 'land-queue-drainer';
  if (/(^|\/)claude(\s|$)/.test(p.cmdline) || p.cgroup.includes('pane.slice')) return 'claude-pane';
  return 'other';
}

function readText(file: string): string {
  try {
    return fs.readFileSync(file, 'utf8');
  } catch {
    return '';
  }
}

interface Snap {
  ticks: Map<number, number>;
  parent: Map<number, number>;
}

function readSnap(seam: LoadSeam): Snap {
  const ticks = new Map<number, number>();
  const parent = new Map<number, number>();
  for (const name of fs.readdirSync(seam.procRoot)) {
    if (!/^\d+$/.test(name)) continue;
    const stat = readText(`${seam.procRoot}/${name}/stat`);
    const close = stat.lastIndexOf(')');
    if (close < 0) continue;
    // After the comm: state ppid pgrp session tty tpgid flags minflt cminflt majflt cmajflt utime stime cutime cstime
    const f = stat.slice(close + 2).split(' ');
    const sum = [11, 12, 13, 14].reduce((a, i) => a + (Number(f[i]) || 0), 0);
    ticks.set(Number(name), sum);
    parent.set(Number(name), Number(f[1]));
  }
  return { ticks, parent };
}

/** One reading. `prev` is the earlier state (none: this reading only anchors). `windowMs` overrides the measured window, for a fake clock. */
export function sampleOnce(
  seam: LoadSeam,
  prev: LoadState | undefined,
  windowMs?: number
): { sample: LoadSample; state: LoadState | undefined } {
  const empty = (reason?: string): LoadSample => ({
    load1: null,
    ncpu: seam.ncpu,
    window_ms: 0,
    classes: [],
    ...(reason === undefined ? {} : { reason }),
  });
  try {
    const load1 = Number(readText(`${seam.procRoot}/loadavg`).split(' ')[0]);
    if (!Number.isFinite(load1)) throw new Error('loadavg unreadable');
    const snap = readSnap(seam);
    // An empty walk is a wrong procRoot, not an idle machine: the sample says VACUOUS rather than reporting zero load.
    if (snap.ticks.size === 0) throw new Error('VACUOUS: no processes under ' + seam.procRoot);
    const now = Date.now();
    const state: LoadState = { ticks: snap.ticks, at: now };
    if (prev === undefined) return { sample: { ...empty(), load1 }, state };
    const window = windowMs ?? now - prev.at;
    const owned = new Set<number>();
    for (const pid of snap.ticks.keys()) {
      let at: number | undefined = pid;
      for (let hop = 0; at !== undefined && at > 1 && hop < 64; hop++) {
        if (at === seam.runnerPid) {
          owned.add(pid);
          break;
        }
        at = snap.parent.get(at);
      }
    }
    const rise = new Map<LoadClass, { ticks: number; procs: number }>();
    for (const [pid, t] of snap.ticks) {
      const d = t - (prev.ticks.get(pid) ?? 0);
      if (d <= 0) continue;
      const cls = classify(
        {
          pid,
          cgroup: readText(`${seam.procRoot}/${pid}/cgroup`),
          cmdline: readText(`${seam.procRoot}/${pid}/cmdline`).split('\0').join(' ').trim(),
        },
        owned
      );
      const row = rise.get(cls) ?? { ticks: 0, procs: 0 };
      row.ticks += d;
      row.procs += 1;
      rise.set(cls, row);
    }
    const total = [...rise.values()].reduce((a, r) => a + r.ticks, 0);
    const classes = [...rise.entries()]
      .map(([cls, r]) => ({
        class: cls,
        cores: window > 0 ? r.ticks / seam.clkTck / (window / 1000) : 0,
        share: total > 0 ? r.ticks / total : 0,
        procs: r.procs,
      }))
      .sort((a, b) => b.cores - a.cores);
    return { sample: { load1, ncpu: seam.ncpu, window_ms: window, classes }, state };
  } catch (e) {
    return { sample: empty(e instanceof Error ? e.message : String(e)), state: prev };
  }
}

/** Emits a `load-sample` event every `intervalMs` until stopped. The timer is unref'd and every failure becomes the sample's reason. */
export function startLoadSampler(opts: {
  emit: (ev: Record<string, unknown>) => void;
  run: string;
  seam?: LoadSeam;
  intervalMs?: number;
}): { stop: () => void } {
  const seam = opts.seam ?? REAL_SEAM();
  let state: LoadState | undefined;
  const take = (): void => {
    const r = sampleOnce(seam, state);
    state = r.state;
    try {
      opts.emit({ ev: 'load-sample', run: opts.run, at: new Date().toISOString(), ...r.sample });
    } catch {
      /* an event sink never changes a verdict */
    }
  };
  take();
  const timer = setInterval(take, opts.intervalMs ?? LOAD_SAMPLE_MS);
  timer.unref();
  return { stop: () => clearInterval(timer) };
}
