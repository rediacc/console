#!/usr/bin/env node

/**
 * Control harness for check:cli-examples scope: only tracked files are scanned, and signed plan boxes are records.
 *
 * Run: npx tsx scripts/__tests__/tracked-scope.control.ts
 */

import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { isPlanRecordFile, maskPlanBoxes } from '../lib/corrected-box';
import { onlyTracked, trackedFiles } from '../lib/tracked-files';
import { resetTrackedCache, staticPrefix, trackedGlob } from '../lib/tracked-glob';

let failed = 0;
function check(label: string, ok: boolean): void {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${label}`);
  if (!ok) failed++;
}

const BAD = 'rdc backup restore <ref>';
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tracked-scope-'));
try {
  const git = (...a: string[]) =>
    execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', ...a], { cwd: dir });
  git('init', '-q');
  fs.mkdirSync(path.join(dir, 'docs'));
  fs.writeFileSync(path.join(dir, 'docs', 'tracked.md'), `\`${BAD}\`\n`);
  fs.writeFileSync(path.join(dir, 'docs', 'scratch.md'), `\`${BAD}\`\n`);
  git('add', 'docs/tracked.md');
  const tracked = trackedFiles(dir);
  const onDisk = ['docs/tracked.md', 'docs/scratch.md'];
  const kept = onlyTracked(onDisk, tracked);
  check(
    'CONTROL: a tracked doc with a bad example is still in the scan',
    kept.includes('docs/tracked.md')
  );
  check(
    'an untracked file carrying a bad example is not in the scan',
    !kept.includes('docs/scratch.md')
  );
  const empty = fs.mkdtempSync(path.join(os.tmpdir(), 'tracked-scope-empty-'));
  try {
    execFileSync('git', ['init', '-q'], { cwd: empty });
    let threw = false;
    try {
      trackedFiles(empty);
    } catch {
      threw = true;
    }
    check('zero tracked files is a failure, not a pass', threw);
  } finally {
    fs.rmSync(empty, { recursive: true, force: true });
  }
} finally {
  fs.rmSync(dir, { recursive: true, force: true });
}

// trackedGlob: the shared glob every converted gate goes through.
{
  const repo = fs.mkdtempSync(path.join(os.tmpdir(), 'tracked-glob-'));
  try {
    const git = (...a: string[]) =>
      execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', ...a], { cwd: repo });
    git('init', '-q');
    fs.mkdirSync(path.join(repo, 'src'));
    fs.writeFileSync(path.join(repo, 'src', 'kept.ts'), 'export const a = 1;\n');
    fs.writeFileSync(path.join(repo, 'src', 'scratch.ts'), 'export const b = 2;\n');
    git('add', 'src/kept.ts');
    const rel = trackedGlob('src/**/*.ts', { root: repo, cwd: repo });
    check('CONTROL: trackedGlob keeps a tracked file (relative)', rel.join(',') === 'src/kept.ts');
    const abs = trackedGlob(`${repo}/src/**/*.ts`, { root: repo }).map((f) =>
      path.relative(repo, f)
    );
    check(
      'trackedGlob drops an untracked file (absolute pattern, no cwd)',
      abs.join(',') === 'src/kept.ts'
    );
    const sub = trackedGlob('**/*.ts', { root: repo, cwd: path.join(repo, 'src'), absolute: true });
    check(
      'trackedGlob resolves a cwd below the root',
      sub.length === 1 && sub[0].endsWith('kept.ts')
    );
    check(
      'a staged file becomes visible',
      (git('add', 'src/scratch.ts'),
      resetTrackedCache(),
      trackedGlob('src/**/*.ts', { root: repo, cwd: repo }).length === 2)
    );
    const fx = trackedGlob('src/**/*.ts', { root: repo, cwd: repo, fixture: true });
    check('fixture: true returns the raw glob', fx.length === 2);
  } finally {
    fs.rmSync(repo, { recursive: true, force: true });
  }
}

