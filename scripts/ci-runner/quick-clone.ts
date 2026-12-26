/**
 * `npm run ci:quick`: the whole quick lane, judged in a kept clean clone at HEAD (agent/plans/PLAN-fast-loop.md Part 1).
 *
 * WHY THE CLONE IS THE DEFAULT. The incremental receipt only carries when `isDisposableClone` holds (run.ts: `--receipt-out` outside the checkout and an empty `git status --porcelain`), and a shared checkout never meets it: the receipt at d2e3fa644 carried 0 of 379 gates over 1269 s of wall time. The clean clone was a hand-written recipe in two docs, so a session got it only by remembering a line. Here a plain `npm run ci:quick` gets it.
 *
 * WHERE THE CLONE LIVES. `${XDG_CACHE_HOME:-~/.cache}/rediacc/ci-quick-clones/<basename>-<sha8 of the checkout's real path>` (`CI_QUICK_CLONE_DIR` overrides it): outside every tracked tree, so `git status` of either tree cannot see the other, and no walker of the live tree can descend into a second copy of it. Two sessions on one checkout share one clone behind a pid lock: the second waits, and since it judges the same HEAD it then carries what the first judged.
 *
 * ITS OWN STATE SITS BESIDE THE CLONE (`<clone>.lock`, `<clone>.deps.json`, `<clone>.builds.json`), so no gate reads it and a deleted clone cannot leave a record claiming otherwise: each record is honoured only while the directory it describes exists.
 *
 * WHAT IT NEVER DOES. It reads the live tree and writes one file there, `.ci/cache/prepush-receipt.json` (plus the runner's archive and events beside it). It moves no live branch and touches no live working tree file. It judges HEAD, so an uncommitted edit changes nothing.
 *
 * A PINNED RUN, `--commit <sha>` (agent/plans/PLAN-push-decoupling.md D1.1), judges a named ancestor of the live HEAD instead of HEAD: the clone resets to that commit, the runner writes `.ci/cache/pinned-receipt.json`, and the whole receipt it archives as `.ci/cache/receipts/<tree>.json` is the copy `block_unverified_push.read_receipt` reads first. A pinned run never writes `.ci/cache/prepush-receipt.json`, so a receipt for a newer tree stays where the push guard reads it. A sha that is not an ancestor of HEAD is refused before the lock or the clone is touched, and a lease is refused as before.
 *
 * DEPENDENCIES ARE A HARD-LINK COPY (`cp -al`), NOT A SYMLINK TO THE LIVE `node_modules`. A symlinked root makes `@rediacc/shared` resolve through `node_modules/@rediacc/shared -> ../../packages/shared` to the LIVE working tree (Node resolves real paths), so the run would judge dirty source while the receipt names HEAD. And a gate that runs `npm ci` in a linked directory (check:ci-account-portal does, in private/account) would empty the live one through the link. In a hard-link copy the relative workspace links resolve inside the clone, an `npm ci` only unlinks the clone's names, and a live `npm install` mid-run leaves the clone's inodes alone, npm's own record included, which each copy holds as its own file (`ownInstallRecord`). Only the live hidden lockfile matching the HEAD lockfile admits the copy; anything else is a real `npm ci` in the clone. A toolchain cache that is read-only in practice is the one thing linked, and that link is spelled `ln -sfn`.
 *
 * NEVER A GREEN WITHOUT A JUDGED RECEIPT. A clone that cannot be set up falls back to the shared checkout with one loud line. Whichever tree ran, exit 0 needs a whole receipt written by this run, naming the judged tree, with `exitCode` 0 and an empty `failed`.
 */
