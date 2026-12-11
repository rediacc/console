/**
 * Controls for scripts/ci-runner/verify-changed.ts planSteps (run with `npx tsx`).
 *
 * Each case plans a change set against a fake file system, so no real file is read. The cases: a `.ts` file with a sibling test, a `.py` file, a file with no test, a package-less file, a www file, a scripts file, a tsconfig or package.json edit, and the closing summary (FAILED, PARTIAL for a skipped step, OK).
 * Wired into `npm run check:ci-runner-selftest`, which runs this file after the runner's own selftest.
 */
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import process from 'node:process';
import {
  changedFiles,
  leaseBase,
  planSteps,
  pytestCommand,
  resolveBase,
  siblingTest,
  summarize,
} from '../verify-changed';

let failed = 0;
function check(name: string, ok: boolean): void {
  console.log(`${ok ? 'PASS' : 'FAIL'} ${name}`);
  if (!ok) failed++;
}

// The fake tree's paths are composed from real directories: written whole they read as claims about this repository to check:ci-paths-exist, which reports every one as dead.
const PKG_CLI = 'packages/cli';
const SCRIPTS = 'scripts';
const CLI = `${PKG_CLI}/src`;
const WWW = 'packages/www/src';
const FS = new Set([
  `${CLI}/a.ts`,
  `${CLI}/__tests__/a.test.ts`,
  `${CLI}/b.ts`,
  `${WWW}/w.ts`,
  'tools/x.ts',
  'tools/x.txt',
  'scripts/ci-runner/c.ts',
]);
const exists = (p: string): boolean => FS.has(p);
const kinds = (files: string[]): string[] => planSteps(files, exists).map((s) => s.kind);
const labels = (files: string[]): string[] => planSteps(files, exists).map((s) => s.label);

check(
  'sibling lookup finds __tests__/<name>.test.ts',
  siblingTest(`${CLI}/a.ts`, exists) === `${CLI}/__tests__/a.test.ts`
);

const ts = planSteps([`${CLI}/a.ts`], exists);
check(
  'ts with sibling: vitest runs the sibling, then one typecheck',
  ts.length === 2 &&
    ts[0].kind === 'vitest' &&
    ts[0].label.includes('src/__tests__/a.test.ts') &&
    !ts[0].label.includes('related') &&
    ts[1].kind === 'typecheck' &&
    ts[1].label === 'typecheck packages/cli/tsconfig.test.json'
);

check(
  'py file: one pytest step, no typecheck',
  JSON.stringify(kinds(['.ci/rediacc_ci/x.py'])) === JSON.stringify(['pytest'])
);

const none = planSteps([`${CLI}/b.ts`], exists);
check(
  'ts with no test: vitest related fallback, never a bare run',
  none[0]?.kind === 'vitest' && none[0].label.startsWith('vitest related packages/cli')
);

check('package with no vitest and no project (www): no step', kinds([`${WWW}/w.ts`]).length === 0);

check('package-less file: no step at all', kinds(['tools/x.ts', 'tools/x.txt']).length === 0);

check(
  'scripts file: typecheck of scripts/tsconfig.json, no vitest',
  JSON.stringify(labels(['scripts/ci-runner/c.ts'])) ===
    JSON.stringify(['typecheck scripts/tsconfig.json'])
);

check(
  'tsconfig edit in a project: typecheck of that project, no vitest',
  JSON.stringify(labels([`${PKG_CLI}/tsconfig.test.json`])) ===
    JSON.stringify(['typecheck packages/cli/tsconfig.test.json'])
);

check(
  'package.json edit in a project: typecheck of that project',
  JSON.stringify(labels([`${SCRIPTS}/package.json`])) ===
    JSON.stringify(['typecheck scripts/tsconfig.json'])
);

