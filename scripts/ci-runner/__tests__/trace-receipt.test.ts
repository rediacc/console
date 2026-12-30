/**
 * Controls for scripts/ci-runner/trace-receipt.ts (run with `npx tsx`).
 *
 * Pure halves first: judgeTrace in every direction (clean, red, killed by signal, killed by rc, vacuous), the fingerprint moving on a lock-entry change and a leaf-closure change and holding on an unrelated change, foldReceipts refusing a malformed row, the judge key moving on a change to trace-honest.ts, to a file it imports, to a policy file the judge reads or to the strace build and holding on an unrelated change, and validity refusing a receipt from another judge or an older receipt format. Then the CLI against a fixture repository through the real trace-honest.ts under strace: a faked full disk (the `TRACE_HONEST_FREE_BYTES` seam) refuses the trace, an honest gate gets a receipt, a gate with a planted undeclared read gets none, a red gate gets none, a killed and a vacuous tracer get none (the `--tracer` seam), a receipt the seam wrote does not match the real tracer and does match the same seam, and `--valid` drops a receipt once its lock entry or a leaf file changes.
 */
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import process from 'node:process';
import { LOCK_REL, REPO_ROOT, traceRefusal } from '../path-trace';
import { leafClosure } from '../quick-select';
import type { LockEntry } from '../trace-judge';
import {
  byCode,
  canonical,
  fingerprint,
  foldReceipts,
  JUDGE_CODE,
  JUDGE_DATA,
  JUDGE_POLICY,
  judgeKey,
  judgeTrace,
  RECEIPT_VERSION,
  RECEIPTS_NAME,
  type Receipt,
  validity,
} from '../trace-receipt';

let failed = 0;
function check(name: string, ok: boolean): void {
  console.log(`${ok ? 'PASS' : 'FAIL'} ${name}`);
  if (!ok) failed++;
}

const OK_LINE =
  'trace-honest: OK, 1 traced and 0 sparse-run of 1 selected (290 candidates, 1 named); every read is declared\n';
