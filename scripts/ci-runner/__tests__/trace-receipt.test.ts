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
import type { LockEntry } from '../trace-judge';
import {
  byCode,
  canonical,
  fingerprint,
  foldReceipts,
  JUDGE_CODE,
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
    fs.writeFileSync(path.join(jroot, rel), "import { j } from './trace-judge.js';\n");
  }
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
  fs.appendFileSync(path.join(jroot, JUDGE_CODE[0]), '// stricter\n');
  const k1 = key();
  check('a stricter trace-honest.ts moves the judge key', k1 !== k0);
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