check('summary: all ran and passed is OK rc 0', summarize([{ rc: 0 }]).line === 'verify: OK');
check(
  'summary: a skipped step is PARTIAL, never OK',
  summarize([{ rc: 0 }, { rc: 0, skipped: true }]).line.startsWith('verify: PARTIAL') &&
    summarize([{ rc: 0, skipped: true }]).rc === 0
);
check(
  'summary: every step skipped ran nothing, so NOTHING RAN rc 1, never green',
  summarize([{ rc: 0, skipped: true }]).line.startsWith('verify: NOTHING RAN') &&
    summarize([{ rc: 0, skipped: true }]).rc === 1 &&
    summarize([{ rc: 0, skipped: true }, { rc: 0, skipped: true }]).rc === 1
);
check(
  'pytest command: the repo uv-tools pytest when present, python3 -m pytest when absent',
  pytestCommand(['t.py'], REPO_ROOT, () => true).cmd.endsWith('uv-tools/bin/pytest') &&
    pytestCommand(['t.py'], REPO_ROOT, () => false).cmd === 'python3'
);
check(
  'summary: a failed step is FAILED rc 1 even beside a skipped one',
  summarize([{ rc: 1 }, { rc: 0, skipped: true }]).line === 'verify: FAILED (1 step(s))' &&
    summarize([{ rc: 1 }]).rc === 1
);

