/**
 * Controls for the PSS sampler (mem-sample.ts): a fake /proc tree, then real processes.
 *
 * Cases: shared pages counted once where the RSS sum counts them per process; the gate's own processes and a descendant that left the group, never a stranger's; a gone process is zero and an unreadable one, or one with no Pss line, voids the gate's figure; a failed reading is said once and sampling goes on; too few readings give none; on Linux, a parent that forks three children over one 60 MB heap reads near 60 MB, where the RSS sum reads several times that.
 */
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import process from 'node:process';
import { MIN_SAMPLES, PssPeaks, processesOf, readPss, startPssSampler } from '../mem-sample';

let failed = 0;
function check(name: string, ok: boolean, got?: unknown): void {
  console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${ok ? '' : `: got ${JSON.stringify(got)}`}`);
  if (!ok) failed += 1;
}

const root = fs.mkdtempSync(path.join(os.tmpdir(), 'mem-sample-'));
/** One fake process; `pss` undefined writes no smaps_rollup, which is what a process gone since the listing looks like. */
const proc = (pid: number, ppid: number, pgrp: number, pss?: number): void => {
  const dir = path.join(root, String(pid));
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, 'stat'), `${pid} (a) b (c) S ${ppid} ${pgrp} 0 0\n`);
  if (pss !== undefined)
    fs.writeFileSync(path.join(dir, 'smaps_rollup'), `0-f ---p\nRss: 204800 kB\nPss: ${pss} kB\n`);
};
const GATES = [
  { id: 'a', pgid: 100 },
  { id: 'b', pgid: 200 },
];

async function fake(): Promise<void> {
  proc(100, 1, 100, 51_200);
  proc(101, 100, 100, 51_200);
  proc(102, 101, 102, 51_200); // left the group, still under the leader
  proc(200, 1, 200, 10_240);
  proc(201, 200, 200); // gone
  proc(300, 1, 300, 999_999); // a stranger
  const of = processesOf(root, GATES);
  check(
    "a gate owns its group and the leader's descendants, not a stranger",
    of.get('a')?.sort().join() === '100,101,102' && of.get('b')?.sort().join() === '200,201',
    [...of]
  );
  const got = await readPss(root, GATES);
  check(
    'the sum is PSS (150 MB), not RSS (600 MB), and a gone process is zero',
    got.get('a') === 150 && got.get('b') === 10,
    [...got]
  );
  // A directory where the file should be fails the read with EISDIR: alive, and not readable.
  fs.rmSync(path.join(root, '101', 'smaps_rollup'));
  fs.mkdirSync(path.join(root, '101', 'smaps_rollup'));
  const hidden = await readPss(root, GATES);
  check(
    'a live process that may not be read voids its own gate alone',
    hidden.has('a') && hidden.get('a') === undefined && hidden.get('b') === 10,
    [...hidden]
  );

  fs.rmdirSync(path.join(root, '101', 'smaps_rollup'));
  fs.writeFileSync(path.join(root, '101', 'smaps_rollup'), '0-f ---p\nRss: 204800 kB\n');
  const bare = await readPss(root, GATES);
  check(
    'a live process whose file has no Pss line voids its own gate alone',
    bare.has('a') && bare.get('a') === undefined && bare.get('b') === 10,
    [...bare]
  );

  const peaks = new PssPeaks();
  for (let i = 0; i < MIN_SAMPLES - 1; i += 1) peaks.add(got);
  check('CONTROL: too few readings give no figure', peaks.of('a') === undefined, peaks.of('a'));
  peaks.add(new Map([['a', 90]]));
  check('the peak stands once there are enough', peaks.of('a') === 150, peaks.of('a'));
  peaks.add(hidden);
  check('one incomplete reading withdraws the figure', peaks.of('a') === undefined);
}

/** A listing that fails now and then costs those readings, not the rest of the run, and is said once. */
async function flaky(): Promise<void> {
  const said: string[] = [];
  let asked = 0;
  const sampler = startPssSampler(
    () => {
      asked += 1;
      if (asked <= 2) throw new Error('EMFILE: too many open files');
      return [{ id: 'b', pgid: 200 }];
    },
    root,
    5,
    (m) => said.push(m)
  );
  for (let i = 0; i < 200 && sampler.peakMb('b') === undefined; i += 1)
    await new Promise((r) => setTimeout(r, 10));
  sampler.stop();
  check('the sampler reads on after a failed reading', sampler.peakMb('b') === 10, asked);
  check('and names the first failure once', said.length === 1 && said[0].includes('EMFILE'), said);

  let listed = 0;
  const none = startPssSampler(
    () => {
      listed += 1;
      return GATES;
    },
    path.join(root, 'absent'),
    5,
    (m) => said.push(m)
  );
  await new Promise((r) => setTimeout(r, 60));
  none.stop();
  check(
    'CONTROL: a host with no /proc is not sampled and says nothing',
    listed === 0 && said.length === 1,
    [listed, said]
  );
}

async function real(): Promise<void> {
  const code =
    'import os,time\nb=bytearray(os.urandom(1024))*61440\n' +
    'for _ in range(3):\n  if os.fork()==0: break\nprint("up",flush=True)\ntime.sleep(60)\n';
  const child = spawn('python3', ['-c', code], {
    detached: true,
    stdio: ['ignore', 'pipe', 'inherit'],
  });
  const pid = child.pid ?? 0;
  try {
    let up = 0;
    await new Promise<void>((resolve, reject) => {
      const dog = setTimeout(() => reject(new Error('the forked tree never came up')), 30_000);
      child.stdout.on('data', (c: Buffer) => {
        up += c.toString().split('up').length - 1;
        if (up < 4) return;
        clearTimeout(dog);
        resolve();
      });
    });
    let rss = 0;
    for (const p of processesOf('/proc', [{ id: 'real', pgid: pid }]).get('real') ?? [])
      rss +=
        Number(/^VmRSS:\s+(\d+)/m.exec(fs.readFileSync(`/proc/${p}/status`, 'utf8'))?.[1]) / 1024;
    const sampler = startPssSampler(() => [{ id: 'real', pgid: pid }], '/proc', 50);
    for (let i = 0; i < 200 && sampler.peakMb('real') === undefined; i += 1)
      await new Promise((r) => setTimeout(r, 50));
    sampler.stop();
    const mb = sampler.peakMb('real') ?? 0;
    check(
      'four real processes over one 60 MB heap read as one heap, the RSS sum as four',
      mb >= 60 && mb < 120 && rss > 240,
      { mb, rss }
    );
  } finally {
    process.kill(-pid, 'SIGKILL');
  }
}

async function main(): Promise<void> {
  try {
    await fake();
    await flaky();
    if (process.platform === 'linux') await real();
    else console.log('SKIP the real-process case: PSS is read from /proc, which this host lacks');
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
  if (failed > 0) process.exit(1);
  console.log('mem-sample tests: OK');
}
void main();