import { spawn, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';
import { isEntryPoint } from '../lib/entry-point.js';
import { receiptsPath } from './trace-receipt.js';

const RECEIPT_REL = path.join('.ci', 'cache', 'prepush-receipt.json');
/** Where a pinned run's runner writes its receipt. Removed before each pinned run, so the runner never advances an earlier pinned receipt and always leaves a whole one to archive. */
const PINNED_RECEIPT_REL = path.join('.ci', 'cache', 'pinned-receipt.json');
/** The runner's per-tree archive beside both receipts (run.ts archiveReceipt), read first by the push guard. */
const ARCHIVE_REL = path.join('.ci', 'cache', 'receipts');
const RUNNER_REL = path.join('scripts', 'ci-runner', 'run.ts');
/** The exit of an `--advance-only` run that found no record-only step to take: run.ts returns it, and this wrapper and wl_review.py read it as a refusal, not a red. */
export const ADVANCE_REFUSED_EXIT = 4;
/** Set for the runner in the clone: nested `ci:quick` stays where it is. */
const IN_CLONE_ENV = 'CI_QUICK_IN_CLONE';
/** Set for the runner when nothing may carry: a clone made this run holds no build output, so a carried prerequisite would leave its dependents with nothing to read, and `--no-carry` asks for every gate to be judged again. */
export const NO_CARRY_ENV = 'CI_QUICK_NO_CARRY';
/** How long a second session waits for the clone before it runs in the shared checkout instead. */
const LOCK_WAIT_MS = 90 * 60_000;
const LOCK_POLL_MS = 2_000;
/** Linked with `ln -sfn` when the live tree has them: pinned tool installs, far too big to copy and addressed by version, plus `.ci/cache/registry` (Docker Hub tag listings, which change upstream and are shared so every tree reads one listing). */
const LINKED_CACHES = ['.ci/cache/toolchain', '.ci/cache/bin', '.ci/cache/registry', '.venv'];
/** Copied once, when the clone has none: seeds its own measurement history. */
const SEEDED_FILES = ['.ci/cache/gate-durations.json'];
/**
 * Ignored build output a gate reads and no gate in its lane builds, re-seeded when the live directory moves: hard-link copied by default, or copied for real where an entry sets `link: false` (the renet embed assets). The go build behind `private/renet/bin` is a prerequisite only of slow gates, while check:ci-no-rclone-embedded refuses an empty scan and check:ci-proxy-ops-host-check exits 77 without the binary, and check:ci-proxy-image-smoke stages `private/bin` (all measured in clone runs). The live tree's own run reads this same output, so the clone is no staler than it. A hard-linked entry relies on a rebuild replacing the clone's name, not the shared inode; an entry whose rebuild may rewrite in place is copied instead.
 */
export interface SeededBuild {
  path: string;
  /** Hard links by default; `false` seeds a real copy, for output a rebuild may rewrite in place (a rewrite through a shared inode would reach the live tree). */
  link?: boolean;
}
const SEEDED_BUILDS: readonly SeededBuild[] = [
  // Hard-linked: the go build and the stage step behind these write a new file and replace the name, which leaves the shared inode alone.
  { path: 'private/renet/bin' },
  { path: 'private/bin' },
  // The staged renet embed assets (rsync, zot, k3s ...): gitignored, built by `./build.sh embed_assets`, read by check:ci-embed-asset-versions. A kept clone held its first copy for weeks after the pins moved, so the gate judged stale versions the live tree no longer had.
  // A real copy: a rebuild of the assets may rewrite a file in place, and through a hard link that write would corrupt the live tree's copy.
  { path: 'private/renet/pkg/embed/assets', link: false },
];
/** Flags a whole-lane run in the clone keeps; every other flag names a narrowed or hand-made run. */
const PASS_THROUGH_FLAGS = new Set(['--verbose', '--merge-output', '--stop-on-cheap-red']);
const PASS_THROUGH_VALUE_FLAGS = new Set(['--jobs', '--gate-timeout']);

export type Route =
  | { kind: 'clone'; pass: string[]; noCarry: boolean; commit?: string; advanceOnly?: boolean }
  | { kind: 'here'; why: string; pass: string[] }
  | { kind: 'refused'; why: string };

/** A checkout's git directory and common directory, read from its files with no subprocess. */
function gitDirsOf(tree: string): { gitDir: string; common: string } | undefined {
  const dotgit = path.join(tree, '.git');
  try {
    let gitDir: string;
    if (fs.statSync(dotgit).isDirectory()) gitDir = fs.realpathSync(dotgit);
    else {
      const text = fs.readFileSync(dotgit, 'utf8').trim();
      if (!text.startsWith('gitdir:')) return undefined;
      gitDir = fs.realpathSync(path.resolve(tree, text.slice('gitdir:'.length).trim()));
    }
    const commondir = path.join(gitDir, 'commondir');
    if (!fs.existsSync(commondir)) return { gitDir, common: gitDir };
    const common = fs.readFileSync(commondir, 'utf8').trim();
    return { gitDir, common: fs.realpathSync(path.resolve(gitDir, common)) };
  } catch {
    return undefined;
  }
}

/** The checkout holding `tree` when `tree` is its lease, `<main>/.claude/worktrees/<id>`. The twin of `lease_main` in .claude/hooks/stop/wl_core.py: position and git's word together. */
export function leaseMainOf(tree: string): string | undefined {
  const holder = path.dirname(tree);
  if (path.basename(path.dirname(holder)) !== '.claude') return undefined;
  if (!fs.statSync(path.join(tree, '.git'), { throwIfNoEntry: false })?.isFile()) return undefined;
  const mine = gitDirsOf(tree);
  if (mine === undefined || mine.gitDir === mine.common) return undefined;
  const admin = path.dirname(mine.gitDir);
  if (path.dirname(admin) !== mine.common || path.basename(admin) !== path.basename(holder))
    return undefined;
  const main = path.dirname(path.dirname(holder));
  return gitDirsOf(main)?.common === mine.common ? main : undefined;
}

/** Where this invocation runs. A lease runs nothing here, whatever the flags: `cloneDirFor` keys on the checkout path, so each lease would make a kept clone, and the receipt the push guards read comes from the main checkout at landing. Only a plain whole-lane run goes to the clone: CI has no second tree to protect, and `--list`, `--only`, `--narrow` and a hand-given `--receipt-out` each already say what they want judged. */
export function routeOf(args: readonly string[], env: NodeJS.ProcessEnv, live: string): Route {
  const main = leaseMainOf(live);
  if (main !== undefined) {
    return {
      kind: 'refused',
      why: `${live} is a lease of ${main}, and full gates run only in the main checkout at landing, where the push guards read their receipt. Land the commits, then run npm run ci:quick in ${main}. npm run ci -- --narrow and named tests stay allowed in a lease.`,
    };
  }
  const pinned = commitArg(args);
  if (pinned !== undefined) {
    if ('why' in pinned) return { kind: 'refused', why: pinned.why };
    const inner = routeOf(pinned.rest, env, live);
    if (inner.kind !== 'clone')
      return {
        kind: 'refused',
        why: `--commit judges a pinned commit in the kept clone only, and this run would not use the clone (${inner.why})`,
      };
    if (inner.advanceOnly === true)
      return {
        kind: 'refused',
        why: '--advance-only carries the receipt to HEAD, and --commit judges another commit; give one of them',
      };
    return { ...inner, commit: pinned.commit };
  }
  // --advance-only reads the record-only readers in the kept clone at HEAD and never runs in the shared checkout, so every route that would land here is a refusal instead. That includes the in-clone marker below: CI_QUICK_IN_CLONE is an inherited environment variable, not proof that this cwd is the kept clone, and the wrapper's own advance-only call hands `--advance-only` straight to the runner inside the clone, never through this route.
  const here = (why: string, pass: string[]): Route =>
    args.includes('--advance-only')
      ? {
          kind: 'refused',
          why: `--advance-only runs only in the kept clone, and this run would use the shared checkout (${why})`,
        }
      : { kind: 'here', why, pass };
  if (env[IN_CLONE_ENV] === '1') return here('already inside the kept clone', [...args]);
  if (env.CI === 'true' || env.GITHUB_ACTIONS === 'true')
    return here('CI checks out one clean tree already', [...args]);
  if (args.includes('--here'))
    return here(
      '--here asked for this checkout',
      args.filter((arg) => arg !== '--here')
    );
  const noCarry = args.includes('--no-carry');
  const advanceOnly = args.includes('--advance-only');
  const pass = args.filter((arg) => arg !== '--no-carry' && arg !== '--advance-only');
  for (let i = 0; i < pass.length; i++) {
    if (PASS_THROUGH_FLAGS.has(pass[i])) continue;
    if (PASS_THROUGH_VALUE_FLAGS.has(pass[i])) {
      i++;
      continue;
    }
    return here(`${pass[i]} is not a whole-lane run`, [...args]);
  }
  return advanceOnly
    ? { kind: 'clone', pass, noCarry, advanceOnly }
    : { kind: 'clone', pass, noCarry };
}

/** `--commit <sha>` or `--commit=<sha>` taken out of `args`; undefined when the flag is absent. */
function commitArg(
  args: readonly string[]
): { commit: string; rest: string[] } | { why: string } | undefined {
  const rest: string[] = [];
  let commit: string | undefined;
  let seen = 0;
  for (let i = 0; i < args.length; i++) {
    const arg = args[i];
    if (arg === '--commit' || arg.startsWith('--commit=')) {
      seen++;
      commit = arg === '--commit' ? args[++i] : arg.slice('--commit='.length);
      continue;
    }
    rest.push(arg);
  }
  if (seen === 0) return undefined;
  if (seen > 1) return { why: '--commit names one commit, and it was given more than once' };
  if (commit === undefined || commit === '' || commit.startsWith('-'))
    return { why: '--commit needs a commit: npm run ci:quick -- --commit <sha>' };
  return { commit, rest };
}

/** The full sha `spec` names in `live` when it is HEAD or an ancestor of it, else why not. Read before the lock and the clone, so a refusal touches neither. */
export function pinnedCommit(live: string, spec: string): { sha: string } | { why: string } {
  const sha = shTry('git', ['rev-parse', '--verify', '--quiet', `${spec}^{commit}`], live);
  if (sha === undefined || sha === '')
    return { why: `--commit ${spec} names no commit in ${live}` };
  const ancestor = spawnSync('git', ['merge-base', '--is-ancestor', sha, 'HEAD'], {
    cwd: live,
    env: gitEnv(),
    stdio: 'ignore',
  });
  if (ancestor.status !== 0)
    return {
      why: `--commit ${spec} (${sha.slice(0, 12)}) is not an ancestor of HEAD in ${live}; a pinned run judges a commit the branch tip already contains`,
    };
  return { sha };
}

/** The kept clone of `live`, outside every tracked tree. One per tree path, keyed by the sha256 of its real path, so the main checkout and the landing tree beside it never share a clean clone, and each writes its receipt into its own `.ci/cache` for the push guards to read there (PLAN-two-track-merge-dev LT6). */
export function cloneDirFor(live: string, env: NodeJS.ProcessEnv): string {
  if (env.CI_QUICK_CLONE_DIR) return path.resolve(env.CI_QUICK_CLONE_DIR);
  const base = env.XDG_CACHE_HOME || path.join(env.HOME || os.homedir(), '.cache');
  const real = fs.realpathSync(live);
  const key = createHash('sha256').update(real).digest('hex').slice(0, 8);
  return path.join(base, 'rediacc', 'ci-quick-clones', `${path.basename(real)}-${key}`);
}

/** Every setup write goes through here, and every path handed in is inside the kept clone or beside it: `prepareClone` refuses a clone inside the checkout before its first write. */
const cloneFs = {
  remove(target: string): void {
    // tree-write: safe a path in the kept clone, which prepareClone refuses to place inside the checkout
    fs.rmSync(target, { recursive: true, force: true });
  },
  ensureDir(dir: string): void {
    // tree-write: safe a directory in the kept clone, which prepareClone refuses to place inside the checkout
    fs.mkdirSync(dir, { recursive: true });
  },
  putState(file: string, text: string): void {
    // tree-write: safe a state file beside the kept clone, which prepareClone refuses to place inside the checkout
    fs.writeFileSync(file, text);
  },
  append(file: string, text: string): void {
    // tree-write: safe the kept clone's own .git/info/exclude
    fs.appendFileSync(file, text);
  },
  copy(from: string, to: string): void {
    // tree-write: safe the target is in the kept clone's ignored .ci/cache
    fs.copyFileSync(from, to);
  },
  move(from: string, to: string): void {
    // tree-write: safe a finished clone moving to its kept path, beside it and outside the checkout
    fs.renameSync(from, to);
  },
};

/** Git's repo-pointing variables win over `cwd`, and a hook sets them. */
function gitEnv(env: NodeJS.ProcessEnv = process.env): NodeJS.ProcessEnv {
  const out = { ...env };
  for (const key of ['GIT_DIR', 'GIT_WORK_TREE', 'GIT_INDEX_FILE', 'GIT_PREFIX', 'GIT_COMMON_DIR'])
    delete out[key];
  return out;
}

/**
 * The runner's environment in the clone. npm prepends `<live>/node_modules/.bin` to PATH and the session exports `CLAUDE_PROJECT_DIR`, and either one would quietly point a gate back at the live tree, so every value naming the live path is rewritten to the clone. npm's own variables describe the invocation in the live tree, so they go.
 */
export function cloneEnv(
  env: NodeJS.ProcessEnv,
  live: string,
  clone: string,
  fresh: boolean
): NodeJS.ProcessEnv {
  const out = gitEnv(env);
  const named = new RegExp(`${live.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?=$|[/:])`, 'g');
  for (const key of Object.keys(out)) {
    if (key.startsWith('npm_') || key === 'INIT_CWD') {
      delete out[key];
      continue;
    }
    const value = out[key];
    if (value?.includes(live)) out[key] = value.replace(named, clone);
  }
  // A caller that is not npm (the review-commit hook starts `--advance-only` through tsx directly) has no
  // node_modules/.bin on PATH, and every bare `tsx ...` gate then exits 127 in the clone; put the clone's tools first.
  const bin = path.join(clone, 'node_modules', '.bin');
  const entries = (out.PATH ?? '').split(path.delimiter).filter(Boolean);
  if (!entries.includes(bin)) out.PATH = [bin, ...entries].join(path.delimiter);
  out.PWD = clone;
  out[IN_CLONE_ENV] = '1';
  if (fresh) out[NO_CARRY_ENV] = '1';
  else delete out[NO_CARRY_ENV];
  return out;
}

function sh(cmd: string, args: readonly string[], cwd: string): string {
  const r = spawnSync(cmd, [...args], {
    cwd,
    env: gitEnv(),
    encoding: 'utf8',
    maxBuffer: 1 << 28,
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  if (r.error !== undefined) throw new Error(`${cmd} ${args.join(' ')}: ${r.error.message}`);
  if (r.status !== 0) {
    const tail = (r.stderr || r.stdout).trim().split('\n').slice(-3).join(' | ');
    throw new Error(`${cmd} ${args.slice(0, 4).join(' ')} exited ${r.status}: ${tail}`);
  }
  return r.stdout.trim();
}

function shTry(cmd: string, args: readonly string[], cwd: string): string | undefined {
  try {
    return sh(cmd, args, cwd);
  } catch {
    return undefined;
  }
}

/** `[path, oid]` of every gitlink in `commit`. */
function gitlinksAt(root: string, commit: string): [string, string][] {
  const out: [string, string][] = [];
  for (const rec of sh('git', ['ls-tree', '-r', '-z', '--full-tree', commit], root).split('\0')) {
    const tab = rec.indexOf('\t');
    if (tab < 0 || !rec.startsWith('160000 ')) continue;
    out.push([rec.slice(tab + 1), rec.slice(0, tab).split(' ')[2]]);
  }
  return out;
}

/** The commit a submodule needs, from the live submodule first because a commit on a local-only branch exists nowhere else, then from its own origin. Every local ref of the live submodule is fetched, not only the gitlink: a gitlink behind a branch tip is no tip itself. */
function fetchSubmoduleCommit(sub: string, liveSub: string, oid: string): void {
  const has = (): boolean => shTry('git', ['cat-file', '-e', `${oid}^{commit}`], sub) !== undefined;
  if (has()) return;
  shTry('git', ['fetch', '-q', liveSub, '+refs/heads/*:refs/ci-quick/heads/*'], sub);
  if (has()) return;
  shTry('git', ['fetch', '-q', 'origin', oid], sub);
  if (!has())
    throw new Error(`submodule commit ${oid.slice(0, 12)} is unreachable from ${liveSub}`);
}

/** Submodules at the gitlinks of `commit`. A live submodule that was never initialized stays absent here too, the state the live tree judges in. */
function syncSubmodules(clone: string, live: string, commit: string): void {
  const urls = new Map<string, string>();
  for (const line of (
    shTry(
      'git',
      ['config', '-f', '.gitmodules', '--get-regexp', '^submodule\\..*\\.path$'],
      clone
    ) ?? ''
  ).split('\n')) {
    const m = /^submodule\.(.*)\.path (.*)$/.exec(line);
    if (m !== null) urls.set(m[2], m[1]);
  }
  for (const [rel, oid] of gitlinksAt(clone, commit)) {
    const liveSub = path.join(live, rel);
    if (shTry('git', ['rev-parse', '--git-dir'], liveSub) === undefined) continue;
    if (
      fs.realpathSync(sh('git', ['rev-parse', '--show-toplevel'], liveSub)) !==
      fs.realpathSync(liveSub)
    )
      continue;
    const name = urls.get(rel);
    if (name === undefined) throw new Error(`gitlink ${rel} has no .gitmodules entry at HEAD`);
    const sub = path.join(clone, rel);
    const origin = shTry('git', ['remote', 'get-url', 'origin'], liveSub);
    if (!fs.existsSync(path.join(sub, '.git'))) {
      // Cloned from the live submodule, whatever .gitmodules says: only that copy holds a local-only commit, and file:// here is the operator's own disk.
      sh('git', ['config', `submodule.${name}.url`, liveSub], clone);
      sh(
        'git',
        [
          '-c',
          'protocol.file.allow=always',
          'submodule',
          'update',
          '--init',
          '--no-fetch',
          '--',
          rel,
        ],
        clone
      );
    }
    if (origin !== undefined) {
      sh('git', ['config', `submodule.${name}.url`, origin], clone);
      sh('git', ['remote', 'set-url', 'origin', origin], sub);
    }
    fetchSubmoduleCommit(sub, liveSub, oid);
    sh('git', ['checkout', '-q', '-f', '--detach', oid], sub);
    sh('git', ['clean', '-ffdq'], sub);
  }
}

interface HiddenPackage {
  version?: string;
  optional?: boolean;
  link?: boolean;
  peer?: boolean;
}

/**
 * Does the install `hidden` (`node_modules/.package-lock.json`) hold exactly what `lock` (a `package-lock.json`) asks for? Every installed package must be at the locked version, and every locked package must be installed unless it is optional, since a platform's optional binary is legitimately absent. Undefined means yes; a string names the first difference.
 */
export function lockDifference(lockText: string, hiddenText: string): string | undefined {
  const packagesOf = (text: string): Record<string, HiddenPackage> =>
    (JSON.parse(text) as { packages?: Record<string, HiddenPackage> }).packages ?? {};
  const lock = packagesOf(lockText);
  const hidden = packagesOf(hiddenText);
  for (const [key, entry] of Object.entries(hidden)) {
    if (entry.link === true) continue;
    if (lock[key] === undefined) return `${key} is installed but not locked`;
    if (lock[key].version !== entry.version)
      return `${key} is installed at ${entry.version}, locked at ${lock[key].version}`;
  }
  for (const [key, entry] of Object.entries(lock)) {
    if (!key.includes('node_modules/') || entry.link === true) continue;
    if (entry.optional === true || entry.peer === true) continue;
    if (hidden[key] === undefined) return `${key} is locked but not installed`;
  }
  return undefined;
}

/**
 * Does each package the hidden lockfile names sit on disk at the version the hidden lockfile records? Undefined means yes, or nothing to judge; a string names the first difference.
 *
 * The hidden lockfile alone cannot answer, because `npm install --package-lock-only` rewrites it without touching node_modules (measured under npm 11.21.0: after a wrangler bump the hidden lock read 4.157.0 while node_modules/wrangler/package.json stayed 4.156.2). `lockDifference` then reports a match, and the stale files get hard-linked into every clone. A package whose directory holds no package.json is a difference too, unless it is optional or a peer: a lockfile-only rewrite can add a nested package to both lockfiles and leave node_modules without it, and `lockDifference` compares the two lockfiles only, never the disk. An unparseable package.json is not judged.
 */
export function installedDifference(projectDir: string, hiddenText: string): string | undefined {
  const hidden =
    (JSON.parse(hiddenText) as { packages?: Record<string, HiddenPackage> }).packages ?? {};
  for (const [key, entry] of Object.entries(hidden)) {
    if (entry.link === true || entry.version === undefined || !key.startsWith('node_modules/'))
      continue;
    let onDisk: string | undefined;
    try {
      onDisk = (
        JSON.parse(fs.readFileSync(path.join(projectDir, key, 'package.json'), 'utf8')) as {
          version?: string;
        }
      ).version;
    } catch (error) {
      if (
        (error as NodeJS.ErrnoException).code === 'ENOENT' &&
        entry.optional !== true &&
        entry.peer !== true
      )
        return `${key} is in the hidden lockfile but not on disk`;
      continue;
    }
    if (onDisk !== undefined && onDisk !== entry.version)
      return `${key} is on disk at ${onDisk}, its hidden lockfile says ${entry.version}`;
  }
  return undefined;
}

/** Lockfile directories whose install the gates read (check:deps, the packages/mobile typecheck) although no developer installs them by hand: seeded into every lease and ci:quick clone even with no live node_modules. */
export const REQUIRED_INSTALL_DIRS: readonly string[] = ['packages/mobile'];

/** Every `<dir>/node_modules` the live tree holds for a tracked `<dir>/package.json` at `commit`, grouped under the lockfile directory that owns it. A workspace member without its own lockfile belongs to the nearest ancestor with one. */
export function dependencyGroups(
  tracked: readonly string[],
  hasLiveModules: (dir: string) => boolean,
  required: readonly string[] = REQUIRED_INSTALL_DIRS
): Map<string, string[]> {
  const lockDirs = tracked
    .filter((p) => path.posix.basename(p) === 'package-lock.json')
    .map((p) => path.posix.dirname(p));
  const groups = new Map<string, string[]>();
  for (const dir of lockDirs) groups.set(dir, []);
  for (const rel of tracked) {
    if (path.posix.basename(rel) !== 'package.json') continue;
    const dir = path.posix.dirname(rel);
    if (!hasLiveModules(dir)) continue;
    let owner: string | undefined;
    for (const candidate of lockDirs) {
      const inside = candidate === '.' || dir === candidate || dir.startsWith(`${candidate}/`);
      if (inside && (owner === undefined || candidate.length > owner.length)) owner = candidate;
    }
    if (owner !== undefined) groups.get(owner)?.push(dir);
  }
  // A required directory is seeded even when the live tree never installed it, so a gate that reads its node_modules (check:deps, check:types:incremental) finds one.
  for (const dir of required) {
    const members = groups.get(dir);
    if (members !== undefined && !members.includes(dir)) members.push(dir);
  }
  for (const [dir, members] of groups) if (members.length === 0) groups.delete(dir);
  return groups;
}

export interface DepsSeams {
  /** A real install in `dir` of the clone. */
  install: (dir: string) => void;
  /** Where one install per lockfile is kept for later clones to hard-link from; default `~/.cache/rediacc/deps`. */
  cacheRoot?: string;
}

function defaultDepsCache(): string {
  return path.join(process.env['HOME'] ?? os.homedir(), '.cache', 'rediacc', 'deps');
}

/** The shared install for one lockfile directory. The key holds the directory's package.json beside its lockfile, since `realInstall` runs the `install:natives` script read from it. */
export function depsCacheEntry(
  cacheRoot: string,
  dir: string,
  lockText: string,
  pkgText: string
): string {
  return path.join(
    cacheRoot,
    createHash('sha256').update(`${dir}\n${lockText}\n${pkgText}`).digest('hex')
  );
}

function realInstall(dir: string): void {
  sh('npm', ['ci', '--no-audit', '--no-fund'], dir);
  const scripts = (
    JSON.parse(fs.readFileSync(path.join(dir, 'package.json'), 'utf8')) as {
      scripts?: Record<string, string>;
    }
  ).scripts;
  if (scripts?.['install:natives'] !== undefined) sh('npm', ['run', 'install:natives'], dir);
}

/** Paths tracked at `commit` in the console and in each initialized submodule, relative to the root. */
function trackedAt(clone: string, commit: string): string[] {
  const list = (root: string, rev: string, prefix: string): string[] =>
    sh('git', ['ls-tree', '-r', '-z', '--name-only', '--full-tree', rev], root)
      .split('\0')
      .filter(Boolean)
      .map((p) => `${prefix}${p}`);
  const out = list(clone, commit, '');
  for (const [rel, oid] of gitlinksAt(clone, commit)) {
    const sub = path.join(clone, rel);
    if (fs.existsSync(path.join(sub, '.git'))) out.push(...list(sub, oid, `${rel}/`));
  }
  if (out.length === 0) throw new Error(`VACUOUS: no tracked path at ${commit} in ${clone}`);
  return out;
}

/** What `cp` says when a source entry vanished between its directory read and its link: usually a concurrent tool's temp file (`node_modules/.vitest-cache/.tmp-*`). The text cannot tell that from an entry missing for another reason, so both are retried, and a persistent one is thrown after the last attempt. */
const VANISHED_RE = /cannot stat|No such file or directory/;
export const LINK_ATTEMPTS = 3;

/**
 * Gives a hard-linked `node_modules` its own `.package-lock.json`. npm rewrites that file in place, so while the inode was shared an install in one lease rewrote the record of the live checkout and of every other lease (2026-12-23: 44 links, and `pins bump` then refused a tree whose record and files disagreed). The packages themselves stay linked, since npm replaces those files instead of writing into them.
 */
export function ownInstallRecord(nodeModules: string): void {
  const record = path.join(nodeModules, '.package-lock.json');
  if (!fs.existsSync(record)) return;
  const text = fs.readFileSync(record, 'utf8');
  cloneFs.remove(record);
  cloneFs.putState(record, text);
}

/**
 * `cp -al source dest`, again from scratch when a source entry vanished mid-copy: a concurrent vitest writes and deletes temp files under `node_modules/.vitest-cache`, and one that disappears after `cp` listed it fails the whole copy (a writer lease was refused this way on 2026-11-15). The partial `dest` is removed before each retry; any other failure, and a missing-entry error on the last attempt, is thrown as it is. Returns the attempt that succeeded.
 */
export function linkTreeRetrying(
  source: string,
  dest: string,
  io: { copy: (source: string, dest: string) => void; remove: (dest: string) => void },
  attempts = LINK_ATTEMPTS
): number {
  for (let attempt = 1; ; attempt++) {
    try {
      io.copy(source, dest);
      ownInstallRecord(dest);
      return attempt;
    } catch (err) {
      if (attempt >= attempts || !VANISHED_RE.test((err as Error).message)) throw err;
      io.remove(dest);
    }
  }
}

/**
 * Dependencies for every lockfile directory the live tree has installed. The live install is hard-link copied when its hidden lockfile matches the lockfile at HEAD, and left alone when the clone already holds that exact install; a difference gets one real `npm ci` per lockfile, kept under `~/.cache/rediacc/deps/<sha256>/`, and every later clone hard-links from that copy. Returns one line per group that changed.
 */
export function syncDependencies(
  clone: string,
  live: string,
  commit: string,
  seams: DepsSeams = { install: realInstall }
): string[] {
  const stampPath = `${clone}.deps.json`;
  let stamps: Record<string, string> = {};
  try {
    stamps = JSON.parse(fs.readFileSync(stampPath, 'utf8')) as Record<string, string>;
  } catch {
    stamps = {};
  }
  const groups = dependencyGroups(trackedAt(clone, commit), (dir) =>
    fs.existsSync(path.join(live, dir, 'node_modules'))
  );
  const notes: string[] = [];
  for (const [dir, members] of groups) {
    const lockText = fs.readFileSync(path.join(clone, dir, 'package-lock.json'), 'utf8');
    const hiddenPath = path.join(live, dir, 'node_modules', '.package-lock.json');
    const hiddenText = fs.existsSync(hiddenPath) ? fs.readFileSync(hiddenPath, 'utf8') : '{}';
    const difference =
      lockDifference(lockText, hiddenText) ?? installedDifference(path.join(live, dir), hiddenText);
    const digest = createHash('sha256')
      .update(difference === undefined ? `link\n${hiddenText}` : `install\n${lockText}`)
      .digest('hex');
    const present = members.every((m) => fs.existsSync(path.join(clone, m, 'node_modules')));
    if (stamps[dir] === digest && present) continue;
    for (const m of members) cloneFs.remove(path.join(clone, m, 'node_modules'));
    if (difference === undefined) {
      for (const m of members)
        linkTreeRetrying(path.join(live, m, 'node_modules'), path.join(clone, m, 'node_modules'), {
          copy: (source, dest) => void sh('cp', ['-al', source, dest], live),
          remove: (dest) => cloneFs.remove(dest),
        });
      notes.push(`${dir}: hard-linked ${members.length} node_modules from the live install`);
    } else {
      const entry = depsCacheEntry(
        seams.cacheRoot ?? defaultDepsCache(),
        dir,
        lockText,
        fs.readFileSync(path.join(clone, dir, 'package.json'), 'utf8')
      );
      const marker = path.join(entry, '.complete');
      let how: string;
      if (fs.existsSync(marker)) {
        for (const m of members)
          linkTreeRetrying(
            path.join(entry, m, 'node_modules'),
            path.join(clone, m, 'node_modules'),
            {
              copy: (source, dest) => void sh('cp', ['-al', source, dest], clone),
              remove: (dest) => cloneFs.remove(dest),
            }
          );
        how = 'hard-linked from the shared install';
      } else {
        seams.install(path.join(clone, dir));
        // A private copy: the clone's own tree stays writable without touching the cached one. Built beside the entry and renamed, so a half-written entry is never read.
        const tmp = `${entry}.tmp-${process.pid}`;
        cloneFs.remove(tmp);
        const installed = members.every((m) => fs.existsSync(path.join(clone, m, 'node_modules')));
        for (const m of members) cloneFs.ensureDir(path.dirname(path.join(tmp, m, 'node_modules')));
        for (const m of installed ? members : [])
          sh(
            'cp',
            ['-a', path.join(clone, m, 'node_modules'), path.join(tmp, m, 'node_modules')],
            clone
          );
        // Every later lease hard-links these inodes, so an in-place write in one lease would change the cache and every other lease. Read-only files turn that write into an EACCES for a non-root process, while a tool that replaces a file (unlink, then create) still works. A root process bypasses the permission bits, so under root the protection does not hold and an in-place write still reaches the shared cache.
        if (installed) {
          sh('chmod', ['-R', 'a-w', tmp], clone);
          sh('find', [tmp, '-type', 'd', '-exec', 'chmod', 'u+w', '{}', '+'], clone);
        }
        cloneFs.putState(path.join(tmp, '.complete'), `${dir}\n`);
        if (!installed) {
          cloneFs.remove(tmp);
          how = 'real install, not shared (the install left no node_modules)';
        } else {
          try {
            fs.renameSync(tmp, entry);
            how = 'real install, now shared';
          } catch (err) {
            cloneFs.remove(tmp);
            how = fs.existsSync(marker)
              ? 'real install; another seed shared the same install first'
              : `real install, not shared (${(err as Error).message})`;
          }
        }
      }
      notes.push(`${dir}: ${how}, the live node_modules differs (${difference})`);
    }
    stamps[dir] = digest;
  }
  cloneFs.putState(stampPath, `${JSON.stringify(stamps, null, 2)}\n`);
  return notes;
}

function syncCaches(clone: string, live: string): void {
  const exclude = path.join(
    sh('git', ['rev-parse', '--absolute-git-dir'], clone),
    'info',
    'exclude'
  );
  cloneFs.ensureDir(path.dirname(exclude));
  // A `.venv/` ignore rule matches directories, and a link to one is not a directory, so the link would read as untracked and disable the carry.
  const wanted = LINKED_CACHES.map((rel) => `/${rel}`);
  const current = fs.existsSync(exclude) ? fs.readFileSync(exclude, 'utf8') : '';
  const missing = wanted.filter((line) => !current.split('\n').includes(line));
  if (missing.length > 0) cloneFs.append(exclude, `${missing.join('\n')}\n`);
  for (const rel of LINKED_CACHES) {
    const source = path.join(live, rel);
    if (!fs.existsSync(source)) continue;
    const dest = path.join(clone, rel);
    cloneFs.ensureDir(path.dirname(dest));
    sh('ln', ['-sfn', source, dest], clone);
  }
  for (const rel of SEEDED_FILES) {
    const source = path.join(live, rel);
    const dest = path.join(clone, rel);
    if (!fs.existsSync(source) || fs.existsSync(dest)) continue;
    cloneFs.ensureDir(path.dirname(dest));
    cloneFs.copy(source, dest);
  }
}

/** Path, size and mtime of every entry under a directory (stat only, no content read): what a rebuild moves. Each directory contributes its own relative name, so an added or removed empty subdirectory moves it too. A rebuild that rewrites a file in place leaves the parent directory's mtime alone, so a top-level listing would miss it. Recorded apart from the copy, because a file in the copy is the same inode as the live one, so an in-place write there would compare equal to itself. */
export function fingerprint(dir: string, prefix = ''): string {
  return fs
    .readdirSync(dir)
    .sort((x, y) => Number(x > y) - Number(x < y))
    .map((name) => {
      const full = path.join(dir, name);
      const stat = fs.lstatSync(full);
      if (stat.isDirectory()) {
        const inner = fingerprint(full, `${prefix}${name}/`);
        return inner === '' ? `${prefix}${name}/` : `${prefix}${name}/\n${inner}`;
      }
      return `${prefix}${name}:${stat.size}:${stat.mtimeMs}`;
    })
    .join('\n');
}

/** Copies each build output that moved since the last copy; a directory absent in the live tree stays absent, the state the live tree judges in. */
export function syncBuilds(
  clone: string,
  live: string,
  builds: readonly SeededBuild[] = SEEDED_BUILDS
): void {
  const recordPath = `${clone}.builds.json`;
  let record: Record<string, string> = {};
  try {
    record = JSON.parse(fs.readFileSync(recordPath, 'utf8')) as Record<string, string>;
  } catch {
    record = {};
  }
  for (const { path: build, link = true } of builds) {
    const source = path.join(live, build);
    if (!fs.existsSync(source)) continue;
    const dest = path.join(clone, build);
    const seen = fingerprint(source);
    if (fs.existsSync(dest) && record[build] === seen) continue;
    cloneFs.remove(dest);
    cloneFs.ensureDir(path.dirname(dest));
    sh('cp', [link ? '-al' : '-a', source, dest], live);
    record[build] = seen;
  }
  cloneFs.putState(recordPath, `${JSON.stringify(record, null, 2)}\n`);
}

/** A plain `ln -s` onto an existing link plants `node_modules/node_modules` in the live tree (2026-10-11), and npm then reads the root as empty. Nothing here spells that, and this says so on every run. */
export function assertNoSelfLoop(root: string): void {
  const loop = path.join(root, 'node_modules', 'node_modules');
  if (fs.lstatSync(loop, { throwIfNoEntry: false }) !== undefined)
    throw new Error(`${loop} exists: a self-link inside node_modules`);
}

/**
 * The trace receipts of two checkouts as one file, oldest first, so the newest row of a gate is the one that counts. A receipt names the judge and the bytes it vouches for, and its reader recomputes both, so a row that does not fit a checkout is stale there whoever wrote it. A line that is no row is left out.
 */
export function mergeReceiptLines(...texts: string[]): string {
  const rows = new Map<string, string>();
  for (const line of texts.flatMap((text) => text.split('\n'))) {
    if (line.trim() === '') continue;
    try {
      rows.set(line, String((JSON.parse(line) as { at?: unknown }).at ?? ''));
    } catch {
      // Half a row of an interrupted append vouches for nothing.
    }
  }
  const sorted = [...rows].sort(([, a], [, b]) => a.localeCompare(b));
  return sorted.map(([line]) => `${line}\n`).join('');
}

/** Hands the clone the trace receipts of the live checkout and its leases, which live in a git directory of their own. */
function syncTraceReceipts(clone: string, live: string): void {
  const from = receiptsPath(live);
  if (!fs.existsSync(from)) return;
  const to = receiptsPath(clone);
  const held = fs.existsSync(to) ? fs.readFileSync(to, 'utf8') : '';
  cloneFs.putState(to, mergeReceiptLines(held, fs.readFileSync(from, 'utf8')));
}

export interface Prepared {
  clone: string;
  head: string;
  tree: string;
  branch: string;
  fresh: boolean;
  notes: string[];
}

export interface PrepareInput {
  live: string;
  clone: string;
  seams?: DepsSeams;
  /** A pinned run's full sha, an ancestor of the live HEAD (`pinnedCommit`); absent, the clone takes the live HEAD. */
  commit?: string;
}

/** Makes or refreshes the clone at the live HEAD, or at `commit` for a pinned run: full history, the live view of origin, the same branch name, submodules at the gitlinks, dependencies, an empty `git status`. Throws with the reason on anything it cannot do. */
export function prepareClone({ live, clone, seams, commit }: PrepareInput): Prepared {
  const head = commit ?? sh('git', ['rev-parse', 'HEAD'], live);
  const tree = sh('git', ['rev-parse', `${head}^{tree}`], live);
  const branch = sh('git', ['branch', '--show-current'], live);
  const relToLive = path.relative(fs.realpathSync(live), clone);
  if (!relToLive.startsWith('..') && !path.isAbsolute(relToLive))
    throw new Error(`the clone ${clone} would sit inside the checkout it judges`);
  const parent = path.dirname(clone);
  cloneFs.ensureDir(parent);
  const fresh = !fs.existsSync(path.join(clone, '.git'));
  if (fresh) {
    if (fs.existsSync(clone) && fs.readdirSync(clone).length > 0)
      throw new Error(`${clone} exists and is not a clone`);
    cloneFs.remove(clone);
    const partial = `${clone}.partial-${process.pid}`;
    cloneFs.remove(partial);
    sh('git', ['clone', '-q', '--local', '--no-checkout', live, partial], parent);
    cloneFs.move(partial, clone);
  }
  // The clone's origin is the checkout's origin, so a gate reading `origin/main` or the last push sees what the live tree sees.
  const origin = shTry('git', ['remote', 'get-url', 'origin'], live);
  if (origin !== undefined) sh('git', ['remote', 'set-url', 'origin', origin], clone);
  sh(
    'git',
    [
      'fetch',
      '-q',
      '--no-recurse-submodules',
      '--update-head-ok',
      '--tags',
      '--force',
      live,
      '+HEAD:refs/ci-quick/head',
      '+refs/remotes/origin/*:refs/remotes/origin/*',
    ],
    clone
  );
  // A LOCAL IDENTITY ONLY, and only when the checkout has one. A global one already reaches the clone, and a local copy of it is a second `--show-origin` line, which is exactly what block_unlinked_commit_author's frozen goldens read: 20 pytest cases went red in the clean clone on that alone.
  for (const key of ['user.name', 'user.email']) {
    const value = shTry('git', ['config', '--local', key], live);
    if (value !== undefined) sh('git', ['config', '--local', key, value], clone);
    else shTry('git', ['config', '--local', '--unset', key], clone);
  }
  if (branch === '') sh('git', ['checkout', '-q', '-f', '--detach', head], clone);
  else {
    sh('git', ['checkout', '-q', '-f', '-B', branch, head], clone);
    if (origin !== undefined) {
      sh('git', ['config', `branch.${branch}.remote`, 'origin'], clone);
      sh('git', ['config', `branch.${branch}.merge`, `refs/heads/${branch}`], clone);
    }
  }
  sh('git', ['reset', '-q', '--hard', head], clone);
  sh('git', ['clean', '-ffdq'], clone);
  syncSubmodules(clone, live, head);
  const notes = syncDependencies(clone, live, head, seams);
  syncCaches(clone, live);
  syncBuilds(clone, live);
  syncTraceReceipts(clone, live);
  assertNoSelfLoop(live);
  assertNoSelfLoop(clone);
  const porcelain = sh('git', ['status', '--porcelain'], clone);
  if (porcelain !== '')
    throw new Error(
      `the clone is not clean after setup: ${porcelain.split('\n').slice(0, 3).join(' | ')}`
    );
  if (sh('git', ['rev-parse', 'HEAD^{tree}'], clone) !== tree)
    throw new Error(
      `the clone did not reach the tree of ${commit === undefined ? 'the live HEAD' : `the pinned commit ${commit.slice(0, 12)}`}`
    );
  return { clone, head, tree, branch, fresh, notes };
}

interface LockBody {
  pid: number;
  at: string;
}

function lockHolder(lockPath: string): LockBody | undefined {
  try {
    return JSON.parse(fs.readFileSync(lockPath, 'utf8')) as LockBody;
  } catch {
    return undefined;
  }
}

/** A pid that is not a positive integer names no process: `kill(0, 0)` and `kill(-1, 0)` signal a whole group and succeed, so a lock recording one would never be taken over. */
export function pidAlive(pid: number): boolean {
  if (!Number.isInteger(pid) || pid <= 0) return false;
  try {
    process.kill(pid, 0);
    return true;
  } catch (err) {
    return (err as NodeJS.ErrnoException).code === 'EPERM';
  }
}

/** One `wx` create is the atomic step. A holder whose pid is gone left a stale file, and the rename makes that takeover atomic between two waiters. False when the holder is still alive after `waitMs`. */
export async function acquireLock(
  lockPath: string,
  log: (line: string) => void,
  waitMs = LOCK_WAIT_MS,
  pollMs = LOCK_POLL_MS
): Promise<boolean> {
  fs.mkdirSync(path.dirname(lockPath), { recursive: true });
  const deadline = Date.now() + waitMs;
  let announced = false;
  for (;;) {
    try {
      const fd = fs.openSync(lockPath, 'wx');
      const body: LockBody = { pid: process.pid, at: new Date().toISOString() };
      fs.writeSync(fd, JSON.stringify(body));
      fs.closeSync(fd);
      return true;
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code !== 'EEXIST') throw err;
    }
    const holder = lockHolder(lockPath);
    if (holder !== undefined && !pidAlive(holder.pid)) {
      const stale = `${lockPath}.stale-${process.pid}`;
      try {
        fs.renameSync(lockPath, stale);
        fs.rmSync(stale, { force: true });
      } catch {
        /* a peer took it over first; the next create decides */
      }
      continue;
    }
    if (!announced) {
      log(
        `ci:quick: another session holds this checkout's clone (pid ${holder?.pid ?? '?'} since ${holder?.at ?? '?'}); waiting, and what it judges at this HEAD will carry\n`
      );
      announced = true;
    }
    if (Date.now() >= deadline) return false;
    await new Promise((resolve) => setTimeout(resolve, pollMs));
  }
}

export interface ReceiptShape {
  schema?: number;
  whole?: boolean;
  headTree?: string;
  exitCode?: number;
  failed?: string[];
  blocked?: string[];
  findings?: Record<string, string[] | null>;
  gates?: Record<string, { verdict?: string; carriedFrom?: unknown } | undefined>;
  advances?: { to?: string; gates?: Record<string, number> }[];
}

/** The tree a receipt vouches for: its own, moved along its advances. */
export function vouchedTree(receipt: ReceiptShape): string {
  const steps = receipt.advances ?? [];
  return steps.length > 0 ? (steps[steps.length - 1].to ?? '') : (receipt.headTree ?? '');
}

/** Why a whole-lane run did NOT leave a judged receipt, or undefined when it did. `writtenAfter` is when this run began: a receipt from an earlier run is no evidence about this one. */
export function unjudged(
  receipt: ReceiptShape | undefined,
  mtimeMs: number,
  writtenAfter: number,
  tree: string
): string | undefined {
  if (receipt === undefined) return 'no receipt exists';
  if (mtimeMs < writtenAfter) return 'the receipt on disk predates this run';
  if (receipt.whole !== true) return 'the receipt is not whole';
  if (vouchedTree(receipt) !== tree)
    return `the receipt vouches for ${vouchedTree(receipt) || 'no tree'}, this run judged ${tree}`;
  return undefined;
}

/** HEAD's committed carried-reds.json in `live`, the copy the push guard reads (never the working tree's, never the judged clone's); undefined when HEAD holds none or git cannot answer, which `carriedOnly` reads as nothing carried. */
export function headCarriedText(live: string): string | undefined {
  return shTry('git', ['show', 'HEAD:.ci/config/carried-reds.json'], live);
}

/** A carried finding-key pattern as an anchored regex: `*` matches any run of characters, every other character is literal. The twin of block_unverified_push.carry_pattern_re. */
function carryPatternRe(glob: string): RegExp {
  const body = glob
    .split('*')
    .map((part) => part.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))
    .join('.*');
  return new RegExp(`^${body}$`, 's');
}

/** The receipt verdicts of a gate that did not run here; the guard does not read a carry of one as stale (block_unverified_push.NOT_RUN_VERDICTS). */
const NOT_RUN_VERDICTS: ReadonlySet<string> = new Set(['deferred', 'ciOnly', 'blocked']);

/** A non-empty list of non-empty strings. */
const isKeyList = (v: unknown): v is string[] =>
  Array.isArray(v) && v.length > 0 && v.every((k) => typeof k === 'string' && k !== '');

/**
 * carried-reds.json as the push guard's parse_carry_doc reads it, for what `carriedOnly` needs: the whole-gate (`*`) gates, the keyed gates with their keys unioned across entries, and the pattern globs by gate, each from an entry whose reason clears the bar (block_unverified_push REASON_MIN 80, STAR_REASON_MIN 160 for `*`, and for `*` an operator ruling `ASKED:<YYYY-MM-DDTHH:MM>Z` too; an entry under it carries nothing). Undefined (nothing carried) on whatever the guard reads as a schema error: unparseable text, no `version: 2`, no `carried` list, an entry with no gate, an empty key list, a pattern entry beside `findings`, with an empty or match-all glob or with no `expires` date, one gate carried both by `*` and by keys. Also undefined, on the strict side of the guard, when any pattern entry is past its `expires` on `today`: read per entry, before the reason bar, so neither an under-bar entry nor a later entry for the same glob hides it (the guard skips the first and merges the second away); an extra refusal only costs a follow.
 */
function readCarry(
  text: string | undefined,
  today: string
):
  | { star: Set<string>; keyed: Map<string, Set<string>>; patterns: Map<string, string[]> }
  | undefined {
  if (text === undefined) return undefined;
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    return undefined;
  }
  if (parsed === null || typeof parsed !== 'object') return undefined;
  const doc = parsed as { version?: unknown; carried?: unknown };
  if (doc.version !== 2) return undefined;
  if (!Array.isArray(doc.carried)) return undefined;
  const star = new Set<string>();
  const keyed = new Map<string, Set<string>>();
  const patterns = new Map<string, string[]>();
  const shapes = new Map<string, 'keys' | '*'>();
  for (const e of doc.carried) {
    const x = (e ?? {}) as {
      gate?: unknown;
      findings?: unknown;
      patterns?: unknown;
      reason?: unknown;
      expires?: unknown;
    };
    if (typeof x.gate !== 'string' || x.gate === '') return undefined;
    const reason = typeof x.reason === 'string' ? x.reason : '';
    let shape: 'keys' | '*';
    if (x.patterns !== undefined && x.patterns !== null) {
      if (x.findings !== undefined && x.findings !== null) return undefined;
      if (!isKeyList(x.patterns) || x.patterns.some((g) => /^\*+$/.test(g))) return undefined;
      if (typeof x.expires !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(x.expires)) return undefined;
      if (x.expires < today) return undefined;
      shape = 'keys';
    } else if (x.findings === '*') shape = '*';
    else if (isKeyList(x.findings)) shape = 'keys';
    else return undefined;
    if ((shapes.get(x.gate) ?? shape) !== shape) return undefined;
    shapes.set(x.gate, shape);
    if (reason.length < (shape === '*' ? 160 : 80)) continue;
    // A whole-gate carry with no operator ruling carries nothing (block_unverified_push STAR_ASKED_RE, operator ruling 2026-11-29). ASCII digits, as the Python twin (review ba5e3593.1). The shape only: the push clone has no session transcript, and the push guard proves each ruling minute origin does not carry yet (unproven_star_rulings, review d9aed0b5.1).
    if (shape === '*' && !/ASKED:[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}Z/.test(reason))
      continue;
    if (isKeyList(x.patterns))
      patterns.set(x.gate, [...(patterns.get(x.gate) ?? []), ...x.patterns]);
    else if (shape === '*') star.add(x.gate);
    else {
      const keys = keyed.get(x.gate) ?? new Set<string>();
      for (const k of x.findings as string[]) keys.add(k);
      keyed.set(x.gate, keys);
    }
  }
  return { star, keyed, patterns };
}

