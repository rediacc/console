/**
 * Controls for the lease fields of a real runner process (run.ts; run with `npx tsx`): the run-start event and the receipt both carry the lease record.
 *
 * Cases: the events name every gate's start, with its cores and what held it, and its end; a run on `--sched cores` over a temporary pool records kind broker with its note in the run-start event and the receipt; a run on `--sched slots` opens no lease and records kind none plainly (control).
 */
import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';

let failed = 0;
function check(name: string, ok: boolean): void {
  console.log(`${ok ? 'PASS' : 'FAIL'} ${name}`);
  if (!ok) failed++;
}

const HERE = path.dirname(fileURLToPath(import.meta.url));
const RUN = path.join(HERE, '..', 'run.ts');
const REPO_ROOT = path.resolve(HERE, '..', '..', '..');

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ci-runner-events-lease-'));
try {
  const ledgerDir = path.join(dir, 'ledger');
  fs.mkdirSync(ledgerDir);
  const g = {
    obs: 20,
    p_red: 0.1,
    p_red_by_class: {},
    wall_ms: 200,
    class: 'real',
  };
  fs.writeFileSync(
    path.join(ledgerDir, 'model.json'),
    JSON.stringify({
      v: 1,
      built_at: 'fixture',
      cold_start: { on: false, reason: '' },
      runs: 20,
      gates: { 'selftest:lease-a': g, 'selftest:lease-b': g },
      clock_set: ['selftest:lease-a', 'selftest:lease-b'],
      clusters: [],
      associations: {},
      companions: [],
    })
  );
  const spec = (id: string) => ({
    id,
    run: 'sleep 0.2',
    gate: true,
    leaves: [],
    // One after the other, so the second start has a check that held it.
    mutex: ['selftest-lease'],
    ci: {
      kind: 'local-only',
      blocker: 'BLOCKER: synthetic property-test fixture, never part of the real gate set',
    },
  });
  const manifest = path.join(dir, 'manifest.json');
  fs.writeFileSync(manifest, JSON.stringify([spec('selftest:lease-a'), spec('selftest:lease-b')]));
  const pool = path.join(dir, 'pool');
  fs.mkdirSync(pool);

  const run = (name: string, sched: string) => {
    const events = path.join(dir, `${name}.events.jsonl`);
    const receipt = path.join(dir, `${name}.receipt.json`);
    const env: NodeJS.ProcessEnv = {
      ...process.env,
      REDIACC_GATE_LEDGER_DIR: ledgerDir,
      REDIACC_CORE_LEASE_DIR: pool,
      REDIACC_CORE_LEASE_TOKENS: '4',
    };
    delete env.CI_RUNNER_CACHE;
    delete env.CI_RUNNER_MANIFEST;
    // The outer ci-runner run sets these for its gates; a nested run that inherits them skips the broker (its run-start then reads "inherited").
    delete env.CI_CORE_LEASE_HELD;
    delete env.CI_RUNNER_CORES;
    const child = spawn(
      process.execPath,
      [
        '--import',
        'tsx',
        RUN,
        '--manifest',
        manifest,
        '--jobs',
        '4',
        '--sched',
        sched,
        '--events',
        events,
        '--receipt-out',
        receipt,
      ],
      { cwd: REPO_ROOT, env, stdio: ['ignore', 'pipe', 'pipe'] }
    );
    const out: string[] = [];
    child.stdout.on('data', (c: Buffer) => out.push(c.toString()));
    child.stderr.on('data', (c: Buffer) => out.push(c.toString()));
    return new Promise<{
      code: number | null;
      out: string;
      events: Record<string, unknown>[];
      start?: Record<string, unknown>;
      receipt?: Record<string, unknown>;
    }>((resolve) => {
      const dog = setTimeout(() => child.kill('SIGKILL'), 60_000);
      child.on('close', (code) => {
        clearTimeout(dog);
        const read = (f: string): string => {
          try {
            return fs.readFileSync(f, 'utf8');
          } catch {
            return '';
          }
        };
        const rows = read(events)
          .split('\n')
          .filter(Boolean)
          .map((l) => JSON.parse(l) as Record<string, unknown>);
        const start = rows.find((e) => e.ev === 'run-start');
        let rec: Record<string, unknown> | undefined;
        try {
          rec = JSON.parse(read(receipt)) as Record<string, unknown>;
        } catch {
          rec = undefined;
        }
        resolve({ code, out: out.join(''), events: rows, start, receipt: rec });
      });
    });
  };

  const [cores, slots] = await Promise.all([run('cores', 'cores'), run('slots', 'slots')]);
  const lease = (o: Record<string, unknown> | undefined) =>
    o?.lease as { kind?: string; note?: string; degraded?: unknown } | undefined;
  check(
    `a cores run's run-start event carries the broker lease, got ${JSON.stringify(cores.start?.lease)}; out ${cores.out.slice(0, 400)}`,
    lease(cores.start)?.kind === 'broker' &&
      /machine-wide broker/.test(lease(cores.start)?.note ?? '') &&
      lease(cores.start)?.degraded === null
  );
  check(
    `CONTROL: a slots run records no lease plainly in the event, got ${JSON.stringify(slots.start?.lease)}`,
    lease(slots.start)?.kind === 'none' && /NONE/.test(lease(slots.start)?.note ?? '')
  );

  const of = (ev: string) => cores.events.filter((e) => e.ev === ev);
  const [begin, second] = of('gate-start');
  check(
    `every gate's start and end are events, in order, got ${JSON.stringify(cores.events.map((e) => `${e.ev} ${e.gate ?? ''}`))}`,
    of('gate-start').length === 2 &&
      of('gate-end').length === 2 &&
      of('gate-end').every((e) => e.status === 'ok' && e.exit === 0 && Number(e.wall_ms) >= 200) &&
      Number(second?.t_ms) >= Number(of('gate-end')[0]?.wall_ms) &&
      begin?.gate !== second?.gate
  );
  check(
    `the second start says what held it and since when it was ready, got ${JSON.stringify(second)}`,
    second?.held_by === 'claim' &&
      second.cores === 1 &&
      Number(second.ready_ms) < Number(second.t_ms) &&
      begin?.held_by !== 'claim'
  );

  // The receipt is written only by a whole --quick run of the real manifest, far too heavy for a control, so its wiring is read from the source: the receipt literal passed to writeReceipt carries the lease the run returned.
  const source = fs.readFileSync(RUN, 'utf8');
  const call = source.slice(source.indexOf('receiptWritten = writeReceipt('));
  check(
    'the receipt literal carries the run lease (writeReceipt gets `lease,` beside `utilisation`)',
    /utilisation: util \?\? null,\s+lease,/.test(call.slice(0, 6000))
  );

  // A broker killed mid-run appends a lease-degraded event beside the run-start.
  const events = path.join(dir, 'kill.events.jsonl');
  const killManifest = path.join(dir, 'kill.json');
  fs.writeFileSync(
    killManifest,
    JSON.stringify([
      { ...spec('selftest:lease-a'), run: 'sleep 3' },
      { ...spec('selftest:lease-b'), run: 'sleep 1', needs: ['selftest:lease-a'] },
    ])
  );
  const env: NodeJS.ProcessEnv = {
    ...process.env,
    REDIACC_GATE_LEDGER_DIR: ledgerDir,
    REDIACC_CORE_LEASE_DIR: pool,
    REDIACC_CORE_LEASE_TOKENS: '4',
  };
  delete env.CI_RUNNER_CACHE;
  delete env.CI_RUNNER_MANIFEST;
  // The outer ci-runner run sets these for its gates; a nested run that inherits them skips the broker (its run-start then reads "inherited").
  delete env.CI_CORE_LEASE_HELD;
  delete env.CI_RUNNER_CORES;
  const child = spawn(
    process.execPath,
    [
      '--import',
      'tsx',
      RUN,
      '--manifest',
      killManifest,
      '--jobs',
      '4',
      '--sched',
      'cores',
      '--events',
      events,
      '--receipt-out',
      path.join(dir, 'kill.receipt.json'),
    ],
    { cwd: REPO_ROOT, env, stdio: ['ignore', 'ignore', 'ignore'] }
  );
  const closed = new Promise<void>((resolve) => child.on('close', () => resolve()));
  const dog = setTimeout(() => child.kill('SIGKILL'), 60_000);
  // Killed once the run has started its gates, however long the start takes on a loaded machine.
  const started = () =>
    fs.existsSync(events) && fs.readFileSync(events, 'utf8').includes('"ev":"run-start"');
  for (let i = 0; i < 300 && !started(); i++) await new Promise((r) => setTimeout(r, 100));
  // Only this run's broker: its parent is the runner child.
  const kids = spawnSync('pgrep', ['-P', String(child.pid)], { encoding: 'utf8' }).stdout.split(
    '\n'
  );
  for (const pid of kids.filter(Boolean)) {
    const cmd = spawnSync('ps', ['-o', 'args=', '-p', pid], { encoding: 'utf8' }).stdout;
    if (/core_lease/.test(cmd)) process.kill(Number(pid), 'SIGKILL');
  }
  await closed;
  clearTimeout(dog);
  const evs = (fs.existsSync(events) ? fs.readFileSync(events, 'utf8') : '')
    .split('\n')
    .filter(Boolean)
    .map((l) => JSON.parse(l) as Record<string, unknown>);
  const degraded = evs.filter((e) => e.ev === 'lease-degraded');
  check(
    `a broker killed mid-run appends one lease-degraded event with a reason, got ${JSON.stringify(evs.map((e) => e.ev))}`,
    degraded.length === 1 && typeof degraded[0].why === 'string' && degraded[0].run === evs[0]?.run
  );
} finally {
  fs.rmSync(dir, { recursive: true, force: true });
}

process.exit(failed === 0 ? 0 : 1);
