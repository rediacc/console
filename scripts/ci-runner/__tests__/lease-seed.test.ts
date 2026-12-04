/**
 * Controls for scripts/ci-runner/lease-seed.ts rewriteDirPrefix (run with `npx tsx`), the rewrite that points a copied typecheck stamp at the lease (reviews 3f69305a.1 and .3).
 *
 * The cases: a plain checkout path, a path holding a backslash and a double quote (JSON-escaped in the stamp), a longer directory that only ends in the checkout path, a `$` in the replacement, a tsbuildinfo relative prefix, and controls that a plain path and a different path behave.
 */
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import process from 'node:process';
import { syncDependencies } from '../quick-clone';
import { rewriteDirPrefix, rewriteRelativePrefix } from '../lease-seed';

let failed = 0;
function check(name: string, ok: boolean): void {
  console.log(`${ok ? 'PASS' : 'FAIL'} ${name}`);
  if (!ok) failed++;
}

const stamp = (...paths: string[]): string => JSON.stringify({ inputs: paths });

check(
  'a plain checkout path is rewritten in keys and in an argument',
  rewriteDirPrefix(
    stamp('/w/main/a.ts', '--tsBuildInfoFile=/w/main/x.tsbuildinfo'),
    '/w/main',
    '/w/lease'
  ) === stamp('/w/lease/a.ts', '--tsBuildInfoFile=/w/lease/x.tsbuildinfo')
);

const odd = '/w/odd"dir\\here';
check(
  'a path with a double quote and a backslash is matched in its JSON-escaped form',
  rewriteDirPrefix(stamp(`${odd}/a.ts`), odd, '/w/lease') === stamp('/w/lease/a.ts')
);
// Control: a path with no escaped character takes the same route and still rewrites, so the assertion above is not satisfied by a rewrite that matches everything.
check(
  'control: a plain path is rewritten through the same escaped route',
  rewriteDirPrefix(stamp('/w/main/a.ts'), '/w/main', '/w/lease') === stamp('/w/lease/a.ts')
);
check(
  'control: a different path is left in place',
  rewriteDirPrefix(stamp(`${odd}/a.ts`), '/w/other', '/w/lease') === stamp(`${odd}/a.ts`)
);

const relOdd = '../od"d\\main';
check(
  'a tsbuildinfo relative prefix with a quote and a backslash is rewritten in its JSON-escaped form',
  rewriteRelativePrefix(stamp(`${relOdd}/a.ts`), relOdd, '../lease') === stamp('../lease/a.ts')
);
check(
  'control: a relative prefix that does not start at a quote is left alone',
  rewriteRelativePrefix(stamp(`x${relOdd}/a.ts`), relOdd, '../lease') === stamp(`x${relOdd}/a.ts`)
);

check(
  'a directory that only ends in the checkout path is left alone',
  rewriteDirPrefix(stamp('/other/w/main/a.ts', '/w/main2/a.ts'), '/w/main', '/w/lease') ===
    stamp('/other/w/main/a.ts', '/w/main2/a.ts')
);

check(
  'a dollar sign in the lease path is written as it is',
  rewriteDirPrefix(stamp('/w/main/a.ts'), '/w/main', '/w/$&lease') === stamp('/w/$&lease/a.ts')
);

// Two seeds against a live install that differs from the lockfile: one real install, the second hard-links from the shared copy.
{
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'lease-deps-'));
  const git = (cwd: string, ...args: string[]): string => {
    const r = spawnSync('git', args, { cwd, encoding: 'utf8' });
    if (r.status !== 0) throw new Error(`git ${args.join(' ')}: ${r.stderr}`);
    return r.stdout.trim();
  };
  const live = path.join(root, 'live');
  fs.mkdirSync(path.join(live, 'node_modules'), { recursive: true });
  fs.writeFileSync(path.join(live, 'package.json'), '{"name":"x"}\n');
  fs.writeFileSync(
    path.join(live, 'package-lock.json'),
    JSON.stringify({ packages: { 'node_modules/a': { version: '2.0.0' } } })
  );
  // The live install holds a stale version of a, so it differs from the lockfile.
  fs.writeFileSync(
    path.join(live, 'node_modules', '.package-lock.json'),
    JSON.stringify({ packages: { 'node_modules/a': { version: '1.0.0' } } })
  );
  git(live, 'init', '-q');
  git(
    live,
    '-c',
    'user.name=t',
    '-c',
    'user.email=t@t',
    'add',
    'package.json',
    'package-lock.json'
  );
  git(live, '-c', 'user.name=t', '-c', 'user.email=t@t', 'commit', '-qm', 'x');
  const head = git(live, 'rev-parse', 'HEAD');
  const cacheRoot = path.join(root, 'cache');
  let installs = 0;
  const seams = {
    cacheRoot,
    install: (dir: string): void => {
      installs++;
      fs.mkdirSync(path.join(dir, 'node_modules', 'a'), { recursive: true });
      fs.writeFileSync(path.join(dir, 'node_modules', 'a', 'index.js'), 'ok\n');
    },
  };
  const seed = (name: string): string => {
    const clone = path.join(root, name);
    git(root, 'clone', '-q', live, clone);
    syncDependencies(clone, live, head, seams);
    return path.join(clone, 'node_modules', 'a', 'index.js');
  };
  const first = seed('c1');
  const second = seed('c2');
  check('two seeds against a stale live install install once', installs === 1);
  check(
    'the second seed hard-links the shared copy',
    fs.statSync(second).ino ===
      fs.statSync(
        path.join(cacheRoot, (fs.existsSync(cacheRoot) ? fs.readdirSync(cacheRoot)[0] : undefined) ?? '', 'node_modules', 'a', 'index.js')
      ).ino && fs.existsSync(first)
  );
  fs.rmSync(root, { recursive: true, force: true });
}

process.exit(failed === 0 ? 0 : 1);