/** Whether a RED receipt is red only on gates `.ci/config/carried-reds.json` carries, the way the push guard reads it (block_unverified_push.carried_verdict): something failed and every failed gate is carried whole (`*`, for a gate that recorded no key list), or every string key the receipt recorded for it is a carried key or matches a live pattern (only `*` is special). The twin of wl_review.py `carried_only`, judged by the same rules.
 * Such a run is not green, and its exit stays 1, but it may still be carried forward to HEAD, because the push guard would admit it there (#68452957). Like the guard it WARNS and does not refuse on a carried key the run did not report (flapping findings) or on a gate carried only by patterns that is not red; it refuses on a schema error (`readCarry`), on a key nothing covers, on a red that recorded no key under a keyed or pattern carry, and on a keyed or `*` carry of a gate that is neither red nor recorded as not run. Stricter than the guard in one place: any pattern entry past its `expires` refuses (`readCarry`). Pure given `today` (UTC `YYYY-MM-DD`); its default reads the clock. */
export function carriedOnly(
  receipt: ReceiptShape | undefined,
  carriedText: string | undefined,
  today: string = new Date().toISOString().slice(0, 10)
): boolean {
  if (receipt === undefined || receipt.whole !== true) return false;
  const rawFailed: unknown = receipt.failed ?? [];
  // A `failed` that is not a list of gate ids is a damaged receipt, which the guard refuses (block_unverified_push `failed-damaged`): a non-string entry is never dropped to let the strings beside it decide.
  if (!Array.isArray(rawFailed) || !rawFailed.every((g) => typeof g === 'string')) return false;
  const failed = rawFailed as string[];
  // A gate that could not run here (`blocked`) is admitted by the guard as it is, so it does not decide this either.
  if (failed.length === 0) return false;
  const carry = readCarry(carriedText, today);
  if (carry === undefined) return false;
  const notRun = new Set(
    Object.entries(receipt.gates ?? {})
      .filter(([, g]) => NOT_RUN_VERDICTS.has(g?.verdict ?? ''))
      .map(([id]) => id)
  );
  // A keyed or whole-gate carry of a gate that is neither red nor recorded as not run is stale: the guard refuses it. A gate carried only by patterns that did not fail is a warning there.
  for (const gate of [...carry.star, ...carry.keyed.keys()])
    if (!failed.includes(gate) && !notRun.has(gate)) return false;
  return failed.every((id) => {
    const raw: unknown = receipt.findings?.[id];
    // The guard refuses `*` for a gate that records a key list, an empty one included.
    if (carry.star.has(id)) return !Array.isArray(raw);
    const named = carry.keyed.get(id);
    const globs = carry.patterns.get(id) ?? [];
    if (named === undefined && globs.length === 0) return false;
    const keys = Array.isArray(raw) ? raw.filter((k): k is string => typeof k === 'string') : [];
    // A red that names no key is not covered by a keyed or pattern carry: `every` on an empty list would pass it.
    if (keys.length === 0) return false;
    const res = globs.map(carryPatternRe);
    return keys.every((k) => named?.has(k) === true || res.some((re) => re.test(k)));
  });
}

/** The exit of a whole-lane run: the runner's own when it failed, and otherwise what the receipt it left says. An advance over a red receipt used to exit 0 (#ea5e31cd). */
export function wholeExit(runnerExit: number, receipt: ReceiptShape | undefined): number {
  if (runnerExit !== 0) return runnerExit;
  if (receipt === undefined) return 1;
  return receipt.exitCode === 0 && (receipt.failed ?? []).length === 0 ? 0 : 1;
}

/** The one end-of-run line, plus the repair line on a red. */
export function summaryLines(input: {
  receipt: ReceiptShape | undefined;
  exit: number;
  wallMs: number;
  setupMs: number;
  where: string;
}): string[] {
  const { receipt, exit, wallMs, setupMs, where } = input;
  const seconds = (ms: number): string => `${Math.round(ms / 1000)} s`;
  const gates = Object.values(receipt?.gates ?? {});
  const carried = gates.filter(
    (g) => g?.carriedFrom !== undefined && g.carriedFrom !== null
  ).length;
  const ran = gates.filter(
    (g) =>
      (g?.carriedFrom === undefined || g.carriedFrom === null) &&
      (g?.verdict === 'ok' || g?.verdict === 'fail' || g?.verdict === 'blocked')
  ).length;
  const steps = receipt?.advances ?? [];
  const advanced = steps.length > 0 ? `, advanced ${steps.length} record-only step(s)` : '';
  const lines = [
    `ci:quick: carried ${carried}, ran ${ran}${advanced}, wall ${seconds(wallMs)} (setup ${seconds(setupMs)}), exit ${exit}, in ${where}\n`,
  ];
  if (exit !== 0) {
    const failed = receipt?.failed ?? [];
    if (failed.length > 0) lines.push(`ci:quick: RED: ${failed.join(', ')}\n`);
    const carriedRed = failed.filter((id) => {
      const from = receipt?.gates?.[id]?.carriedFrom;
      return from !== undefined && from !== null;
    });
    // The runner never carries a red (run.ts decideCarry), but a receipt written before that rule did: a red naming a carried verdict is most likely such an old receipt, so say that and how to clear it rather than blaming the runner.
    if (carriedRed.length > 0)
      lines.push(
        `ci:quick: STALE RECEIPT: these reds name a carried verdict, which the current runner never writes (it re-judges every red), so the receipt most likely predates that rule: ${carriedRed.join(', ')}. An old receipt can trigger this; clear it by judging every gate fresh with: npm run ci:quick -- --no-carry. If a fresh run writes the same shape again, the runner itself is broken.\n`
      );
    lines.push(
      'ci:quick: repair in this checkout with the narrow set, which judges the working tree and writes no receipt:\n  npm run ci -- --narrow\n'
    );
  }
  return lines;
}