// A fixture repo with a real submodule at private/account: the change set must name the files changed inside it, not the gitlink.
const SUB = 'private/account';
const SUB_FILE = `${SUB}/src/x.ts`;
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'verify-changed-'));
const sh = (cwd: string, ...args: string[]): void => {
  const r = spawnSync('git', ['-c', 'protocol.file.allow=always', ...args], {
    cwd,
    encoding: 'utf8',
    env: {
      ...process.env,
      GIT_AUTHOR_NAME: 't',
      GIT_AUTHOR_EMAIL: 't@t',
      GIT_COMMITTER_NAME: 't',
      GIT_COMMITTER_EMAIL: 't@t',
    },
  });
  if (r.status !== 0) throw new Error(`git ${args.join(' ')}: ${r.stderr}`);
};
try {
  const subSrc = path.join(tmp, 'subsrc');
  const parent = path.join(tmp, 'parent');
  fs.mkdirSync(path.join(subSrc, 'src'), { recursive: true });
  sh(subSrc, 'init', '-q');
  fs.writeFileSync(path.join(subSrc, 'src', 'x.ts'), 'export const a = 1;\n');
  sh(subSrc, 'add', '.');
  sh(subSrc, 'commit', '-q', '-m', 'init');
  fs.mkdirSync(parent);
  sh(parent, 'init', '-q');
  fs.writeFileSync(path.join(parent, 'README'), 'x\n');
  sh(parent, 'add', '.');
  sh(parent, 'commit', '-q', '-m', 'init');
  sh(parent, 'submodule', 'add', '-q', subSrc, SUB);
  sh(parent, 'commit', '-q', '-m', 'add submodule');
  const subDir = path.join(parent, SUB);

  check('submodule untouched: no changed file', changedFiles(undefined, parent).length === 0);

  fs.writeFileSync(path.join(subDir, 'src', 'x.ts'), 'export const a = 2;\n');
  check(
    'submodule dirty: the changed file inside it is named, not the gitlink',
    JSON.stringify(changedFiles(undefined, parent)) === JSON.stringify([SUB_FILE])
  );
  check(
    'submodule dirty: the file maps to a typecheck step (not VACUOUS)',
    planSteps(changedFiles(undefined, parent), () => true).length > 0
  );
  check(
    'control: the bare gitlink path maps to no step (the old VACUOUS shape)',
    planSteps([SUB], () => true).length === 0
  );

  sh(subDir, 'commit', '-q', '-am', 'sub change');
  fs.writeFileSync(path.join(subDir, 'src', 'y.ts'), 'export const b = 1;\n');
  check(
    'submodule committed plus untracked: both files named',
    JSON.stringify(changedFiles(undefined, parent)) ===
      JSON.stringify([SUB_FILE, `${SUB}/src/y.ts`])
  );

  // A lease whose main checkout was reset onto a different line: the lease's own change set must not include what the main checkout moved on from.
  fs.writeFileSync(path.join(parent, 'policy.json'), '1\n');
  sh(parent, 'add', '.');
  sh(parent, 'commit', '-q', '-m', 'policy');
  const leaseTip = spawnSync('git', ['rev-parse', 'HEAD'], {
    cwd: parent,
    encoding: 'utf8',
  }).stdout.trim();
  const lease = path.join(tmp, 'agent-leasetest');
  sh(parent, 'worktree', 'add', '-q', '--detach', lease, leaseTip);
  sh(parent, 'reset', '-q', '--hard', 'HEAD~1');
  fs.writeFileSync(path.join(parent, 'other.txt'), 'y\n');
  sh(parent, 'add', '.');
  sh(parent, 'commit', '-q', '-m', 'main moved on');
  fs.writeFileSync(path.join(lease, 'mine.txt'), 'z\n');
  check(
    'control: without a lease record the diverged main checkout makes an unchanged file read as changed',
    changedFiles(undefined, lease).includes('policy.json')
  );
  const records = path.join(parent, '.git', 'rediacc-worktrees');
  fs.mkdirSync(records, { recursive: true });
  fs.writeFileSync(
    path.join(records, 'agent-leasetest.json'),
    JSON.stringify({ id: 'agent-leasetest', base: { '.': leaseTip } })
  );
  check(
    'lease with a record: only the lease own change counts, the base is the commit it was cut at',
    JSON.stringify(changedFiles(undefined, lease)) === JSON.stringify(['mine.txt'])
  );
  // Reviews e609e670.2 and 55313fc8.1: a record that exists but is corrupt, or names no commit, stops the run instead of falling back to the merge-base.
  // `pattern` scopes the throw to the lease-record error, so an unrelated failure (a git error) does not pass (review fdafb2f5.2, fdafb2f5.3).
  const throws = (fn: () => unknown, pattern: RegExp): boolean => {
    try {
      fn();
      return false;
    } catch (err) {
      return pattern.test((err as Error).message);
    }
  };
  const record = path.join(records, 'agent-leasetest.json');
  fs.writeFileSync(record, '{not json');
  check(
    'a corrupt lease record throws, never falls back to the merge-base',
    throws(
      () => changedFiles(undefined, lease),
      /lease record .*agent-leasetest\.json cannot be read/
    )
  );
  fs.writeFileSync(record, JSON.stringify({ id: 'agent-leasetest', base: { '.': 'not-a-sha' } }));
  check(
    'a lease record whose base is no object name throws',
    throws(
      () => changedFiles(undefined, lease),
      /lease record .*agent-leasetest\.json holds no base commit/
    )
  );
  // A dangling symlink is a record that cannot be read, not an absent one (review fdafb2f5.1).
  fs.rmSync(record);
  fs.symlinkSync(path.join(tmp, 'nowhere.json'), record);
  check(
    'a dangling-symlink lease record throws, never reads as absent',
    throws(() => leaseBase(path.join(parent, '.git'), lease), /cannot be read/)
  );
  fs.rmSync(record);
  check('an absent lease record reads no base', leaseBase(path.join(parent, '.git'), lease) === '');
  const sha256 = 'a'.repeat(64);
  fs.writeFileSync(record, JSON.stringify({ id: 'agent-leasetest', base: { '.': sha256 } }));
  check('a SHA-256 object name is a base', leaseBase(path.join(parent, '.git'), lease) === sha256);
  // A regular file where the records directory belongs (ENOTDIR) is a broken layout, not an absent record (review 9a91e5dd.1).
  const flatCommon = path.join(tmp, 'flat-common');
  fs.mkdirSync(flatCommon);
  fs.writeFileSync(path.join(flatCommon, 'rediacc-worktrees'), 'not a directory');
  check(
    'a records path that is a regular file throws, never reads as absent',
    throws(() => leaseBase(flatCommon, lease), /cannot be read: .*ENOTDIR/)
  );
  // A lease with no explicit base reads its own record, the same ref the pytest selector must get.
  const rec = path.join(parent, '.git', 'rediacc-worktrees');
  fs.mkdirSync(rec, { recursive: true });
  const head = sh2(parent, 'rev-parse', 'HEAD');
  fs.writeFileSync(path.join(rec, `${path.basename(lease)}.json`), JSON.stringify({ base: { '.': head } }));
  check('resolveBase: a lease with no --base resolves its record base', resolveBase(undefined, lease) === head);
  check('resolveBase: an explicit --base wins', resolveBase('abc', lease) === 'abc');
  check('pytest command: a lease drops addopts', pytestCommand(['t.py'], lease, () => false).args.includes('addopts='));
} finally {
  fs.rmSync(tmp, { recursive: true, force: true });
}

process.exit(failed === 0 ? 0 : 1);
