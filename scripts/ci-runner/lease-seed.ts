/**
 * The seed of one lease tree (agent/plans/PLAN-worktree-lease.md Design 2 step 5), called by `.ci/rediacc_ci/dev/worktree_lease.py`:
 *
 *   tsx scripts/ci-runner/lease-seed.ts [--deps] <lease> <live> <commit>
 *
 * `--deps` re-seeds only the dependencies and the seeded build output, for a lease `worktree gc --slim` emptied (`seedDependencies`).
 *
 * Dependencies and builds go through quick-clone's own `syncDependencies` and `syncBuilds`, so a lease and the kept clone judge a live install by one rule. Their state files sit beside the tree, and a lease is seeded once, so they go when the seed ends. Exit 1 names the reason; the caller removes the tree.
 */
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import process from 'node:process';
import { isEntryPoint } from '../lib/entry-point.js';
import { assertNoSelfLoop, syncBuilds, syncDependencies } from './quick-clone.js';
import { cacheDirFor } from './typecheck-cache-dir.js';

/** Far too big to copy: pinned tool installs addressed by version, as in quick-clone, plus `.ci/cache/registry`, the one entry that is NOT addressed by version (Docker Hub tag listings whose answers change upstream), linked so every tree reads the single listing the freshness gate refreshes and re-reads on a mismatch. Spelled `ln -sfn`: a plain `ln -s` onto an existing link plants a self-loop. */
const LINKED_CACHES = ['.ci/cache/toolchain', '.ci/cache/bin', '.ci/cache/registry', '.venv'];
/** The workspace packages other packages import from `dist`: without it their tests cannot load in a lease (measured 2026-11-04: 19 CLI test files, on `@rediacc/provisioning`). */
const BUILT_PACKAGES = ['packages/shared', 'packages/provisioning', 'packages/json'];
const E2E = 'packages/e2e-tests';
const RECEIPT = '.ci/cache/prepush-receipt.json';