export type Follow =
  { kind: 'done' } | { kind: 'skip'; why: string } | { kind: 'follow'; why: string };

/** Whether a clone run is followed by a pass at the live HEAD (agent/plans/PLAN-push-decoupling.md D1.2). Only a green first run is followed, or one red only on gates carried-reds.json carries (`firstCarriedOnly`, judged as the push guard judges it): any other red one is repaired before anything is brought forward. A pinned run is followed even when its tree equals HEAD's, because it never writes the latest receipt the push guard reads (the follow pass carries it there). A latest receipt that is whole, green and already vouches for HEAD's tree is a newer receipt, left alone. Pure, so the selftest drives every branch. */
export function followOf(input: {
  pinned: boolean;
  judgedTree: string;
  liveTree: string | undefined;
  firstExit: number;
  /** The first run is red only on carried gates (`carriedOnly`): followed like a green one, because the push guard admits it. */
  firstCarriedOnly?: boolean;
  latest: ReceiptShape | undefined;
}): Follow {
  const { pinned, judgedTree, liveTree, firstExit, firstCarriedOnly, latest } = input;
  if (!pinned && liveTree === judgedTree) return { kind: 'done' };
  if (liveTree === undefined || liveTree === '')
    return { kind: 'skip', why: 'HEAD^{tree} is unreadable in the checkout' };
  if (firstExit !== 0 && firstCarriedOnly !== true)
    return {
      kind: 'skip',
      why: `the run over tree ${judgedTree.slice(0, 12)} is not green, so nothing is carried to HEAD tree ${liveTree.slice(0, 12)}`,
    };
  if (
    latest?.whole === true &&
    latest.exitCode === 0 &&
    (latest.failed ?? []).length === 0 &&
    vouchedTree(latest) === liveTree
  )
    return {
      kind: 'skip',
      why: `${RECEIPT_REL} already vouches for HEAD tree ${liveTree.slice(0, 12)} and is left alone`,
    };
  return {
    kind: 'follow',
    why: pinned
      ? `the pinned tree ${judgedTree.slice(0, 12)} is behind HEAD tree ${liveTree.slice(0, 12)}`
      : `HEAD moved during the run, from tree ${judgedTree.slice(0, 12)} to ${liveTree.slice(0, 12)}`,
  };
}

/** Why the per-tree archive does not hold a whole receipt for `tree`, or undefined when it does. The same admission test `block_unverified_push.read_receipt` applies to the copy, plus one more: with `writtenAfter` (when this run began), an archive an earlier run left is no evidence about this one, so a failed archive write cannot exit 0 on a stale copy. */
export function unarchived(live: string, tree: string, writtenAfter?: number): string | undefined {
  const file = path.join(live, ARCHIVE_REL, `${tree}.json`);
  const { receipt, mtimeMs } = readReceipt(file);
  if (receipt === undefined) return `no archived receipt at ${file}`;
  if (writtenAfter !== undefined && mtimeMs < writtenAfter)
    return `the archived receipt ${file} predates this run`;
  if (receipt.headTree !== tree) return `${file} names tree ${receipt.headTree ?? 'none'}`;
  if (receipt.whole !== true) return `${file} is not whole`;
  return undefined;
}

function readReceipt(file: string): {
  receipt?: ReceiptShape;
  mtimeMs: number;
} {
  try {
    return {
      receipt: JSON.parse(fs.readFileSync(file, 'utf8')) as ReceiptShape,
      mtimeMs: fs.statSync(file).mtimeMs,
    };
  } catch {
    return { mtimeMs: 0 };
  }
}

/** Runs one child to exit with stdio inherited; a signal to this process goes on to it, so the runner's own handler stops its gates. */
function runChild(
  cmd: string,
  args: string[],
  cwd: string,
  env: NodeJS.ProcessEnv
): Promise<number> {
  return new Promise((resolve) => {
    const child = spawn(cmd, args, { cwd, env, stdio: 'inherit' });
    const forward = (signal: NodeJS.Signals): void => {
      child.kill(signal);
    };
    process.on('SIGTERM', forward);
    process.on('SIGINT', forward);
    const done = (code: number): void => {
      process.off('SIGTERM', forward);
      process.off('SIGINT', forward);
      resolve(code);
    };
    child.on('error', (err) => {
      process.stderr.write(`ci:quick: could not start ${cmd}: ${err.message}\n`);
      done(127);
    });
    child.on('exit', (code, signal) => {
      done(code ?? 128 + (os.constants.signals[signal ?? 'SIGTERM'] ?? 15));
    });
  });
}

export interface QuickSeams {
  live: string;
  env: NodeJS.ProcessEnv;
  log: (text: string) => void;
  prepare: (input: PrepareInput) => Prepared;
  /** Runs `run.ts <args>` in `cwd`, returning its exit code. */
  runner: (cwd: string, args: string[], env: NodeJS.ProcessEnv) => Promise<number>;
  /** `waitMs` 0 asks once and does not wait (`--advance-only`). */
  acquire: (lockPath: string, waitMs?: number) => Promise<boolean>;
  now: () => number;
}

/** `--selftest` first, because the receipt is minted only by a runner that proved it can fail; then the lane. */
async function selftestThenLane(
  seams: QuickSeams,
  cwd: string,
  lane: string[],
  env: NodeJS.ProcessEnv
): Promise<number> {
  const self = await seams.runner(cwd, ['--selftest'], env);
  return self !== 0 ? self : seams.runner(cwd, lane, env);
}

/** Whichever tree ran, the end of a whole-lane run is the same: judge what it left. */
function finishWhole(
  seams: QuickSeams,
  input: {
    runnerExit: number;
    startedAt: number;
    setupMs: number;
    tree: string;
    where: string;
    /** Where the runner was told to write; the live checkout's own receipt when absent. */
    receiptPath?: string;
    /** A pinned run must also leave the whole receipt in the per-tree archive the push guard reads first. */
    archived?: boolean;
  }
): number {
  const receiptPath = input.receiptPath ?? path.join(seams.live, RECEIPT_REL);
  const { receipt, mtimeMs } = readReceipt(receiptPath);
  let why = unjudged(receipt, mtimeMs, input.startedAt, input.tree);
  if (why === undefined && input.archived === true)
    why = unarchived(seams.live, input.tree, input.startedAt);
  let exit = wholeExit(input.runnerExit, receipt);
  if (why !== undefined) {
    seams.log(`ci:quick: NO JUDGED RECEIPT at ${receiptPath}: ${why}\n`);
    if (exit === 0) exit = 1;
  }
  for (const line of summaryLines({
    receipt: why === undefined ? receipt : undefined,
    exit,
    wallMs: seams.now() - input.startedAt,
    setupMs: input.setupMs,
    where: input.where,
  }))
    seams.log(line);
  return exit;
}

/** K2: the flag a whole-lane run in the kept clone passes the runner, so a red in the preflight (the carry-exempt clock and network gates, the learned leaders) ends the run within about a minute with exit 3 and no receipt. `--keep-going` is the escape that runs the whole lane for every red. */
export const STOP_ON_PREFLIGHT = '--stop-on-stage-red=preflight';

/** The runner arguments of a lane: `--quick`, the pass-through flags, and the preflight stop on a whole-lane clone run (not an advance, which runs no lane, and not under `--keep-going`). */
export function laneOf(route: Exclude<Route, { kind: 'refused' }>, keepGoing: boolean): string[] {
  // Whole-lane only: every pass-through flag is one routeOf lets a clone run keep, so a gate selection (`--only`, `--skip`, `--narrow`) never gets the stop even if a caller builds such a route by hand.
  const whole = route.pass.every(
    (arg, i, all) =>
      PASS_THROUGH_FLAGS.has(arg) ||
      PASS_THROUGH_VALUE_FLAGS.has(arg) ||
      PASS_THROUGH_VALUE_FLAGS.has(all[i - 1] ?? '')
  );
  const stop = route.kind === 'clone' && whole && !keepGoing && route.advanceOnly !== true;
  return ['--quick', ...route.pass, ...(stop ? [STOP_ON_PREFLIGHT] : [])];
}

export async function quickMain(rawArgs: readonly string[], seams: QuickSeams): Promise<number> {
  const startedAt = seams.now();
  const keepGoing = rawArgs.includes('--keep-going');
  const args = rawArgs.filter((arg) => arg !== '--keep-going');
  const route = routeOf(args, seams.env, seams.live);
  if (route.kind === 'refused') {
    seams.log(`ci:quick: REFUSED: ${route.why}\n`);
    return 1;
  }
  const lane = laneOf(route, keepGoing);
  if (route.kind === 'here') {
    const whole = route.pass.length === 0;
    seams.log(`ci:quick: running in this checkout, ${seams.live} (${route.why})\n`);
    const exit = await selftestThenLane(seams, seams.live, lane, seams.env);
    if (!whole || seams.env[IN_CLONE_ENV] === '1') return exit;
    return finishWhole(seams, {
      runnerExit: exit,
      startedAt,
      setupMs: 0,
      tree: sh('git', ['rev-parse', 'HEAD^{tree}'], seams.live),
      where: `this checkout (${route.why})`,
    });
  }

  // A PINNED RUN is resolved before the lock and the clone: a sha that is not an ancestor of HEAD touches neither.
  let commit: string | undefined;
  if (route.commit !== undefined) {
    const pin = pinnedCommit(seams.live, route.commit);
    if ('why' in pin) {
      seams.log(`ci:quick: REFUSED: ${pin.why}\n`);
      return 1;
    }
    commit = pin.sha;
  }
  const clone = cloneDirFor(seams.live, seams.env);
  const receiptPath = path.join(
    seams.live,
    commit === undefined ? RECEIPT_REL : PINNED_RECEIPT_REL
  );
  const lockPath = `${clone}.lock`;
  let prepared: Prepared | undefined;
  let why = '';
  let locked = false;
  try {
    locked = await seams.acquire(lockPath, route.advanceOnly === true ? 0 : undefined);
    if (locked) prepared = seams.prepare({ live: seams.live, clone, commit });
    else why = `another session held ${lockPath} past the wait`;
  } catch (err) {
    why = (err as Error).message;
  }
  try {
    // AN ADVANCE ONLY (`--advance-only`, agent/plans/PLAN-push-decoupling.md R3): the readers of a record-only commit in the clone at HEAD, or nothing. It never falls back, never waits for the clone (a ci:quick holding it follows HEAD itself), and never runs the lane.
    if (route.advanceOnly === true) {
      if (!locked) {
        seams.log(
          `ci:quick: ADVANCE NOT TAKEN: another ci:quick run holds ${lockPath}, and its follow pass brings the receipt to HEAD\n`
        );
        return ADVANCE_REFUSED_EXIT;
      }
      if (prepared === undefined) {
        seams.log(
          `ci:quick: ADVANCE NOT TAKEN: the kept clone could not be set up at HEAD: ${why}\n`
        );
        return 1;
      }
      const latestPath = path.join(seams.live, RECEIPT_REL);
      const advanced = await selftestThenLane(
        seams,
        prepared.clone,
        [...lane, '--advance-only', '--receipt-out', latestPath],
        cloneEnv(seams.env, seams.live, prepared.clone, route.noCarry)
      );
      if (advanced === ADVANCE_REFUSED_EXIT) {
        seams.log(
          `ci:quick: ADVANCE REFUSED at tree ${prepared.tree.slice(0, 12)}: the runner's line above says why; nothing else ran\n`
        );
        return ADVANCE_REFUSED_EXIT;
      }
      return finishWhole(seams, {
        runnerExit: advanced,
        startedAt,
        setupMs: 0,
        tree: prepared.tree,
        where: `the kept clean clone ${prepared.clone} (advance only)`,
      });
    }
    if (prepared === undefined && commit !== undefined) {
      // No fallback for a pinned run: the shared checkout holds HEAD, not the pinned commit.
      seams.log(
        `ci:quick: REFUSED: the kept clone could not be set up at the pinned commit ${commit.slice(0, 12)}, and the shared checkout holds HEAD, so nothing judges it: ${why}\n`
      );
      return 1;
    }
    if (prepared === undefined) {
      seams.log(
        `ci:quick: !!! FALLBACK TO THE SHARED CHECKOUT, nothing will carry and tree writers are dropped: the clean clone could not be set up: ${why}\n`
      );
      const exit = await selftestThenLane(seams, seams.live, lane, seams.env);
      return finishWhole(seams, {
        runnerExit: exit,
        startedAt,
        setupMs: 0,
        tree: sh('git', ['rev-parse', 'HEAD^{tree}'], seams.live),
        where: `this shared checkout, ${seams.live} (fallback)`,
      });
    }
    const setupMs = seams.now() - startedAt;
    seams.log(
      `ci:quick: judging ${commit === undefined ? 'HEAD' : 'the pinned commit'} ${prepared.head.slice(0, 12)} tree ${prepared.tree.slice(0, 12)} on ${prepared.branch || '(detached)'} in the kept clean clone ${prepared.clone}; uncommitted edits in ${seams.live} are NOT judged; receipt: ${commit === undefined ? receiptPath : `${path.join(seams.live, ARCHIVE_REL, `${prepared.tree}.json`)} (written through ${receiptPath}; ${RECEIPT_REL} is left alone)`}\n`
    );
    // tree-write: safe the pinned run deletes only its own receipt under the ignored .ci/cache, so a stale one cannot stand in and the runner judges the pinned tree whole
    if (commit !== undefined) fs.rmSync(receiptPath, { force: true });
    for (const note of prepared.notes) seams.log(`ci:quick: ${note}\n`);
    const env = cloneEnv(seams.env, seams.live, prepared.clone, prepared.fresh || route.noCarry);
    const exit = await selftestThenLane(
      seams,
      prepared.clone,
      [...lane, '--receipt-out', receiptPath],
      env
    );
    const first = finishWhole(seams, {
      runnerExit: exit,
      startedAt,
      setupMs,
      tree: prepared.tree,
      where: `the kept clean clone ${prepared.clone}${commit === undefined ? '' : ` at the pinned commit ${commit.slice(0, 12)}`}`,
      receiptPath,
      archived: commit !== undefined,
    });
    // THE FOLLOW PASS (agent/plans/PLAN-push-decoupling.md D1.2): HEAD moved during the run, or the run judged a pinned ancestor, so the receipt the push guard reads does not speak for HEAD yet. One more pass in the clone at HEAD takes the runner's own advance (record-only movement: the readers alone, one `advances` step) or its carry (every gate whose input hash a held receipt judged), and runs only what is left.
    const latestPath = path.join(seams.live, RECEIPT_REL);
    const liveTree = shTry('git', ['rev-parse', 'HEAD^{tree}'], seams.live);
    const follow = followOf({
      pinned: commit !== undefined,
      judgedTree: prepared.tree,
      liveTree,
      firstExit: first,
      firstCarriedOnly:
        first !== 0 && carriedOnly(readReceipt(receiptPath).receipt, headCarriedText(seams.live)),
      latest: readReceipt(latestPath).receipt,
    });
    if (follow.kind === 'done') return first;
    if (follow.kind === 'skip') {
      seams.log(`ci:quick: no follow pass: ${follow.why}\n`);
      return first;
    }
    const followAt = seams.now();
    seams.log(
      `ci:quick: FOLLOW PASS: ${follow.why}; judging HEAD tree ${(liveTree ?? '?').slice(0, 12)} with the carry and advance pass from the receipt for tree ${prepared.tree.slice(0, 12)}\n`
    );
    let next: Prepared;
    try {
      next = seams.prepare({ live: seams.live, clone });
    } catch (err) {
      seams.log(
        `ci:quick: the follow pass could not set up the clone at HEAD, so the push guard will ask for another run: ${(err as Error).message}\n`
      );
      return first === 0 ? 1 : first;
    }
    for (const note of next.notes) seams.log(`ci:quick: ${note}\n`);
    const followExit = await selftestThenLane(
      seams,
      next.clone,
      [
        ...lane,
        '--receipt-out',
        latestPath,
        ...(commit === undefined ? [] : ['--advance-from', receiptPath]),
      ],
      cloneEnv(seams.env, seams.live, next.clone, next.fresh || route.noCarry)
    );
    const second = finishWhole(seams, {
      runnerExit: followExit,
      startedAt: followAt,
      setupMs: 0,
      tree: next.tree,
      where: `the kept clean clone ${next.clone} (follow pass)`,
    });
    const after = shTry('git', ['rev-parse', 'HEAD^{tree}'], seams.live);
    if (after !== next.tree)
      seams.log(
        `ci:quick: HEAD moved again in ${seams.live} during the follow pass: the receipt speaks for tree ${next.tree.slice(0, 12)}, HEAD is now ${(after ?? '?').slice(0, 12)}, so the push guard will ask for another run\n`
      );
    return first !== 0 ? first : second;
  } finally {
    if (locked) fs.rmSync(lockPath, { force: true });
  }
}

function realSeams(): QuickSeams {
  const live = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
  return {
    live,
    env: process.env,
    log: (text) => {
      process.stdout.write(text);
    },
    prepare: prepareClone,
    runner: (cwd, args, env) =>
      runChild(
        path.join(cwd, 'node_modules', '.bin', 'tsx'),
        [path.join(cwd, RUNNER_REL), ...args],
        cwd,
        env
      ),
    acquire: (lockPath, waitMs) =>
      acquireLock(
        lockPath,
        (line) => {
          process.stdout.write(line);
        },
        waitMs
      ),
    now: () => Date.now(),
  };
}

/** `--land-base <sha> -- <run.ts args>`: the batch landing's base run (`.ci/rediacc_ci/dev/worktree_land_run.py` `_batch_base`, `GateCommands.pinned`). */
export const LAND_BASE_FLAG = '--land-base';
/** The land base could not use its pinned copy and ran nothing; the landing then runs the base in the checkout (worktree_land_run.py PINNED_UNAVAILABLE). */
export const LAND_BASE_UNAVAILABLE_EXIT = 75;

/** The land base's own kept clone, beside ci:quick's and never shared with it, so a base run neither waits behind a whole lane nor moves the clone a ci:quick run judges. */
export function landBaseCloneDir(live: string, env: NodeJS.ProcessEnv): string {
  return `${cloneDirFor(live, env)}-land-base`;
}

/**
 * THE LAND BASE (worklist #514f8f11). A batch landing reads its base (the touched gates over the pre-pick tree) with the land lock released, so other lands pick meanwhile; in the shared checkout a land that moved HEAD under the run cost every gate its diff touched its reading (23 of 101 timed batches lost 852 readings). Here the run reads a kept clone pinned at `<sha>`, an ancestor of the live HEAD, so whatever lands meanwhile, the reading is of `<sha>` alone.
 *
 * The runner gets exactly what `npm run ci --` gives it: `--selftest`, then the arguments after `--`, with stdout and stderr passed through, so the caller reads its `--json` report and `--report-file` as before; this wrapper's own lines go to stderr. Anything that keeps the copy from being used (a sha that is not an ancestor of HEAD, another base run holding the clone, a clone that cannot be set up) exits LAND_BASE_UNAVAILABLE_EXIT with the reason on stderr and runs nothing.
 */