check('a clean run is clean', judgeTrace({ status: 0, signal: null, stdout: OK_LINE }).clean);
check(
  'a red run (rc 1) is not clean',
  !judgeTrace({ status: 1, signal: null, stdout: OK_LINE }).clean
);
check(
  'a run killed by a signal is not clean',
  !judgeTrace({ status: null, signal: 'SIGKILL', stdout: OK_LINE }).clean
);
check(
  'a run killed as rc 137 is not clean',
  !judgeTrace({ status: 137, signal: null, stdout: OK_LINE }).clean
);
check(
  'a run that exits 0 and traced nothing is not clean',
  !judgeTrace({
    status: 0,
    signal: null,
    stdout: 'trace-honest: OK, 0 of 290 candidates touched (quick); nothing to re-trace\n',
  }).clean
);
check(
  'canonical JSON ignores key order',
  canonical({ b: 1, a: [{ d: 2, c: 3 }] }) === canonical({ a: [{ c: 3, d: 2 }], b: 1 })
);

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'trace-receipt-'));
try {
  // Pure fingerprint controls over a plain directory.
  fs.writeFileSync(path.join(tmp, 'leaf.ts'), "import './dep.js';\n");
  fs.writeFileSync(path.join(tmp, 'dep.ts'), 'export const x = 1;\n');
  fs.writeFileSync(path.join(tmp, 'other.txt'), 'o\n');
  const entry: LockEntry = { id: 'g', run: 'true', gate: true, paths: ['a'], leaves: ['leaf.ts'] };
  const fp0 = fingerprint(tmp, entry);
  check(`the closure reaches the imported file (${fp0.files} files)`, fp0.files === 2);
  fs.writeFileSync(path.join(tmp, 'other.txt'), 'changed\n');
  check(
    'CONTROL: a file outside the closure leaves the fingerprint',
    JSON.stringify(fingerprint(tmp, entry)) === JSON.stringify(fp0)
  );
  fs.writeFileSync(path.join(tmp, 'dep.ts'), 'export const x = 2;\n');
  check(
    'an imported leaf-closure file changing moves the closure hash',
    fingerprint(tmp, entry).closure !== fp0.closure
  );
  check(
    'a lock entry changing moves the entry hash',
    fingerprint(tmp, { ...entry, paths: ['a', 'b'] }).entry !== fp0.entry
  );
  let threw = '';
  try {
    foldReceipts('{"v":1,"gate":"g"}\n');
  } catch (e) {
    threw = (e as Error).message;
  }
  check(`a receipt row missing its hashes is refused (${threw})`, threw.includes('line 1'));
  const r: Receipt = {
    v: RECEIPT_VERSION,
    gate: 'g',
    judge: 'judge-A',
    entry: fp0.entry,
    closure: fp0.closure,
    files: 2,
    head: '',
    at: '',
    cpuS: 0,
    wallS: 0,
  };
  const folded = foldReceipts(
    `${JSON.stringify({ ...r, closure: 'old' })}\n${JSON.stringify(r)}\n`
  );
  check('the last row per gate wins', folded.get('g')?.closure === fp0.closure);
  const v = validity(folded, new Map([['g', entry]]), () => fp0, 'judge-A');
  check('CONTROL: a matching receipt from the same judge is valid', v.valid.join() === 'g');
  const gone = validity(folded, new Map(), () => fp0, 'judge-A');
  check('a gate gone from the lock is stale', gone.valid.length === 0 && 'g' in gone.stale);
  const other = validity(folded, new Map([['g', entry]]), () => fp0, 'judge-B');
  check(
    `a receipt judged by another tracer version is stale (${JSON.stringify(other.stale)})`,
    other.valid.length === 0 && String(other.stale.g).includes('another version of the trace judge')
  );
  const { judge: _dropped, ...v1row } = { ...r, v: 1 };
  const old = foldReceipts(`${JSON.stringify(v1row)}\n`);
  const oldV = validity(old, new Map([['g', entry]]), () => fp0, 'judge-A');
  check(
    `a receipt of an older format folds and is stale rather than an error (${JSON.stringify(oldV.stale)})`,
    oldV.valid.length === 0 && String(oldV.stale.g).includes('format v1')
  );
  let threwJudge = '';
  try {
    foldReceipts(`${JSON.stringify({ ...r, judge: undefined })}\n`);
  } catch (e) {
    threwJudge = (e as Error).message;
  }
  check(
    `a current-format receipt with no judge key is refused (${threwJudge})`,
    threwJudge.includes('line 1')
  );

  // The judge key over a copy of the judge's own files: trace-honest.ts, trace-receipt.ts, what they import, and the policy files the verdict reads.
  const jroot = path.join(tmp, 'judge');
  for (const rel of JUDGE_CODE) {
    fs.mkdirSync(path.dirname(path.join(jroot, rel)), { recursive: true });
    fs.writeFileSync(
      path.join(jroot, rel),
      "import { j } from './trace-judge.js';\nimport { TRACE_LEDGER } from './trace-ledger.js';\n"
    );
  }
  for (const rel of JUDGE_DATA) fs.writeFileSync(path.join(jroot, rel), 'export const d = 1;\n');
  fs.writeFileSync(path.join(jroot, 'scripts/ci-runner/trace-judge.ts'), 'export const j = 1;\n');
  for (const rel of JUDGE_POLICY) {
    fs.mkdirSync(path.dirname(path.join(jroot, rel)), { recursive: true });
    fs.writeFileSync(path.join(jroot, rel), '{}\n');
  }
  fs.writeFileSync(path.join(jroot, 'unrelated.ts'), 'export const u = 1;\n');
  const key = (strace = 'strace -- version 6.19'): string =>
    judgeKey({ codeRoot: jroot, policyRoot: jroot, strace }).key;
  const k0 = key();
  check(
    `the judge key covers the tracer's imports (${judgeKey({ codeRoot: jroot, policyRoot: jroot, strace: '' }).files} code file(s))`,
    judgeKey({ codeRoot: jroot, policyRoot: jroot, strace: '' }).files === JUDGE_CODE.length + 1
  );
  fs.writeFileSync(path.join(jroot, 'unrelated.ts'), 'export const u = 2;\n');
  check('CONTROL: a file outside the judge leaves the judge key', key() === k0);
  check('CONTROL: the same judge computes the same key twice', key() === k0);
  // The data file is in the closure and out of the key; a manifest edit that reaches a gate voids that gate alone, by its entry hash.
  const reached = leafClosure(jroot, JUDGE_CODE).files;
  for (const rel of JUDGE_DATA) {
    fs.writeFileSync(path.join(jroot, rel), 'export const d = 2;\n');
    check(
      `a change to ${rel}, which the closure reaches, leaves the judge key`,
      reached.has(rel) && key() === k0
    );
  }
  const two = new Map(
    ['g1', 'g2'].map((id) => [id, { ...entry, id, leaves: [] } satisfies LockEntry])
  );
  const twoReceipts = new Map(
    [...two].map(([id, e]) => {
      const f = fingerprint(tmp, e);
      return [id, { ...r, gate: id, judge: k0, entry: f.entry, closure: f.closure }];
    })
  );
  const edited = new Map(two).set('g1', { ...two.get('g1')!, paths: ['a', 'new'] });
  const byEntry = validity(twoReceipts, edited, (e) => fingerprint(tmp, e), key());
  check(
    `a changed lock entry voids the receipt of its own gate and no other (${JSON.stringify(byEntry)})`,
    byEntry.valid.join() === 'g2' && String(byEntry.stale.g1).includes('lock entry')
  );
  fs.appendFileSync(path.join(jroot, JUDGE_CODE[0]), '// stricter\n');
  const k1 = key();
  check('a stricter trace-honest.ts moves the judge key', k1 !== k0);
  const allVoid = validity(twoReceipts, two, (e) => fingerprint(tmp, e), k1);
  check(
    `a change of the judging code voids every receipt (${allVoid.valid.length} left of ${twoReceipts.size})`,
    allVoid.valid.length === 0 && Object.keys(allVoid.stale).length === twoReceipts.size
  );
  fs.appendFileSync(path.join(jroot, 'scripts/ci-runner/trace-judge.ts'), '// stricter\n');
  const k2 = key();
  check('a change to a file the tracer imports moves the judge key', k2 !== k1);
  fs.writeFileSync(path.join(jroot, JUDGE_POLICY[0]), '{"records":[]}\n');
  const k3 = key();
  check(`a change to ${JUDGE_POLICY[0]} moves the judge key`, k3 !== k2);
  check('another strace build moves the judge key', key('strace -- version 6.20') !== k3);
  check(
    'a --tracer seam is keyed apart from the real tracer, and alike for the same command',
    judgeKey({ codeRoot: jroot, policyRoot: jroot, strace: '', tracer: 'x' }).key !==
      judgeKey({ codeRoot: jroot, policyRoot: jroot, strace: '' }).key &&
      judgeKey({ codeRoot: jroot, policyRoot: jroot, strace: '', tracer: 'x' }).key ===
        judgeKey({ codeRoot: jroot, policyRoot: jroot, strace: '', tracer: 'x' }).key
  );
} finally {
  fs.rmSync(tmp, { recursive: true, force: true });
}

