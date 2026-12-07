/**
 * PLAN-ciquick-gate-contract K7: per-unit carry for check:ci-account-server.
 *
 * The gate runs `vitest run` over 421 files (tests/integration, tests/pricing, tests/unit of private/account) and took 703-746 s in ci:quick 37/39. Its gate-level input hash moves on every private/account pointer bump, so a one-file change re-ran all of them. The unit here is one test file. Its hash covers the file, the transitive closure of the files it imports by a relative specifier, and the shared package build when the closure names `@rediacc/shared`. `.ci/cache/account-units/passed.json` records the hash each unit last PASSED at; `plan` lists the units whose hash differs and `record` stores the planned hashes after the run exits 0.
 *
 * WHAT STATIC IMPORTS CANNOT SEE. A test that reads files by path (readFileSync of a drizzle migration, a worker config, a source file), spawns a process, resolves from `import.meta.url`, imports a non-literal (`import(x)`) or names an absolute path depends on files no relative import names. A bare package specifier needs no mark: the lockfile is a global input. Such a unit, or one whose closure holds such a file, is WIDE: its hash covers every input of the gate (wideRootsFromLock) instead of its closure, so it carries only when none of those moved. That is the sound over-approximation, a declared submodule included by its commit and its uncommitted state.
 *
 * The wide roots are not a list kept here: they are the gate's own `paths` and `lists` in gates.lock.json (wideRootsFromLock), the set path-trace.ts records from a full traced run and trace-honest.ts holds to the suite's reads, so a wide unit is keyed on exactly what the gate is.
 *
 * A change to the global inputs (package.json, package-lock.json, vitest.config.ts, tsconfig.json, the globalSetup files, CARRY_VERSION, and the source of this file and unit-enumerators.ts, so an edit to the carry logic counts) re-keys the whole store, so every unit re-runs. A failed run records only the files its vitest JSON report marks passed (`record --report <file>`), so a red file and a unit that never passed are never carried, while one red file no longer sends the 650 files that passed beside it into the next run. CI has no `.ci/cache`, so it runs every unit.
 *
 * Usage: npx tsx scripts/ci-runner/account-unit-carry.ts plan|record [--report <vitest json>]|--selftest
 */

import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { matchGlob } from './input-hash.js';
import { accountServerUnits } from './unit-enumerators.js';

export const CARRY_VERSION = 1;
/** The tool's own logic: this file and the unit enumerator. Their content is a global input, so editing either re-keys the store. */
const TOOL_FILES = [
  fileURLToPath(import.meta.url),
  fileURLToPath(new URL('./unit-enumerators.ts', import.meta.url)),
];
const ACCOUNT = 'private/account';
const UNIT_PREFIX = 'account-server:';
const GATE_ID = 'check:ci-account-server';
const LOCK_REL = 'scripts/ci-runner/gates.lock.json';

/** What a WIDE unit's hash covers: the gate's own traced inputs, `paths` (globs, repo-relative) and `lists` (directories whose child names it sees). */
export interface WideRoots {
  paths: readonly string[];
  lists: readonly string[];
}

/**
 * The wide roots are the gate's `paths` and `lists` in gates.lock.json, the set path-trace.ts recorded from a full traced run and trace-honest.ts holds to what the suite reads. A hand-kept list here drifted from the reads before (it named the account tree, workers/ and packages/shared while the suite read the CLI locales, .ci/rediacc_ci Python and renet test vectors), so a wide unit carried across a change to a file it reads. One source keeps the gate's input hash and every wide unit's hash moving together. A lock without the entry, or an entry with no paths, throws: a wide hash over nothing would carry across any change.
 */
export function wideRootsFromLock(repoRoot: string): WideRoots {
  const lockPath = path.join(repoRoot, LOCK_REL);
  const lock = (fs.existsSync(lockPath) ? JSON.parse(fs.readFileSync(lockPath, 'utf-8')) : []) as {
    id: string;
    paths?: string[];
    lists?: string[];
  }[];
  const e = lock.find((g) => g.id === GATE_ID);
  if (e === undefined || (e.paths ?? []).length === 0)
    throw new Error(
      `account-unit-carry: ${LOCK_REL} has no paths for ${GATE_ID}, so a wide unit's hash would cover nothing; re-trace it: npx tsx scripts/ci-runner/path-trace.ts --gate ${GATE_ID} --write`
    );
  return { paths: e.paths ?? [], lists: e.lists ?? [] };
}
const SKIP_DIRS = new Set(['node_modules', '.git', 'test-results', 'coverage', '.turbo']);
const GLOBAL_FILES = ['package.json', 'package-lock.json', 'vitest.config.ts', 'tsconfig.json'];
const GLOBAL_DIRS = ['tests/integration/setup'];
const SHARED_DIST = 'packages/shared/dist';

