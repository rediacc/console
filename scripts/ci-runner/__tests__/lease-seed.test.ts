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
import { rewriteDirPrefix, rewriteRelativePrefix } from '../lease-seed';
import {
  dependencyGroups,
  depsCacheEntry,
  REQUIRED_INSTALL_DIRS,
  syncDependencies,
} from '../quick-clone';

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

// Seeds against a live install that differs from the lockfile: one real install, later seeds hard-link from the shared copy (reviews 8c52b106.1-.5).
{
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'lease-deps-'));
  const git = (cwd: string, ...args: string[]): string => {
    const r = spawnSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', ...args], {
      cwd,
      encoding: 'utf8',
    });
    if (r.status !== 0) throw new Error(`git ${args.join(' ')}: ${r.stderr}`);
    return r.stdout.trim();
  };
  const live = path.join(root, 'live');
  fs.mkdirSync(path.join(live, 'node_modules'), { recursive: true });
  const lockText = JSON.stringify({
    packages: { 'node_modules/a': { version: '2.0.0' } },
  });
  fs.writeFileSync(path.join(live, 'package.json'), '{"name":"x"}\n');
  fs.writeFileSync(path.join(live, 'package-lock.json'), lockText);
  // The live install holds a stale version of a, so it differs from the lockfile.
  fs.writeFileSync(
    path.join(live, 'node_modules', '.package-lock.json'),
    JSON.stringify({ packages: { 'node_modules/a': { version: '1.0.0' } } })
  );
  git(live, 'init', '-q');
  git(live, 'add', 'package.json', 'package-lock.json');
  git(live, 'commit', '-qm', 'x');
  let head = git(live, 'rev-parse', 'HEAD');
  const cacheRoot = path.join(root, 'cache');
  let installs = 0;
  const installer: { produce: boolean } = { produce: true };
  const seams = {
    cacheRoot,
    install: (dir: string): void => {
      installs++;
      if (!installer.produce) return;
      // tree-write: safe the install seam's dir is a cache entry under the mkdtemp root above, never the tree
      fs.mkdirSync(path.join(dir, 'node_modules', 'a'), { recursive: true });
      // tree-write: safe the install seam's dir is a cache entry under the mkdtemp root above, never the tree
      fs.writeFileSync(path.join(dir, 'node_modules', 'a', 'index.js'), 'ok\n');
    },
  };
  let notes: string[] = [];
  const seed = (name: string, cache = cacheRoot): string => {
    const clone = path.join(root, name);
    git(root, 'clone', '-q', live, clone);
    notes = syncDependencies(clone, live, head, { ...seams, cacheRoot: cache });
    return path.join(clone, 'node_modules', 'a', 'index.js');
  };
  const entry = depsCacheEntry(cacheRoot, '.', lockText, '{"name":"x"}\n');
  const cached = path.join(entry, 'node_modules', 'a', 'index.js');
  const first = seed('c1');
  check(
    'the first seed says its install is now shared',
    notes.some((n) => n.includes('real install, now shared'))
  );
  const second = seed('c2');
  check('two seeds against a stale live install install once', installs === 1);
  const cacheListing = fs.existsSync(cacheRoot) ? fs.readdirSync(cacheRoot) : [];
  // An empty listing is refused on its own line, so a seed that cached nothing reads as VACUOUS rather than as a mismatch.
  check('the cache listing is not empty (VACUOUS otherwise)', cacheListing.length > 0);
  check(
    'the cache root exists before its entries are listed (an absent root lists as empty: VACUOUS)',
    fs.existsSync(cacheRoot)
  );
  check(
    'the cache holds exactly the one entry named by the lockfile and package.json',
    JSON.stringify(cacheListing) === JSON.stringify([path.basename(entry)])
  );
  check(
    'the second seed hard-links the shared copy',
    fs.existsSync(cached) && fs.statSync(second).ino === fs.statSync(cached).ino
  );
  check(
    'the first seed keeps a private copy, not the cached inode',
    fs.existsSync(first) &&
      fs.existsSync(cached) &&
      fs.statSync(first).ino !== fs.statSync(cached).ino
  );
  check('a cached file carries no write bit', (fs.statSync(cached).mode & 0o222) === 0);
  if (process.getuid?.() !== 0) {
    let refused = false;
    try {
      fs.writeFileSync(second, 'poisoned\n');
    } catch {
      refused = true;
    }
    check(
      'an in-place write in a lease is refused and leaves the shared copy whole',
      refused && fs.readFileSync(cached, 'utf8') === 'ok\n'
    );
  }

  // A package.json change with the same lockfile changes what install:natives runs, so it is a new entry.
  fs.writeFileSync(
    path.join(live, 'package.json'),
    '{"name":"x","scripts":{"install:natives":"echo y"}}\n'
  );
  git(live, 'commit', '-qam', 'scripts');
  head = git(live, 'rev-parse', 'HEAD');
  seed('c3');
  check('a package.json change with the same lockfile installs again', installs === 2);

  // An install that produced nothing is not reported as shared.
  installer.produce = false;
  seed('c4', path.join(root, 'cache-empty'));
  check(
    'an install with no node_modules is reported as not shared',
    notes.some((n) => n.includes('not shared')) && !notes.some((n) => n.includes('now shared'))
  );

  // A rename that fails for any reason but a finished entry from another seed is named in the note.
  installer.produce = true;
  const blockedRoot = path.join(root, 'cache-blocked');
  const blocked = depsCacheEntry(
    blockedRoot,
    '.',
    lockText,
    '{"name":"x","scripts":{"install:natives":"echo y"}}\n'
  );
  // tree-write: safe depsCacheEntry returns a path under blockedRoot, which sits in the mkdtemp root above
  fs.mkdirSync(path.join(blocked, 'leftover'), { recursive: true });
  seed('c5', blockedRoot);
  check(
    'a failed rename into the cache is reported with its error',
    notes.some((n) => /not shared \(.*(ENOTEMPTY|EEXIST)/.test(n))
  );
  fs.rmSync(root, { recursive: true, force: true });
}