export async function landBaseMain(args: readonly string[], seams: QuickSeams): Promise<number> {
  const sha = args[1];
  if (args[0] !== LAND_BASE_FLAG || sha === undefined || sha.startsWith('-') || args[2] !== '--') {
    seams.log(`land-base: usage: quick-clone.ts ${LAND_BASE_FLAG} <sha> -- <run.ts args>\n`);
    return 2;
  }
  const unavailable = (why: string): number => {
    seams.log(`land-base: UNAVAILABLE, nothing ran: ${why}\n`);
    return LAND_BASE_UNAVAILABLE_EXIT;
  };
  const pin = pinnedCommit(seams.live, sha);
  if ('why' in pin) return unavailable(pin.why);
  const clone = landBaseCloneDir(seams.live, seams.env);
  const lockPath = `${clone}.lock`;
  // Asked once, never waited on: a second base run is another batch, and the checkout serves it as before.
  if (!(await seams.acquire(lockPath, 0)))
    return unavailable(`another land base run holds ${lockPath}`);
  try {
    let prepared: Prepared;
    try {
      prepared = seams.prepare({ live: seams.live, clone, commit: pin.sha });
    } catch (err) {
      return unavailable(
        `the copy at ${pin.sha.slice(0, 12)} could not be set up: ${(err as Error).message}`
      );
    }
    seams.log(
      `land-base: judging ${prepared.head.slice(0, 12)} tree ${prepared.tree.slice(0, 12)} in the pinned copy ${prepared.clone}\n`
    );
    for (const note of prepared.notes) seams.log(`land-base: ${note}\n`);
    return await selftestThenLane(
      seams,
      prepared.clone,
      args.slice(3),
      cloneEnv(seams.env, seams.live, prepared.clone, prepared.fresh)
    );
  } finally {
    fs.rmSync(lockPath, { force: true });
  }
}

/** The real seams of a land base: every line of its own on stderr, since the caller reads the runner's stdout. */
function landBaseSeams(): QuickSeams {
  const seams = realSeams();
  return {
    ...seams,
    log: (text) => {
      process.stderr.write(text);
    },
    // acquireLock's own holder line speaks of ci:quick waiting, which a land base never does; landBaseMain names the held lock itself.
    acquire: (lockPath, waitMs) => acquireLock(lockPath, () => undefined, waitMs),
  };
}