const IMPORT_RE =
  /(?:\bfrom\s*|\bimport\s*\(\s*|\bimport\s+|\bmock\s*\(\s*|\brequire\s*\(\s*|\bdoMock\s*\(\s*)['"]([^'"]+)['"]/g;
const WIDE_RE =
  /\b(readFileSync|readdirSync|readFile|readdir|statSync|existsSync|globSync|execFileSync|execSync|spawnSync|spawn|execFile)\s*\(|import\.meta\.url|__dirname|__filename|process\.cwd\(/;
/**
 * Source files that touch the filesystem with a KNOWN, bounded reach: their units hash those directories (relative to private/account) instead of going wide. A file reading by path that is not listed here makes its dependents wide, so a new reader is over-approximated until it is declared.
 */
export const FS_READS: Readonly<Record<string, readonly string[]>> = {
  'src/db/migrate.ts': ['drizzle'],
  'src/data/exam-bank.ts': ['src/data'],
  'src/services/forensics-detect/detect-wasm-node.ts': ['src/services/forensics-detect/wasm'],
  'tests/integration/helpers/test-db.ts': ['drizzle'],
  'tests/integration/helpers/config-helpers.ts': ['drizzle'],
  // These read only a path their caller passes in (a test's own temp dir or fixture, which a test that names a repo path reaches through its own wide trigger), so they add no repo directory.
  'src/services/cert-auto-renew.service.ts': [],
  'src/services/cert-inbox.service.ts': [],
  'src/services/delegation-cert-apply.service.ts': [],
  'src/services/delegation-cert-loader.service.ts': [],
  'src/services/forensics-detect/models-route.ts': [],
  'src/services/pdf/report-fonts.ts': [],
  // A dynamic import of a variable that always holds `node:zlib`, a builtin: no repo file.
  'src/services/forensics-detect/forensics-detect.service.ts': [],
};
/** The source with its comments removed and its string literals kept, so a reader named only in a comment does not make a unit wide and a `//` inside a string ('a//b', a URL) does not hide the code after it. A regex literal is read as code; a quote inside one can only keep more text, the safe direction. */
export function stripComments(t: string): string {
  let out = '';
  let i = 0;
  while (i < t.length) {
    const c = t[i] as string;
    const next = t[i + 1];
    if (c === '/' && next === '/') {
      const end = t.indexOf('\n', i);
      i = end === -1 ? t.length : end;
    } else if (c === '/' && next === '*') {
      const end = t.indexOf('*/', i + 2);
      i = end === -1 ? t.length : end + 2;
    } else if (c === "'" || c === '"' || c === '`') {
      let j = i + 1;
      while (j < t.length && t[j] !== c) j += t[j] === '\\' ? 2 : 1;
      out += t.slice(i, j + 1);
      i = j + 1;
    } else {
      out += c;
      i += 1;
    }
  }
  return out;
}
/** A dynamic import whose argument is not a string literal: the module it loads is invisible to IMPORT_RE. */
const DYNAMIC_RE = /(?<![.\w$])import\s*\(\s*(?!['"\s])/;

const sha = (data: string | Buffer): string => createHash('sha256').update(data).digest('hex');

export function importSpecifiers(text: string): string[] {
  return [...text.matchAll(IMPORT_RE)].map((m) => m[1] as string);
}

function resolveRelative(fromFile: string, spec: string): string | null {
  const base = path.resolve(path.dirname(fromFile), spec);
  const stem = base.replace(/\.(js|mjs)$/, '');
  const tries = [
    base,
    `${base}.ts`,
    `${base}.tsx`,
    `${base}.js`,
    `${base}.json`,
    `${stem}.ts`,
    `${stem}.tsx`,
  ];
  tries.push(path.join(base, 'index.ts'), path.join(base, 'index.js'));
  for (const t of tries) {
    if (fs.existsSync(t) && fs.statSync(t).isFile()) return t;
  }
  return null;
}

/** Every file under `dir`; a root that is itself a file (a wide root naming one module) is that file. */
function walkFiles(dir: string, out: string[]): void {
  if (!fs.existsSync(dir)) return;
  if (fs.statSync(dir).isFile()) {
    out.push(dir);
    return;
  }
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    if (e.isDirectory()) {
      if (!SKIP_DIRS.has(e.name)) walkFiles(path.join(dir, e.name), out);
    } else if (e.isFile()) out.push(path.join(dir, e.name));
  }
}

interface Parsed {
  /** Resolved relative imports, `unresolved\0<spec>` markers and whether the file names `@rediacc/shared`. */
  deps: string[];
  marks: string[];
  shared: boolean;
  wide: boolean;
  reads: readonly string[] | undefined;
}

class Hasher {
  private readonly files = new Map<string, string>();
  readonly parsed = new Map<string, Parsed>();
  constructor(readonly root: string) {}
  file(abs: string): string {
    let h = this.files.get(abs);
    if (h === undefined) {
      h = sha(fs.readFileSync(abs));
      this.files.set(abs, h);
    }
    return h;
  }
  /** `refuseEmpty` names a walk that must find files: a hash over nothing is VACUOUS (it moves with no change under the roots it claims to cover), so it throws instead. */
  tree(rels: readonly string[], refuseEmpty?: string): string {
    const all: string[] = [];
    for (const r of rels) walkFiles(path.join(this.root, r), all);
    if (refuseEmpty !== undefined && all.length === 0)
      throw new Error(
        `account-unit-carry: VACUOUS ${refuseEmpty}: the walk of ${rels.join(', ')} under ${this.root} found no file, so a wide unit's hash would cover nothing and carry across any change (a missing submodule or a sparse checkout); refusing to plan`
      );
    all.sort((a, b) => Number(a > b) - Number(a < b));
    const h = createHash('sha256');
    for (const f of all) h.update(`${path.relative(this.root, f)}\0${this.file(f)}\n`);
    return h.digest('hex');
  }
  /** A submodule's uncommitted state: the `git diff HEAD` of its tracked files plus every untracked, not-ignored file by name and content. A suite that reads a file inside the submodule (the renet test vectors) must see an uncommitted edit, which its commit alone cannot. A failed git answers a fresh token, so the unit re-runs rather than carries. */
  private submoduleDirt(dir: string): string {
    const git = (args: string[]): Buffer | null => {
      const r = spawnSync('git', ['-C', dir, ...args], { maxBuffer: 1 << 28 });
      return r.status === 0 ? r.stdout : null;
    };
    const diff = git(['diff', '--no-ext-diff', '--no-color', 'HEAD']);
    const untracked = git(['ls-files', '-o', '--exclude-standard', '-z']);
    if (diff === null || untracked === null)
      return `unreadable:${process.pid}:${Date.now()}:${Math.random()}`;
    const h = createHash('sha256').update(diff);
    for (const rel of untracked.toString('utf-8').split('\0').filter(Boolean).sort()) {
      const abs = path.join(dir, rel);
      h.update(
        `${rel}\0${fs.existsSync(abs) && fs.statSync(abs).isFile() ? this.file(abs) : ''}\n`
      );
    }
    return h.digest('hex');
  }
  /**
   * The wide hash: every file a `paths` glob matches (walked from the glob's literal prefix, so untracked files there count too, the over-inclusive direction), a submodule other than the account tree by its checked-out commit plus its uncommitted diff and untracked files (git answers from its index and a working-tree status walk, where walking renet's 1.6 GB would cost every plan), and the child names of each `lists` directory. Refuses as VACUOUS when no file matches.
   */
  wide(roots: WideRoots): string {
    const lines: string[] = [];
    let files = 0;
    for (const g of roots.paths) {
      const lit = g.split('/');
      const cut = lit.findIndex((seg) => /[*?[{]/.test(seg));
      const prefix = (cut === -1 ? lit : lit.slice(0, cut)).join('/');
      const abs = path.join(this.root, prefix);
      if (cut === -1 && g !== ACCOUNT && fs.existsSync(path.join(abs, '.git'))) {
        lines.push(`gitlink\0${g}\0${submoduleHead(abs)}\0${this.submoduleDirt(abs)}`);
        files++;
        continue;
      }
      const all: string[] = [];
      walkFiles(abs, all);
      for (const f of all) {
        const rel = path.relative(this.root, f);
        if (cut !== -1 && !matchGlob(g, rel)) continue;
        lines.push(`${rel}\0${this.file(f)}`);
        files++;
      }
    }
    for (const d of roots.lists) {
      const abs = path.join(this.root, d);
      const names = fs.existsSync(abs) ? fs.readdirSync(abs).sort() : ['(absent)'];
      lines.push(`list\0${d}\0${names.join('/')}`);
    }
    if (files === 0)
      throw new Error(
        `account-unit-carry: VACUOUS wide roots: ${roots.paths.join(', ')} under ${this.root} matched no file, so a wide unit's hash would cover nothing and carry across any change (a missing submodule or a sparse checkout); refusing to plan`
      );
    lines.sort((a, b) => Number(a > b) - Number(a < b));
    return sha([...new Set(lines)].join('\n'));
  }
}

/** A submodule's checked-out commit, read from its git directory without running git: `.git` is a file naming the gitdir (or the gitdir itself), HEAD is a sha or a `ref:` resolved through the loose ref or packed-refs. Unreadable state answers a fresh token, so the unit re-runs rather than carries. */
function submoduleHead(dir: string): string {
  try {
    const dotgit = path.join(dir, '.git');
    let gitdir = dotgit;
    if (fs.statSync(dotgit).isFile()) {
      const m = /^gitdir:\s*(.+)$/m.exec(fs.readFileSync(dotgit, 'utf-8'));
      if (m === null) throw new Error('no gitdir line');
      gitdir = path.resolve(dir, (m[1] as string).trim());
    }
    const head = fs.readFileSync(path.join(gitdir, 'HEAD'), 'utf-8').trim();
    const ref = /^ref:\s*(.+)$/.exec(head)?.[1];
    if (ref === undefined) return head;
    const loose = path.join(gitdir, ref);
    if (fs.existsSync(loose)) return fs.readFileSync(loose, 'utf-8').trim();
    const packed = fs.readFileSync(path.join(gitdir, 'packed-refs'), 'utf-8');
    const hit = packed.split('\n').find((l) => l.endsWith(` ${ref}`));
    if (hit === undefined) throw new Error(`no ${ref}`);
    return hit.split(' ')[0] as string;
  } catch {
    return `unreadable:${process.pid}:${Date.now()}:${Math.random()}`;
  }
}

export interface UnitHashes {
  salt: string;
  hashes: Map<string, string>;
  wide: string[];
}

/** One hash per unit id (`account-server:<path under private/account>`). */
export function hashUnits(
  repoRoot: string,
  units: readonly { id: string }[],
  toolFiles: readonly string[] = TOOL_FILES,
  wideRoots?: WideRoots
): UnitHashes {
  const H = new Hasher(repoRoot);
  const acct = path.join(repoRoot, ACCOUNT);
  const gl: string[] = [`v${CARRY_VERSION}`];
  for (const f of toolFiles) gl.push(`tool\0${fs.existsSync(f) ? H.file(f) : 'absent'}`);
  for (const f of GLOBAL_FILES) {
    const p = path.join(acct, f);
    gl.push(`${f}\0${fs.existsSync(p) ? H.file(p) : 'absent'}`);
  }
  for (const d of GLOBAL_DIRS) gl.push(`${d}\0${H.tree([path.join(ACCOUNT, d)])}`);
  const salt = sha(gl.join('\n'));
  let wideHash: string | undefined;
  let sharedHash: string | undefined;
  const hashes = new Map<string, string>();
  const wide: string[] = [];
  for (const unit of units) {
    const rel = unit.id.replace(/^account-server:/, '');
    const entry = path.join(acct, rel);
    const seen = new Set<string>();
    const stack = [entry];
    let isWide = false;
    let usesShared = false;
    const parts: string[] = [];
    while (stack.length > 0) {
      const f = stack.pop() as string;
      if (seen.has(f)) continue;
      seen.add(f);
      parts.push(`${path.relative(repoRoot, f)}\0${H.file(f)}`);
      let pf = H.parsed.get(f);
      if (pf === undefined) {
        const reads = FS_READS[path.relative(acct, f)];
        pf = { deps: [], marks: [], shared: false, wide: false, reads };
        if (/\.(ts|tsx|js|mjs)$/.test(f)) {
          const text = fs.readFileSync(f, 'utf-8');
          const code = stripComments(text);
          if (reads === undefined && (WIDE_RE.test(code) || DYNAMIC_RE.test(code))) pf.wide = true;
          for (const spec of importSpecifiers(text)) {
            if (spec.startsWith('.')) {
              const r = resolveRelative(f, spec);
              if (r === null) pf.marks.push(`unresolved\0${spec}`);
              else pf.deps.push(r);
            } else if (spec.startsWith('@rediacc/shared')) pf.shared = true;
            // An absolute path names a file outside the closure walk; a bare package is covered by the lockfile in the salt.
            else if (spec.startsWith('/')) pf.wide = true;
          }
        }
        H.parsed.set(f, pf);
      }
      if (pf.reads !== undefined) {
        for (const d of pf.reads) parts.push(`reads\0${d}\0${H.tree([path.join(ACCOUNT, d)])}`);
      }
      if (pf.wide) isWide = true;
      if (pf.shared) usesShared = true;
      parts.push(...pf.marks);
      stack.push(...pf.deps);
    }
    parts.sort((a, b) => Number(a > b) - Number(a < b));
    if (usesShared) {
      sharedHash ??= H.tree([SHARED_DIST]);
      parts.push(`shared\0${sharedHash}`);
    }
    if (isWide) {
      wideHash ??= H.wide(wideRoots ?? wideRootsFromLock(repoRoot));
      parts.push(`wide\0${wideHash}`);
      wide.push(unit.id);
    }
    hashes.set(unit.id, sha(parts.join('\n')));
  }
  return { salt, hashes, wide };
}

interface Store {
  salt: string;
  passed: Record<string, string>;
}

const CACHE_REL = '.ci/cache/account-units';
const cacheDir = (root: string): string => path.join(root, CACHE_REL);

function readStore(root: string): Store | null {
  try {
    return JSON.parse(fs.readFileSync(path.join(cacheDir(root), 'passed.json'), 'utf-8')) as Store;
  } catch {
    return null;
  }
}

export interface Plan {
  run: string[];
  carried: string[];
  salt: string;
  hashes: Record<string, string>;
}

export function planFrom(current: UnitHashes, store: Store | null): Plan {
  const usable = store !== null && store.salt === current.salt ? store.passed : {};
  const run: string[] = [];
  const carried: string[] = [];
  for (const [id, h] of current.hashes) (usable[id] === h ? carried : run).push(id);
  return {
    run,
    carried,
    salt: current.salt,
    hashes: Object.fromEntries(current.hashes),
  };
}

export async function plan(repoRoot: string): Promise<Plan> {
  const units = await accountServerUnits(repoRoot);
  const p = planFrom(hashUnits(repoRoot, units), readStore(repoRoot));
  fs.mkdirSync(cacheDir(repoRoot), { recursive: true });
  fs.writeFileSync(path.join(cacheDir(repoRoot), 'pending.json'), JSON.stringify(p));
  return p;
}

/**
 * The units of `run` whose file the vitest JSON report (`--reporter=json --outputFile.json=<file>`) marks `passed`, or null when the report is missing, unreadable or not of that shape. A file the report does not name (it never ran: a killed run, a collection the run did not reach) is not in the answer, and neither is a file whose status is anything but `passed` (a failed test, a suite that failed to import).
 */
export function passedInReport(
  repoRoot: string,
  reportPath: string,
  run: readonly string[]
): string[] | null {
  let doc: unknown;
  try {
    doc = JSON.parse(fs.readFileSync(reportPath, 'utf-8'));
  } catch {
    return null;
  }
  const results = (doc as { testResults?: unknown }).testResults;
  if (!Array.isArray(results)) return null;
  const acct = path.join(repoRoot, ACCOUNT);
  const passedFiles = new Set<string>();
  for (const r of results as { name?: unknown; status?: unknown }[]) {
    if (typeof r?.name === 'string' && r.status === 'passed')
      passedFiles.add(path.relative(acct, path.resolve(acct, r.name)));
  }
  return run.filter((id) => passedFiles.has(id.slice(UNIT_PREFIX.length)));
}

/** Merge into the passed store the units the last `plan` ran: every one after a run that exited 0, else only `only` (the files a red run's report marks passed, `passedInReport`). */
export function record(repoRoot: string, only?: readonly string[]): number {
  const pending = JSON.parse(
    fs.readFileSync(path.join(cacheDir(repoRoot), 'pending.json'), 'utf-8')
  ) as Plan;
  const old = readStore(repoRoot);
  const base = old !== null && old.salt === pending.salt ? old.passed : {};
  const live = new Set(Object.keys(pending.hashes));
  const passed: Record<string, string> = {};
  for (const [id, h] of Object.entries(base)) if (live.has(id)) passed[id] = h;
  const ran = new Set(pending.run);
  for (const id of only ?? pending.run) if (ran.has(id)) passed[id] = pending.hashes[id] as string;
  fs.writeFileSync(
    path.join(repoRoot, '.ci/cache/account-units/passed.json'),
    JSON.stringify({ salt: pending.salt, passed })
  );
  return Object.keys(passed).length;
}

/** The per-unit carry controls as an exit status, for this file's own `--selftest` entry; run.ts --selftest calls `accountUnitCarryCounted` instead, so the runner selftest covers them and counts every assertion (PLAN-ciquick-gate-contract K7). */
export function accountUnitCarrySelftest(): number {
  return accountUnitCarryCounted().failures === 0 ? 0 : 1;
}

/** The same controls with their tallies, so run.ts counts every assertion in its own total (review 90ffe554.1). */
export function accountUnitCarryCounted(): {
  failures: number;
  assertions: number;
} {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'acct-carry-'));
  // Fixture roots built by interpolation so the dead-path scan does not read the temp-root files below as repo paths.
  const FX_SM = 'private/renet';
  const FX_CLI = 'packages/cli/src';
  const w = (rel: string, body: string): void => {
    fs.mkdirSync(path.dirname(path.join(root, rel)), { recursive: true });
    fs.writeFileSync(path.join(root, rel), body);
  };
  let bad = 0;
  let assertions = 0;
  const check = (ok: boolean, what: string): void => {
    assertions++;
    process.stdout.write(`${ok ? 'ok  ' : 'FAIL'} ${what}\n`);
    if (!ok) bad++;
  };
  const A = `${ACCOUNT}/`;
  w(`${A}package.json`, '{}');
  w(`${A}package-lock.json`, '{}');
  w(`${A}vitest.config.ts`, 'x');
  w(`${A}tests/integration/setup/global-setup.ts`, 'g');
  w(`${A}src/x.ts`, 'export const x = 1;');
  w(`${A}src/y.ts`, "import { z } from './z'; export const y = z;");
  w(`${A}src/z.ts`, 'export const z = 2;');
  w(`${A}tests/unit/a.test.ts`, "import { x } from '../../src/x'; test('a', () => x);");
  w(`${A}tests/unit/b.test.ts`, "import { y } from '../../src/y'; test('b', () => y);");
  w(`${A}tests/unit/s.test.ts`, "import { q } from '@rediacc/shared'; test('s', () => q);");
  w(
    `${A}tests/unit/w.test.ts`,
    "import { readFileSync } from 'node:fs'; test('w', () => readFileSync('x'));"
  );
  w('workers/account/wrangler.toml', 'a');
  w(`${A}src/db/migrate.ts`, "export const m = () => process.cwd() + '/drizzle';");
  w(`${A}drizzle/0001.sql`, 'create table t;');
  w(`${A}tests/unit/m.test.ts`, "import { m } from '../../src/db/migrate'; test('m', () => m);");
  w('packages/shared/dist/index.js', 's1');
  w(
    LOCK_REL,
    JSON.stringify([
      {
        id: GATE_ID,
        paths: [
          '.ci/rediacc_ci/m.py',
          'packages/cli/src/i18n/locales/**',
          'packages/shared/**',
          ACCOUNT,
          'private/renet',
          'workers/**',
        ],
        lists: ['.ci'],
      },
    ])
  );
  const units = [
    { id: 'account-server:tests/unit/a.test.ts' },
    { id: 'account-server:tests/unit/b.test.ts' },
    { id: 'account-server:tests/unit/s.test.ts' },
    { id: 'account-server:tests/unit/w.test.ts' },
    { id: 'account-server:tests/unit/m.test.ts' },
  ];
  const short = (id: string): string => path.basename(id, '.test.ts');
  const moved = (before: UnitHashes, after: UnitHashes): string =>
    units
      .filter((u) => before.hashes.get(u.id) !== after.hashes.get(u.id))
      .map((u) => short(u.id))
      .join(',');
  // The wide unit `w` covers the whole account tree, so it moves with any change under it by design; the claims below name the OTHER units.
  const base = hashUnits(root, units);
  check(
    base.wide.length === 1 && base.wide[0]?.endsWith('w.test.ts') === true,
    'only the fs-reading unit is wide'
  );
  check(moved(base, hashUnits(root, units)) === '', 'CONTROL: no change, no hash moves');
  w(`${A}tests/unit/a.test.ts`, "import { x } from '../../src/x'; test('a2', () => x);");
  const c1 = hashUnits(root, units);
  check(
    moved(base, c1) === 'a,w',
    'touching one test file moves only that unit (and the wide one)'
  );
  w(`${A}src/z.ts`, 'export const z = 3;');
  const c2 = hashUnits(root, units);
  check(
    moved(c1, c2) === 'b,w',
    'a transitive source file (z, behind y) moves only its dependent b'
  );
  w(`${A}src/x.ts`, 'export const x = 9;');
  const c3 = hashUnits(root, units);
  check(moved(c2, c3) === 'a,w', 'a source file moves every unit that imports it');
  w('packages/shared/dist/index.js', 's2');
  const c4 = hashUnits(root, units);
  check(
    moved(c3, c4) === 's,w',
    'a shared build change moves the shared importer and the wide unit'
  );
  w('workers/account/wrangler.toml', 'b');
  const c5 = hashUnits(root, units);
  check(moved(c4, c5) === 'w', 'a file outside every closure moves only the wide unit');
  w(`${A}drizzle/0001.sql`, 'create table t2;');
  const c6 = hashUnits(root, units);
  check(
    moved(c5, c6) === 'w,m',
    'a declared reader (migrate.ts -> drizzle) moves with its directory, not wide'
  );
  check(
    !c6.wide.some((id) => id.endsWith('m.test.ts')),
    'a unit behind a declared reader is not wide'
  );
  w(`${A}package-lock.json`, '{"a":1}');
  check(hashUnits(root, units).salt !== c6.salt, 'a global input re-keys the store');
  const cur = hashUnits(root, units);
  const store = { salt: cur.salt, passed: Object.fromEntries(cur.hashes) };
  const p1 = planFrom(cur, store);
  check(
    p1.run.length === 0 && p1.carried.length === 5,
    'CONTROL: an unchanged tree carries all units'
  );
  w('unrelated/readme.md', 'x');
  check(
    planFrom(hashUnits(root, units), store).run.length === 0,
    'an unrelated file carries all units'
  );
  w(`${A}tests/unit/b.test.ts`, "import { y } from '../../src/y'; test('b3', () => y);");
  const p2 = planFrom(hashUnits(root, units), store);
  check(
    p2.run.map(short).join() === 'b,w' && p2.carried.length === 3,
    'one changed test file re-runs it and the wide unit, carries the rest'
  );
  check(
    planFrom(hashUnits(root, units), { ...store, salt: 'other' }).run.length === 5,
    'another salt carries nothing'
  );
  // A red run records the files its report marks passed, and only those of the run (item 37731e01).
  {
    // The store directory exists before the plan, as .ci/cache does in a checkout: the fixture lock lists `.ci`, so creating it after would move the wide unit.
    fs.mkdirSync(path.join(root, CACHE_REL), { recursive: true });
    const pend = planFrom(hashUnits(root, units), null);
    fs.writeFileSync(path.join(root, CACHE_REL, 'pending.json'), JSON.stringify(pend));
    fs.rmSync(path.join(root, CACHE_REL, 'passed.json'), { force: true });
    const report = path.join(root, 'report.json');
    const abs = (rel: string): string => path.join(root, ACCOUNT, rel);
    fs.writeFileSync(
      report,
      JSON.stringify({
        testResults: [
          { name: abs('tests/unit/a.test.ts'), status: 'passed' },
          { name: abs('tests/unit/b.test.ts'), status: 'failed' },
          { name: abs('tests/unit/s.test.ts'), status: 'passed' },
          { name: abs('tests/unit/elsewhere.test.ts'), status: 'passed' },
        ],
      })
    );
    const ok = passedInReport(root, report, pend.run);
    check(
      ok !== null && ok.map(short).join() === 'a,s',
      'the report yields the passed files of the run, never a failed one or one the run did not plan'
    );
    record(root, ok ?? []);
    const after = planFrom(hashUnits(root, units), readStore(root));
    check(
      after.run.map(short).join() === 'b,w,m' && after.carried.map(short).join() === 'a,s',
      'after a red run the passed files carry and the failed and unreported ones run again'
    );
    record(root);
    check(
      planFrom(hashUnits(root, units), readStore(root)).run.length === 0,
      'CONTROL: a green run records every file it ran'
    );
    check(
      passedInReport(root, path.join(root, 'absent.json'), pend.run) === null &&
        (fs.writeFileSync(report, '{"x":1}'), passedInReport(root, report, pend.run)) === null,
      'a missing report, or one without testResults, is unreadable (null), never an empty pass list'
    );
    fs.rmSync(path.join(root, '.ci', 'cache'), { recursive: true, force: true });
  }
  // Review 2159714a.2/.3: a `//` inside a string is no comment, and a dependency static imports cannot name makes the unit wide.
  const isWide = (rel: string, body: string): boolean => {
    w(`${A}${rel}`, body);
    return hashUnits(root, [{ id: `account-server:${rel}` }]).wide.length === 1;
  };
  check(
    isWide('tests/unit/sl.test.ts', "const s = 'a//b'; readFileSync(p);") &&
      isWide('tests/unit/tl.test.ts', 'const u = `http://x`; readFileSync(p);'),
    'a reader after a string holding `//` is still seen, so the unit is wide'
  );
  check(
    !isWide('tests/unit/cm.test.ts', '// readFileSync(p) is described here\nexport const c = 1;'),
    'CONTROL: a reader named only in a comment does not make the unit wide'
  );
  check(
    isWide('tests/unit/dy.test.ts', 'const m = await import(spec);') &&
      isWide('tests/unit/ab.test.ts', "import { q } from '/abs/q';"),
    'a dynamic import of a non-literal, and an absolute specifier, make the unit wide'
  );
  check(
    !isWide('tests/unit/lit.test.ts', "const m = await import('../../src/x');"),
    'CONTROL: a literal dynamic import is followed, not wide'
  );
  // Review 2159714a.1: the tool's own source is a global input, so a change to the carry logic re-keys the store.
  const tool = path.join(root, 'tool.ts');
  fs.writeFileSync(tool, 'v1');
  const saltA = hashUnits(root, units, [tool]).salt;
  fs.writeFileSync(tool, 'v2');
  check(
    hashUnits(root, units, [tool]).salt !== saltA,
    "a change to the tool's own source re-keys the store"
  );
  // The wide roots' walk must find files: an empty one is refused as VACUOUS, never hashed as the empty set.
  const wideUnit = [{ id: 'account-server:tests/unit/w.test.ts' }];
  const wideId = wideUnit[0].id;
  const thrown = (f: () => unknown): string => {
    try {
      f();
      return '';
    } catch (e) {
      return String(e);
    }
  };
  check(
    thrown(() => hashUnits(root, wideUnit, [], { paths: ['no-such-root/**'], lists: [] })).includes(
      'VACUOUS'
    ),
    'a wide unit whose wide roots walk to zero files is refused as VACUOUS'
  );
  check(
    hashUnits(root, wideUnit, []).wide.length === 1,
    'CONTROL: the same wide unit over the lock fixture wide roots hashes'
  );
  // The wide roots are the gate's lock entry: its globs, a file it names, a submodule by its commit, and its listed directories.
  w('.ci/rediacc_ci/m.py', 'v1');
  w('.ci/rediacc_ci/other.py', 'x');
  w('packages/cli/src/i18n/locales/en/cli.json', '{}');
  w(`${FX_SM}/pkg/v.json`, '1');
  const rg = (...args: string[]): void => {
    const r = spawnSync(
      'git',
      [
        '-C',
        path.join(root, 'private/renet'),
        '-c',
        'user.name=t',
        '-c',
        'user.email=t@t',
        ...args,
      ],
      { stdio: 'ignore' }
    );
    check(
      r.status === 0,
      `CONTROL: the fixture submodule's git ${args[0]} succeeds, so submoduleDirt is exercised`
    );
  };
  rg('init', '-q');
  rg('add', '.');
  rg('commit', '-q', '-m', 'one');
  const h = (): string | undefined => hashUnits(root, wideUnit, []).hashes.get(wideId);
  const step = (what: string, change: () => void, moves: boolean): void => {
    const before = h();
    change();
    check((h() !== before) === moves, what);
  };
  step(
    'a file the lock entry names moves the wide unit',
    () => w('.ci/rediacc_ci/m.py', 'v2'),
    true
  );
  step(
    'CONTROL: a sibling of a named file is not covered by it',
    () => w('.ci/rediacc_ci/other.py', 'y'),
    false
  );
  step(
    'a file under a lock glob moves the wide unit',
    () => w('packages/cli/src/i18n/locales/en/cli.json', '{"a":1}'),
    true
  );
  step(
    'CONTROL: a file outside every glob carries',
    () => w(`${FX_CLI}/other.ts`, 'x'),
    false
  );
  step(
    'a new commit in a declared submodule moves the wide unit',
    () => {
      w(`${FX_SM}/pkg/c.json`, 'c');
      rg('add', '.');
      rg('commit', '-q', '-m', 'two');
    },
    true
  );
  step('CONTROL: re-reading an unchanged submodule carries', () => undefined, false);
  step(
    "an uncommitted edit to a submodule's tracked file moves the wide unit",
    () => w(`${FX_SM}/pkg/v.json`, '2'),
    true
  );
  step(
    'an untracked file in a submodule moves the wide unit',
    () => w(`${FX_SM}/pkg/new.json`, 'n'),
    true
  );
  step(
    'an edit to an untracked submodule file moves the wide unit',
    () => w(`${FX_SM}/pkg/new.json`, 'n2'),
    true
  );
  step('a new name in a listed directory moves the wide unit', () => w('.ci/new.txt', 'n'), true);
  fs.rmSync(path.join(root, LOCK_REL));
  check(
    thrown(() => hashUnits(root, wideUnit, [])).includes(GATE_ID),
    'a lock without the gate entry is refused, naming the gate, never hashed as nothing'
  );
  fs.rmSync(root, { recursive: true, force: true });
  return { failures: bad, assertions };
}

if (
  process.argv[1] !== undefined &&
  fileURLToPath(import.meta.url) === path.resolve(process.argv[1])
) {
  const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
  const cmd = process.argv[2];
  if (cmd === '--selftest') process.exit(accountUnitCarrySelftest());
  else if (cmd === 'plan') {
    plan(root).then((p) => {
      process.stdout.write(
        `${JSON.stringify({ run: p.run, carried: p.carried.length, total: p.run.length + p.carried.length })}\n`
      );
    });
  } else if (
    cmd === 'record' &&
    (process.argv.length === 3 || (process.argv[3] === '--report' && process.argv.length === 5))
  ) {
    // ONE call of `record` with the real root: the tree-write scanner keeps a parameter's repo-relative path only while a single call passes the tree, and `.ci/cache/` is what makes the write scratch (check:ci-gate-tree-writes).
    let passedIds: string[] | undefined;
    let ranCount = 0;
    if (process.argv.length === 5) {
      const pending = JSON.parse(
        fs.readFileSync(path.join(cacheDir(root), 'pending.json'), 'utf-8')
      ) as Plan;
      ranCount = pending.run.length;
      const fromReport = passedInReport(root, path.resolve(process.argv[4] as string), pending.run);
      if (fromReport === null) {
        process.stderr.write(
          `account-unit-carry: no readable vitest JSON report at ${process.argv[4]}, so nothing of the red run is recorded\n`
        );
        process.exit(1);
      }
      passedIds = fromReport;
    }
    const stored = record(root, passedIds);
    process.stdout.write(
      passedIds === undefined
        ? `recorded ${stored} unit(s)\n`
        : `recorded ${passedIds.length} of ${ranCount} run file(s) the report marks passed; store holds ${stored} unit(s)\n`
    );
  } else {
    process.stderr.write(
      'usage: account-unit-carry.ts plan|record [--report <vitest json>]|--selftest\n'
    );
    process.exit(2);
  }
}