// Why JUDGE_DATA may stay out of the key, held against the real judge: the ledger reaches trace-honest.ts only as the row table of quickSelection, the trace times of its drift half and the cost table of a rotation.
{
  const closure = leafClosure(REPO_ROOT, JUDGE_CODE);
  const code = [...closure.files].filter((f) => !JUDGE_DATA.includes(f));
  const loaders = (text: string, name: string): string[] =>
    [...text.matchAll(/^\s*(?:import|export)\s[^'"`;]*?from\s*['"]([^'"]+)['"]/gm)]
      .filter(
        (m) => new RegExp(`/${name}(\\.js|\\.ts)?$`).test(m[1]) && !/^\s*import\s+type\b/.test(m[0])
      )
      .map((m) => m[0].trim());
  const loading = (name: string): string[] =>
    code.filter((f) => loaders(fs.readFileSync(path.join(REPO_ROOT, f), 'utf8'), name).length > 0);
  check(
    `the data file is in the real closure, so leaving it out matters (${closure.files.size} files)`,
    JUDGE_DATA.every((f) => closure.files.has(f)) && code.length > JUDGE_CODE.length
  );
  check(
    'CONTROL: a value import of the ledger is seen, a type import is not',
    loaders("import { TRACE_LEDGER } from './trace-ledger';\n", 'trace-ledger').length === 1 &&
      loaders("import type { TraceRow } from './trace-ledger';\n", 'trace-ledger').length === 0
  );
  const honest = fs.readFileSync(path.join(REPO_ROOT, JUDGE_CODE[0]), 'utf8');
  const uses = honest
    .split('\n')
    .filter((l) => l.includes('TRACE_LEDGER'))
    .map((l) => l.trim());
  check(
    `trace-ledger.ts is loaded by trace-honest.ts alone, for the selection, its cost and the rotation (${uses.length} line(s))`,
    loading('trace-ledger').join() === JUDGE_CODE[0] &&
      uses.length === 4 &&
      uses[0].startsWith('import ') &&
      uses[1] === 'TRACE_LEDGER,' &&
      // The time of a trace, which names a gate too long to start for a new folder: selection again, never a verdict.
      uses[2] === 'makeDrift(args.root, (id) => TRACE_LEDGER[id]?.seconds),' &&
      uses[3].includes('ledgerCost(TRACE_LEDGER)')
  );
}

// THE SCHEDULER, THE RUNNER'S SPAWNING AND PRINTING AND THE GATE LIST ARE NOT IN THE KEY, because nothing that judges depends on it: no file of the real closure reaches it by an import of any kind (type imports count, the walk is an over-approximation) and none names it by path to spawn or read. It is absent from the closure, not excused through JUDGE_DATA, so a judging file that starts to depend on it brings it back into the key by itself; the copied tree proves that half.
{
  const SCHEDULER = [
    ...['pool', 'sim', 'run', 'rank', 'report'],
    // 2026-12-24: one line more on the screen, printed by exec.ts, voided 219 receipts.
    ...['exec', 'gate-timeout', 'gate-spec', 'manifest'],
  ].map((n) => `scripts/ci-runner/${n}.ts`);
  const closure = leafClosure(REPO_ROOT, JUDGE_CODE);
  const reached = SCHEDULER.filter((f) => closure.files.has(f));
  check(
    `the judge's real closure reaches no scheduler file (${reached.join() || 'none'} of ${closure.files.size} files)`,
    reached.length === 0 &&
      closure.files.has('scripts/ci-runner/lease-client.ts') &&
      !closure.capped
  );
  check('and pool.ts is not excused as judge data', !JUDGE_DATA.some((f) => SCHEDULER.includes(f)));
  const named = (text: string): boolean =>
    text
      .split('\n')
      .some((l) => !/^\s*(\/\/|\/?\*)/.test(l) && /\bpool\.[jt]s\b|\.\/pool['"`]/.test(l));
  const naming = [...closure.files].filter(
    (f) => !JUDGE_DATA.includes(f) && named(fs.readFileSync(path.join(REPO_ROOT, f), 'utf8'))
  );
  check(`no judging file names pool.ts by path (${naming.join() || 'none'})`, naming.length === 0);
  check(
    'CONTROL: a spawned path and a dynamic import are seen, a comment is not',
    named("spawnSync(TSX, [path.join(HERE, 'pool.ts')]);") &&
      named("await import('./pool');") &&
      !named("  // the pool in './pool' holds a lease")
  );

  // The real judge files copied to a scratch root: an edit to pool.ts leaves the key alone, and moves it once lease-client.ts imports it, as a type or as a value.
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'trace-receipt-judge-'));
  try {
    for (const f of [...closure.files, SCHEDULER[0]]) {
      fs.mkdirSync(path.dirname(path.join(root, f)), { recursive: true });
      fs.copyFileSync(path.join(REPO_ROOT, f), path.join(root, f));
    }
    const pool = path.join(root, SCHEDULER[0]);
    const client = path.join(root, 'scripts/ci-runner/lease-client.ts');
    const key = (): string =>
      judgeKey({ codeRoot: root, policyRoot: REPO_ROOT, strace: 'fixed' }).key;
    const movesWithPool = (): boolean => {
      const before = key();
      fs.appendFileSync(pool, '// one more scheduler edit\n');
      return key() !== before;
    };
    check('a scheduler edit leaves the judge key alone', !movesWithPool());
    const own = fs.readFileSync(client, 'utf8');
    for (const line of [
      "import { idleDivisor as d } from './pool';",
      "import type { Sched } from './pool';",
    ]) {
      fs.writeFileSync(client, `${line}\n${own}`);
      check(`CONTROL: with \`${line}\` in lease-client.ts the same edit moves it`, movesWithPool());
    }
    fs.writeFileSync(client, own);
    const before = key();
    fs.appendFileSync(path.join(root, 'scripts/ci-runner/lease-view.ts'), '// an edit\n');
    check(
      'CONTROL: an edit to lease-view.ts, which the judge does load, moves it',
      key() !== before
    );
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
}

// The CLI against a fixture repository, through the real trace-honest.ts.
const refusal = traceRefusal();
if (refusal !== undefined) {
  console.log(`FAIL this host cannot trace, so the fixture half cannot run: ${refusal}`);
  failed++;
} else {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'trace-receipt-repo-'));
  try {
    const files: Record<string, string> = {
      'a.txt': 'a',
      'b.txt': 'b',
      'tool.sh': '#!/bin/sh\n',
      '.ci/policy/record-paths.json': `${JSON.stringify({ records: [] })}\n`,
    };
    for (let i = 0; i < 20; i++) files[`filler/f${i}.txt`] = 'x';
    const rows: LockEntry[] = [
      {
        id: 'g:honest',
        run: 'cat a.txt >/dev/null',
        gate: true,
        paths: ['a.txt'],
        pathsOrigin: 'traced',
        leaves: ['tool.sh'],
      },
      // The planted undeclared read: b.txt is read and not declared.
      {
        id: 'g:liar',
        run: 'cat a.txt b.txt >/dev/null',
        gate: true,
        paths: ['a.txt'],
        pathsOrigin: 'traced',
        leaves: ['tool.sh'],
      },
      {
        id: 'g:red',
        run: 'cat a.txt >/dev/null; exit 1',
        gate: true,
        paths: ['a.txt'],
        pathsOrigin: 'traced',
        leaves: ['tool.sh'],
      },
    ];
    files[LOCK_REL] = `${JSON.stringify(rows, null, 2)}\n`;
    for (const [rel, text] of Object.entries(files)) {
      fs.mkdirSync(path.dirname(path.join(dir, rel)), { recursive: true });
      fs.writeFileSync(path.join(dir, rel), text);
    }
    const env = {
      ...process.env,
      GIT_AUTHOR_NAME: 't',
      GIT_AUTHOR_EMAIL: 't@t',
      GIT_COMMITTER_NAME: 't',
      GIT_COMMITTER_EMAIL: 't@t',
    };
    for (const a of [
      ['init', '-q'],
      ['add', '-A'],
      ['commit', '-qm', 'fixture'],
    ])
      spawnSync('git', a, { cwd: dir, env });
    const tsx = path.join(REPO_ROOT, 'node_modules', '.bin', 'tsx');
    const self = path.join(REPO_ROOT, 'scripts', 'ci-runner', 'trace-receipt.ts');
    // The trace refuses below 20 GiB plus the log limit free; the controls fake a roomy disk so they never read the host's real free space.
    const cli = (...a: string[]): { status: number | null; out: string; err: string } =>
      cliFree(String(2 ** 50), ...a);
    const cliFree = (
      free: string,
      ...a: string[]
    ): { status: number | null; out: string; err: string } => {
      const r = spawnSync(tsx, [self, '--root', dir, ...a], {
        encoding: 'utf8',
        env: { ...process.env, TRACE_HONEST_FREE_BYTES: free },
      });
      return { status: r.status, out: r.stdout, err: r.stderr };
    };
    const receiptsFile = path.join(dir, '.git', RECEIPTS_NAME);
    const receipted = (): string[] =>
      fs.existsSync(receiptsFile)
        ? [...foldReceipts(fs.readFileSync(receiptsFile, 'utf8')).keys()].sort(byCode)
        : [];
    const valid = (
      ...extra: string[]
    ): { valid: string[]; stale: Record<string, string | undefined> } =>
      JSON.parse(
        cli('--valid', '--json', ...extra)
          .out.trim()
          .split('\n')
          .pop() ?? '{}'
      );

    const starved = cliFree('1024', '--gate', 'g:honest');
    check(
      `a faked full disk refuses the trace and writes no receipt (rc=${starved.status})`,
      starved.status === 1 &&
        starved.err.includes('refused: free space') &&
        receipted().length === 0
    );
    const honest = cli('--gate', 'g:honest');
    check(
      `CONTROL: the honest gate gets a receipt (rc=${honest.status}) ${honest.status === 0 ? '' : honest.err.slice(-600)}`,
      honest.status === 0 && receipted().join() === 'g:honest'
    );
    const headAt = spawnSync('git', ['-C', dir, 'rev-parse', 'HEAD'], { encoding: 'utf8' });
    check(
      'a seeded receipt names the commit it was traced at',
      foldReceipts(fs.readFileSync(receiptsFile, 'utf8')).get('g:honest')?.readAt ===
        headAt.stdout.trim()
    );
    const liar = cli('--gate', 'g:liar');
    check(
      `a gate with a planted undeclared read gets no receipt (rc=${liar.status})`,
      liar.status === 1 && liar.err.includes('reads b.txt') && receipted().join() === 'g:honest'
    );
    const red = cli('--gate', 'g:red');
    check(
      `a red trace writes no receipt (rc=${red.status})`,
      red.status === 1 && receipted().join() === 'g:honest'
    );
    const killed = cli('--gate', 'g:red', '--tracer', 'kill -9 $$; #');
    check(
      `a killed trace writes no receipt (rc=${killed.status}) ${killed.err.split('\n')[0]}`,
      killed.status === 1 && killed.err.includes('killed') && receipted().join() === 'g:honest'
    );
    const vacuous = cli('--gate', 'g:red', '--tracer', 'echo "trace-honest: OK, 0 traced"; #');
    check(
      `a tracer that exits 0 and judged nothing writes no receipt (rc=${vacuous.status})`,
      vacuous.status === 1 && receipted().join() === 'g:honest'
    );
    const seamCmd = `printf '%s' '${OK_LINE.trim()}'; #`;
    const seam = cli('--gate', 'g:red', '--tracer', seamCmd);
    check(
      `CONTROL: the tracer seam writes a receipt for a clean verdict (rc=${seam.status})`,
      seam.status === 0 && receipted().join() === 'g:honest,g:red'
    );
    const v0 = valid();
    check(
      `CONTROL: --valid matches the real tracer's receipt, and refuses the seam's as another judge (${JSON.stringify(v0)})`,
      v0.valid.join() === 'g:honest' &&
        (v0.stale['g:red'] ?? '').includes('another version of the trace judge')
    );
    const vSeam = valid('--tracer', seamCmd);
    check(
      `CONTROL: --valid under the same seam matches the seam's receipt alone (${JSON.stringify(vSeam)})`,
      vSeam.valid.join() === 'g:red' && 'g:honest' in vSeam.stale
    );
    fs.writeFileSync(path.join(dir, 'tool.sh'), '#!/bin/sh\n# changed\n');
    const v1 = valid();
    check(
      `a leaf file change stales every receipt naming it (${JSON.stringify(v1.stale)})`,
      v1.valid.length === 0 &&
        (v1.stale['g:honest'] ?? '').includes('leaf closure') &&
        (valid('--tracer', seamCmd).stale['g:red'] ?? '').includes('leaf closure')
    );
    fs.writeFileSync(path.join(dir, 'tool.sh'), '#!/bin/sh\n');
    check(
      'CONTROL: the leaf restored, the receipt matches again',
      valid().valid.join() === 'g:honest'
    );
    rows[0].paths = ['a.txt', 'filler/f0.txt'];
    fs.writeFileSync(path.join(dir, LOCK_REL), `${JSON.stringify(rows, null, 2)}\n`);
    const v2 = valid();
    check(
      `a lock entry change stales that receipt (${JSON.stringify(v2.stale)})`,
      v2.valid.length === 0 && (v2.stale['g:honest'] ?? '').includes('lock entry')
    );
    fs.appendFileSync(receiptsFile, 'not json\n');
    const broken = cli('--valid', '--json');
    check(
      `a malformed receipts file exits 1 rather than naming any valid gate (rc=${broken.status})`,
      broken.status === 1 && !broken.out.includes('"valid"')
    );
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

console.log(failed === 0 ? 'trace-receipt tests: OK' : `trace-receipt tests: ${failed} FAILED`);
process.exitCode = failed === 0 ? 0 : 1;
