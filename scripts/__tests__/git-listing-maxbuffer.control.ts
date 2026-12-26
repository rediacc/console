/**
 * Controls for whole-tree git listings read through a child process. `git ls-files` on this tree prints just over
 * 1 MiB, Node's default execFileSync/spawnSync maxBuffer, so a call without an explicit maxBuffer crashes with
 * `spawnSync git ENOBUFS`. Three legs:
 *
 *   1. CONTROL: the default buffer really fails on a 2 MiB listing (without it the other legs prove nothing).
 *   2. BEHAVIOUR: a fixed gate (check-typecheck-scope-coverage) run with a fake `git` that prints a 2 MiB listing
 *      does not die with ENOBUFS.
 *   3. SWEEP: every execFileSync/spawnSync/execSync of git that lists or greps the tree, under scripts/ and .ci/ (this file excepted, as its own plants quote the calls),
 *      names a maxBuffer.
 *
 *   npx tsx scripts/__tests__/git-listing-maxbuffer.control.ts
 */
import { execFileSync, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import process from 'node:process';

const ROOT = path.resolve(import.meta.dirname, '../..');
let bad = 0;
function check(ok: boolean, what: string): void {
  console.log(`${ok ? 'PASS' : 'FAIL'} ${what}`);
  if (!ok) bad += 1;
}

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'git-maxbuffer-'));
try {
  const bin = path.join(tmp, 'bin');
  fs.mkdirSync(bin);
  const realGit = execFileSync('which', ['git'], { encoding: 'utf8' }).trim();
  // ls-files prints ~2 MiB of paths; every other subcommand is the real git.
  fs.writeFileSync(
    path.join(bin, 'git'),
    `#!/bin/sh\ncase " $* " in *" ls-files "*) i=0; while [ $i -lt 30000 ]; do echo "packages/fake/dir/some/long/path/segment/file-$i.ts-padding-padding-padding"; i=$((i+1)); done ;; *) exec ${realGit} "$@" ;; esac\n`,
    { mode: 0o755 }
  );
  const env = { ...process.env, PATH: `${bin}${path.delimiter}${process.env.PATH ?? ''}` };

  // 1. CONTROL: the default buffer fails on the fake listing, an explicit one passes.
  const defaultRun = spawnSync('git', ['ls-files'], { env, encoding: 'utf8' });
  check(
    String(defaultRun.error?.message ?? '').includes('ENOBUFS'),
    'CONTROL: the default maxBuffer fails with ENOBUFS on a 2 MiB listing'
  );
  const bigRun = spawnSync('git', ['ls-files'], {
    env,
    encoding: 'utf8',
    maxBuffer: 256 * 1024 * 1024,
  });
  check(
    bigRun.error === undefined && bigRun.stdout.length > 1024 * 1024,
    'CONTROL: maxBuffer 256 MiB reads the whole 2 MiB listing'
  );

  // 2. BEHAVIOUR: the fixed gate survives the big listing (it may be red for its own findings, never a crash).
  const gate = spawnSync(
    path.join(ROOT, 'node_modules/.bin/tsx'),
    [path.join(ROOT, 'scripts/gates/check-typecheck-scope-coverage.ts')],
    { cwd: ROOT, env, encoding: 'utf8', maxBuffer: 256 * 1024 * 1024 }
  );
  check(
    !`${gate.stdout}${gate.stderr}`.includes('ENOBUFS'),
    `check-typecheck-scope-coverage survives a 2 MiB git listing (rc=${gate.status})`
  );

  // 3. SWEEP: no whole-tree git listing without a maxBuffer.
  const tracked = execFileSync('git', ['-C', ROOT, 'ls-files', '--', 'scripts', '.ci'], {
    encoding: 'utf8',
    maxBuffer: 256 * 1024 * 1024,
  })
    .split('\n')
    .filter(
      (f) =>
        /\.(ts|mjs|js|cjs)$/.test(f) && f !== 'scripts/__tests__/git-listing-maxbuffer.control.ts'
    );
  // 375 script files measured 2026-12-06; an empty or collapsed listing would pass the sweep with nothing read.
  const MIN_SWEPT_SCRIPTS = 200;
  check(
    tracked.length >= MIN_SWEPT_SCRIPTS,
    `the sweep reads ${tracked.length} script file(s), floor ${MIN_SWEPT_SCRIPTS} (below it the sweep is VACUOUS)`
  );
  const call = /\b(execFileSync|spawnSync|execSync)\(/g;
  const listing = /\bls-files\b|\bls-tree\b|'grep'/;
  const offendersIn = (rel: string, src: string): string[] => {
    const found: string[] = [];
    for (const m of src.matchAll(call)) {
      let depth = 1;
      let j = m.index + m[0].length;
      while (depth > 0 && j < src.length) {
        const c = src[j++];
        if (c === '(' || c === '[' || c === '{') depth++;
        else if (c === ')' || c === ']' || c === '}') depth--;
      }
      const body = src.slice(m.index, j);
      if (!/^\w+\(\s*['`]git\b/.test(body)) continue;
      if (!listing.test(body)) continue;
      // A call quoted inside a string or comment is prose about the command, not the command.
      if (/["'`]\s*$/.test(src.slice(Math.max(0, m.index - 2), m.index))) continue;
      if (!body.includes('maxBuffer')) {
        found.push(`${rel}:${src.slice(0, m.index).split('\n').length}`);
      }
    }
    return found;
  };
  // The sweep reads tracked test files too: a planted unbuffered listing under __tests__ is found, a buffered one is not.
  check(
    offendersIn('scripts/__tests__/x.control.ts', "execFileSync('git', ['ls-files']);").length ===
      1 &&
      offendersIn(
        'scripts/__tests__/x.control.ts',
        "execFileSync('git', ['ls-files'], { maxBuffer: 1 });"
      ).length === 0,
    'CONTROL: the sweep flags an unbuffered listing in a __tests__ file and passes a buffered one'
  );
  const offenders: string[] = [];
  for (const rel of tracked) {
    const abs = path.join(ROOT, rel);
    if (!fs.existsSync(abs)) continue;
    offenders.push(...offendersIn(rel, fs.readFileSync(abs, 'utf8')));
  }
  check(
    offenders.length === 0,
    offenders.length === 0
      ? 'every git listing call in scripts/ and .ci/ sets maxBuffer'
      : `git listing calls without maxBuffer: ${offenders.join(', ')}`
  );
} finally {
  fs.rmSync(tmp, { recursive: true, force: true });
}
console.log(bad === 0 ? 'git-listing-maxbuffer controls: all passed' : `${bad} failed`);
process.exit(bad === 0 ? 0 : 1);