/** Real git over scratch repositories, with the live tree's `git status` compared byte for byte. Every case names what reverting its code would do. */
export async function quickCloneSelftest(
  tmpDir: string
): Promise<{ failures: string[]; assertions: number }> {
  const failures: string[] = [];
  let assertions = 0;
  const check = (ok: boolean, message: string): void => {
    assertions++;
    if (!ok) failures.push(message);
  };
  // linkTreeRetrying: a vanished source entry is retried after removing the partial copy; any other failure is not (2026-11-15 lease refusal).
  {
    const calls: string[] = [];
    const vanish = new Error(
      "cp -al a b exited 1: cp: cannot stat 'a/.vitest-cache/.tmp-1': No such file or directory"
    );
    let left = 1;
    const won = linkTreeRetrying(path.join(tmpDir, 'a'), path.join(tmpDir, 'b'), {
      copy: () => {
        calls.push('copy');
        if (left-- > 0) throw vanish;
      },
      remove: () => void calls.push('remove'),
    });
    check(
      won === 2 && calls.join(',') === 'copy,remove,copy',
      `a vanished entry must retry after removing the partial copy, got attempt ${won}, calls ${calls.join(',')}`
    );
    let other = '';
    try {
      linkTreeRetrying(path.join(tmpDir, 'a'), path.join(tmpDir, 'b'), {
        copy: () => {
          throw new Error('cp -al a b exited 1: cp: cannot create hard link: Permission denied');
        },
        remove: () => void calls.push('remove-other'),
      });
    } catch (err) {
      other = (err as Error).message;
    }
    check(
      other.includes('Permission denied') && !calls.includes('remove-other'),
      `CONTROL: a failure that is not a vanished entry must throw at once, got ${other || 'no error'}`
    );
    // The install record is the copy's own, while a package file stays linked.
    // tree-write: safe the only caller passes os.tmpdir(), and the folder is removed below
    const ownRoot = fs.mkdtempSync(path.join(tmpDir, 'own-record-'));
    const from = path.join(ownRoot, 'from');
    const to = path.join(ownRoot, 'to');
    cloneFs.ensureDir(from);
    cloneFs.putState(path.join(from, '.package-lock.json'), 'live');
    cloneFs.putState(path.join(from, 'pkg.js'), 'pkg');
    linkTreeRetrying(from, to, {
      copy: (source, dest) => void sh('cp', ['-al', source, dest], ownRoot),
      remove: (dest) => cloneFs.remove(dest),
    });
    const links = (dir: string, name: string) => fs.statSync(path.join(dir, name)).nlink;
    check(
      links(to, '.package-lock.json') === 1 &&
        fs.readFileSync(path.join(to, '.package-lock.json'), 'utf8') === 'live',
      'the install record of a linked node_modules must be its own file with the same text'
    );
    check(links(to, 'pkg.js') === 2, 'CONTROL: a package file stays hard-linked');
    cloneFs.remove(ownRoot);
    // A missing-entry error that is not a concurrent tool's temp file is retried too: the text cannot tell them apart (VANISHED_RE).
    let missingCopies = 0;
    try {
      linkTreeRetrying(
        path.join(tmpDir, 'a'),
        path.join(tmpDir, 'b'),
        {
          copy: () => {
            missingCopies++;
            throw new Error('cp -al a b exited 1: cp: cannot stat a: No such file or directory');
          },
          remove: () => undefined,
        },
        3
      );
    } catch {
      // Expected: thrown after the last attempt.
    }
    check(
      missingCopies === 3,
      `a missing source is retried up to the attempt limit, got ${missingCopies} copies`
    );
    let last = '';
    try {
      linkTreeRetrying(
        path.join(tmpDir, 'a'),
        path.join(tmpDir, 'b'),
        {
          copy: () => {
            throw vanish;
          },
          remove: () => undefined,
        },
        2
      );
    } catch (err) {
      last = (err as Error).message;
    }
    check(
      last.includes('cannot stat'),
      `a vanish on the last attempt must be thrown, got ${last || 'no error'}`
    );
  }
  // tree-write: safe the only caller passes os.tmpdir(), so every fixture repository lives outside the checkout
  const root = fs.mkdtempSync(path.join(tmpDir, 'quick-clone-'));
  const git = (cwd: string, ...args: string[]): string =>
    sh(
      'git',
      [
        '-c',
        'user.name=Fixture',
        '-c',
        'user.email=fixture@example.invalid',
        '-c',
        'protocol.file.allow=always',
        ...args,
      ],
      cwd
    );
  const write = (file: string, text: string): void => {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, text);
  };
  try {
    // cloneDirFor, one kept clone per tree path (PLAN-two-track-merge-dev LT6): the main checkout and the landing tree beside it never share a clean clone, even under one basename, and one tree reached through a symlink keeps its clone.
    {
      const trees = path.join(root, 'clone-dir-for');
      const env = { HOME: trees } as NodeJS.ProcessEnv;
      const one = path.join(trees, 'a', 'console');
      const two = path.join(trees, 'b', 'console');
      const landing = path.join(trees, 'a', 'console-landing');
      for (const dir of [one, two, landing]) fs.mkdirSync(dir, { recursive: true });
      const alias = path.join(trees, 'alias');
      fs.symlinkSync(one, alias);
      const dirs = [one, two, landing].map((tree) => cloneDirFor(tree, env));
      check(
        new Set(dirs).size === 3,
        `three tree paths must get three clone dirs, got ${JSON.stringify(dirs)}`
      );
      check(
        cloneDirFor(alias, env) === dirs[0],
        `CONTROL: one tree through a symlink must keep its clone dir, got ${cloneDirFor(alias, env)} and ${dirs[0]}`
      );
      const under = path.join(trees, '.cache', 'rediacc', 'ci-quick-clones') + path.sep;
      check(
        dirs.every((dir) => dir.startsWith(under)),
        `every clone dir must sit under the cache's ci-quick-clones, got ${JSON.stringify(dirs)}`
      );
    }
    // ROUTING: a plain run goes to the clone, and only a plain run does.
    const routeAt = (args: readonly string[], env: NodeJS.ProcessEnv): Route =>
      routeOf(args, env, root);
    const plain = {} as NodeJS.ProcessEnv;
    check(routeAt([], plain).kind === 'clone', 'a plain ci:quick must route to the clone');
    check(
      routeAt(['--jobs', '4', '--verbose'], plain).kind === 'clone',
      'a flag that keeps the lane whole must still route to the clone'
    );
    const cheapStop = routeAt(['--stop-on-cheap-red'], plain);
    check(
      cheapStop.kind === 'clone' && cheapStop.pass.join() === '--stop-on-cheap-red',
      `--stop-on-cheap-red must run the whole lane in the clone and reach the runner, got ${JSON.stringify(cheapStop)}`
    );
    check(
      routeAt(['--stop-on-nothing'], plain).kind === 'here',
      'CONTROL: an unknown flag must still stay in this checkout'
    );
    for (const flag of ['--list', '--only', '--narrow', '--receipt-out', '--here'])
      check(routeAt([flag], plain).kind === 'here', `${flag} must stay in this checkout`);
    check(
      (routeAt(['--here'], plain) as { pass: string[] }).pass.length === 0,
      "--here is this wrapper's flag and must not reach the runner, which refuses an unknown one"
    );
    check(
      routeAt([], { CI: 'true' } as NodeJS.ProcessEnv).kind === 'here',
      'CI must not make a second tree'
    );
    check(
      routeAt([], { [IN_CLONE_ENV]: '1' } as NodeJS.ProcessEnv).kind === 'here',
      'a run inside the clone must not recurse'
    );

    // THE ENVIRONMENT: npm's PATH entry and CLAUDE_PROJECT_DIR must not lead a gate back to the live tree.
    const moved = cloneEnv(
      {
        PATH: '/live/tree/node_modules/.bin:/usr/bin',
        CLAUDE_PROJECT_DIR: '/live/tree',
        OTHER: '/live/tree-sibling/x',
        npm_lifecycle_event: 'ci:quick',
        INIT_CWD: '/live/tree',
        GIT_DIR: '/live/tree/.git',
      } as NodeJS.ProcessEnv,
      '/live/tree',
      '/clone',
      true
    );
    check(
      moved.PATH === '/clone/node_modules/.bin:/usr/bin',
      `PATH must lead to the clone's tools, got ${moved.PATH}`
    );
    const bare = cloneEnv({ PATH: '/usr/bin' } as NodeJS.ProcessEnv, '/live/tree', '/clone', true);
    check(
      bare.PATH === '/clone/node_modules/.bin:/usr/bin',
      `a caller without npm's PATH entry must still reach the clone's tools, got ${bare.PATH}`
    );
    check(moved.CLAUDE_PROJECT_DIR === '/clone', 'CLAUDE_PROJECT_DIR must name the clone');
    check(moved.OTHER === '/live/tree-sibling/x', 'CONTROL: a sibling path must not be rewritten');
    check(
      moved.npm_lifecycle_event === undefined && moved.INIT_CWD === undefined,
      "npm's variables describe the live invocation and must go"
    );
    check(moved.GIT_DIR === undefined, 'GIT_DIR would aim every git call at the live repository');
    check(moved[NO_CARRY_ENV] === '1', 'a fresh clone must tell the runner it holds no outputs');
    const askedFresh = routeAt(['--no-carry', '--verbose'], plain);
    check(
      askedFresh.kind === 'clone' && askedFresh.noCarry && askedFresh.pass.join() === '--verbose',
      "--no-carry is this wrapper's flag: it must stay in the clone and not reach the runner"
    );
    check(
      routeAt(['--verbose'], plain).kind === 'clone' &&
        (routeAt([], plain) as { noCarry: boolean }).noCarry === false,
      'CONTROL: a plain run keeps the carry'
    );

    // THE DEPENDENCY MATCH, both directions.
    const lockOf = (version: string): string =>
      JSON.stringify({
        packages: {
          '': {},
          'node_modules/a': { version },
          'node_modules/opt': { version: '1.0.0', optional: true },
        },
      });
    const hiddenOf = (version: string): string =>
      JSON.stringify({ packages: { 'node_modules/a': { version } } });
    check(
      lockDifference(lockOf('1.0.0'), hiddenOf('1.0.0')) === undefined,
      'an install at the locked versions must match, with an optional package absent'
    );
    check(
      lockDifference(lockOf('2.0.0'), hiddenOf('1.0.0')) !== undefined,
      'a version the lockfile moved past must not match, or the gates judge wrong dependencies'
    );
    check(
      lockDifference(lockOf('1.0.0'), '{}') !== undefined,
      'an empty install must not match the lockfile'
    );
    // THE DISK MATCH: the hidden lockfile can name a package node_modules does not hold.
    const diskRoot = path.join(root, 'disk-match');
    write(path.join(diskRoot, 'node_modules', 'a', 'package.json'), '{"version":"1.0.0"}\n');
    const hiddenDisk = (extra: Record<string, HiddenPackage>): string =>
      JSON.stringify({ packages: { 'node_modules/a': { version: '1.0.0' }, ...extra } });
    check(
      installedDifference(diskRoot, hiddenDisk({})) === undefined,
      'a hidden lockfile matching the disk must match'
    );
    check(
      installedDifference(
        diskRoot,
        hiddenDisk({ 'node_modules/a/node_modules/n': { version: '1.0.0' } })
      ) !== undefined,
      'a nested package the hidden lockfile names and the disk lacks must not match'
    );
    check(
      installedDifference(
        diskRoot,
        hiddenDisk({ 'node_modules/o': { version: '1.0.0', optional: true } })
      ) === undefined,
      'CONTROL: an optional package absent from disk is legitimate'
    );
    check(
      installedDifference(
        diskRoot,
        hiddenDisk({ 'node_modules/p': { version: '1.0.0', peer: true } })
      ) === undefined,
      'CONTROL: a peer package absent from disk is legitimate'
    );
    check(
      installedDifference(diskRoot, hiddenDisk({ 'node_modules/p': { version: '1.0.0' } })) !==
        undefined,
      'CONTROL: the same package, neither optional nor peer, absent from disk must not match'
    );
    const groups = dependencyGroups(
      [
        'package-lock.json',
        'package.json',
        'members/a/package.json',
        'workers/w/package-lock.json',
        'workers/w/package.json',
        'workers/gone/package-lock.json',
        'workers/gone/package.json',
      ],
      (dir) => dir !== 'workers/gone'
    );
    check(
      groups.get('.')?.join() === '.,members/a' &&
        groups.get('workers/w')?.join() === 'workers/w' &&
        !groups.has('workers/gone'),
      `a workspace member must join its lockfile's group, got ${JSON.stringify([...groups])}`
    );

    // THE CLONE, against a real repository with a submodule on a local-only commit and a dirty working tree.
    const upstream = path.join(root, 'sub-upstream');
    write(path.join(upstream, 'f.txt'), 'pushed\n');
    git(root, 'init', '-q', '-b', 'main', upstream);
    git(upstream, 'add', '-A');
    git(upstream, 'commit', '-q', '-m', 'pushed');
    const live = path.join(root, 'live');
    write(path.join(live, 'kept.txt'), 'committed\n');
    write(path.join(live, '.gitignore'), 'node_modules/\n.ci/cache/\n');
    write(path.join(live, 'package.json'), '{"name":"fixture","workspaces":["packages/*"]}\n');
    write(path.join(live, 'packages', 'shared', 'package.json'), '{"name":"s"}\n');
    write(path.join(live, 'packages', 'shared', 'index.js'), 'export const at = "HEAD";\n');
    const locked = JSON.stringify({
      packages: { 'node_modules/dep': { version: '1.0.0' } },
    });
    write(path.join(live, 'package-lock.json'), locked);
    git(root, 'init', '-q', '-b', 'main', live);
    git(live, 'submodule', 'add', '-q', upstream, 'private/sub');
    const liveSub = path.join(live, 'private', 'sub');
    git(liveSub, 'checkout', '-q', '-b', 'local-only');
    write(path.join(liveSub, 'f.txt'), 'local-only commit\n');
    git(liveSub, 'add', '-A');
    git(liveSub, 'commit', '-q', '-m', 'local only');
    const localOid = git(liveSub, 'rev-parse', 'HEAD');
    git(live, 'add', '-A');
    git(live, 'commit', '-q', '-m', 'base');
    git(live, 'update-ref', 'refs/remotes/origin/main', 'HEAD');
    git(live, 'checkout', '-q', '-b', 'topic');
    // A live install, holding the lockfile's version and a workspace link: `@x/shared` must resolve inside the clone.
    write(path.join(live, 'node_modules', 'dep', 'index.js'), 'dep\n');
    write(path.join(live, 'node_modules', 'dep', 'package.json'), '{"version":"1.0.0"}\n');
    write(
      path.join(live, 'node_modules', '.package-lock.json'),
      JSON.stringify({
        packages: { 'node_modules/dep': { version: '1.0.0' } },
      })
    );
    fs.mkdirSync(path.join(live, 'node_modules', '@x'), { recursive: true });
    fs.symlinkSync('../../packages/shared', path.join(live, 'node_modules', '@x', 'shared'));
    // The live working tree moves on from HEAD in every way a session's does.
    write(path.join(live, 'kept.txt'), 'UNCOMMITTED\n');
    write(path.join(live, 'packages', 'shared', 'index.js'), 'export const at = "DIRTY";\n');
    write(path.join(live, 'untracked.txt'), 'scratch\n');
    const statusBefore = git(live, 'status', '--porcelain=v1', '--ignored');
    const branchBefore = git(live, 'branch', '--show-current');

    const clone = path.join(root, 'kept', 'clone');
    const first = prepareClone({ live, clone });
    const firstTree = git(clone, 'rev-parse', 'HEAD^{tree}');
    check(first.fresh, 'the first prepare must report a fresh clone');
    check(
      firstTree === git(live, 'rev-parse', 'HEAD^{tree}'),
      'the clone must sit at the live tree'
    );
    check(
      git(clone, 'branch', '--show-current') === 'topic',
      'the clone must carry the live branch name, which gates and the receipt read'
    );
    check(
      fs.readFileSync(path.join(clone, 'kept.txt'), 'utf8') === 'committed\n',
      'the clone must hold HEAD, not the dirty working tree'
    );
    check(
      !fs.existsSync(path.join(clone, 'untracked.txt')),
      'an untracked live file must not reach the clone'
    );
    check(
      git(clone, 'rev-parse', 'origin/main') === git(live, 'rev-parse', 'origin/main'),
      "the clone must see the checkout's origin/main, or the last-push diff is wrong"
    );
    check(
      git(path.join(clone, 'private', 'sub'), 'rev-parse', 'HEAD') === localOid,
      'a gitlink on a local-only submodule commit must be reachable through the live submodule'
    );
    check(
      !/^[+-]/.test(git(clone, 'submodule', 'status')),
      `a submodule off its gitlink makes the receipt vouch for no tree: ${git(clone, 'submodule', 'status')}`
    );
    check(
      git(clone, 'status', '--porcelain') === '',
      'the clone must be clean, or nothing carries'
    );
    check(
      fs.realpathSync(path.join(clone, 'node_modules', '@x', 'shared')) ===
        fs.realpathSync(path.join(clone, 'packages', 'shared')),
      'a workspace link must resolve inside the clone, never to the live working tree'
    );
    check(
      fs
        .readFileSync(path.join(clone, 'node_modules', '@x', 'shared', 'index.js'), 'utf8')
        .includes('"HEAD"'),
      'a workspace package must read HEAD through node_modules, not the dirty live source'
    );
    check(
      fs.statSync(path.join(clone, 'node_modules', 'dep', 'index.js')).ino ===
        fs.statSync(path.join(live, 'node_modules', 'dep', 'index.js')).ino,
      'a matching install must be a hard-link copy, or every prepare costs its size in disk'
    );
    check(
      !fs.lstatSync(path.join(clone, 'node_modules')).isSymbolicLink(),
      'a symlinked node_modules would let `npm ci` in the clone empty the live install'
    );

    // LIVE TREE UNCHANGED: the same status bytes, the same branch, the same dirty file, and no loop.
    check(
      git(live, 'status', '--porcelain=v1', '--ignored') === statusBefore,
      'prepare must not change `git status` in the live tree'
    );
    check(git(live, 'branch', '--show-current') === branchBefore, 'the live branch must not move');
    check(
      fs.readFileSync(path.join(live, 'kept.txt'), 'utf8') === 'UNCOMMITTED\n',
      'a live uncommitted edit must survive'
    );
    check(
      !fs.existsSync(path.join(live, 'node_modules', 'node_modules')),
      'the self-loop must not appear in the live node_modules'
    );

    // A KEPT CLONE: a new commit arrives, the gate's leftovers go, the build output stays.
    write(path.join(clone, 'stray.txt'), 'a gate left this\n');
    write(path.join(clone, '.ci', 'cache', 'build-output'), 'kept\n');
    fs.mkdirSync(path.join(clone, 'node_modules', '.cache'), {
      recursive: true,
    });
    write(path.join(clone, 'kept.txt'), 'a gate rewrote this\n');
    write(path.join(live, 'second.txt'), 'second\n');
    git(live, 'add', 'second.txt');
    git(live, 'commit', '-q', '-m', 'second', '--', 'second.txt');
    // The live checkout's trace receipts reach the clone, whose own rows stay; per gate the newest row is last.
    const row = (gate: string, at: string, who: string) => JSON.stringify({ gate, at, who });
    const receiptsOf = (dir: string) => path.join(dir, '.git', 'rediacc-trace-receipts.jsonl');
    write(
      receiptsOf(live),
      `${row('g:a', '2026-01-02', 'live')}\n${row('g:b', '2026-01-01', 'live')}\n{"gate":"g:c"`
    );
    write(
      receiptsOf(clone),
      `${row('g:a', '2026-01-01', 'clone')}\n${row('g:b', '2026-01-03', 'clone')}\n`
    );
    const second = prepareClone({ live, clone });
    const merged = fs.readFileSync(receiptsOf(clone), 'utf8').trim().split('\n');
    const newest = new Map(
      merged.map((l) => JSON.parse(l) as { gate: string; who: string }).map((x) => [x.gate, x.who])
    );
    check(
      merged.length === 4 && newest.get('g:a') === 'live' && newest.get('g:b') === 'clone',
      `the clone must hold the receipts of both checkouts, the newest last, got ${merged.join(' ')}`
    );
    check(!second.fresh, 'the second prepare must reuse the clone');
    check(
      git(clone, 'rev-parse', 'HEAD') === git(live, 'rev-parse', 'HEAD'),
      'the kept clone must follow the live HEAD'
    );
    check(!fs.existsSync(path.join(clone, 'stray.txt')), "a gate's untracked leftover must go");
    check(
      fs.readFileSync(path.join(clone, 'kept.txt'), 'utf8') === 'committed\n',
      "a gate's tracked edit must go"
    );
    check(
      fs.existsSync(path.join(clone, '.ci', 'cache', 'build-output')),
      'ignored build output must survive between runs, or nothing is saved'
    );

    // A MOVED LOCKFILE gets a real install in the clone, never the live node_modules.
    write(
      path.join(live, 'package-lock.json'),
      JSON.stringify({
        packages: { 'node_modules/dep': { version: '2.0.0' } },
      })
    );
    git(live, 'add', 'package-lock.json');
    git(live, 'commit', '-q', '-m', 'bump', '--', 'package-lock.json');
    const installed: string[] = [];
    prepareClone({
      live,
      clone,
      seams: {
        install: (dir) => {
          installed.push(dir);
        },
      },
    });
    check(
      installed.length === 1 && installed[0] === clone,
      `a lockfile the live install does not hold must install in the clone, got ${installed.join()}`
    );

    // A HIDDEN LOCKFILE THAT MOVED WITHOUT ITS PACKAGES (`npm install --package-lock-only` rewrites it and leaves node_modules): the lock and the hidden lock agree, the files do not, and the clone must install.
    write(path.join(live, 'node_modules', 'dep', 'package.json'), '{"version":"1.0.0"}\n');
    write(
      path.join(live, 'node_modules', '.package-lock.json'),
      JSON.stringify({ packages: { 'node_modules/dep': { version: '2.0.0' } } })
    );
    const stale: string[] = [];
    prepareClone({ live, clone, seams: { install: (dir) => void stale.push(dir) } });
    check(
      stale.length === 1 && stale[0] === clone,
      `a hidden lockfile ahead of the installed package must install in the clone, got ${stale.join()}`
    );
    write(path.join(live, 'node_modules', 'dep', 'package.json'), '{"version":"2.0.0"}\n');
    const matching: string[] = [];
    prepareClone({ live, clone, seams: { install: (dir) => void matching.push(dir) } });
    check(
      matching.length === 0,
      `CONTROL: a package on disk at the hidden lockfile's version must be linked, got ${matching.join()}`
    );

    // A SEEDED BUILD: copied once, kept while the stamp holds, and never a shared name.
    const buildSpec: SeededBuild[] = [{ path: 'out/bin' }];
    const buildLive = path.join(root, 'build-live');
    const buildClone = path.join(root, 'build-clone');
    write(path.join(buildLive, 'out', 'bin', 'tool'), 'v1\n');
    write(path.join(buildLive, 'out', 'bin', '.stamp'), 'one\n');
    fs.mkdirSync(buildClone, { recursive: true });
    syncBuilds(buildClone, buildLive, buildSpec);
    check(
      fs.readFileSync(path.join(buildClone, 'out', 'bin', 'tool'), 'utf8') === 'v1\n',
      'a build output a fast gate reads must reach the clone'
    );
    fs.rmSync(path.join(buildClone, 'out', 'bin', 'tool'));
    write(path.join(buildClone, 'out', 'bin', 'tool'), 'rebuilt in the clone\n');
    check(
      fs.readFileSync(path.join(buildLive, 'out', 'bin', 'tool'), 'utf8') === 'v1\n',
      'a rebuild in the clone must leave the live output alone'
    );
    syncBuilds(buildClone, buildLive, buildSpec);
    check(
      fs.readFileSync(path.join(buildClone, 'out', 'bin', 'tool'), 'utf8') ===
        'rebuilt in the clone\n',
      'an unmoved live output must keep what the clone built'
    );
    write(path.join(buildLive, 'out', 'bin', '.stamp'), 'a rebuild moved this\n');
    syncBuilds(buildClone, buildLive, buildSpec);
    check(
      fs.readFileSync(path.join(buildClone, 'out', 'bin', 'tool'), 'utf8') === 'v1\n',
      'a moved live output must refresh the copy'
    );

    // EMBED ASSETS: a clone holding stale staged assets is refreshed from the live copy, in place-rewritten nested files included; a live tree with none leaves the clone as it is.
    check(
      SEEDED_BUILDS.some((b) => b.path === 'private/renet/pkg/embed/assets' && b.link === false),
      'the renet embed assets must be a seeded real copy, never hard links'
    );
    const assetSpec: SeededBuild[] = [{ path: 'private/renet/pkg/embed/assets', link: false }];
    const assetLive = path.join(root, 'asset-live');
    const assetClone = path.join(root, 'asset-clone');
    const assetFile = (tree: string): string =>
      path.join(tree, assetSpec[0].path, 'amd64', 'base', 'rsync');
    write(assetFile(assetClone), 'rsync 3.5.1\n');
    fs.mkdirSync(assetLive, { recursive: true });
    syncBuilds(assetClone, assetLive, assetSpec);
    check(
      fs.readFileSync(assetFile(assetClone), 'utf8') === 'rsync 3.5.1\n',
      'CONTROL: a live tree without embed assets must leave the clone untouched'
    );
    write(assetFile(assetLive), 'rsync 3.5.2\n');
    syncBuilds(assetClone, assetLive, assetSpec);
    check(
      fs.readFileSync(assetFile(assetClone), 'utf8') === 'rsync 3.5.2\n',
      'stale embed assets in the clone must be refreshed from the live tree'
    );
    // A fresh inode, as a rebuild that replaces the name writes it: only the nested directory's mtime moves, never the top level's.
    fs.rmSync(assetFile(assetLive));
    write(assetFile(assetLive), 'rsync 3.5.3 replaced\n');
    syncBuilds(assetClone, assetLive, assetSpec);
    check(
      fs.readFileSync(assetFile(assetClone), 'utf8') === 'rsync 3.5.3 replaced\n',
      'a nested asset replaced under an unmoved top level must refresh the clone'
    );
    // The same inode rewritten in place: size and mtime move, so the fingerprint does, and the copy shares no inode with the live file.
    const beforeInPlace = fingerprint(path.join(assetLive, assetSpec[0].path));
    fs.writeFileSync(assetFile(assetLive), 'rsync 3.5.4 in place, longer\n');
    check(
      fingerprint(path.join(assetLive, assetSpec[0].path)) !== beforeInPlace,
      'a same-inode in-place rewrite must move the fingerprint'
    );
    syncBuilds(assetClone, assetLive, assetSpec);
    check(
      fs.readFileSync(assetFile(assetClone), 'utf8') === 'rsync 3.5.4 in place, longer\n',
      'an in-place rewrite of a live asset must refresh the clone'
    );
    fs.writeFileSync(assetFile(assetClone), 'clobbered in the clone\n');
    check(
      fs.readFileSync(assetFile(assetLive), 'utf8') === 'rsync 3.5.4 in place, longer\n',
      'an in-place write to the clone copy must leave the live asset unchanged'
    );
    // An empty directory moves the fingerprint.
    const emptyBefore = fingerprint(path.join(assetLive, assetSpec[0].path));
    fs.mkdirSync(path.join(assetLive, assetSpec[0].path, 'empty-dir'));
    check(
      fingerprint(path.join(assetLive, assetSpec[0].path)) !== emptyBefore,
      'an added empty subdirectory must move the fingerprint'
    );
    // An empty directory nested in an empty directory: the old listing returned '' for both shapes.
    const nestedBefore = fingerprint(path.join(assetLive, assetSpec[0].path));
    fs.mkdirSync(path.join(assetLive, assetSpec[0].path, 'empty-dir', 'deeper'));
    check(
      fingerprint(path.join(assetLive, assetSpec[0].path)) !== nestedBefore,
      'an empty subdirectory added inside an empty directory must move the fingerprint'
    );

    // THE CLONE MAY NOT BE THE CHECKOUT IT JUDGES, or sit inside it: its setup discards tracked edits.
    for (const inside of [live, path.join(live, '.ci', 'cache', 'clone')]) {
      let refused = false;
      try {
        prepareClone({ live, clone: inside });
      } catch {
        refused = true;
      }
      check(refused, `a clone at ${inside} must be refused, or setup would discard live edits`);
    }
    check(
      fs.readFileSync(path.join(live, 'kept.txt'), 'utf8') === 'UNCOMMITTED\n',
      'the refusal must come before anything touched the live tree'
    );

    // THE SELF-LOOP GUARD, on the shape the 2026-10-11 `ln -s` planted.
    const looped = path.join(root, 'looped');
    fs.mkdirSync(path.join(looped, 'node_modules'), { recursive: true });
    fs.symlinkSync('../node_modules', path.join(looped, 'node_modules', 'node_modules'));
    let caught = false;
    try {
      assertNoSelfLoop(looped);
    } catch {
      caught = true;
    }
    check(caught, 'node_modules/node_modules must refuse the run');
    let quiet = true;
    try {
      assertNoSelfLoop(live);
    } catch {
      quiet = false;
    }
    check(quiet, 'CONTROL: a healthy tree must pass the self-loop guard');

    // THE LOCK: exclusive while the holder lives, taken over once it is gone.
    const lockPath = path.join(root, 'locks', 'a.lock');
    const noted: string[] = [];
    const note = (line: string): void => {
      noted.push(line);
    };
    check(await acquireLock(lockPath, note, 0, 1), 'a free lock must be taken');
    check(
      !(await acquireLock(lockPath, note, 0, 1)),
      'a live holder must keep the lock, or two sessions rewrite one clone'
    );
    check(noted.length === 1, 'a waiter must say who it waits for');
    fs.writeFileSync(lockPath, JSON.stringify({ pid: 2 ** 22 + 7, at: 'gone' }));
    check(await acquireLock(lockPath, note, 0, 1), "a dead holder's lock must be taken over");

    // THE VERDICT: exit 0 needs a judged, green receipt.
    const green: ReceiptShape = {
      whole: true,
      headTree: 'T',
      exitCode: 0,
      failed: [],
    };
    check(wholeExit(0, green) === 0, 'CONTROL: a green run over a green receipt exits 0');
    check(
      wholeExit(0, { ...green, exitCode: 1, failed: ['g'] }) === 1,
      '#ea5e31cd: a runner exiting 0 over a red receipt must exit non-zero'
    );
    check(
      wholeExit(0, { ...green, failed: ['g'] }) === 1,
      '#ea5e31cd: a non-empty failed list must exit non-zero on its own'
    );
    check(wholeExit(0, undefined) === 1, 'no receipt at all must exit non-zero');
    check(wholeExit(3, green) === 3, "the runner's own failure code must survive");
    check(unjudged(green, 10, 5, 'T') === undefined, 'CONTROL: a fresh whole receipt is judged');
    check(unjudged(undefined, 0, 5, 'T') !== undefined, 'no receipt is not judged');
    check(unjudged(green, 1, 5, 'T') !== undefined, "an earlier run's receipt is not judged");
    check(unjudged({ ...green, whole: false }, 10, 5, 'T') !== undefined, 'a narrowed one is not');
    check(unjudged(green, 10, 5, 'OTHER') !== undefined, "another tree's receipt is not judged");
    check(
      unjudged({ ...green, advances: [{ to: 'OTHER' }] }, 10, 5, 'OTHER') === undefined,
      'a receipt advanced to this tree is judged'
    );

    const linkedTree = (main: string, rel: string): string => {
      const tree = path.join(main, rel);
      git(main, 'worktree', 'add', '-q', '--detach', tree);
      return tree;
    };

    // THE ORCHESTRATOR, routing and fallback, through its seams.
    const drive = async (over: {
      prepare?: (input: PrepareInput) => Prepared;
      receipt?: ReceiptShape;
      args?: string[];
      env?: NodeJS.ProcessEnv;
      lease?: boolean;
    }): Promise<{
      exit: number;
      calls: { cwd: string; args: string[] }[];
      log: string;
    }> => {
      const scratch = fs.mkdtempSync(path.join(root, 'drive-'));
      git(root, 'init', '-q', '-b', 'main', scratch);
      write(path.join(scratch, 'a.txt'), 'a\n');
      git(scratch, 'add', '-A');
      git(scratch, 'commit', '-q', '-m', 'a');
      const tree = git(scratch, 'rev-parse', 'HEAD^{tree}');
      const calls: { cwd: string; args: string[] }[] = [];
      let log = '';
      const live = over.lease === true ? linkedTree(scratch, '.claude/worktrees/x') : scratch;
      const exit = await quickMain(over.args ?? [], {
        live,
        env: { HOME: root, ...over.env } as NodeJS.ProcessEnv,
        log: (text) => {
          log += text;
        },
        prepare:
          over.prepare ??
          ((input) => ({
            clone: input.clone,
            head: 'H',
            tree,
            branch: 'topic',
            fresh: false,
            notes: [],
          })),
        runner: (cwd, runArgs) => {
          calls.push({ cwd, args: runArgs });
          if (over.receipt !== undefined && runArgs[0] === '--quick')
            write(
              path.join(scratch, RECEIPT_REL),
              JSON.stringify({
                ...over.receipt,
                headTree: over.receipt.headTree ?? tree,
              })
            );
          return Promise.resolve(0);
        },
        acquire: () => Promise.resolve(true),
        now: () => Date.now() - 1000,
      });
      return { exit, calls, log };
    };
    const greenAtTree = {
      whole: true,
      exitCode: 0,
      failed: [],
      gates: {},
    } as ReceiptShape;
    const routed = await drive({ receipt: greenAtTree });
    check(routed.exit === 0, `a green clone run must exit 0, got ${routed.exit}: ${routed.log}`);
    check(
      routed.calls.length === 2 &&
        routed.calls.every((c) => c.cwd !== '' && c.cwd.includes('ci-quick-clones')) &&
        routed.calls[0].args[0] === '--selftest' &&
        routed.calls[1].args.includes('--receipt-out'),
      `a plain run must run selftest then lane in the clone, got ${JSON.stringify(routed.calls)}`
    );
    check(
      /carried \d+, ran \d+, wall \d+ s/.test(routed.log) &&
        routed.log.includes('in the kept clean clone'),
      `the summary line must give the counts and the place, got: ${routed.log}`
    );
    // K2: the clone lane stops on a preflight red; --keep-going is the escape; a preflight red (runner exit 3, no receipt) is the run's exit, not a follow pass.
    check(
      routed.calls[1].args.includes(STOP_ON_PREFLIGHT),
      `K2: a whole-lane clone run must pass ${STOP_ON_PREFLIGHT}, got ${JSON.stringify(routed.calls[1].args)}`
    );
    const keptGoing = await drive({ receipt: greenAtTree, args: ['--keep-going'] });
    check(
      keptGoing.calls.length === 2 &&
        !keptGoing.calls[1].args.some((arg) => arg.startsWith('--stop-on-stage-red')) &&
        !keptGoing.calls[1].args.includes('--keep-going'),
      `K2 CONTROL: --keep-going must run the whole lane, and the runner never sees the flag, got ${JSON.stringify(keptGoing.calls)}`
    );
    check(
      !laneOf({ kind: 'clone', pass: [], noCarry: false, advanceOnly: true }, false).includes(
        STOP_ON_PREFLIGHT
      ) && !laneOf({ kind: 'here', why: 'x', pass: [] }, false).includes(STOP_ON_PREFLIGHT),
      'K2 CONTROL: an advance and a shared-checkout run never take the stop'
    );
    const stopped = await quickMain([], {
      live: fs.mkdtempSync(path.join(root, 'stop-')),
      env: { HOME: root } as NodeJS.ProcessEnv,
      log: () => undefined,
      prepare: (input) => ({
        clone: input.clone,
        head: 'H',
        tree: 'T',
        branch: 'topic',
        fresh: false,
        notes: [],
      }),
      runner: (_cwd, runArgs) => Promise.resolve(runArgs[0] === '--selftest' ? 0 : 3),
      acquire: () => Promise.resolve(true),
      now: () => Date.now() - 1000,
    });
    check(
      stopped === 3,
      `K2: a preflight stop (runner exit 3, no receipt) must be the run's exit, got ${stopped}`
    );
    const fellBack = await drive({
      prepare: () => {
        throw new Error('no disk');
      },
      receipt: greenAtTree,
    });
    check(
      fellBack.log.includes('FALLBACK TO THE SHARED CHECKOUT') && fellBack.log.includes('no disk'),
      `a clone that cannot be set up must say why, loudly: ${fellBack.log}`
    );
    check(
      fellBack.calls.every((c) => !c.args.includes('--receipt-out')),
      'the fallback must run the shared lane, writing its own receipt'
    );
    check(fellBack.exit === 0, 'CONTROL: a fallback that judged its tree may exit 0');
    const fellBackEmpty = await drive({
      prepare: () => {
        throw new Error('no disk');
      },
    });
    check(
      fellBackEmpty.exit === 1 && fellBackEmpty.log.includes('NO JUDGED RECEIPT'),
      `a fallback that wrote no receipt must not exit 0: ${fellBackEmpty.log}`
    );
    const redAdvance = await drive({
      receipt: { ...greenAtTree, exitCode: 1, failed: ['check:red'] },
    });
    check(
      redAdvance.exit === 1 &&
        redAdvance.log.includes('npm run ci -- --narrow') &&
        redAdvance.log.includes('check:red'),
      `a red receipt must exit non-zero and print the repair line: ${redAdvance.log}`
    );
    const carriedRedRun = await drive({
      receipt: {
        ...greenAtTree,
        exitCode: 1,
        failed: ['check:old', 'check:new'],
        gates: {
          'check:old': { verdict: 'fail', carriedFrom: { headTree: 'T' } },
          'check:new': { verdict: 'fail', carriedFrom: null },
        },
      },
    });
    check(
      carriedRedRun.exit === 1 &&
        /STALE RECEIPT[^\n]*: check:old\.[^\n]*An old receipt[^\n]*--no-carry/.test(
          carriedRedRun.log
        ) &&
        !/STALE RECEIPT[^\n]*check:new/.test(carriedRedRun.log),
      `a red receipt entry with carriedFrom set is read as a receipt from before the never-carry rule and must be named as such, with the fresh run: ${carriedRedRun.log}`
    );
    const redFresh = await drive({
      receipt: { ...greenAtTree, exitCode: 1, failed: ['check:new'] },
    });
    check(
      !redFresh.log.includes('STALE RECEIPT') && !redFresh.log.includes('carried, not re-judged'),
      'CONTROL: a red judged this run is not called a stale receipt'
    );
    const listed = await drive({ args: ['--list'] });
    check(
      listed.exit === 0 && listed.calls[1]?.args.join(' ') === '--quick --list',
      `--list must run in this checkout with no receipt required: ${JSON.stringify(listed.calls)}`
    );

    // A LEASE: refused before any lock or clone, with the real prepareClone behind the seam so a regression would really make the directory.
    const clonesUnder = (name: string): string =>
      path.join(root, name, 'rediacc', 'ci-quick-clones');
    const cacheEnv = (name: string): NodeJS.ProcessEnv =>
      ({ XDG_CACHE_HOME: path.join(root, name) }) as NodeJS.ProcessEnv;
    for (const args of [[], ['--here'], ['--list'], ['--no-carry']]) {
      const leased = await drive({
        lease: true,
        args,
        prepare: prepareClone,
        env: cacheEnv('lease-cache'),
      });
      const shown = `[${args.join(' ')}]`;
      check(leased.exit === 1, `a lease ${shown} must exit 1, got ${leased.exit}: ${leased.log}`);
      check(
        leased.log.includes('REFUSED') && leased.log.includes('main checkout at landing'),
        `a lease ${shown} must say why it is refused: ${leased.log}`
      );
      check(leased.calls.length === 0, `a lease ${shown} must run no gate`);
    }
    check(
      !fs.existsSync(path.join(root, 'lease-cache')),
      'a lease must create nothing under ci-quick-clones'
    );
    const leasedInCi = await drive({
      lease: true,
      env: { CI: 'true' } as NodeJS.ProcessEnv,
    });
    check(
      leasedInCi.exit === 1 && leasedInCi.calls.length === 0,
      'CI=true must not open a lease to the lane'
    );
    const mainRun = await drive({
      prepare: prepareClone,
      env: cacheEnv('main-cache'),
      receipt: greenAtTree,
    });
    check(
      mainRun.calls.length === 2 &&
        mainRun.calls.every((c) => c.cwd.startsWith(clonesUnder('main-cache'))) &&
        fs.readdirSync(clonesUnder('main-cache')).length > 0,
      `CONTROL: the main checkout must still route to a real clone, got ${JSON.stringify(mainRun.calls)}: ${mainRun.log}`
    );

    // THE FOLLOW PASS (agent/plans/PLAN-push-decoupling.md R2): a pinned run, or a run whose HEAD moved, is followed by one pass at HEAD that hands the runner the receipt to advance from. The fake runner writes what a real one would: a whole receipt at the tree its clone holds, archived per tree, or an advanced one when told where to advance from.
    const driveFollow = async (over: {
      pin?: boolean;
      moveDuringLane?: boolean;
      latestAtHead?: boolean;
      redFirst?: boolean;
      freshFollow?: boolean;
    }): Promise<{
      exit: number;
      calls: { cwd: string; args: string[]; env: NodeJS.ProcessEnv }[];
      prepared: (string | undefined)[];
      log: string;
      latest: string | undefined;
      liveTree: string;
      pinTree: string;
      dir: string;
    }> => {
      const dir = fs.mkdtempSync(path.join(root, 'follow-'));
      git(root, 'init', '-q', '-b', 'main', dir);
      write(path.join(dir, 'a.txt'), 'a\n');
      git(dir, 'add', '-A');
      git(dir, 'commit', '-q', '-m', 'a');
      const pinSha = git(dir, 'rev-parse', 'HEAD');
      const pinTree = git(dir, 'rev-parse', 'HEAD^{tree}');
      write(path.join(dir, 'b.txt'), 'b\n');
      git(dir, 'add', '-A');
      git(dir, 'commit', '-q', '-m', 'b');
      const latestFile = path.join(dir, RECEIPT_REL);
      if (over.latestAtHead === true)
        write(
          latestFile,
          JSON.stringify({
            whole: true,
            exitCode: 0,
            failed: [],
            headTree: git(dir, 'rev-parse', 'HEAD^{tree}'),
          })
        );
      const calls: { cwd: string; args: string[]; env: NodeJS.ProcessEnv }[] = [];
      const prepared: (string | undefined)[] = [];
      let current = '';
      let lanes = 0;
      let log = '';
      const exit = await quickMain(over.pin === true ? ['--commit', pinSha.slice(0, 10)] : [], {
        live: dir,
        env: {
          HOME: root,
          CI_QUICK_CLONE_DIR: path.join(dir, '..', `${path.basename(dir)}-clone`),
        },
        log: (text) => {
          log += text;
        },
        prepare: (input) => {
          prepared.push(input.commit);
          const at = input.commit ?? git(dir, 'rev-parse', 'HEAD');
          current = git(dir, 'rev-parse', `${at}^{tree}`);
          return {
            clone: input.clone,
            head: at,
            tree: current,
            branch: 'main',
            fresh: over.freshFollow === true && prepared.length === 2,
            notes: over.freshFollow === true && prepared.length === 2 ? ['FOLLOWNOTE'] : [],
          };
        },
        runner: (cwd, runArgs, runEnv) => {
          calls.push({ cwd, args: runArgs, env: runEnv });
          if (runArgs[0] !== '--quick') return Promise.resolve(0);
          lanes++;
          const out = runArgs[runArgs.indexOf('--receipt-out') + 1];
          const from = runArgs.includes('--advance-from')
            ? runArgs[runArgs.indexOf('--advance-from') + 1]
            : undefined;
          const red = over.redFirst === true && lanes === 1;
          const receipt: ReceiptShape = {
            whole: true,
            exitCode: red ? 1 : 0,
            failed: red ? ['check:red'] : [],
            headTree: current,
            advances: [],
          };
          if (from !== undefined) {
            const base = JSON.parse(fs.readFileSync(from, 'utf8')) as ReceiptShape;
            write(out, JSON.stringify({ ...base, advances: [{ to: current }] }));
          } else {
            write(out, JSON.stringify(receipt));
            write(
              path.join(path.dirname(out), 'receipts', `${current}.json`),
              JSON.stringify(receipt)
            );
          }
          if (over.moveDuringLane === true && lanes === 1) {
            write(path.join(dir, 'c.txt'), 'c\n');
            git(dir, 'add', '-A');
            git(dir, 'commit', '-q', '-m', 'c');
          }
          return Promise.resolve(red ? 1 : 0);
        },
        acquire: () => Promise.resolve(true),
        now: () => Date.now() - 1000,
      });
      return {
        exit,
        calls,
        prepared,
        log,
        latest: fs.existsSync(latestFile) ? fs.readFileSync(latestFile, 'utf8') : undefined,
        liveTree: git(dir, 'rev-parse', 'HEAD^{tree}'),
        pinTree,
        dir,
      };
    };
    const lanesOf = (calls: { args: string[] }[]): string[][] =>
      calls.filter((c) => c.args[0] === '--quick').map((c) => c.args);
    const pinnedFollow = await driveFollow({ pin: true });
    const pinnedLanes = lanesOf(pinnedFollow.calls);
    check(
      pinnedFollow.exit === 0 &&
        pinnedLanes.length === 2 &&
        pinnedLanes[0].includes(path.join(pinnedFollow.dir, PINNED_RECEIPT_REL)) &&
        pinnedLanes[1].includes(path.join(pinnedFollow.dir, RECEIPT_REL)) &&
        pinnedLanes[1][pinnedLanes[1].indexOf('--advance-from') + 1] ===
          path.join(pinnedFollow.dir, PINNED_RECEIPT_REL),
      `a pinned run must follow with a pass at HEAD that advances from the pinned receipt, got ${JSON.stringify(pinnedLanes)}: ${pinnedFollow.log}`
    );
    check(
      pinnedFollow.prepared.length === 2 &&
        pinnedFollow.prepared[0] !== undefined &&
        pinnedFollow.prepared[1] === undefined,
      `the follow pass must prepare the clone at HEAD, not at the pin, got ${JSON.stringify(pinnedFollow.prepared)}`
    );
    const pinnedLatest = JSON.parse(pinnedFollow.latest ?? '{}') as ReceiptShape;
    check(
      pinnedLatest.headTree === pinnedFollow.pinTree &&
        vouchedTree(pinnedLatest) === pinnedFollow.liveTree &&
        pinnedFollow.log.includes('FOLLOW PASS'),
      `the receipt the push guard reads must vouch for HEAD through the pinned receipt, got ${pinnedFollow.latest}: ${pinnedFollow.log}`
    );
    const freshFollow = await driveFollow({ pin: true, freshFollow: true });
    const freshLanes = freshFollow.calls.filter((c) => c.args[0] === '--quick');
    check(
      freshLanes.length === 2 &&
        freshLanes[1].env[NO_CARRY_ENV] === '1' &&
        freshFollow.log.includes('ci:quick: FOLLOWNOTE'),
      `a fresh follow-pass clone must run with the carry off and its setup notes logged: ${freshFollow.log}`
    );
    check(
      pinnedFollow.calls.filter((c) => c.args[0] === '--quick')[1].env[NO_CARRY_ENV] !== '1' &&
        !pinnedFollow.log.includes('FOLLOWNOTE'),
      'CONTROL: a follow-pass clone that is not fresh keeps the carry on'
    );
    const pinnedNewer = await driveFollow({ pin: true, latestAtHead: true });
    check(
      lanesOf(pinnedNewer.calls).length === 1 &&
        pinnedNewer.log.includes('already vouches for HEAD') &&
        pinnedNewer.exit === 0,
      `CONTROL: a latest receipt that already vouches for HEAD is a newer one and is left alone: ${pinnedNewer.log}`
    );
    const pinnedRed = await driveFollow({ pin: true, redFirst: true });
    check(
      lanesOf(pinnedRed.calls).length === 1 &&
        pinnedRed.exit === 1 &&
        pinnedRed.latest === undefined,
      `a red pinned run must not be carried to HEAD: ${pinnedRed.log}`
    );
    const movedFollow = await driveFollow({ moveDuringLane: true });
    const movedLanes = lanesOf(movedFollow.calls);
    check(
      movedFollow.exit === 0 &&
        movedLanes.length === 2 &&
        movedLanes.every((args) => !args.includes('--advance-from')) &&
        vouchedTree(JSON.parse(movedFollow.latest ?? '{}') as ReceiptShape) ===
          movedFollow.liveTree,
      `a run whose HEAD moved must follow at the new HEAD, advancing from the receipt it just wrote, got ${JSON.stringify(movedLanes)}: ${movedFollow.log}`
    );
    const stillFollow = await driveFollow({});
    check(
      lanesOf(stillFollow.calls).length === 1 && !stillFollow.log.includes('FOLLOW PASS'),
      `CONTROL: a run whose HEAD held still takes no follow pass: ${stillFollow.log}`
    );
    check(
      followOf({ pinned: false, judgedTree: 'T', liveTree: 'T', firstExit: 0, latest: undefined })
        .kind === 'done' &&
        followOf({
          pinned: true,
          judgedTree: 'T',
          liveTree: undefined,
          firstExit: 0,
          latest: undefined,
        }).kind === 'skip' &&
        followOf({
          pinned: true,
          judgedTree: 'T',
          liveTree: 'U',
          firstExit: 0,
          latest: { whole: true, exitCode: 1, failed: ['g'], headTree: 'U' },
        }).kind === 'follow',
      'followOf: a still HEAD is done, an unreadable HEAD is skipped, and a red receipt at HEAD is no newer receipt to leave alone'
    );
    const doc = (
      ...entries: { gate: string; findings: string[] | '*'; reason?: string }[]
    ): string =>
      JSON.stringify({
        version: 2,
        carried: entries.map((e) => ({
          reason:
            e.findings === '*' ? `${'r'.repeat(160)} ASKED:2026-11-27T15:26Z` : 'r'.repeat(80),
          ...e,
        })),
      });
    const redOn = (
      failed: string[],
      findings: Record<string, string[] | null> = {}
    ): ReceiptShape => ({
      whole: true,
      exitCode: 1,
      failed,
      findings,
    });
    const star = { gate: 'a', findings: '*' as const };
    const keyed = { gate: 'b', findings: ['k1', 'k2'] };
    check(
      carriedOnly(redOn(['a']), doc(star)) &&
        carriedOnly(redOn(['a', 'b'], { b: ['k1', 'k2'] }), doc(star, keyed)) &&
        !carriedOnly(redOn(['a', 'c']), doc(star)) &&
        carriedOnly({ ...redOn(['a']), blocked: ['x'] }, doc(star)) &&
        !carriedOnly(redOn(['b'], { b: ['k1', 'k9'] }), doc(keyed)) &&
        carriedOnly(redOn(['b'], { b: ['k1'] }), doc(keyed)) &&
        !carriedOnly(redOn(['b']), doc(keyed)) &&
        !carriedOnly(redOn(['a']), doc(star, keyed)) &&
        !carriedOnly({ whole: true, exitCode: 0, failed: [] }, doc(star)) &&
        !carriedOnly(redOn(['a']), undefined) &&
        !carriedOnly({ ...redOn(['a']), failed: ['a', 5] as unknown as string[] }, doc(star)) &&
        !carriedOnly(redOn(['a']), doc({ ...star, reason: 'r'.repeat(159) })) &&
        !carriedOnly(redOn(['a']), doc({ ...star, reason: 'r'.repeat(200) })) &&
        !carriedOnly(
          redOn(['a']),
          doc({ ...star, reason: `${'r'.repeat(200)} ASKED:2026-11-2T15:26Z` })
        ),
      'carriedOnly mirrors the push guard: red only on gates carried whole or on carried keys; a gate that could not run does not count against it; an uncarried gate, a new key, a keyless red, a stale carried gate, a green receipt, a missing file, an entry under the reason bar, or a "*" entry with no well-formed ASKED: ruling however long is not'
    );
    // R3: a carried key the run did not report is a warning in the guard, not a refusal; a pattern carries the keys it matches until its expiry day; a new red is still not carried.
    const patDoc = (expires: string | undefined, ...globs: string[]): string =>
      JSON.stringify({
        version: 2,
        carried: [
          {
            gate: 'p',
            patterns: globs,
            reason: 'r'.repeat(80),
            ...(expires === undefined ? {} : { expires }),
          },
        ],
      });
    const slow = redOn(['p'], { p: ['pytest-slow:tests/a.py::t1', 'pytest-slow:tests/b.py::t2'] });
    check(
      carriedOnly(redOn(['b'], { b: ['k1'] }), doc(keyed)),
      'R3: a carried key the run did not report (stale key) is carried'
    );
    check(
      carriedOnly(slow, patDoc('2026-12-01', 'pytest-slow:*'), '2026-11-28') &&
        carriedOnly(slow, patDoc('2026-11-28', 'pytest-slow:*'), '2026-11-28'),
      'R3: keys an unexpired pattern matches are carried, through the expiry day'
    );
    check(
      !carriedOnly(slow, patDoc('2026-11-27', 'pytest-slow:*'), '2026-11-28'),
      'R3 CONTROL: an expired pattern carries nothing'
    );
    check(
      !carriedOnly(
        redOn(['p'], { p: ['pytest-slow:tests/a.py::t1', 'other:new'] }),
        patDoc('2026-12-01', 'pytest-slow:*'),
        '2026-11-28'
      ) && !carriedOnly(redOn(['b'], { b: ['k1', 'k9'] }), doc(keyed)),
      'R3 CONTROL: a new red no key or pattern covers is not carried'
    );
    // Review findings: expiry is read before the reason bar, an empty key list is no cover, and the stop is whole-lane only.
    const shortPat = JSON.stringify({
      version: 2,
      carried: [{ gate: 'p', patterns: ['pytest-slow:*'], reason: 'short', expires: '2026-11-27' }],
    });
    check(
      !carriedOnly(slow, shortPat, '2026-11-28') &&
        !carriedOnly(
          slow,
          patDoc('2026-12-01', 'pytest-slow:*').replace('r'.repeat(80), 'short'),
          '2026-11-28'
        ),
      'R3 review: an under-bar pattern past its expiry refuses, and an unexpired under-bar pattern carries nothing'
    );
    check(
      !carriedOnly(redOn(['b'], { b: [] }), doc(keyed)) &&
        !carriedOnly(
          redOn(['p'], { p: [] }),
          patDoc('2026-12-01', 'pytest-slow:*'),
          '2026-11-28'
        ) &&
        carriedOnly(redOn(['a']), doc(star)) &&
        !carriedOnly(redOn(['a'], { a: [] }), doc(star)),
      'R3 review: a red naming no key is not carried by a keyed or pattern carry; a whole-gate carry is, for a gate that recorded no key list (the guard refuses `*` beside a recorded list, even an empty one)'
    );
    // The twin of wl_review.carried_only, judged by the same rules (test-review-mark.py holds the Python cases against the guard itself).
    const raw = (carried: unknown[], extra: Record<string, unknown> = { version: 2 }): string =>
      JSON.stringify({ ...extra, carried });
    const LONG = 'r'.repeat(200);
    // A `*` entry carries only with an operator ruling in its reason (block_unverified_push STAR_ASKED_RE).
    const STAR_LONG = `${LONG} ASKED:2026-11-27T15:26Z`;
    const livePat = { gate: 'p', patterns: ['pytest-slow:*'], reason: LONG, expires: '2999-01-01' };
    const keyedB = { gate: 'b', findings: ['k1', 'k2'], reason: LONG };
    const day = '2026-11-28';
    check(
      !carriedOnly(slow, raw([{ ...livePat, patterns: ['**'] }]), day) &&
        !carriedOnly(slow, raw([livePat], {}), day) &&
        !carriedOnly(
          redOn(['b'], { b: ['k1'] }),
          raw([keyedB, { ...keyedB, findings: [] }]),
          day
        ) &&
        !carriedOnly(
          redOn(['b'], {}),
          raw([keyedB, { gate: 'b', findings: '*', reason: LONG }]),
          day
        ),
      'schema errors the guard refuses refuse here: a match-all pattern, no version 2, an empty key list, one gate carried by `*` and by keys'
    );
    check(
      carriedOnly(redOn(['b'], { b: ['k1'] }), raw([keyedB, livePat]), day) &&
        carriedOnly(
          { ...redOn(['b'], { b: ['k1'] }), gates: { a: { verdict: 'deferred' } } },
          raw([keyedB, { gate: 'a', findings: '*', reason: STAR_LONG }]),
          day
        ) &&
        !carriedOnly(
          redOn(['b'], { b: ['k1'] }),
          raw([keyedB, { gate: 'a', findings: '*', reason: STAR_LONG }]),
          day
        ) &&
        carriedOnly(
          redOn(['b'], { b: ['k1', 'k3'] }),
          raw([keyedB, { gate: 'b', findings: ['k3'], reason: LONG }]),
          day
        ),
      'a pattern-only carry of a gate that is not red is no refusal, a keyed or `*` carry of a gate that did not run is not stale (one that ran green is), and keyed entries for one gate union their keys'
    );
    check(
      carriedOnly(
        redOn(['p'], { p: ['pytest-slow:a', 5 as unknown as string] }),
        raw([livePat]),
        day
      ) &&
        !carriedOnly(redOn(['p'], { p: [5 as unknown as string] }), raw([livePat]), day) &&
        !carriedOnly(
          redOn(['p'], { p: ['pytest-slow:a'] }),
          raw([{ ...livePat, patterns: ['pytest-slow:[ab]', 'pytest-slow?a'] }]),
          day
        ),
      'a non-string recorded key is dropped as the guard drops it, and only `*` is special in a pattern'
    );
    check(
      !carriedOnly(
        redOn(['p'], { p: ['pytest-slow:a'] }),
        raw([livePat, { ...livePat, expires: '2000-01-01' }]),
        day
      ) &&
        carriedOnly(
          redOn(['p'], { p: ['pytest-slow:a'] }),
          raw([{ ...livePat, expires: day }]),
          day
        ) &&
        !carriedOnly(
          redOn(['p'], { p: ['pytest-slow:a'] }),
          raw([{ ...livePat, expires: day }]),
          '2026-11-29'
        ),
      'stricter than the guard: an expired pattern entry refuses beside a later entry for the same glob; expiry is read against the given day, through it and not after'
    );
    check(
      !laneOf({ kind: 'clone', pass: ['--only', 'x'], noCarry: false }, false).includes(
        STOP_ON_PREFLIGHT
      ) &&
        laneOf(
          { kind: 'clone', pass: ['--jobs', '4', '--verbose'], noCarry: false },
          false
        ).includes(STOP_ON_PREFLIGHT),
      'the preflight stop is for a whole-lane run: a gate selection never gets it, the pass-through flags still do'
    );
    check(
      !carriedOnly(slow, patDoc(undefined, 'pytest-slow:*'), '2026-11-28') &&
        !carriedOnly(redOn(['p']), patDoc('2026-12-01', 'pytest-slow:*'), '2026-11-28'),
      'R3 CONTROL: a pattern with no expires is a schema error, and a keyless red is not covered by a pattern'
    );
    {
      const repo = fs.mkdtempSync(path.join(root, 'head-carried-'));
      const g = (...args: string[]): string => sh('git', args, repo);
      g('init', '-q', '-b', 'main');
      g('config', 'user.email', 'fixture@example.invalid');
      g('config', 'user.name', 'fixture');
      g('config', 'commit.gpgsign', 'false');
      write(path.join(repo, 'a.txt'), 'a\n');
      g('add', '-A');
      g('commit', '-q', '-m', 'base');
      const none = headCarriedText(repo);
      write(path.join(repo, '.ci', 'config', 'carried-reds.json'), '{"uncommitted":true}');
      const dirtyOnly = headCarriedText(repo);
      g('add', '-f', '--', '.ci/config/carried-reds.json');
      g('commit', '-q', '-m', 'carried');
      write(path.join(repo, '.ci', 'config', 'carried-reds.json'), '{"edited":true}');
      check(
        none === undefined &&
          dirtyOnly === undefined &&
          headCarriedText(repo) === '{"uncommitted":true}',
        "headCarriedText reads HEAD's committed carried-reds.json only: none at HEAD and a working-tree-only copy read as undefined, and a later working-tree edit is ignored"
      );
    }
    check(
      followOf({
        pinned: false,
        judgedTree: 'T',
        liveTree: 'U',
        firstExit: 1,
        firstCarriedOnly: true,
        latest: undefined,
      }).kind === 'follow' &&
        followOf({ pinned: false, judgedTree: 'T', liveTree: 'U', firstExit: 1, latest: undefined })
          .kind === 'skip',
      'followOf: a first run red only on carried gates is followed like a green one (#68452957), and any other red first run is still skipped'
    );
    check(
      followOf({ pinned: true, judgedTree: 'T', liveTree: 'T', firstExit: 0, latest: undefined })
        .kind === 'follow',
      'followOf: a pinned run at HEAD still follows, because a pinned run never writes the latest receipt'
    );
    const staleArchive = fs.mkdtempSync(path.join(root, 'stale-archive-'));
    write(
      path.join(staleArchive, ARCHIVE_REL, 'T.json'),
      JSON.stringify({ whole: true, headTree: 'T' })
    );
    check(
      unarchived(staleArchive, 'T', Date.now() + 60_000)?.includes('predates this run') === true &&
        unarchived(staleArchive, 'T', 0) === undefined &&
        unarchived(staleArchive, 'T') === undefined,
      'unarchived: an archive older than the run is refused, and CONTROL: a fresh or unbounded read admits it'
    );

    // AN ADVANCE ONLY (agent/plans/PLAN-push-decoupling.md R3): the runner is told `--advance-only` in the clone at HEAD, its refusal exits ADVANCE_REFUSED_EXIT with nothing else run, and a held clone is not waited for.
    const driveAdvance = async (over: {
      runnerExit: number;
      locked?: boolean;
      args?: string[];
    }): Promise<{
      exit: number;
      calls: string[][];
      waits: (number | undefined)[];
      log: string;
    }> => {
      const dir = fs.mkdtempSync(path.join(root, 'advance-'));
      git(root, 'init', '-q', '-b', 'main', dir);
      write(path.join(dir, 'a.txt'), 'a\n');
      git(dir, 'add', '-A');
      git(dir, 'commit', '-q', '-m', 'a');
      const tree = git(dir, 'rev-parse', 'HEAD^{tree}');
      const calls: string[][] = [];
      const waits: (number | undefined)[] = [];
      let log = '';
      const exit = await quickMain(over.args ?? ['--advance-only'], {
        live: dir,
        env: { HOME: root, CI_QUICK_CLONE_DIR: `${dir}-clone` },
        log: (text) => {
          log += text;
        },
        prepare: (input) => ({
          clone: input.clone,
          head: 'H',
          tree,
          branch: 'main',
          fresh: false,
          notes: [],
        }),
        runner: (_cwd, runArgs) => {
          calls.push(runArgs);
          if (runArgs[0] !== '--quick') return Promise.resolve(0);
          if (over.runnerExit === 0)
            write(
              path.join(dir, RECEIPT_REL),
              JSON.stringify({
                whole: true,
                exitCode: 0,
                failed: [],
                headTree: 'OLD',
                advances: [{ to: tree }],
              })
            );
          return Promise.resolve(over.runnerExit);
        },
        acquire: (_lock, waitMs) => {
          waits.push(waitMs);
          return Promise.resolve(over.locked !== true);
        },
        now: () => Date.now() - 1000,
      });
      return { exit, calls, waits, log };
    };
    const advanceOk = await driveAdvance({ runnerExit: 0 });
    const advanceLane = advanceOk.calls.find((c) => c[0] === '--quick') ?? [];
    check(
      advanceOk.exit === 0 &&
        advanceLane.includes('--advance-only') &&
        advanceLane.includes('--receipt-out') &&
        advanceOk.waits.join() === '0',
      `--advance-only must hand the runner --advance-only in the clone without waiting for its lock, got ${JSON.stringify(advanceOk.calls)} waits ${JSON.stringify(advanceOk.waits)}: ${advanceOk.log}`
    );
    const advanceRefused = await driveAdvance({ runnerExit: ADVANCE_REFUSED_EXIT });
    check(
      advanceRefused.exit === ADVANCE_REFUSED_EXIT &&
        advanceRefused.log.includes('ADVANCE REFUSED') &&
        !advanceRefused.log.includes('NO JUDGED RECEIPT') &&
        advanceRefused.calls.filter((c) => c[0] === '--quick').length === 1,
      `a refused advance must exit ${ADVANCE_REFUSED_EXIT}, say so, and run nothing more: ${advanceRefused.log}`
    );
    const advanceHeld = await driveAdvance({ runnerExit: 0, locked: true });
    check(
      advanceHeld.exit === ADVANCE_REFUSED_EXIT &&
        advanceHeld.calls.length === 0 &&
        advanceHeld.log.includes('ADVANCE NOT TAKEN') &&
        !advanceHeld.log.includes('FALLBACK'),
      `a held clone must not be waited for, nor fall back to the shared checkout: ${advanceHeld.log}`
    );
    const advancePinned = await driveAdvance({
      runnerExit: 0,
      args: ['--advance-only', '--commit', 'HEAD'],
    });
    check(
      advancePinned.exit === 1 &&
        advancePinned.calls.length === 0 &&
        advancePinned.log.includes('REFUSED'),
      `--advance-only with --commit must be refused: ${advancePinned.log}`
    );
    check(
      routeAt(['--advance-only'], {}).kind === 'clone' &&
        routeAt(['--here'], {}).kind === 'here' &&
        routeAt(['--advance-only', '--here'], {}).kind === 'refused' &&
        routeAt(['--advance-only', '--only', 'x'], {}).kind === 'refused' &&
        routeAt(['--advance-only'], { CI: 'true' }).kind === 'refused' &&
        routeAt(['--advance-only'], { [IN_CLONE_ENV]: '1' }).kind === 'refused' &&
        routeAt([], { [IN_CLONE_ENV]: '1' }).kind === 'here',
      'CONTROL: --advance-only alone routes to the clone, --here alone stays here, and --advance-only never routes to the shared checkout'
    );

    // WHAT IS A LEASE: the position and git's word, each alone is not enough.
    const leaseFixture = fs.mkdtempSync(path.join(root, 'lease-'));
    git(root, 'init', '-q', '-b', 'main', leaseFixture);
    write(path.join(leaseFixture, 'a.txt'), 'a\n');
    git(leaseFixture, 'add', '-A');
    git(leaseFixture, 'commit', '-q', '-m', 'a');
    const leaseTree = linkedTree(leaseFixture, '.claude/worktrees/y');
    check(
      routeOf([], plain, leaseTree).kind === 'refused' && leaseMainOf(leaseTree) === leaseFixture,
      'a linked tree under .claude/worktrees is a lease of its main checkout'
    );
    check(routeOf([], plain, leaseFixture).kind === 'clone', 'CONTROL: the main checkout is none');
    check(
      routeOf([], plain, linkedTree(leaseFixture, '.worktrees/0128-1')).kind === 'clone',
      "an operator's .worktrees tree keeps its route"
    );
    const standalone = path.join(leaseFixture, '.claude', 'worktrees', 'z');
    git(root, 'init', '-q', '-b', 'main', standalone);
    check(leaseMainOf(standalone) === undefined, 'a plain repository there has no shared store');
    const elsewhere = fs.mkdtempSync(path.join(root, 'other-'));
    git(root, 'init', '-q', '-b', 'main', elsewhere);
    write(path.join(elsewhere, 'a.txt'), 'a\n');
    git(elsewhere, 'add', '-A');
    git(elsewhere, 'commit', '-q', '-m', 'a');
    check(
      leaseMainOf(
        linkedTree(
          elsewhere,
          path.relative(elsewhere, path.join(leaseFixture, '.claude/worktrees/w'))
        )
      ) === undefined,
      'CONTROL: a tree at the right position from another repository is no lease of it'
    );
    // THE LAND BASE (worklist #514f8f11), over real git and the real prepareClone: a land that moves the live checkout while the base runs changes nothing the run reads, the runner gets `--selftest` then exactly the arguments after `--`, and every way the copy cannot be used exits LAND_BASE_UNAVAILABLE_EXIT with nothing run.
    {
      const live = path.join(root, 'land-base-live');
      git(root, 'init', '-q', '-b', 'main', live);
      write(path.join(live, 'a.txt'), 'base\n');
      git(live, 'add', '-A');
      git(live, 'commit', '-q', '-m', 'base');
      const baseSha = git(live, 'rev-parse', 'HEAD');
      write(path.join(live, 'a.txt'), 'next\n');
      git(live, 'add', '-A');
      git(live, 'commit', '-q', '-m', 'next');
      const env = { HOME: root, CI_QUICK_CLONE_DIR: path.join(root, 'land-base-kept', 'clone') };
      const landBase = async (
        args: string[],
        over: { acquire?: boolean; prepare?: (input: PrepareInput) => Prepared } = {}
      ): Promise<{
        exit: number;
        calls: { cwd: string; args: string[] }[];
        read: string[];
        log: string;
      }> => {
        const calls: { cwd: string; args: string[] }[] = [];
        const read: string[] = [];
        let log = '';
        const exit = await landBaseMain(args, {
          live,
          env,
          log: (text) => {
            log += text;
          },
          prepare: over.prepare ?? prepareClone,
          runner: (cwd, runArgs) => {
            calls.push({ cwd, args: runArgs });
            if (runArgs[0] === '--selftest') return Promise.resolve(0);
            // Another land moves the live checkout while the base runs.
            write(path.join(live, 'a.txt'), `moved ${calls.length}\n`);
            git(live, 'add', '-A');
            git(live, 'commit', '-q', '-m', `moved ${calls.length}`);
            read.push(
              fs.readFileSync(path.join(cwd, 'a.txt'), 'utf8'),
              fs.readFileSync(path.join(live, 'a.txt'), 'utf8')
            );
            return Promise.resolve(0);
          },
          acquire: () => Promise.resolve(over.acquire ?? true),
          now: () => Date.now(),
        });
        return { exit, calls, read, log };
      };
      const ran = await landBase([
        LAND_BASE_FLAG,
        baseSha.slice(0, 10),
        '--',
        '--only',
        'g:a',
        '--json',
      ]);
      const kept = landBaseCloneDir(live, env);
      check(
        ran.exit === 0 &&
          ran.calls.length === 2 &&
          ran.calls[0].args.join(' ') === '--selftest' &&
          ran.calls[1].args.join(' ') === '--only g:a --json' &&
          ran.calls.every((c) => c.cwd === kept),
        `the land base must run --selftest, then the arguments after --, both in ${kept}; got exit ${ran.exit}, ${JSON.stringify(ran.calls)}: ${ran.log}`
      );
      check(
        ran.read[0] === 'base\n',
        `the run must read the pinned commit while the live checkout moves, got ${JSON.stringify(ran.read[0])}`
      );
      check(
        ran.read[1] === 'moved 2\n',
        `CONTROL: the live checkout must really have moved during the run, got ${JSON.stringify(ran.read[1])}`
      );
      check(
        kept !== cloneDirFor(live, env),
        'the land base must keep its own clone, never the one ci:quick judges in'
      );
      check(
        !fs.existsSync(`${kept}.lock`),
        'the land base must release its lock when the run ends'
      );
      const busy = await landBase([LAND_BASE_FLAG, baseSha, '--', '--only', 'g:a'], {
        acquire: false,
      });
      check(
        busy.exit === LAND_BASE_UNAVAILABLE_EXIT &&
          busy.calls.length === 0 &&
          busy.log.includes('holds'),
        `a held clone must exit ${LAND_BASE_UNAVAILABLE_EXIT} with nothing run, got ${busy.exit}, ${busy.calls.length} call(s): ${busy.log}`
      );
      const stranger = path.join(root, 'land-base-stranger');
      git(root, 'init', '-q', '-b', 'main', stranger);
      write(path.join(stranger, 's.txt'), 's\n');
      git(stranger, 'add', '-A');
      git(stranger, 'commit', '-q', '-m', 's');
      git(live, 'fetch', '-q', stranger, 'main');
      const notAncestor = await landBase([
        LAND_BASE_FLAG,
        git(live, 'rev-parse', 'FETCH_HEAD'),
        '--',
        '--only',
        'g:a',
      ]);
      check(
        notAncestor.exit === LAND_BASE_UNAVAILABLE_EXIT &&
          notAncestor.calls.length === 0 &&
          notAncestor.log.includes('not an ancestor'),
        `a sha that is not an ancestor of HEAD must exit ${LAND_BASE_UNAVAILABLE_EXIT} with nothing run, got ${notAncestor.exit}: ${notAncestor.log}`
      );
      const broken = await landBase([LAND_BASE_FLAG, baseSha, '--', '--only', 'g:a'], {
        prepare: () => {
          throw new Error('PLANTED setup failure');
        },
      });
      check(
        broken.exit === LAND_BASE_UNAVAILABLE_EXIT &&
          broken.calls.length === 0 &&
          broken.log.includes('PLANTED setup failure') &&
          !fs.existsSync(`${kept}.lock`),
        `a copy that cannot be set up must exit ${LAND_BASE_UNAVAILABLE_EXIT} with the reason, nothing run and the lock released, got ${broken.exit}: ${broken.log}`
      );
      const usage = await landBase([LAND_BASE_FLAG, baseSha, '--only', 'g:a']);
      check(
        usage.exit === 2 && usage.calls.length === 0,
        `a land base without -- must be a usage error, got ${usage.exit}`
      );
    }
  } catch (err) {
    failures.push(`threw: ${(err as Error).stack ?? String(err)}`);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
  return { failures, assertions };
}

if (isEntryPoint(import.meta.filename)) {
  const argv = process.argv.slice(2);
  (argv[0] === LAND_BASE_FLAG ? landBaseMain(argv, landBaseSeams()) : quickMain(argv, realSeams()))
    .then((code) => {
      process.exitCode = code;
    })
    .catch((err: unknown) => {
      process.stderr.write(
        `${argv[0] === LAND_BASE_FLAG ? 'land-base' : 'ci:quick'}: ${err instanceof Error ? err.message : String(err)}\n`
      );
      process.exitCode = 1;
    });
}
