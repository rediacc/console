/**
 * Controls for the runner's periodic load sample (load-sample.ts): a fake /proc tree is read twice and the rows name each process class with its CPU share.
 *
 * Cases: classes by cgroup and command line (ci-gate by the runner's descendant chain, lease-writer pytest, land-queue drainer, vm/qemu, claude pane, other); shares from the tick delta; a failed read gives a sample with the reason (control); the sampler emits `load-sample` events through the sink and stops.
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import process from 'node:process';
import { classify, sampleOnce, startLoadSampler } from '../load-sample';

let failed = 0;
function check(name: string, ok: boolean): void {
  console.log(`${ok ? 'PASS' : 'FAIL'} ${name}`);
  if (!ok) failed++;
}

const root = fs.mkdtempSync(path.join(os.tmpdir(), 'load-sample-'));
const proc = path.join(root, 'proc');
fs.mkdirSync(proc);
fs.writeFileSync(path.join(proc, 'loadavg'), '3.50 2.00 1.00 4/900 12345\n');
const RUNNER = 100;
type P = { pid: number; ppid: number; ticks: number; cgroup: string; cmd: string };
const procs: P[] = [
  { pid: RUNNER, ppid: 1, ticks: 0, cgroup: '0::/heavy.slice/x', cmd: 'node run.ts' },
  { pid: 101, ppid: RUNNER, ticks: 0, cgroup: '0::/heavy.slice/x', cmd: 'sh -c vitest' },
  {
    pid: 200,
    ppid: 1,
    ticks: 0,
    cgroup: '0::/heavy.slice/y',
    cmd: 'python3 -m pytest .claude/worktrees/ab/tests',
  },
  {
    pid: 300,
    ppid: 1,
    ticks: 0,
    cgroup: '0::/user.slice',
    cmd: 'python3 run.py worktree land --queue ab',
  },
  {
    pid: 400,
    ppid: 1,
    ticks: 0,
    cgroup: '0::/machine.slice/machine-qemu.scope',
    cmd: 'qemu-system-x86_64 -m 4096',
  },
  { pid: 500, ppid: 1, ticks: 0, cgroup: '0::/pane.slice/p', cmd: 'claude --resume' },
  { pid: 600, ppid: 1, ticks: 0, cgroup: '0::/user.slice', cmd: 'firefox' },
];
function write(): void {
  for (const p of procs) {
    const d = path.join(proc, String(p.pid));
    fs.mkdirSync(d, { recursive: true });
    const comm = p.cmd.split(' ')[0].slice(0, 15);
    // fields after the comm: state ppid pgrp session tty tpgid flags minflt cminflt majflt cmajflt utime stime cutime cstime
    fs.writeFileSync(
      path.join(d, 'stat'),
      `${p.pid} (${comm}) S ${p.ppid} 1 1 0 0 0 0 0 0 0 ${p.ticks} 0 0 0 20 0 1 0 1 1 1\n`
    );
    fs.writeFileSync(path.join(d, 'cgroup'), p.cgroup + '\n');
    fs.writeFileSync(path.join(d, 'cmdline'), p.cmd.split(' ').join('\0') + '\0');
  }
}
write();
const seam = { procRoot: proc, clkTck: 100, ncpu: 8, runnerPid: RUNNER };

const owned = new Set([RUNNER, 101]);
const cls = (p: P) => classify({ cgroup: p.cgroup, cmdline: p.cmd, pid: p.pid }, owned);
check('ci-gate by descendant chain', cls(procs[1]) === 'ci-gate');
check('lease-writer pytest', cls(procs[2]) === 'lease-writer-pytest');
check('land-queue drainer', cls(procs[3]) === 'land-queue-drainer');
check('vm/qemu', cls(procs[4]) === 'vm-qemu');
check('claude pane', cls(procs[5]) === 'claude-pane');
check('other', cls(procs[6]) === 'other');

const first = sampleOnce(seam, undefined);
check(
  'first read anchors, no shares',
  first.sample.classes.length === 0 && first.sample.load1 === 3.5
);
// 10 s window: gate 4000 ticks (4 cores), qemu 2000 (2), claude 1000 (1), other 1000 (1)
procs[1].ticks = 4000;
procs[4].ticks = 2000;
procs[5].ticks = 1000;
procs[6].ticks = 1000;
write();
const second = sampleOnce(seam, first.state, 10_000);
const by = new Map(second.sample.classes.map((c) => [c.class, c]));
check('ci-gate cores 4', by.get('ci-gate')?.cores === 4);
check('vm-qemu cores 2', by.get('vm-qemu')?.cores === 2);
check('share of busy', Math.abs((by.get('ci-gate')?.share ?? 0) - 0.5) < 1e-9);
check('sorted by cores desc', second.sample.classes[0].class === 'ci-gate');
check('load1 and ncpu', second.sample.load1 === 3.5 && second.sample.ncpu === 8);

const bad = sampleOnce({ ...seam, procRoot: path.join(root, 'nope') }, undefined);
check(
  'failed read names the reason',
  typeof bad.sample.reason === 'string' && bad.sample.reason.length > 0
);

const events: Record<string, unknown>[] = [];
const sampler = startLoadSampler({
  emit: (e) => events.push(e),
  run: 'r1',
  seam,
  intervalMs: 20,
});
await new Promise((r) => setTimeout(r, 120));
sampler.stop();
const n = events.length;
await new Promise((r) => setTimeout(r, 80));
check(
  'emits load-sample events',
  n >= 2 && events.every((e) => e.ev === 'load-sample' && e.run === 'r1')
);
check('stop stops', events.length === n);
void process;
fs.rmSync(root, { recursive: true, force: true });
if (failed > 0) process.exit(1);