function run(cmd: string, args: readonly string[], cwd: string): string {
  const env = { ...process.env };
  for (const key of ['GIT_DIR', 'GIT_WORK_TREE', 'GIT_INDEX_FILE', 'GIT_PREFIX', 'GIT_COMMON_DIR'])
    delete env[key];
  const done = spawnSync(cmd, [...args], {
    cwd,
    env,
    encoding: 'utf8',
    maxBuffer: 1 << 28,
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  if (done.error !== undefined) throw new Error(`${cmd}: ${done.error.message}`);
  if (done.status !== 0) {
    const tail = (done.stderr || done.stdout).trim().split('\n').slice(-3).join(' | ');
    throw new Error(`${cmd} ${args.join(' ')} exited ${done.status}: ${tail}`);
  }
  return done.stdout.trim();
}

function linkCaches(lease: string, live: string): void {
  for (const rel of LINKED_CACHES) {
    const source = path.join(live, rel);
    if (!fs.existsSync(source)) continue;
    const dest = path.join(lease, rel);
    // tree-write: safe a directory inside the lease tree, which is ignored and never the live tree
    fs.mkdirSync(path.dirname(dest), { recursive: true });
    run('ln', ['-sfn', source, dest], lease);
  }
}

function newestMtime(dir: string): number {
  let newest = 0;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    const at = entry.isDirectory() ? newestMtime(full) : fs.statSync(full).mtimeMs;
    if (at > newest) newest = at;
  }
  return newest;
}

/** True when a tracked source file of the package or of `packages/shared` is newer than everything in the live `dist`: clean source does not mean a current build, since a dist is only rebuilt when somebody runs the build (measured 2026-12-07: a seeded shared dist lacked `nameOption`, so `tsc --noEmit` failed with TS2339 in two leases). A false positive costs one build in the lease, a false negative a wrong judgment, so any doubt rebuilds. */
export function distIsStale(live: string, pkg: string): boolean {
  const built = newestMtime(path.join(live, pkg, 'dist'));
  const files = run('git', ['ls-files', '-z', '--', pkg, 'packages/shared'], live)
    .split('\0')
    .filter((f) => f !== '');
  return files.some((f) => {
    const full = path.join(live, f);
    return fs.existsSync(full) && fs.statSync(full).mtimeMs > built;
  });
}

/** A live `dist` built from dirty source would judge the wrong code, so it is copied only when both the package and `packages/shared`, which its dist was built against, are clean. A copy, not a hard link, because a build in the lease writes in place. */
function seedDist(lease: string, live: string, pkg: string): string {
  const manifest = path.join(lease, pkg, 'package.json');
  if (!fs.existsSync(manifest)) return `${pkg}: not in this commit`;
  const source = path.join(live, pkg, 'dist');
  // The dependants of `packages/shared` were built against it, so its dirt taints their dist too.
  const dirty = run('git', ['status', '--porcelain', '--', pkg, 'packages/shared'], live);
  if (dirty === '' && fs.existsSync(source) && !distIsStale(live, pkg)) {
    run('cp', ['-a', source, path.join(lease, pkg, 'dist')], lease);
    return `${pkg}/dist: copied from a clean live package`;
  }
  const scripts = (
    JSON.parse(fs.readFileSync(manifest, 'utf8')) as {
      scripts?: Record<string, string>;
    }
  ).scripts;
  if (scripts?.build === undefined) return `${pkg}: no build script`;
  run('npm', ['run', 'build'], path.join(lease, pkg));
  return `${pkg}/dist: built in the lease`;
}

/** The ignored credentials an e2e run reads. A tracked name is already in the tree and stays as committed. */
function copyEnvFiles(lease: string, live: string): void {
  const source = path.join(live, E2E);
  if (!fs.existsSync(source)) return;
  const entries = fs.readdirSync(source);
  // Few `.env*` files is normal, and a directory with only other files passes. A directory that lists nothing at all means the path is wrong, so the copy would pass with nothing read.
  if (entries.length === 0) throw new Error(`VACUOUS: ${source} lists no entry at all`);
  for (const name of entries) {
    if (!name.startsWith('.env')) continue;
    const from = path.join(source, name);
    const to = path.join(lease, E2E, name);
    const stat = fs.lstatSync(from);
    if (!stat.isFile() || fs.existsSync(to)) continue;
    // tree-write: safe a path inside the lease tree, which is ignored and never the live tree
    fs.mkdirSync(path.dirname(to), { recursive: true });
    // tree-write: safe a path inside the lease tree, which is ignored and never the live tree
    fs.copyFileSync(from, to);
    // tree-write: safe a path inside the lease tree, which is ignored and never the live tree
    fs.chmodSync(to, stat.mode & 0o7777);
  }
}

/** `npm run ci -- --narrow` reads the last receipt and writes none, and a lease cannot make one because `ci:quick` is refused there. The copy serves that read only: the push guards are refused from a lease, so it authorises nothing. */
export function seedReceipt(lease: string, live: string): string {
  const source = path.join(live, RECEIPT);
  if (!fs.existsSync(source)) return `${RECEIPT}: none in the main checkout, --narrow will say so`;
  const dest = path.join(lease, RECEIPT);
  // tree-write: safe a directory inside the lease tree, which is ignored and never the live tree
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  // tree-write: safe a path inside the lease tree, which is ignored and never the live tree
  fs.copyFileSync(source, dest);
  return `${RECEIPT}: copied from the main checkout for --narrow`;
}

/** The text of `value` as it sits inside a JSON string: a backslash or a double quote in a path is escaped there. */
function jsonEscaped(value: string): string {
  return JSON.stringify(value).slice(1, -1);
}

/**
 * Every `<from>/` in a JSON text becomes `<to>/`, matched in its JSON-escaped form and only where no path character precedes it, so a directory whose name merely ends in the checkout path is left alone (reviews 3f69305a.1 and .3).
 */
export function rewriteDirPrefix(text: string, from: string, to: string): string {
  const escaped = jsonEscaped(`${from}/`).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const pattern = new RegExp(`(?<![\\w./-])${escaped}`, 'g');
  const replacement = jsonEscaped(`${to}/`);
  return text.replace(pattern, () => replacement);
}

/** A tsbuildinfo names files relative to its own directory: every `"<from>/` (the relative prefix of the main checkout, JSON-escaped as it sits in the text) becomes `"<to>/` (review e7fddc79.1). */
export function rewriteRelativePrefix(text: string, from: string, to: string): string {
  return text.split(`"${jsonEscaped(from)}/`).join(`"${jsonEscaped(to)}/`);
}

/**
 * The incremental typecheck cache is keyed on the checkout path (typecheck-incremental.ts CACHE_DIR), so a fresh lease typechecks cold. The main checkout's cache files are copied into the lease's own cache directory, read-only on the main side: the lease writes only its own directory. A tsbuildinfo names every file relative to its own directory, so the main checkout's prefix is rewritten to the lease's; an entry that stays wrong (a path outside the main tree) only misses, because tsc re-hashes what it reads.
 *
 * The tsbuildinfo alone bought nothing in a measurement of 2026-12-02 on tsc 7.0.2: a seeded first typecheck took 11.9 to 12.7 s against 9.4 to 10.1 s for a cold one, on a host under heavy load, so the gap may be noise; the native compiler rebuilds the program from source, which is the likely reason, and it is not verified. What makes a second typecheck fast is the STAMP, which skips a project whose inputs are unchanged (3.4 to 4.4 s for the whole set). A stamp keys every input by absolute path, size, mtime and sha1, and `unchanged()` falls back to the sha1 when the mtime differs, so a stamp copied with its paths rewritten to the lease is valid exactly for the projects whose inputs are byte-identical in the lease and stale for any other. Both prefixes are rewritten in one pass each: the main cache directory to the lease's, then the main checkout's path to the lease's.
 */
export function seedTypecheckCache(
  lease: string,
  live: string,
  home: string = os.homedir()
): string {
  const from = cacheDirFor(live, home);
  const to = cacheDirFor(lease, home);
  if (!fs.existsSync(from))
    return `typecheck cache: none for the main checkout, the first typecheck is cold`;
  if (from === to) return 'typecheck cache: the lease is the main checkout';
  const prefixLive = path.relative(from, live).split(path.sep).join('/');
  const prefixLease = path.relative(to, lease).split(path.sep).join('/');
  let copied = 0;
  let skipped = 0;
  // A cache that cannot be read only costs a cold typecheck, so no failure here may fail the lease seed (review 91209a47.1).
  let names: string[];
  try {
    names = fs.readdirSync(from);
  } catch (err) {
    return `typecheck cache: ${from} cannot be listed (${(err as Error).message}), the first typecheck is cold`;
  }
  let stamps = 0;
  for (const name of names) {
    const isStamp = name.endsWith('.stamp.json');
    if (!name.endsWith('.tsbuildinfo') && !isStamp) continue;
    try {
      const text = fs.readFileSync(path.join(from, name), 'utf8');
      // A stamp holds absolute paths (its keys and the --tsBuildInfoFile argument): the cache directory first, then the checkout, each in one pass.
      const body = isStamp
        ? rewriteDirPrefix(rewriteDirPrefix(text, from, to), live, lease)
        : rewriteRelativePrefix(text, prefixLive, prefixLease);
      // tree-write: safe a directory under the home directory, the lease's own typecheck cache, never the main checkout's
      fs.mkdirSync(to, { recursive: true });
      // tree-write: safe a file in the lease's own typecheck cache under the home directory
      fs.writeFileSync(path.join(to, name), body);
      if (isStamp) stamps++;
      else copied++;
    } catch {
      skipped++;
    }
  }
  return `typecheck cache: ${copied} tsbuildinfo file(s) and ${stamps} stamp(s) seeded from the main checkout${skipped === 0 ? '' : `, ${skipped} unreadable and left cold`}`;
}

/** Public keys only (the account Ed25519 and X25519 public halves: the cache's version header comment and `ACCOUNT_*_PUBLIC_KEY=` lines are kept, any other line, a comment included, is dropped, so the copy holds nothing secret whatever the source file grows), the offline answer `resolve_renet_account_key` reads before Bitwarden. Without it a renet build in a seeded tree depends on a Bitwarden read, which a drill leg's environment cannot always make (2026-11-21: backup drill leg f in the landing tree, "renet needs ACCOUNT_ED25519_PUBLIC_KEY ... not in the public-key cache, and not readable from Bitwarden"). */
const PUBLIC_KEYS = 'private/account/.cache/public-keys.env';

export function seedPublicKeys(lease: string, live: string): string {
  const source = path.join(live, PUBLIC_KEYS);
  if (!fs.existsSync(source))
    return `${PUBLIC_KEYS}: none in the main checkout, a renet build reads Bitwarden`;
  const dest = path.join(lease, PUBLIC_KEYS);
  if (!fs.existsSync(path.join(lease, 'private', 'account')))
    return `${PUBLIC_KEYS}: no private/account in this tree`;
  const kept = publicKeyLines(fs.readFileSync(source, 'utf8'));
  // tree-write: safe a directory inside the lease tree, which is ignored and never the live tree
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  // tree-write: safe a path inside the lease tree, which is ignored and never the live tree
  fs.writeFileSync(dest, kept.join('\n') + '\n');
  return `${PUBLIC_KEYS}: copied from the main checkout`;
}

/** The lines of a public-key cache that may travel: the version header (`resolve_renet_account_key` reads the first line to accept the cache) and `ACCOUNT_*_PUBLIC_KEY=` assignments. A free comment is dropped, since it could carry anything. */
export function publicKeyLines(text: string): string[] {
  return text
    .split('\n')
    .filter(
      (line) =>
        line.startsWith('# rediacc public-key cache') ||
        /^ACCOUNT_[A-Z0-9_]*_PUBLIC_KEY=/.test(line)
    );
}

export function seedLease(lease: string, live: string, commit: string): string[] {
  try {
    const notes = syncDependencies(lease, live, commit);
    syncBuilds(lease, live);
    linkCaches(lease, live);
    for (const pkg of BUILT_PACKAGES) notes.push(seedDist(lease, live, pkg));
    copyEnvFiles(lease, live);
    notes.push(seedReceipt(lease, live));
    notes.push(seedPublicKeys(lease, live));
    notes.push(seedTypecheckCache(lease, live));
    assertNoSelfLoop(live);
    assertNoSelfLoop(lease);
    return notes;
  } finally {
    for (const suffix of ['.deps.json', '.builds.json']) {
      // tree-write: safe quick-clone's state file beside the lease tree, under the ignored holder
      fs.rmSync(`${lease}${suffix}`, { force: true });
    }
  }
}

/**
 * The re-seed of a lease that `worktree gc --slim` emptied: only the directories the slim deletes (every `node_modules` and the seeded build output), so a second run never nests a `dist/dist` or rewrites the receipt, the credentials or the typecheck cache a writer may have moved on from. The state files go when it ends, as in `seedLease`.
 */
export function seedDependencies(lease: string, live: string, commit: string): string[] {
  try {
    const notes = syncDependencies(lease, live, commit);
    syncBuilds(lease, live);
    assertNoSelfLoop(live);
    assertNoSelfLoop(lease);
    return notes;
  } finally {
    for (const suffix of ['.deps.json', '.builds.json']) {
      // tree-write: safe quick-clone's state file beside the lease tree, under the ignored holder
      fs.rmSync(`${lease}${suffix}`, { force: true });
    }
  }
}

if (isEntryPoint(import.meta.filename)) {
  const argv = process.argv.slice(2);
  const depsOnly = argv[0] === '--deps';
  const [lease, live, commit, ...rest] = depsOnly ? argv.slice(1) : argv;
  if (lease === undefined || live === undefined || commit === undefined || rest.length > 0) {
    process.stderr.write('Usage: lease-seed.ts [--deps] <lease> <live> <commit>\n');
    process.exit(2);
  }
  try {
    const seed = depsOnly ? seedDependencies : seedLease;
    for (const note of seed(lease, live, commit)) process.stderr.write(`lease-seed: ${note}\n`);
  } catch (err) {
    process.stderr.write(`lease-seed: ${(err as Error).message}\n`);
    process.exit(1);
  }
}
