/**
 * Controls for the preview builder's floors in scripts/gates/check-builder-env-contract.ts.
 *
 *   npx tsx scripts/gates/__tests__/check-builder-env-contract.test.ts
 *
 * Run with tsx, not vitest: the repository root's vitest.config.mjs refuses every root run by design.
 *
 * The gate derives its root from its own location, so the harness copies the gate and the files it reads into a temp tree
 * and runs it there. The floors for the preview pair sit at the real counts (5 exports, 3 reads), so one lost export or
 * one lost read must be a refusal:
 *   control    the unmodified copy raises no floor refusal
 *   read floor the builder with one `KEYS` row dropped is refused as "yielded only 2 environment read(s)"
 *   export floor the step with one exported name dropped is refused as "yielded only 4 exported env name(s)"
 */
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';

const REPO = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
const COPIED = [
  'scripts/gates/check-builder-env-contract.ts',
  'scripts/gates/lib/gate-problems.ts',
  '.github/workflows/cd-deploy-account.yml',
  '.github/workflows/cd-deploy-worker.yml',
  '.github/workflows/ci.yml',
  '.ci/rediacc_ci/deploy/set_account_worker_secrets.py',
  '.ci/rediacc_ci/deploy/set_www_worker_secrets.py',
  '.ci/rediacc_ci/deploy/preview_keys.py',
];
const BUILDER = '.ci/rediacc_ci/deploy/preview_keys.py';
const WORKFLOW = '.github/workflows/ci.yml';
const STEP = 'Generate and set preview worker secrets';

let failures = 0;
function check(label: string, ok: boolean, detail = ''): void {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${label}${ok ? '' : `\n${detail}`}`);
  if (!ok) failures++;
}

function runGate(mutate: (root: string) => void): { rc: number; out: string } {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'builder-env-contract-'));
  try {
    for (const rel of COPIED) {
      fs.mkdirSync(path.dirname(path.join(root, rel)), { recursive: true });
      fs.copyFileSync(path.join(REPO, rel), path.join(root, rel));
    }
    mutate(root);
    const r = spawnSync('npx', ['tsx', path.join(root, COPIED[0])], {
      cwd: REPO,
      encoding: 'utf8',
    });
    return { rc: r.status ?? -1, out: `${r.stdout}${r.stderr}` };
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
}

function edit(root: string, rel: string, fn: (text: string) => string): void {
  const file = path.join(root, rel);
  const before = fs.readFileSync(file, 'utf8');
  const after = fn(before);
  if (after === before) throw new Error(`mutation changed nothing in ${rel}`);
  // tree-write: safe every caller passes the mkdtemp copy of the tree the harness builds, never the checkout
  fs.writeFileSync(file, after);
}

const control = runGate(() => undefined);
check(
  'control: the unmodified copy passes and raises no floor refusal',
  control.rc === 0 && !/yielded only/.test(control.out),
  `rc=${control.rc}\n${control.out}`
);

const reads = runGate((root) =>
  edit(root, BUILDER, (t) => t.replace(/^ {4}\("ROOT_EMAIL", "root_email"\),\n/m, ''))
);
check(
  'read floor: a builder that dropped one read is refused',
  reads.rc === 1 &&
    /preview_keys\.py: yielded only 2 environment read\(s\), floor is 3/.test(reads.out),
  `rc=${reads.rc}\n${reads.out}`
);

const exportsRun = runGate((root) =>
  edit(root, WORKFLOW, (t) => {
    const start = t.indexOf(`- name: ${STEP}`);
    if (start < 0) throw new Error(`step ${STEP} not found`);
    const end = t.indexOf('\n      - name:', start + 1);
    const block = t.slice(start, end < 0 ? undefined : end);
    const next = block.replace(/^ {10}ROOT_EMAIL:.*\n/m, '');
    return t.slice(0, start) + next + (end < 0 ? '' : t.slice(end));
  })
);
check(
  'export floor: a step that dropped one export is refused',
  exportsRun.rc === 1 && /yielded only 4 exported env name\(s\), floor is 5/.test(exportsRun.out),
  `rc=${exportsRun.rc}\n${exportsRun.out}`
);

if (failures > 0) {
  console.error(`${failures} control(s) failed`);
  process.exit(1);
}
console.log('builder env contract floors: all controls hold');
