/**
 * Controls for scripts/ci-runner/trace-receipt.ts (run with `npx tsx`).
 *
 * Pure halves first: judgeTrace in every direction (clean, red, killed by signal, killed by rc, vacuous), the fingerprint moving on a lock-entry change and a leaf-closure change and holding on an unrelated change, foldReceipts refusing a malformed row. Then the CLI against a fixture repository through the real trace-honest.ts under strace: an honest gate gets a receipt, a gate with a planted undeclared read gets none, a red gate gets none, a killed and a vacuous tracer get none (the `--tracer` seam), and `--valid` drops a receipt once its lock entry or a leaf file changes.
 */
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import process from 'node:process';
import { LOCK_REL, REPO_ROOT, traceRefusal } from '../path-trace';
import {
  byCode,
  canonical,
  fingerprint,
  foldReceipts,
  judgeTrace,
  RECEIPTS_NAME,
  validity,
  type Receipt,
} from '../trace-receipt';
import type { LockEntry } from '../trace-judge';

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
    v: 1,
    gate: 'g',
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
  const v = validity(folded, new Map([['g', entry]]), () => fp0);
  check('a matching receipt is valid', v.valid.join() === 'g');
  const gone = validity(folded, new Map(), () => fp0);
  check('a gate gone from the lock is stale', gone.valid.length === 0 && 'g' in gone.stale);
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
    const cli = (...a: string[]): { status: number | null; out: string; err: string } => {
      const r = spawnSync(tsx, [self, '--root', dir, ...a], { encoding: 'utf8' });
      return { status: r.status, out: r.stdout, err: r.stderr };
    };
    const receiptsFile = path.join(dir, '.git', RECEIPTS_NAME);
    const receipted = (): string[] =>
      fs.existsSync(receiptsFile)
        ? [...foldReceipts(fs.readFileSync(receiptsFile, 'utf8')).keys()].sort(byCode)
        : [];
    const valid = (): { valid: string[]; stale: Record<string, string | undefined> } =>
      JSON.parse(cli('--valid', '--json').out.trim().split('\n').pop() ?? '{}');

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
    const seam = cli('--gate', 'g:red', '--tracer', `printf '%s' '${OK_LINE.trim()}'; #`);
    check(
      `CONTROL: the tracer seam writes a receipt for a clean verdict (rc=${seam.status})`,
      seam.status === 0 && receipted().join() === 'g:honest,g:red'
    );
    const v0 = valid();
    check(
      `--valid names both receipts (${v0.valid.join(',')})`,
      v0.valid.join() === 'g:honest,g:red'
    );
    fs.writeFileSync(path.join(dir, 'tool.sh'), '#!/bin/sh\n# changed\n');
    const v1 = valid();
    check(
      `a leaf file change stales every receipt naming it (${JSON.stringify(v1.stale)})`,
      v1.valid.length === 0 && (v1.stale['g:honest'] ?? '').includes('leaf closure')
    );
    fs.writeFileSync(path.join(dir, 'tool.sh'), '#!/bin/sh\n');
    check(
      'CONTROL: the leaf restored, both match again',
      valid().valid.join() === 'g:honest,g:red'
    );
    rows[0].paths = ['a.txt', 'filler/f0.txt'];
    fs.writeFileSync(path.join(dir, LOCK_REL), `${JSON.stringify(rows, null, 2)}\n`);
    const v2 = valid();
    check(
      `a lock entry change stales that receipt alone (${JSON.stringify(v2.stale)})`,
      v2.valid.join() === 'g:red' && (v2.stale['g:honest'] ?? '').includes('lock entry')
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