// A required lockfile directory the live tree never installed (packages/mobile) is still seeded (finding 2026-12-06: check:deps and check:types:incremental found no node_modules in a lease).
{
  const tracked = [
    'package.json',
    'package-lock.json',
    'packages/mobile/package.json',
    'packages/mobile/package-lock.json',
  ];
  const groups = dependencyGroups(tracked, (dir) => dir === '.');
  check(
    'a lockfile under packages/mobile is a seeded group with no live node_modules',
    JSON.stringify(groups.get('packages/mobile')) === JSON.stringify(['packages/mobile'])
  );
  check(
    'CONTROL: with no required directory the same tree seeds only the root',
    !dependencyGroups(tracked, (dir) => dir === '.', []).has('packages/mobile')
  );
  check(
    'packages/mobile is in REQUIRED_INSTALL_DIRS',
    REQUIRED_INSTALL_DIRS.includes('packages/mobile')
  );

  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'lease-mobile-'));
  const live = path.join(root, 'live');
  const mobile = path.join(live, 'packages', 'mobile');
  fs.mkdirSync(mobile, { recursive: true });
  fs.writeFileSync(path.join(mobile, 'package.json'), '{"name":"m"}\n');
  fs.writeFileSync(
    path.join(mobile, 'package-lock.json'),
    JSON.stringify({
      packages: { 'node_modules/jsdom': { version: '1.0.0' } },
    })
  );
  const g = (cwd: string, ...args: string[]): void => {
    const r = spawnSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', ...args], {
      cwd,
      encoding: 'utf8',
    });
    if (r.status !== 0) throw new Error(`git ${args.join(' ')}: ${r.stderr}`);
  };
  g(live, 'init', '-q');
  g(live, 'add', '.');
  g(live, 'commit', '-qm', 'x');
  const sha = spawnSync('git', ['rev-parse', 'HEAD'], {
    cwd: live,
    encoding: 'utf8',
  }).stdout.trim();
  const clone = path.join(root, 'clone');
  g(root, 'clone', '-q', live, clone);
  const installed: string[] = [];
  syncDependencies(clone, live, sha, {
    cacheRoot: path.join(root, 'cache'),
    install: (dir: string): void => {
      installed.push(path.relative(clone, dir));
      // tree-write: safe the install seam's dir is a package directory of the clone or the cache, both under the mkdtemp root above
      fs.mkdirSync(path.join(dir, 'node_modules', 'jsdom'), {
        recursive: true,
      });
    },
  });
  check(
    'the seeder installs packages/mobile although the live tree holds no node_modules there',
    installed.join() === 'packages/mobile' &&
      fs.existsSync(path.join(clone, 'packages', 'mobile', 'node_modules', 'jsdom'))
  );
  fs.rmSync(root, { recursive: true, force: true });
}

process.exit(failed === 0 ? 0 : 1);