// A glob opens only the submodules it can reach: a gate globbing src/ must not read a
// restricted submodule (private/ai-lab), or every CI job running it needs that checkout.
{
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'tracked-sub-'));
  try {
    const run = (cwd: string, ...a: string[]) =>
      execFileSync(
        'git',
        ['-c', 'user.name=t', '-c', 'user.email=t@t', '-c', 'protocol.file.allow=always', ...a],
        { cwd, stdio: 'pipe' }
      );
    const lib = path.join(tmp, 'lib');
    fs.mkdirSync(lib);
    run(lib, 'init', '-q');
    fs.writeFileSync(path.join(lib, 'inner.ts'), 'export const c = 3;\n');
    run(lib, 'add', 'inner.ts');
    run(lib, 'commit', '-qm', 'lib');
    const repo = path.join(tmp, 'repo');
    fs.mkdirSync(path.join(repo, 'src'), { recursive: true });
    run(repo, 'init', '-q');
    fs.writeFileSync(path.join(repo, 'src', 'kept.ts'), 'export const a = 1;\n');
    run(repo, 'add', 'src/kept.ts');
    run(repo, 'submodule', 'add', '-q', lib, 'mods/open');
    run(repo, 'submodule', 'add', '-q', lib, 'mods/locked');
    resetTrackedCache();
    check(
      'CONTROL: a glob that reaches a submodule still lists its files',
      trackedGlob('mods/open/**/*.ts', { root: repo, cwd: repo }).join(',') === 'mods/open/inner.ts'
    );
    // Break one submodule: any read of it now fails, so a read that should not happen shows.
    fs.writeFileSync(path.join(repo, 'mods', 'locked', '.git'), 'gitdir: /nonexistent/gitdir\n');
    resetTrackedCache();
    let outOfScope = '';
    try {
      outOfScope = trackedGlob('src/**/*.ts', { root: repo, cwd: repo }).join(',');
    } catch (e) {
      outOfScope = `threw: ${(e as Error).message.split('\n')[0]}`;
    }
    check(
      `a glob under src/ does not open a submodule it cannot reach (got ${outOfScope})`,
      outOfScope === 'src/kept.ts'
    );
    resetTrackedCache();
    let reached = false;
    try {
      trackedGlob('mods/**/*.ts', { root: repo, cwd: repo });
    } catch {
      reached = true;
    }
    check('CONTROL: a glob over mods/ does open the broken submodule', reached);
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
  check(
    'staticPrefix stops at the first magic segment',
    staticPrefix('a/b/**/*.ts', '/r', '/r') === 'a/b'
  );
  check('staticPrefix of a root-wide glob is empty', staticPrefix('**/*.ts', '/r', '/r') === '');
  check(
    'staticPrefix resolves a cwd below the root',
    staticPrefix('*.ts', '/r', '/r/x/y') === 'x/y'
  );
  check(
    'staticPrefix of an absolute pattern',
    staticPrefix('/r/p/{a,b}/*.ts', '/r', '/r/q') === 'p'
  );
  check(
    'staticPrefix of a literal file is the file',
    staticPrefix('p/a.ts', '/r', '/r') === 'p/a.ts'
  );
  check(
    'staticPrefix outside the root reaches everything',
    staticPrefix('/elsewhere/*.ts', '/r', '/r') === ''
  );
}

const plan = [
  'Prose naming `' + BAD + '` stays scanned.',
  '- [x] N1 box naming `' + BAD + '`',
  '  continuation `' + BAD + '`',
  '    (ticked) t by me: done',
  '  (corrected ASKED:2026-12-02T10:15Z) `' + BAD + '`',
  '',
  'More prose `' + BAD + '`',
  '- [ ] N2 next',
].join('\n');
const m = maskPlanBoxes(plan).split('\n');
check('CONTROL: prose outside a box is kept', m[0].includes(BAD) && m[6].includes(BAD));
check(
  'the box line, continuation, tick and correction lines are blanked',
  m.slice(1, 5).every((l) => l === '')
);
check('line count is unchanged', m.length === plan.split('\n').length);
check(
  'only plan files under agent/plans are record files',
  isPlanRecordFile('agent/plans/PLAN-x.md')
);
check('CONTROL: docs are not record files', !isPlanRecordFile('docs/PLAN-x.md'));
check(
  'CONTROL: a nested agent note is not a record file',
  !isPlanRecordFile('agent/abc/PLAN-x.md')
);

if (failed > 0) {
  console.error(`tracked-scope control: ${failed} case(s) failed`);
  process.exit(1);
}
console.log('tracked-scope control: all cases passed');
