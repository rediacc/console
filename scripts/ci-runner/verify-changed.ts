#!/usr/bin/env tsx
/**
 * `npx tsx scripts/ci-runner/verify-changed.ts --changed [--base <ref>] [--timeout <s>] [--queue-floor [--pytest-workers <n>] [--queue-budget <s>]] [--dry-run]`, or `--list-unmapped [--verbose]`: the one verify command for a unit of work.
 *
 * WHY (agent/plans/PLAN-drain-throughput.md DT6, Design B). A writer used to assemble its own checks from three selectors and a typecheck, one command per step and several turns per unit. This maps the changed files to the six step kinds and runs them in lanes, one lane per kind, all lanes side by side and each lane's steps one after another (`runLanes`), one output block and one summary line per step, one exit code. Run one after another, a pytest selection that took the whole 1500 s bound left the hook scripts, typechecks and gates NOT FINISHED and never started (#99bb9b17, four leases on 2026-12-13).
 *
 *   1. vitest: a changed `.ts`/`.tsx` file under a vitest package runs its sibling test (`__tests__/<name>.test.ts` or `<name>.test.ts`); a changed test runs itself; a file with no sibling falls back to `vitest related`.
 *   2. pytest: any changed `.py` runs the test files that import a changed file, import a module that imports it (one hop, never the transitive closure), or name it in their own literals; a changed test runs itself (`narrowPytest`). The import graph comes from `rediacc_ci.pytest_impact`'s map (run first so its cache is fresh), not a copy of its parser. Its own selection is the CI one and follows the transitive closure: one `.claude/hooks/stop` file reached 545 of 1292 test files through `wl_core`, which the CI selector calls FULL. Above PYTEST_CAP files the one-hop level is dropped; still above it the step runs a bounded selection (own tests, then direct importers, then one-hop importers, the cap's worth) and reports how many it SKIPPED; the run then closes `verify: OK (bounded: N files left to the landing floor)` with rc 0, since the land queue's own floor runs the rest. Under `--queue-floor` (the land queue's floor, operator ruling 2026-12-17 "Uncap in queue, defer huge ones") the cap is QUEUE_DEFER_THRESHOLD: a selection above it, or one the CI selector calls FULL, runs the nearest tiers up to it, writes the rest to DEFERRAL_FILE in the tree's git dir, and closes `verify: OK, N deferred to the batch gate` with rc 0; the batch's `npm run ci:quick` runs FULL and covers them. An empty bounded selection for a mapped file (NOTHING SELECTED) still fails with rc 1. pytest runs through the repo's uv-tools pytest with the repo's addopts (`--dist loadgroup`) and `-n` workers; there is no `python3 -m pytest` fallback, since the system python has no pytest.
 *      The tests named after a changed module run too (`ownTests`: `test_<stem>.py`, `test_<stem>_*.py`, `test-<stem>` then `.`, `_` or `-`, and `test_<pkg>_<stem>.py`, `test_<pkg>_<stem>_*.py` for `.ci/rediacc_ci/<pkg>/<stem>.py`), since a test may reach its module only through a subprocess or a path the map cannot read.
 *   2b. hook scripts: the colocated `test-*.py` control scripts under `.claude/hooks/` and `.claude/rediacc_hooks/` (outside its `tests/` pytest root) are run as subprocesses by test_hooks_delegates.py and check:ci-guard-mutations, never imported, so the pytest-impact map never lists them and a hook-only change once planned a pytest step that selected nothing (NOTHING RAN, lease d778be9d-1536). A changed script runs itself; a changed hook module runs its `test-<stem>.py`, the scripts that import it, and the scripts that name it; a module none of them reaches runs its directory's first scripts (`hookScriptsFor`). Each runs once under the toolchain python with a private TMPDIR, as test_hooks_delegates.py runs it, several at a time (the xdist worker count), as that test and check:ci-guard-mutations run them.
 *   3. typecheck: one `tsc --noEmit` per touched project, through an incremental buildinfo in the checkout's typecheck cache directory (typecheck-cache-dir.ts). A package-less file touches no project. In a project that is ESM under NodeNext (`type: module`), a relative import without its `.js` is a TS2835 here.
 *   2c. ruff: the changed `.py` files outside `private/` (check:ci-python-lint's set) run `ruff check` and `ruff format --check` with the commit hook's ruff (`ruffBin`), so a lint finding or a format diff is red here rather than at the commit hook (#a9525646).
 *   4. gate: a changed `.ci/config/` file that a registered gate lists in its traced `paths` (scripts/ci-runner/gates.lock.json) runs that gate's registered `run` command, so a lease that only edits a gate's config is verified by the gate that reads it.
 *   5. style: one `biome check` over the changed JS/TS files that exist, import order (`source/organizeImports`) and format only, never writing; the linter stays off so the step reports what `check:ci-import-order` and the formatter would, not every lint rule.
 *   6. docs: a changed markdown file (`.md`, `.mdx`) runs the checks that judge prose, never only the pytest literal selection, which a doc nothing names skips, so a doc-only lease once read NOTHING RAN rc 1 and the land queue deferred it for ever (lease d778be9d-1717, #881a09a6). The changed docs inside the prose-style corpus run `prose_style check <files>` (`proseCorpus`); every changed doc that exists runs `checkMarkdown` (fences closed, relative links resolve), which judges a doc no gate reads, a `private/account` one included; a page under the www docs tree runs the www doc gates (`WWW_DOC_GATES`, read from the lock by `docGateReaders`). A code file no step maps still plans only the pytest selection and still reads NOTHING RAN rc 1 when that selection is empty.
 *
 * `VERIFY_CHANGED_ROOT` points the change set, vitest, typecheck, gate and style steps at another checkout (the controls drive a fixture repo through it); the pytest step reads that root's changed files, impact map and pytest too, and the hook-script step lists that root's control scripts and runs them there under the root's own toolchain python, refusing the step when the root has none. Unset, that checkout is verified.
 *
 * A FILE NO STEP ABOVE COVERS (not a vitest or typecheck file, not a `.ci/config/` file with a reader) is not left to read as vacuous: it runs the gates that name it exactly in their traced `paths` when at most EXACT_GATE_CAP gates do and the gate is cheap and local (`exactGateReaders`), and it joins the pytest step, whose selection takes the tests that name it in a literal. A `.cjs` a gate reads and nine tests name ran nothing before (lease 1572, `.ci/scripts/ci/scope-map.cjs`, VACUOUS). `--list-unmapped` prints the tracked files that still map to nothing, by class.
 *
 * THE BOUND AND THE LOCK. The whole run has one deadline (`--timeout <s>`, default DEFAULT_TIMEOUT_S); every step runs under coreutils `timeout`, which signals the step's whole process group (xdist workers included), and a step that passes the deadline, or one never started because of it, ends the run as NOT FINISHED with rc 124. One run per tree: a lock in the per-user lock dir (never the temp dir, never TMPDIR-dependent; `lockDir`), keyed by the tree's git dir, refuses a second copy while the first one's pid is alive.
 *
 * THE CHANGE SET. In a lease (the git dir differs from the common dir) it is the commit the lease was cut at, read from its record (`<common>/rediacc-worktrees/<id>.json`), against the working tree, so the lease's own commits count; only a lease with no record falls back to the merge-base of HEAD with the main checkout's HEAD, and a record that exists but cannot be read stops the run. In the main checkout it is the working tree against HEAD plus untracked files. `--base <ref>` overrides the base in both.
 */
import { spawn, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { isEntryPoint } from '../lib/entry-point.js';
import { cacheDirFor, cacheFile } from './typecheck-cache-dir';

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const ROOT_ENV = 'VERIFY_CHANGED_ROOT';

/** Packages whose tests run under their own vitest config (the root config refuses to run). */
const VITEST_PACKAGES = ['packages/cli', 'packages/shared', 'packages/provisioning'] as const;

/** Project roots a changed file can belong to, with the tsconfig that judges it. */
const PROJECTS: readonly { dir: string; config: string }[] = [
  { dir: 'packages/cli', config: 'packages/cli/tsconfig.test.json' },
  { dir: 'packages/shared', config: 'packages/shared/tsconfig.test.json' },
  {
    dir: 'packages/provisioning',
    config: 'packages/provisioning/tsconfig.test.json',
  },
  { dir: 'packages/e2e-tests', config: 'packages/e2e-tests/tsconfig.json' },
  { dir: 'private/account', config: 'private/account/tsconfig.json' },
  { dir: 'scripts', config: 'scripts/tsconfig.json' },
];

export type Step =
  | { kind: 'vitest'; label: string; cwd: string; args: string[] }
  | { kind: 'pytest'; label: string }
  | { kind: 'script'; label: string; scripts: string[] }
  | { kind: 'tsx'; label: string; tests: string[] }
  | { kind: 'typecheck'; label: string; config: string }
  | { kind: 'gate'; label: string; run: string }
  | { kind: 'go'; label: string; cwd: string; pkgs: string[] }
  | { kind: 'style'; label: string; files: string[] }
  | { kind: 'ruff'; label: string; files: string[] }
  | { kind: 'prose'; label: string; files: string[] }
  | { kind: 'markdown'; label: string; files: string[] };

/** Only a config under this prefix maps to its reader gates: a root file such as package.json is read by hundreds of gates, which is not a unit's check. */
const GATE_CONFIG_PREFIX = '.ci/config/';

/** An account portal locale catalog: JSON no tsconfig includes, so it needs its own step (the i18n tests that read the catalogs). */
const ACCOUNT_LOCALE_RE = /^private\/account\/web\/src\/i18n\/locales\/.+\.json$/;
const ACCOUNT_WEB = 'private/account/web';

/** At most this many gates may name a file exactly for it to run them: a file many gates read is shared plumbing, not a unit's own check. */
export const EXACT_GATE_CAP = 3;

const TS_RE = /\.(ts|tsx|mts)$/;
/** The files biome formats and orders imports in (biome.json `files.includes` narrows further; `--no-errors-on-unmatched` skips the rest). */
const STYLE_RE = /\.(ts|tsx|mts|js|mjs|cjs)$/;
const TEST_RE = /\.test\.(ts|tsx)$/;
/** A tsconfig or a package manifest changes how its project typechecks as surely as a source file does. */
const PROJECT_CONFIG_RE = /(^|\/)(tsconfig[^/]*\.json|package\.json)$/;

function projectOf(file: string): { dir: string; config: string } | undefined {
  return PROJECTS.find((p) => file.startsWith(`${p.dir}/`));
}

/** The sibling test of a source file, when one exists on disk. */
export function siblingTest(file: string, exists: (p: string) => boolean): string | undefined {
  const dir = path.posix.dirname(file);
  const base = path.posix.basename(file).replace(TS_RE, '');
  return [`${dir}/__tests__/${base}.test.ts`, `${dir}/${base}.test.ts`].find(exists);
}

/** The trees whose `test-*.py` control scripts run as subprocesses (test_hooks_delegates.py, check:ci-guard-mutations), never imported, so the pytest-impact map never lists them. */
const HOOK_TREES = ['.claude/hooks/', '.claude/rediacc_hooks/'] as const;
/** The pytest root inside the hook trees: its `test_*.py` files are in the pytest-impact map and run in the pytest step. */
const HOOK_PYTEST_ROOT = '.claude/rediacc_hooks/tests/';
const HOOK_SCRIPT_RE = /^test-[^/]+\.py$/;
/** At most this many control scripts run in one step; the rest are counted in its label. */
export const HOOK_SCRIPT_CAP = 20;
/** A hook module no script imports, names or sits beside runs this many of its directory's scripts rather than none. */
export const HOOK_FALLBACK_CAP = 4;

/** The tests under `scripts/` that run as `tsx <file>` (never vitest, which the root config refuses) and a reader for their text. */
export interface TsxTests {
  tests: readonly string[];
  read: (p: string) => string;
}

const TSX_TEST_ROOT = 'scripts/';
/** At most this many tsx tests run in one step; the rest are counted in its label. */
export const TSX_TEST_CAP = 12;

/** The tsx tests a changed `scripts/` file reaches: a changed test runs itself; a source file runs the tests named after it (`<stem>.test.ts`, `<stem>.<x>.test.ts`, `<stem>-<x>.test.ts`) and the tests that import it. */
export function tsxTestsFor(
  changed: readonly string[],
  tsx: TsxTests
): { tests: string[]; skipped: number } {
  const all = new Set(tsx.tests);
  const picked = new Set<string>();
  for (const file of changed) {
    if (!file.startsWith(TSX_TEST_ROOT) || !TS_RE.test(file) || file.endsWith('.d.ts')) continue;
    if (TEST_RE.test(file)) {
      if (all.has(file)) picked.add(file);
      continue;
    }
    const stem = path.posix.basename(file).replace(TS_RE, '');
    const imports = new RegExp(
      `from ['"][^'"]*/${stem.replaceAll(/[.*+?^${}()|[\]\\]/g, '\\$&')}(\\.[jt]s)?['"]`
    );
    for (const t of tsx.tests) {
      const base = path.posix.basename(t);
      if (
        base === `${stem}.test.ts` ||
        base.startsWith(`${stem}.`) ||
        base.startsWith(`${stem}-`) ||
        imports.test(tsx.read(t))
      )
        picked.add(t);
    }
  }
  const sorted = [...picked].sort((a, b) => a.localeCompare(b));
  return {
    tests: sorted.slice(0, TSX_TEST_CAP),
    skipped: Math.max(0, sorted.length - TSX_TEST_CAP),
  };
}

/** Every `.test.ts` file under `scripts/` of the tree with a reader for its text. */
export function tsxTestsIn(root: string = REPO_ROOT): TsxTests {
  const tests: string[] = [];
  const walk = (rel: string): void => {
    let entries: fs.Dirent[];
    try {
      entries = fs.readdirSync(path.join(root, rel), { withFileTypes: true });
    } catch {
      return;
    }
    for (const e of entries) {
      const child = `${rel}/${e.name}`;
      if (e.isDirectory()) {
        if (e.name !== 'node_modules') walk(child);
      } else if (e.isFile() && TEST_RE.test(e.name)) tests.push(child);
    }
  };
  walk(TSX_TEST_ROOT.replace(/\/$/, ''));
  return {
    tests: tests.sort((a, b) => a.localeCompare(b)),
    read: (p) => {
      try {
        return fs.readFileSync(path.join(root, p), 'utf8');
      } catch {
        return '';
      }
    },
  };
}

/** The colocated control scripts of the hook trees and a reader for their text, so the planner can trace what each one imports. */
export interface HookScripts {
  scripts: readonly string[];
  read: (p: string) => string;
  /** The pytest-root tests (`.claude/rediacc_hooks/tests/test_*.py`): a module with a test named after it there is covered by the pytest step and takes no directory fallback. */
  tests?: readonly string[];
}

function inHookTree(file: string): boolean {
  return (
    file.endsWith('.py') &&
    HOOK_TREES.some((r) => file.startsWith(r)) &&
    !file.startsWith(HOOK_PYTEST_ROOT)
  );
}

/** Whether FILE is a colocated hook control script (`test-*.py` beside a hook or guard, outside the pytest root). */
export function isHookScript(file: string): boolean {
  return inHookTree(file) && HOOK_SCRIPT_RE.test(path.posix.basename(file));
}

/** Whether TEXT imports the module STEM (`import a.stem`, `import stem as s`, `from stem import x`, `from pkg import stem`). */
export function importsStem(text: string, stem: string): boolean {
  const last = (dotted: string): string =>
    dotted
      .trim()
      .split(/\s+as\s+/)[0]
      .split('.')
      .pop() ?? '';
  for (const m of text.matchAll(
    /^[ \t]*(?:from[ \t]+([\w.]+)[ \t]+import[ \t]+\(?([^\n)#]*)|import[ \t]+([^\n#]+))/gm
  )) {
    if (m[3] !== undefined) {
      if (m[3].split(',').some((part) => last(part) === stem)) return true;
    } else if (last(m[1]) === stem || m[2].split(',').some((part) => last(part) === stem))
      return true;
  }
  return false;
}

/**
 * The control scripts a change set reaches, each with why: a changed script runs itself; a changed hook module runs its sibling `test-<stem>.py`, the scripts that import it, and the scripts that name it (`<stem>.py`, or the quoted stem when it is shaped like a name, as `literalNames` reads one).
 * A hook module none of them reaches, and with no pytest-root test named after it, falls back to its own directory's scripts (HOOK_FALLBACK_CAP of them, by name), so a hook-only change never plans an empty floor. The whole selection is capped at HOOK_SCRIPT_CAP; `skipped` counts the rest.
 */
export function hookScriptsFor(
  changed: readonly string[],
  hooks: HookScripts
): {
  scripts: string[];
  why: Record<string, string>;
  skipped: number;
  fallback: string[];
} {
  const known = new Set(hooks.scripts);
  const why = new Map<string, string>();
  const fallback: string[] = [];
  const texts = new Map<string, string>();
  const text = (s: string): string => {
    let t = texts.get(s);
    if (t === undefined) {
      t = hooks.read(s);
      texts.set(s, t);
    }
    return t;
  };
  for (const file of [...changed].sort((a, b) => a.localeCompare(b))) {
    if (!inHookTree(file)) continue;
    if (isHookScript(file)) {
      if (known.has(file)) why.set(file, 'changed script');
      continue;
    }
    const dir = path.posix.dirname(file);
    const stem = path.posix.basename(file).replace(/\.py$/, '');
    const named = stem.length >= 6 && /[_-]/.test(stem);
    let reached = 0;
    for (const s of hooks.scripts) {
      let reason: string | undefined;
      if (s === `${dir}/test-${stem}.py`) reason = `own script of ${file}`;
      else if (importsStem(text(s), stem)) reason = `imports ${file}`;
      else if (
        text(s).includes(`${stem}.py`) ||
        (named && (text(s).includes(`"${stem}"`) || text(s).includes(`'${stem}'`)))
      )
        reason = `names ${file}`;
      if (!reason) continue;
      reached++;
      if (!why.has(s)) why.set(s, reason);
    }
    if (reached > 0 || ownTests(file, hooks.tests ?? []).length > 0) continue;
    const near = hooks.scripts
      .filter((s) => path.posix.dirname(s) === dir)
      .sort((a, b) => a.localeCompare(b))
      .slice(0, HOOK_FALLBACK_CAP);
    if (near.length > 0) fallback.push(file);
    for (const s of near) if (!why.has(s)) why.set(s, `directory fallback for ${file}`);
  }
  const all = [...why.keys()].sort((a, b) => a.localeCompare(b));
  const scripts = all.slice(0, HOOK_SCRIPT_CAP);
  return {
    scripts,
    why: Object.fromEntries(scripts.map((s) => [s, why.get(s) ?? ''])),
    skipped: all.length - scripts.length,
    fallback,
  };
}

/** Every colocated control script under the hook trees of ROOT (repo-relative, sorted), with a reader for its text. */
export function hookScriptsIn(root: string = REPO_ROOT): HookScripts {
  const scripts: string[] = [];
  let tests: string[] = [];
  try {
    tests = fs
      .readdirSync(path.join(root, HOOK_PYTEST_ROOT))
      .filter((n) => /^test_.*\.py$/.test(n))
      .map((n) => `${HOOK_PYTEST_ROOT}${n}`);
  } catch {
    // no pytest root: every unreached module takes the directory fallback
  }
  const walk = (rel: string): void => {
    let entries: fs.Dirent[];
    try {
      entries = fs.readdirSync(path.join(root, rel), { withFileTypes: true });
    } catch {
      return;
    }
    for (const e of entries) {
      const child = `${rel}/${e.name}`;
      if (e.isDirectory()) {
        if (e.name !== '__pycache__' && `${child}/` !== HOOK_PYTEST_ROOT) walk(child);
      } else if (e.isFile() && isHookScript(child)) scripts.push(child);
    }
  };
  for (const tree of HOOK_TREES) walk(tree.replace(/\/$/, ''));
  return {
    scripts: scripts.sort((a, b) => a.localeCompare(b)),
    tests,
    read: (p) => {
      try {
        return fs.readFileSync(path.join(root, p), 'utf8');
      } catch {
        return '';
      }
    },
  };
}

/** The changed `.py` files `check:ci-python-lint` lints (its `enumerate_py`: every `*.py` outside `private/**`, whose submodules carry their own CI), sorted. */
export function ruffFiles(changed: readonly string[]): string[] {
  return changed
    .filter((f) => f.endsWith('.py') && !f.startsWith('private/'))
    .sort((a, b) => a.localeCompare(b));
}

function put(map: Map<string, Set<string>>, key: string, value: string): void {
  map.set(key, (map.get(key) ?? new Set()).add(value));
}

/** The runs a file maps to in an `exact` map: its own entry, and the entries whose key ends in `/` (a directory) that hold it. */
export function exactRunsFor(
  exact: ReadonlyMap<string, readonly string[]>,
  file: string
): readonly string[] {
  const runs = new Set(exact.get(file) ?? []);
  for (const [key, r] of exact)
    if (key.endsWith('/') && file.startsWith(key)) for (const x of r) runs.add(x);
  return [...runs];
}

/** The AI command cards (a directory of JSON files and their generated bundle) are read by the command-cards gate through a `packages/ai-knowledge/**` glob, which no exact name reaches. */
export const AI_CARDS_GATE_ID = 'check:ci-ai-command-cards';
export const AI_CARDS_PATHS = [
  'packages/ai-knowledge/cards/',
  'packages/ai-knowledge/generated/command-cards.generated.json',
] as const;

const RENET_DIR = 'private/renet';
/** A Go source, test or testdata file of the renet module (`go.mod` and `go.sum` are not matched). */
const RENET_GO_RE = /^private\/renet\/.+\.go$/;

/** A markdown doc: judged by the doc steps (prose style, markdown form, the www doc gates). */
export const DOC_RE = /\.(md|mdx)$/i;

/** The www docs tree, and the gates that judge a page of it: untranslated text, inline translation keys, frontmatter, the per-locale structure, the copy units, the locale freshness and the docs proofs. The last one is slow by its CI step (13.9 s) and stands here by name, since the floor's own readers leave a slow gate out. */
export const WWW_DOCS_PREFIX = 'packages/www/src/content/docs/';
export const WWW_DOC_GATES = [
  'check:ci-i18n-docs-untranslated',
  'check:ci-i18n-docs-inline',
  'check:ci-docs-frontmatter',
  'check:ci-docs-structure-parity',
  'check:ci-docs-copy-units',
  'check:ci-i18n-www-translation-freshness',
  'check:ci-docs-proofs',
] as const;

/** What judges a changed doc: whether the prose-style corpus admits it, and the doc gates' `run` commands per path prefix. */
export interface DocReaders {
  prose: (file: string) => boolean;
  gates: ReadonlyMap<string, readonly string[]>;
}
export const NO_DOCS: DocReaders = { prose: () => false, gates: new Map() };

/** The www docs prefix mapped to the `run` commands of WWW_DOC_GATES the lock at LOCKPATH registers; an id the lock lacks (a fixture lock) maps to nothing, and the controls pin every id against the real lock. */
export function docGateReaders(lockPath: string): ReadonlyMap<string, readonly string[]> {
  const lock = JSON.parse(fs.readFileSync(lockPath, 'utf8')) as { id: string; run?: string }[];
  const runs = WWW_DOC_GATES.flatMap((id) => lock.find((g) => g.id === id)?.run ?? []);
  return runs.length > 0 ? new Map([[WWW_DOCS_PREFIX, runs]]) : new Map();
}

/** fnmatchcase of one pattern: `*` crosses `/`, as Python's does. */
function fnmatchRe(pattern: string): RegExp {
  const body = [...pattern]
    .map((c) => (c === '*' ? '.*' : c === '?' ? '.' : c.replace(/[.+^${}()|[\]\\]/g, '\\$&')))
    .join('');
  return new RegExp(`^${body}$`);
}

/** The prose-style corpus of the checkout at ROOT, as `prose_style.admitted` reads it: a path an `include` pattern matches with no ancestor directory in `exclude_dirs` (a bare name at any depth, a path once). No rules file admits nothing; one that is present but malformed throws, naming it. */
export function proseCorpus(root: string = REPO_ROOT): (file: string) => boolean {
  let globals: { include?: string[]; exclude_dirs?: string[] } = {};
  const rules = path.join(root, '.ci/config/prose-style-rules.json');
  if (!fs.existsSync(rules)) return () => false;
  try {
    globals =
      (JSON.parse(fs.readFileSync(rules, 'utf8')) as { globals?: typeof globals }).globals ?? {};
  } catch (e) {
    throw new Error(`${rules}: unreadable prose-style rules, the prose check cannot run (${e})`);
  }
  const include = (globals.include ?? []).map(fnmatchRe);
  const skip = new Set(globals.exclude_dirs ?? []);
  return (file) => {
    if (!include.some((re) => re.test(file))) return false;
    const parts = file.split('/');
    for (let i = 0; i < parts.length - 1; i++)
      if (skip.has(parts[i]) || skip.has(parts.slice(0, i + 1).join('/'))) return false;
    return true;
  };
}

const FENCE_RE = /^ {0,3}(`{3,}|~{3,})(.*)$/;
const LINK_RE = /(?<!!)\[[^\]\n]*\]\(([^)\s]+)(?:\s+"[^"\n]*")?\)/g;

/** The form findings of one markdown text at FILE: a code fence never closed, and a relative link (no scheme, not `/`, `#` or `<`, no template brace) whose target path does not exist. Code spans and fenced blocks are not read for links. */
export function markdownFindings(
  file: string,
  text: string,
  exists: (p: string) => boolean
): string[] {
  const out: string[] = [];
  let open: { ch: string; len: number; line: number } | undefined;
  const prose: string[] = [];
  text.split('\n').forEach((line, i) => {
    const m = FENCE_RE.exec(line);
    if (open) {
      if (m && m[1][0] === open.ch && m[1].length >= open.len && m[2].trim() === '')
        open = undefined;
      return;
    }
    if (m && !(m[1][0] === '`' && m[2].includes('`'))) {
      open = { ch: m[1][0], len: m[1].length, line: i + 1 };
      return;
    }
    prose.push(line.replace(/`[^`]*`/g, ''));
  });
  if (open) out.push(`${file}:${open.line}: code fence ${open.ch.repeat(open.len)} never closed`);
  const dir = path.posix.dirname(file);
  for (const m of prose.join('\n').matchAll(LINK_RE)) {
    const url = m[1];
    if (/^[a-z][a-z0-9+.-]*:/i.test(url) || '#/<'.includes(url[0]) || url.includes('{')) continue;
    const raw = url.split('#')[0].split('?')[0];
    let target = raw;
    try {
      target = decodeURI(raw);
    } catch {
      // A malformed percent escape names the raw path, which is judged as written.
    }
    if (target && !exists(path.posix.normalize(path.posix.join(dir, target))))
      out.push(`${file}: relative link ${url} names no file`);
  }
  return out;
}

/** The markdown step: `markdownFindings` over each file under ROOT; rc 1 with the findings, or rc 0 naming how many files it read. */
export function checkMarkdown(
  files: readonly string[],
  root: string = REPO_ROOT
): Omit<Result, 'label' | 'ms'> {
  const exists = (p: string): boolean => fs.existsSync(path.join(root, p));
  const found = files.flatMap((f) =>
    markdownFindings(f, fs.readFileSync(path.join(root, f), 'utf8'), exists)
  );
  return found.length > 0
    ? { rc: 1, output: `${found.join('\n')}\n`, note: `${found.length} finding(s)` }
    : { rc: 0, note: `${files.length} file(s): fences closed, relative links resolve` };
}

/** The plan for a change set: vitest steps per package, one pytest step when a `.py` or an otherwise uncovered file changed, one step for the hook control scripts it reaches, one typecheck per touched project, one gate per reader of a changed or deleted config, the gates that name an uncovered file exactly (`exact`), one style step over the changed JS/TS files that exist, one `go` step (an argv, never a shell string) over the renet packages of the changed or deleted Go files, and the doc steps for changed markdown (`docs`). */
export function planSteps(
  changed: readonly string[],
  exists: (p: string) => boolean,
  readers: ReadonlyMap<string, readonly string[]> = new Map(),
  hooks: HookScripts = { scripts: [], read: () => '' },
  exact: ReadonlyMap<string, readonly string[]> = new Map(),
  tsx: TsxTests = { tests: [], read: () => '' },
  docs: DocReaders = NO_DOCS
): Step[] {
  const steps: Step[] = [];
  const marked: string[] = [];
  const prosed: string[] = [];
  const gates = new Set<string>();
  const direct = new Map<string, Set<string>>();
  const related = new Map<string, Set<string>>();
  const touched = new Set<string>();
  const styled: string[] = [];
  let anyPy = false;
  let anyAccountLocale = false;
  const goDirs = new Set<string>();
  for (const file of [...changed].sort((a, b) => a.localeCompare(b))) {
    let covered = false;
    if (file.endsWith('.py')) anyPy = true;
    // A deleted config maps too: the gate that reads it fails on the missing file, which is the check (review 8ad4bc29.2).
    if (file.startsWith(GATE_CONFIG_PREFIX))
      for (const run of readers.get(file) ?? []) {
        gates.add(run);
        covered = true;
      }
    // A renet Go file runs `go test` on its own package: nothing else maps it, so a renet-only unit read as NOTHING RAN.
    if (RENET_GO_RE.test(file)) {
      goDirs.add(
        path.posix.dirname(file.replace(/\/testdata\/.*$/, '/x')).slice(RENET_DIR.length + 1) || '.'
      );
      continue;
    }
    if (ACCOUNT_LOCALE_RE.test(file)) {
      anyAccountLocale = true;
      covered = true;
    }
    if (STYLE_RE.test(file) && exists(file)) styled.push(file);
    if (DOC_RE.test(file)) {
      // A deleted page still runs its gates: the structure-parity gate is what notices a locale lost its page.
      for (const [prefix, runs] of docs.gates)
        if (file.startsWith(prefix)) for (const run of runs) gates.add(run);
      if (exists(file)) {
        marked.push(file);
        if (docs.prose(file)) prosed.push(file);
      }
    }
    const project = projectOf(file);
    if (project && (TS_RE.test(file) || PROJECT_CONFIG_RE.test(file))) {
      touched.add(project.config);
      covered = true;
    }
    const pkg = VITEST_PACKAGES.find((p) => file.startsWith(`${p}/`));
    if (!pkg || !TS_RE.test(file) || !exists(file)) {
      // Nothing deterministic covers it: the gates naming it exactly, and the tests naming it in a literal (the pytest step).
      if (!covered && exists(file)) {
        for (const run of exactRunsFor(exact, file)) gates.add(run);
        anyPy = true;
      }
      continue;
    }
    const rel = (f: string): string => f.slice(pkg.length + 1);
    if (TEST_RE.test(file)) {
      put(direct, pkg, rel(file));
      continue;
    }
    const sibling = siblingTest(file, exists);
    if (sibling) put(direct, pkg, rel(sibling));
    else put(related, pkg, rel(file));
  }
  for (const [pkg, files] of direct)
    steps.push({
      kind: 'vitest',
      label: `vitest ${pkg} (${[...files].join(' ')})`,
      cwd: pkg,
      args: ['vitest', 'run', '--reporter=dot', ...files],
    });
  for (const [pkg, files] of related)
    steps.push({
      kind: 'vitest',
      label: `vitest related ${pkg} (${[...files].join(' ')})`,
      cwd: pkg,
      args: ['vitest', 'related', '--run', '--passWithNoTests', '--reporter=dot', ...files],
    });
  if (anyAccountLocale)
    steps.push({
      kind: 'vitest',
      label: `vitest ${ACCOUNT_WEB} (src/i18n, locale catalogs)`,
      cwd: ACCOUNT_WEB,
      args: ['vitest', 'run', '--reporter=dot', 'src/i18n'],
    });
  if (anyPy) steps.push({ kind: 'pytest', label: 'pytest (pytest_impact selection)' });
  if (goDirs.size > 0) {
    const pkgs = [...goDirs].sort((a, b) => a.localeCompare(b)).map((d) => `./${d}`);
    steps.push({
      kind: 'go',
      label: `go test private/renet (${pkgs.join(' ')})`,
      cwd: RENET_DIR,
      pkgs,
    });
  }
  const lint = ruffFiles(changed);
  if (lint.length > 0)
    steps.push({
      kind: 'ruff',
      label: `ruff check + format --check (${lint.length} file(s))`,
      files: lint,
    });
  const hook = hookScriptsFor(changed, hooks);
  if (hook.scripts.length > 0)
    steps.push({
      kind: 'script',
      label: `hook scripts (${hook.scripts.length}${hook.skipped ? `, SKIPPED ${hook.skipped} past the cap ${HOOK_SCRIPT_CAP}` : ''}${hook.fallback.length ? `; directory fallback for ${hook.fallback.join(' ')}` : ''}): ${hook.scripts.map((s) => `${s} (${hook.why[s]})`).join(', ')}`,
      scripts: hook.scripts,
    });
  const tsxRun = tsxTestsFor(
    changed.filter((f) => exists(f)),
    tsx
  );
  if (tsxRun.tests.length > 0)
    steps.push({
      kind: 'tsx',
      label: `tsx tests (${tsxRun.tests.length}${tsxRun.skipped ? `, SKIPPED ${tsxRun.skipped} past the cap ${TSX_TEST_CAP}` : ''}): ${tsxRun.tests.join(', ')}`,
      tests: tsxRun.tests,
    });
  for (const config of [...touched].sort((a, b) => a.localeCompare(b)))
    steps.push({ kind: 'typecheck', label: `typecheck ${config}`, config });
  for (const run of [...gates].sort((a, b) => a.localeCompare(b)))
    steps.push({ kind: 'gate', label: `gate ${run}`, run });
  if (styled.length > 0)
    steps.push({
      kind: 'style',
      label: `style biome import order + format (${styled.length} file(s))`,
      files: styled,
    });
  if (prosed.length > 0)
    steps.push({ kind: 'prose', label: `prose style (${prosed.length} file(s))`, files: prosed });
  if (marked.length > 0)
    steps.push({
      kind: 'markdown',
      label: `markdown fences + relative links (${marked.length} file(s))`,
      files: marked,
    });
  return steps;
}

/** The lock fields that make a gate too costly or too environment-bound for a unit's floor: a slow or heavy gate, one that needs a build, writes the tree, holds a mutex, or reads CI-only env. */
const NOT_A_FLOOR_GATE = [
  'slow',
  'heavy',
  'needs',
  'writesTree',
  'mutex',
  'env',
  'when',
  'ciOnly',
] as const;

/**
 * Each file outside `.ci/config/` that at most `cap` registered gates name exactly (no glob) in their traced `paths`, with the `run` commands of those of them a floor may run (none of NOT_A_FLOOR_GATE set). A file more gates name maps to none.
 */
export function exactGateReaders(
  lockPath: string,
  cap: number = EXACT_GATE_CAP
): ReadonlyMap<string, readonly string[]> {
  const lock = JSON.parse(fs.readFileSync(lockPath, 'utf8')) as ({
    id: string;
    run?: string;
    gate?: boolean;
    paths?: string[];
  } & Record<string, unknown>)[];
  const named = new Map<string, number>();
  const runs = new Map<string, string[]>();
  for (const g of lock) {
    if (!g.gate) continue;
    const cheap = g.run !== undefined && NOT_A_FLOOR_GATE.every((k) => g[k] === undefined);
    for (const p of new Set(g.paths ?? [])) {
      if (p.startsWith(GATE_CONFIG_PREFIX) || /[*?[]/.test(p)) continue;
      named.set(p, (named.get(p) ?? 0) + 1);
      if (cheap && g.run) runs.set(p, [...(runs.get(p) ?? []), g.run]);
    }
  }
  const out = new Map<string, string[]>();
  for (const [p, r] of runs) if ((named.get(p) ?? 0) <= cap) out.set(p, r);
  return out;
}

/** A gate that lists at most this many directories in its traced `lists` reads them specifically; one listing more is a whole-tree scanner, too broad to stand for a file's floor. */
export const LIST_READER_MAX_LISTS = 24;

/** The regex source of a traced glob path: `**` spans directories, `*` and `?` stay inside one segment, `[...]` (`[!...]` negated) is a character class and `{a,b}` a list of alternatives (review 852b5c2c.2: both were escaped as literals, so such a glob matched nothing); an unclosed `[` or `{` stays literal. */
function globSource(glob: string): string {
  let out = '';
  for (let i = 0; i < glob.length; i++) {
    const c = glob[i];
    const close = c === '[' ? glob.indexOf(']', i + 2) : c === '{' ? braceClose(glob, i) : -1;
    if (c === '*' && glob[i + 1] === '*') {
      out += glob[i + 2] === '/' ? '(?:.*/)?' : '.*';
      i += glob[i + 2] === '/' ? 2 : 1;
    } else if (c === '*') out += '[^/]*';
    else if (c === '?') out += '[^/]';
    else if (c === '[' && close > 0) {
      const body = glob.slice(i + 1, close);
      out += `[${body.startsWith('!') ? `^${body.slice(1)}` : body}]`.replace(/\\/g, '\\\\');
      i = close;
    } else if (c === '{' && close > 0) {
      out += `(?:${topLevelSplit(glob.slice(i + 1, close))
        .map(globSource)
        .join('|')})`;
      i = close;
    } else out += c.replace(/[.+^${}()|[\]\\]/g, '\\$&');
  }
  return out;
}

/** The index of the `}` closing the `{` at OPEN, counting nested lists (review 5f1999ed.3), or -1 when it is never closed. */
function braceClose(glob: string, open: number): number {
  let depth = 0;
  for (let i = open; i < glob.length; i++) {
    if (glob[i] === '{') depth++;
    else if (glob[i] === '}' && --depth === 0) return i;
  }
  return -1;
}

/** BODY split at its commas outside a nested `{...}`. */
function topLevelSplit(body: string): string[] {
  const parts: string[] = [];
  let depth = 0;
  let start = 0;
  for (let i = 0; i < body.length; i++) {
    const ch = body[i];
    if (ch === '{') depth++;
    else if (ch === '}') depth--;
    else if (ch === ',' && depth === 0) {
      parts.push(body.slice(start, i));
      start = i + 1;
    }
  }
  parts.push(body.slice(start));
  return parts;
}

/** The RegExp of a traced glob path (`globSource`). */
function globRegExp(glob: string): RegExp {
  return new RegExp(`^${globSource(glob)}$`);
}

/**
 * The gates a changed file reaches through a glob or a directory listing, for the files `exactGateReaders` leaves unmapped (operator ruling ASKED:2026-12-19T06:07Z, PLAN-land-queue-speed.md LS4). A docs page and a thumbnail SVG printed NOTHING RAN, so the queue's floor deferred them, while the two gates that read them (`check:ci-docs-proofs` through `packages/www/src/content/docs/en/**`, `check:ci-docs-thumb-coverage` through its `lists`) were red on the tip unseen.
 * Two rules, each kept narrow by `cap` the way the exact rule is: the floor-cheap gates (none of NOT_A_FLOOR_GATE) whose matching glob has the longest literal prefix (the most specific reader; a file the broad `packages/www/**` globs also match keeps only the deepest ones), when at most `cap` of them share that prefix; and the floor-cheap gates that list the file's own directory while listing at most LIST_READER_MAX_LISTS directories in all, when at most `cap` of them do.
 */
export function patternGateReaders(
  lockPath: string,
  files: readonly string[],
  cap: number = EXACT_GATE_CAP
): ReadonlyMap<string, readonly string[]> {
  const lock = JSON.parse(fs.readFileSync(lockPath, 'utf8')) as ({
    id: string;
    run?: string;
    gate?: boolean;
    paths?: string[];
    lists?: string[];
  } & Record<string, unknown>)[];
  type Reader = { id: string; run?: string; cheap: boolean };
  const globs: (Reader & { re: RegExp; prefix: number })[] = [];
  const listed = new Map<string, Reader[]>();
  for (const g of lock) {
    if (!g.gate) continue;
    const reader = {
      id: g.id,
      run: g.run,
      cheap: g.run !== undefined && NOT_A_FLOOR_GATE.every((k) => g[k] === undefined),
    };
    for (const p of new Set(g.paths ?? [])) {
      const at = p.search(/[*?[{]/);
      // Only a floor-cheap gate competes for the most specific glob (review 5f1999ed.1): a deeper slow reader must not hide a cheap one.
      if (at < 0 || p.startsWith(GATE_CONFIG_PREFIX) || !reader.cheap) continue;
      globs.push({ ...reader, re: globRegExp(p), prefix: at });
    }
    const dirs = new Set(g.lists ?? []);
    if (dirs.size > LIST_READER_MAX_LISTS) continue;
    for (const d of dirs) listed.set(d, [...(listed.get(d) ?? []), reader]);
  }
  const out = new Map<string, string[]>();
  for (const file of files) {
    let best = -1;
    const deepest = new Map<string, Reader>();
    for (const g of globs) {
      if (g.prefix < best || !g.re.test(file)) continue;
      if (g.prefix > best) {
        best = g.prefix;
        deepest.clear();
      }
      deepest.set(g.id, g);
    }
    const byList = listed.get(path.posix.dirname(file)) ?? [];
    const runs = new Set<string>();
    // The cap counts the floor-cheap readers of each rule (review 852b5c2c.1: counting the slow or build-bound ones too left a file with two cheap readers unmapped).
    for (const group of [[...deepest.values()], byList]) {
      const cheap = group.flatMap((r) => (r.cheap && r.run ? [r.run] : []));
      if (cheap.length <= cap) for (const run of cheap) runs.add(run);
    }
    if (runs.size > 0) out.set(file, [...runs]);
  }
  return out;
}

/** The floor's exact-reader map for one change set: `floorGateReaders`, plus the glob and listing readers of each changed file that map leaves without a gate (`patternGateReaders`). */
export function floorReadersFor(
  lockPath: string,
  changed: readonly string[],
  root: string = REPO_ROOT
): ReadonlyMap<string, readonly string[]> {
  const exact = new Map(floorGateReaders(lockPath, root));
  const unmapped = changed.filter((f) => exactRunsFor(exact, f).length === 0);
  for (const [f, runs] of patternGateReaders(lockPath, unmapped)) exact.set(f, runs);
  return exact;
}

/** The wrappers `.ci/scripts/quality/check_*.py`: each only imports the `rediacc_ci` module its gate runs, so the wrapper's own changes are verified by the gate that runs that module. */
const WRAPPER_RE = /^\.ci\/scripts\/quality\/check_[^/]+\.py$/;
const WRAPPER_IMPORT_RE =
  /^(?:from (rediacc_ci[\w.]*) import (\w+)|import (rediacc_ci[\w.]*))\s*$/gm;

/** The dotted `rediacc_ci` modules a wrapper's text imports (`from rediacc_ci.quality import npmrc` is `rediacc_ci.quality.npmrc`). */
export function wrapperModules(text: string): string[] {
  const out: string[] = [];
  for (const m of text.matchAll(WRAPPER_IMPORT_RE)) out.push(m[3] ?? `${m[1]}.${m[2]}`);
  return out;
}

/**
 * Each wrapper under `.ci/scripts/quality/` mapped to the `run` commands of the floor-cheap gates that run the module it imports (`-m <module>` or the module's file by path). A wrapper whose module no cheap gate runs maps to none, and `exactGateReaders` keeps whatever gate names the wrapper itself.
 */
export function wrapperGateReaders(
  lockPath: string,
  wrappers: readonly string[],
  read: (p: string) => string
): ReadonlyMap<string, readonly string[]> {
  const lock = JSON.parse(fs.readFileSync(lockPath, 'utf8')) as ({
    run?: string;
    gate?: boolean;
  } & Record<string, unknown>)[];
  const cheap = lock.filter(
    (g) => g.gate && g.run !== undefined && NOT_A_FLOOR_GATE.every((k) => g[k] === undefined)
  );
  const out = new Map<string, string[]>();
  for (const w of wrappers) {
    if (!WRAPPER_RE.test(w)) continue;
    const runs = new Set<string>();
    for (const mod of wrapperModules(read(w))) {
      const file = `${mod.replaceAll('.', '/')}.py`;
      const re = new RegExp(`(^|\\s)-m ${mod.replaceAll('.', '\\.')}(\\s|$)`);
      for (const g of cheap)
        if (re.test(g.run ?? '') || (g.run ?? '').includes(file)) runs.add(g.run as string);
    }
    if (runs.size > 0) out.set(w, [...runs]);
  }
  return out;
}

/** The wrapper readers of the real tree merged over the exact-name readers: the one map a floor and the unmapped listing both plan from. */
export function floorGateReaders(
  lockPath: string,
  root: string = REPO_ROOT
): ReadonlyMap<string, readonly string[]> {
  const exact = new Map(exactGateReaders(lockPath));
  const cardGate = (
    JSON.parse(fs.readFileSync(lockPath, 'utf8')) as {
      id: string;
      run?: string;
    }[]
  ).find((g) => g.id === AI_CARDS_GATE_ID);
  if (cardGate?.run) for (const k of AI_CARDS_PATHS) exact.set(k, [cardGate.run]);
  let names: string[] = [];
  try {
    names = fs
      .readdirSync(path.join(root, '.ci/scripts/quality'))
      .map((n) => `.ci/scripts/quality/${n}`)
      .filter((n) => WRAPPER_RE.test(n));
  } catch {
    // no quality dir: no wrappers
  }
  const read = (p: string): string => {
    try {
      return fs.readFileSync(path.join(root, p), 'utf8');
    } catch {
      return '';
    }
  };
  for (const [w, runs] of wrapperGateReaders(lockPath, names, read))
    exact.set(w, [...new Set([...(exact.get(w) ?? []), ...runs])]);
  return exact;
}

/** Each `.ci/config/` file a registered gate lists in its traced `paths`, with the `run` commands of the gates that read it. A gate with no `run` stops the run, never skipped. */
export function gateReaders(lockPath: string): ReadonlyMap<string, readonly string[]> {
  const lock = JSON.parse(fs.readFileSync(lockPath, 'utf8')) as {
    id: string;
    run?: string;
    gate?: boolean;
    paths?: string[];
  }[];
  const out = new Map<string, string[]>();
  for (const g of lock) {
    if (!g.gate) continue;
    const configs = (g.paths ?? []).filter((p) => p.startsWith(GATE_CONFIG_PREFIX));
    if (configs.length === 0) continue;
    if (!g.run) throw new Error(`gate ${g.id} reads ${configs[0]} but registers no run command`);
    for (const c of configs) out.set(c, [...(out.get(c) ?? []), g.run]);
  }
  return out;
}

function gitIn(root: string, args: string[]): string {
  const r = spawnSync('git', args, {
    cwd: root,
    encoding: 'utf8',
    maxBuffer: 256 * 1024 * 1024,
  });
  if (r.status !== 0)
    throw new Error(`git ${args.join(' ')}: ${r.error?.message ?? r.stderr.trim()}`);
  return r.stdout;
}

const lines = (s: string): string[] => s.split('\n').filter(Boolean);

/** The paths of the gitlinks (submodules) the checkout records, from the index. */
function gitlinkPaths(root: string): string[] {
  return lines(gitIn(root, ['ls-files', '--stage']))
    .filter((l) => l.startsWith('160000 '))
    .map((l) => l.slice(l.indexOf('\t') + 1));
}

/**
 * The files changed inside one submodule, prefixed with its path: its working tree (so its own commits and dirty edits both count) against the commit the base ref pins for it, plus its untracked files.
 * A submodule that is not checked out returns nothing; one whose pinned commit its object store lacks falls back to its own HEAD as the base.
 */
function submoduleChanges(root: string, from: string, sub: string): string[] {
  const subRoot = path.join(root, sub);
  if (!fs.existsSync(path.join(subRoot, '.git'))) return [];
  let pinned = 'HEAD';
  try {
    const sha = gitIn(root, ['rev-parse', `${from}:${sub}`]).trim();
    gitIn(subRoot, ['cat-file', '-e', `${sha}^{commit}`]);
    pinned = sha;
  } catch {
    // The base has no gitlink here (a new submodule) or the object is absent: HEAD is the best base left.
  }
  const out = new Set(lines(gitIn(subRoot, ['diff', '--name-only', '--diff-filter=d', pinned])));
  for (const f of lines(gitIn(subRoot, ['ls-files', '--others', '--exclude-standard']))) out.add(f);
  return [...out].map((f) => `${sub}/${f}`);
}

/** Whether a directory entry named FILE exists, a dangling symlink included. */
function isLink(file: string): boolean {
  try {
    fs.lstatSync(file);
    return true;
  } catch {
    return false;
  }
}

/**
 * The commit a lease was cut at, from its record (`<common>/rediacc-worktrees/<id>.json`, `base["."]`), or '' when the lease has no record.
 * The main checkout's HEAD is no base: once it is rebased or reset it shares only an old ancestor with the lease, and every file changed since then reads as the lease's own change.
 * A record that exists but is unreadable, unparseable or holds no object name (40 hex for SHA-1, 64 for SHA-256) throws, since the merge-base fallback would be the wrong base taken silently (reviews e609e670.2, 55313fc8.1).
 */
export function leaseBase(common: string, root: string): string {
  const file = path.join(common, 'rediacc-worktrees', `${path.basename(root)}.json`);
  let base: unknown;
  try {
    const record = JSON.parse(fs.readFileSync(file, 'utf8')) as {
      base?: Record<string, unknown>;
    };
    base = record.base?.['.'];
  } catch (err) {
    // Only a name that is truly absent is "no record"; a dangling symlink or an unsearchable directory is an unreadable one (review fdafb2f5.1).
    if ((err as NodeJS.ErrnoException).code === 'ENOENT' && !isLink(file)) return '';
    throw new Error(`lease record ${file} cannot be read: ${(err as Error).message}`);
  }
  if (typeof base !== 'string' || !/^(?:[0-9a-f]{40}|[0-9a-f]{64})$/.test(base)) {
    throw new Error(
      `lease record ${file} holds no base commit at base["."]: ${JSON.stringify(base)}`
    );
  }
  return base;
}

/**
 * The ref the change set is read against: `base` when given, else a lease's own base (its record, else the merge-base with the main checkout), else undefined for the working tree against HEAD.
 * The pytest selector takes the same ref, so a lease never reads the whole branch as changed.
 */
export function resolveBase(base?: string, root: string = REPO_ROOT): string | undefined {
  if (base) return base;
  const git = (args: string[]): string => gitIn(root, args);
  const gitDir = git(['rev-parse', '--git-dir']).trim();
  const commonDir = git(['rev-parse', '--git-common-dir']).trim();
  if (gitDir === commonDir) return undefined;
  const common = path.resolve(root, commonDir);
  const recorded = leaseBase(common, root);
  if (recorded) return recorded;
  // No lease record: the main checkout is the parent of the common git dir.
  // A failed read must stop the run: a silent fall back to HEAD would drop the lease's own commits from the change set.
  const tip = git(['-C', path.dirname(common), 'rev-parse', 'HEAD']).trim();
  return git(['merge-base', 'HEAD', tip]).trim();
}

/** The changed paths of the lease or the working tree; a deleted file is left out except under `.ci/config/`, whose reader gates must still run. A submodule gitlink is expanded into the files changed inside it. */
export function changedFiles(base?: string, root: string = REPO_ROOT): string[] {
  const git = (args: string[]): string => gitIn(root, args);
  const from = resolveBase(base, root);
  const set = new Set(lines(git(['diff', '--name-only', '--diff-filter=d', from ?? 'HEAD'])));
  // `--no-renames`: a renamed config is its old path deleted, and rename detection would hide that path (review 8291d65b.1).
  for (const f of lines(
    git(['diff', '--name-only', '--no-renames', '--diff-filter=D', from ?? 'HEAD'])
  ))
    if (f.startsWith(GATE_CONFIG_PREFIX)) set.add(f);
  for (const f of lines(git(['ls-files', '--others', '--exclude-standard']))) set.add(f);
  // A gitlink path carries no file a step can map: replace it with what changed inside the submodule.
  for (const sub of gitlinkPaths(root)) {
    set.delete(sub);
    for (const f of submoduleChanges(root, from ?? 'HEAD', sub)) set.add(f);
  }
  return [...set].sort((a, b) => a.localeCompare(b));
}

interface Result {
  label: string;
  rc: number;
  ms: number;
  note?: string;
  /** The step ran nothing and says so; the summary may not call that verified. */
  skipped?: boolean;
  /** The step ran only a bounded part of what it selected (the pytest cap): its own rc covers the part that ran, so the run cannot close green. */
  partial?: boolean;
  /** The step passed the run's deadline, or was never started because of it. */
  notFinished?: boolean;
  /** What the step's commands printed, written as one block when the step ends. */
  output?: string;
  /** When the step started and ended, in ms from the run's start, so the summary shows which steps overlapped. */
  startMs?: number;
  endMs?: number;
  /** The files the step had to run, and the ones it did run; a required file not in `ran` fails the floor. A cap-skip is a declared bound (counted in `note`), never in `required`. */
  required?: readonly string[];
  ran?: readonly string[];
  /** Test files a bounded writer's run left to the landing floor (the cap's leftovers and the dropped one-hop importers). */
  bounded?: number;
  /** Under `--queue-floor`: the test files left to the batch gate, written to DEFERRAL_FILE. */
  deferred?: readonly string[];
  /** Under `--queue-floor`: the CI selector called the change FULL, so the whole suite beyond the run is deferred. */
  ciFull?: boolean;
}

/**
 * One step's result line, `verify: rc=<n> <seconds>s <label>[ NOT-FINISHED][ [<note>]]`. `land_queue.FLOOR_STEP_RE` reads it and takes the text after the seconds as the label, so nothing may sit between them: a start offset there made every pytest step read as "a non-pytest step is red" (lease d778be9d-1705). The step's `---` header carries the start and end offsets.
 */
export function resultLine(
  r: Pick<Result, 'rc' | 'ms' | 'label' | 'notFinished' | 'note'>
): string {
  return `verify: rc=${r.rc} ${(r.ms / 1000).toFixed(1)}s ${r.label}${r.notFinished ? ' NOT-FINISHED' : ''}${r.note ? ` [${r.note}]` : ''}`;
}

/** The required files that did not run; empty when the step declares no required set. A declared set with no ran set (a report that was not written or cannot be read) fails closed: every required file is missing. */
export function missingRan(r: Pick<Result, 'required' | 'ran'>): string[] {
  if (!r.required) return [];
  const ran = new Set(r.ran ?? []);
  return r.required.filter((f) => !ran.has(f));
}

/** The exit code of a run that passed its bound, the one coreutils `timeout` uses. */
export const NOT_FINISHED_RC = 124;

/** The steps a doc-only change may plan and still read as doc-only: the pytest literal selection and the doc's own form checks. */
const DOC_ONLY_KINDS: ReadonlySet<Step['kind']> = new Set(['pytest', 'markdown', 'prose']);

/**
 * Why a prose-only change needs no step, or undefined. A change made only of `.md`/`.mdx` files that no step but the pytest selection and the doc's own form checks (`markdown`, `prose`) reaches has nothing else to run: the selection finds no test naming a doc, which is a verdict (nothing to verify), not a wrong selection. Any other file, or any other step (a gate, a typecheck), keeps the refusals.
 */
export function docOnlyReason(
  changed: readonly string[],
  steps: readonly Pick<Step, 'kind'>[]
): string | undefined {
  if (changed.length === 0 || !changed.every((f) => DOC_RE.test(f))) return undefined;
  if (steps.some((s) => !DOC_ONLY_KINDS.has(s.kind))) return undefined;
  return `doc-only change (${changed.length} prose file(s)); no step but the doc's own form checks covers prose, and no test names them`;
}

/** The refusal line for a plan with no step: it names the files, so a wrong selection is traceable to what it left out. */
export function vacuousLine(changed: readonly string[]): string {
  return `verify: VACUOUS: ${changed.length === 0 ? 'no changed file' : `no step maps to the changed files (${changed.join(' ')})`}, so nothing would be verified; name the unit's own acceptance check instead.`;
}

/**
 * The closing line and exit code: OK only when every step ran and passed; a skipped step makes it PARTIAL, never OK.
 * A run in which every step was skipped ran nothing, so it is NOTHING RAN with rc 1: the writer's `FLOOR verify-changed rc=<n>` line (read by `wl_planbox.parse_floor` / `floor_missing`, which treats any rc other than 0 as missing floor evidence) then cannot read green.
 * A step that passed the deadline makes the run NOT FINISHED with rc 124, ahead of every other verdict: what it would have found is unknown.
 */
export function summarize(
  results: readonly Pick<
    Result,
    'rc' | 'skipped' | 'partial' | 'notFinished' | 'required' | 'ran'
  >[],
  boundS?: number,
  ctx: { changed?: readonly string[]; docOnly?: string } = {}
): {
  line: string;
  rc: number;
} {
  const late = results.filter((r) => r.notFinished).length;
  const bad = results.filter((r) => r.rc !== 0 && !r.notFinished).length;
  const skipped = results.filter((r) => r.skipped).length;
  if (late > 0)
    return {
      line: `verify: NOT FINISHED (${late} step(s) passed the ${boundS ?? '?'}s bound or never started; ${bad} other step(s) failed); name the unit's own acceptance check`,
      rc: NOT_FINISHED_RC,
    };
  const missing = results.flatMap((r) => (r.notFinished ? [] : missingRan(r)));
  if (missing.length > 0)
    return {
      line: `verify: FAILED (${missing.length} required file(s) did not run: ${missing.join(' ')})`,
      rc: 1,
    };
  if (bad > 0) return { line: `verify: FAILED (${bad} step(s))`, rc: 1 };
  // Deferred and bounded selections close green (operator ruling 2026-12-17): the queue's floor leaves the rest to the batch gate, a writer's run leaves it to the queue's floor. Both read rc 0, so `land_queue` and `wl_planbox.parse_floor` take them as green.
  const extra = results as readonly Pick<Result, 'deferred' | 'bounded'>[];
  const deferredN = extra.reduce((n, r) => n + (r.deferred?.length ?? 0), 0);
  if (deferredN > 0)
    return {
      line: `verify: OK, ${deferredN} deferred to the batch gate`,
      rc: 0,
    };
  const boundedN = extra.reduce((n, r) => n + (r.bounded ?? 0), 0);
  if (boundedN > 0)
    return {
      line: `verify: OK (bounded: ${boundedN} files left to the landing floor)`,
      rc: 0,
    };
  // A bounded selection ran part of its files, so its rc 0 is the part's: rc 1 here makes `land_queue`'s floor (it reads the exit code, then the `verify: rc=<n>` step lines, which this line is not) defer the lease, and `wl_planbox.parse_floor` read the writer's floor as missing, until the unit's own acceptance check runs.
  const partial = results.filter((r) => r.partial).length;
  if (partial > 0)
    return {
      line: `verify: PARTIAL (${partial} step(s) ran a bounded part of their selection, the rest SKIPPED past the cap; name the unit's own acceptance check)`,
      rc: 1,
    };
  if (results.length > 0 && skipped === results.length && ctx.docOnly)
    return { line: `verify: NOTHING TO VERIFY (${ctx.docOnly})`, rc: 0 };
  if (results.length > 0 && skipped === results.length)
    return {
      line: `verify: NOTHING RAN (all ${skipped} step(s) skipped${ctx.changed?.length ? ` for ${ctx.changed.join(' ')}` : ''}); name the unit's own acceptance check`,
      rc: 1,
    };
  if (skipped > 0)
    return {
      line: `verify: PARTIAL (${skipped} step(s) skipped, nothing ran for them; name their own acceptance check)`,
      rc: 0,
    };
  return { line: 'verify: OK', rc: 0 };
}

/** The whole run's default bound, in seconds: a writer's floor ends inside it with a verdict or with NOT FINISHED, never hangs. */
export const DEFAULT_TIMEOUT_S = 600;

/** Above this many selected test files the one-hop importers are dropped; above it again the pytest step runs this many and reports the rest as SKIPPED. Measured 2026-12-11: hook tests run about 25 s each serially, so 60 files at 4 workers is about 6 minutes. */
export const PYTEST_CAP = 60;

/** The land queue's floor (`--queue-floor`) lifts PYTEST_CAP to this many test files; past it, or when the CI selector says FULL, the nearest tiers run up to it and the rest is deferred to the batch gate (operator ruling 2026-12-17: "200 files, or a full-suite verdict"). */
export const QUEUE_DEFER_THRESHOLD = 200;

/** The deferral record a `--queue-floor` run writes in the tree's git dir (`git rev-parse --absolute-git-dir`); `land_queue.DEFERRAL_FILE` reads it. */
export const DEFERRAL_FILE = 'floor-deferred.json';

/** What a `--queue-floor` run left to the batch gate: the lease id (the git dir's name), the HEAD it ran at, and the test files it did not run. */
export interface DeferralRecord {
  lease: string;
  sha: string;
  files: readonly string[];
  ciFull: boolean;
  at: string;
}

/** Writes RECORD to DEFERRAL_FILE in GIT_DIR; returns its path. */
export function writeDeferral(gitDir: string, record: DeferralRecord): string {
  const file = path.join(gitDir, DEFERRAL_FILE);
  // tree-write: safe the git dir of the verified tree (`git rev-parse --absolute-git-dir`, under .git), which no gate reads as tree content
  fs.writeFileSync(file, `${JSON.stringify(record, null, 2)}\n`);
  return file;
}

/** Removes a stale DEFERRAL_FILE from GIT_DIR, so a queue floor that defers nothing never leaves an older run's record for the land queue to read. */
export function clearDeferral(gitDir: string): void {
  // tree-write: safe the git dir of the verified tree (`git rev-parse --absolute-git-dir`, under .git), which no gate reads as tree content
  fs.rmSync(path.join(gitDir, DEFERRAL_FILE), { force: true });
}

/**
 * The floor receipt a passing `--queue-floor` run writes in a lease's git dir (PLAN-land-queue-speed.md LS2, operator ruling ASKED:2026-12-19T06:07Z): the HEAD tree it judged, the base commit its change set was read from, the floor form, and rc 0. `land_queue.floor_receipt`, read by `floor_reds`, skips the floor of a lease whose receipt still names its HEAD tree and base, since the same code over the same change set gives the same verdict; the batch gate after the picks still runs. A lease set aside three times re-ran the same floor three times before.
 */
export const FLOOR_RECEIPT_FILE = 'floor-receipt.json';

/** The floor form a receipt is valid for: a receipt from another form is never reused. */
export const FLOOR_RECEIPT_FORM = 'queue-floor';

export interface FloorReceipt {
  tree: string;
  base: string;
  form: string;
  rc: 0;
  at: string;
}

/** The receipt for a passing queue floor in ROOT, or undefined when none may be written: the main checkout (no lease base), or a tree with uncommitted or untracked changes, whose HEAD tree is not what the floor ran over. */
export function floorReceipt(root: string, base: string | undefined): FloorReceipt | undefined {
  const from = resolveBase(base, root);
  if (!from) return undefined;
  if (gitIn(root, ['status', '--porcelain', '--untracked-files=normal']).trim() !== '')
    return undefined;
  return {
    tree: gitIn(root, ['rev-parse', 'HEAD^{tree}']).trim(),
    base: gitIn(root, ['rev-parse', `${from}^{commit}`]).trim(),
    form: FLOOR_RECEIPT_FORM,
    rc: 0,
    at: new Date().toISOString(),
  };
}

/** The receipt to write after a passing queue floor: NOW (read after it ran) only when JUDGED (read before it ran) names the same tree and base, so a commit made in the tree while the floor ran is never written as judged (review 638dea87.2). */
export function receiptToWrite(
  judged: FloorReceipt | undefined,
  now: FloorReceipt | undefined
): FloorReceipt | undefined {
  return judged && now && now.tree === judged.tree && now.base === judged.base ? now : undefined;
}

/** Writes RECEIPT to FLOOR_RECEIPT_FILE in GIT_DIR; returns its path. */
export function writeFloorReceipt(gitDir: string, receipt: FloorReceipt): string {
  const file = path.join(gitDir, FLOOR_RECEIPT_FILE);
  // tree-write: safe the git dir of the verified tree (`git rev-parse --absolute-git-dir`, under .git), which no gate reads as tree content
  fs.writeFileSync(file, `${JSON.stringify(receipt, null, 2)}\n`);
  return file;
}

/** Removes FLOOR_RECEIPT_FILE from GIT_DIR before a queue floor runs, so a run that fails or does not finish leaves no older pass behind. */
export function clearFloorReceipt(gitDir: string): void {
  // tree-write: safe the git dir of the verified tree (`git rev-parse --absolute-git-dir`, under .git), which no gate reads as tree content
  fs.rmSync(path.join(gitDir, FLOOR_RECEIPT_FILE), { force: true });
}

/** The file in the tree's git dir holding the whole output of the last run. */
export const FULL_LOG_FILE = 'verify-changed-full.log';

/** The least share of the bound a step is held back for, per step still to run after the current one in its lane. */
export const MIN_STEP_S = 60;

/**
 * The deadline one step runs under: the run's deadline less a reserve of MIN_STEP_S for each step still to run after it in its lane, so a long step (pytest over many hook tests) cannot leave the later ones of its lane seconds. The step may still use everything else; the reserve never pushes the deadline past the run's own or below one MIN_STEP_S of its own. The run's deadline stays the hard bound, and a step cut by its share reads NOT FINISHED under its own name.
 */
export function stepDeadline(
  now: number,
  deadline: number,
  stepsAfter: number,
  expect?: { laterMs?: number; ownMs?: number }
): number {
  const left = deadline - now;
  // Measured 2026-12-21 (batches 2875, 2910): 20+ gates in one lane left each a 60 s share, so check:deps (up to 259 s) was cut at 781 s of a 1200 s bound. With measured walls the reserve is what the later steps are expected to take, and the step keeps at least its own measured cap.
  const reserve = expect?.laterMs ?? stepsAfter * MIN_STEP_S * 1000;
  const floor = Math.max(MIN_STEP_S * 1000, expect?.ownMs ?? 0);
  const own = Math.max(floor, left - reserve);
  return now + Math.min(left, own);
}

/** What a step is expected to take: `ownMs` is the cap it may use at least (1.5 x the largest recent wall, never under MIN_STEP_S; 300 s when never measured), `typicalMs` what it leaves reserved for the steps behind it. Only gates are measured; other kinds keep the flat share. */
export interface StepExpect {
  ownMs: number;
  typicalMs: number;
}

const UNMEASURED_OWN_MS = 300_000;
const UNMEASURED_TYPICAL_MS = 30_000;

/** Reads gate-durations.json from the first of DIRS that has one: gate id -> its recent walls and ewma. */
export function readGateDurations(
  dirs: readonly string[]
): Record<string, { ewma?: number; recent?: number[] }> {
  for (const d of dirs) {
    try {
      return JSON.parse(
        fs.readFileSync(path.join(d, '.ci', 'cache', 'gate-durations.json'), 'utf8')
      );
    } catch {
      /* no cache here: try the next tree */
    }
  }
  return {};
}

/** The expectation for STEP from DURATIONS; undefined for a step that is not a gate. */
export function expectOf(
  step: Step,
  durations: Record<string, { ewma?: number; recent?: number[] }>
): StepExpect | undefined {
  if (step.kind !== 'gate') return undefined;
  const id = /npm run ([\w:.-]+)/.exec(step.run)?.[1];
  const d = id ? durations[id] : undefined;
  const walls = (d?.recent ?? []).filter((n) => Number.isFinite(n) && n > 0);
  if (!d || walls.length === 0)
    return { ownMs: UNMEASURED_OWN_MS, typicalMs: UNMEASURED_TYPICAL_MS };
  const max = Math.max(...walls);
  return {
    ownMs: Math.max(MIN_STEP_S * 1000, Math.round(max * 1.5)),
    typicalMs: Math.max(1000, Math.round(d.ewma ?? max)),
  };
}

/** The `-k` grace `runBounded` hands `timeout`: the KILL follows the TERM by this many seconds. */
const KILL_GRACE_S = 10;

/** What the spawn reported for one bounded child, as far as the verdict needs it. */
export interface SpawnOutcome {
  status: number | null;
  signal?: string | null;
  error?: { code?: string; message?: string };
}

/**
 * Reads one `timeout`-wrapped child's outcome. Only the bound itself reads NOT FINISHED:
 * - 124 is `timeout`'s own "the bound fired" code;
 * - 137 (the `-k` KILL) counts only once the KILL could have fired: `timeout` sends it KILL_GRACE_S after the TERM at the bound, so a 137 earlier than bound + grace (a child the OOM killer, an operator or the step itself ended with 137, late in the bound included) keeps its own failure;
 * - the runner's own JS-side belt (error ETIMEDOUT, `spawnBounded`) counts too;
 * - any other spawn error (a missing `timeout` binary, ENOENT) and a signal death with no status are failed steps with rc 1, named in `why`.
 */
export function classifyBound(
  r: SpawnOutcome,
  elapsedMs: number,
  leftS: number
): { rc: number; timedOut: boolean; why?: string } {
  if (r.error) {
    if (r.error.code === 'ETIMEDOUT') return { rc: NOT_FINISHED_RC, timedOut: true };
    return {
      rc: 1,
      timedOut: false,
      why: `the step could not run: ${r.error.message ?? r.error.code}`,
    };
  }
  if (r.status === null)
    return {
      rc: 1,
      timedOut: false,
      why: `the step was killed by ${r.signal ?? 'a signal'} outside the bound`,
    };
  if (r.status === 124 || (r.status === 137 && elapsedMs >= (leftS + KILL_GRACE_S) * 1000 - 1000))
    return { rc: NOT_FINISHED_RC, timedOut: true };
  return { rc: r.status, timedOut: false };
}

/** What one bounded child left: its verdict and its stdout and stderr, kept apart and in arrival order together (`output`), so concurrent steps print whole blocks instead of interleaved lines. */
export interface Bounded {
  rc: number;
  timedOut: boolean;
  output: string;
}

type MaybePromise<T> = T | Promise<T>;

/** A bounded runner: `runBounded`, or a test's fake of it (the output is optional there). */
export type BoundedRun = (
  cmd: string,
  args: string[],
  cwd: string,
  deadline: number,
  env?: NodeJS.ProcessEnv
) => MaybePromise<{ rc: number; timedOut: boolean; output?: string }>;

/** The most output one step keeps, from its end: a failure's traceback is at the end, and a runaway step cannot grow the runner without bound. */
const OUTPUT_CAP = 4 * 1024 * 1024;

/** Spawns one child under coreutils `timeout` with LEFT seconds and collects its outcome, stdout, stderr and combined output, never blocking the event loop, so other steps run beside it. A JS-side belt kills it 30 s past the bound and reports ETIMEDOUT, as `spawnSync`'s `timeout` option did. */
export function spawnBounded(
  cmd: string,
  args: readonly string[],
  cwd: string,
  leftS: number,
  env?: NodeJS.ProcessEnv
): Promise<SpawnOutcome & { stdout: string; stderr: string; output: string }> {
  return new Promise((resolve) => {
    const out: Buffer[] = [];
    const err: Buffer[] = [];
    const all: Buffer[] = [];
    let kept = 0;
    let settled = false;
    const keep = (into: Buffer[], b: Buffer): void => {
      into.push(b);
      all.push(b);
      kept += b.length;
      while (kept > OUTPUT_CAP && all.length > 1) kept -= all.shift()?.length ?? 0;
    };
    const child = spawn('timeout', ['-k', String(KILL_GRACE_S), String(leftS), cmd, ...args], {
      cwd,
      env: { ...process.env, ...env },
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    const finish = (o: SpawnOutcome): void => {
      if (settled) return;
      settled = true;
      clearTimeout(belt);
      resolve({
        ...o,
        stdout: Buffer.concat(out).toString('utf8'),
        stderr: Buffer.concat(err).toString('utf8'),
        output: Buffer.concat(all).toString('utf8'),
      });
    };
    const belt = setTimeout(
      () => {
        child.kill('SIGKILL');
        finish({ status: null, error: { code: 'ETIMEDOUT' } });
      },
      (leftS + 30) * 1000
    );
    child.stdout?.on('data', (b: Buffer) => keep(out, b));
    child.stderr?.on('data', (b: Buffer) => keep(err, b));
    child.on('error', (e: NodeJS.ErrnoException) =>
      finish({ status: null, error: { code: e.code, message: e.message } })
    );
    child.on('close', (status, signal) => finish({ status, signal }));
  });
}

/** One spawned step under the deadline: coreutils `timeout` signals the child's whole process group, so pytest's xdist workers and vitest's pool die with it. Asynchronous, so the runner's lanes (`runLanes`) overlap. */
export async function runBounded(
  cmd: string,
  args: string[],
  cwd: string,
  deadline: number,
  env?: NodeJS.ProcessEnv
): Promise<Bounded> {
  const left = Math.floor((deadline - Date.now()) / 1000);
  if (left <= 0) return { rc: NOT_FINISHED_RC, timedOut: true, output: '' };
  const started = Date.now();
  const r = await spawnBounded(cmd, args, cwd, left, env);
  const v = classifyBound(r, Date.now() - started, left);
  return {
    rc: v.rc,
    timedOut: v.timedOut,
    output: v.why ? `${r.output}verify: ${cmd}: ${v.why}\n` : r.output,
  };
}

/** The command a `go` step spawns: program `go` and an argv, never a shell string, so a package directory name with shell metacharacters stays one argument. A package whose directory is gone (every file deleted) is left out; with none left, `go build ./...` checks that its importers still build. */
export function goStepCommand(
  step: { cwd: string; pkgs: readonly string[] },
  root: string,
  exists: (p: string) => boolean = fs.existsSync
): { cmd: string; args: string[]; cwd: string } {
  const cwd = path.join(root, step.cwd);
  // Every package is spelled `./<dir>`, so none can be read as a flag; `go test -- <pkgs>` is NOT that guard: go then tests the package `.` and fails with "no Go files" (live 2026-12-17, renet floor of lease agent-a8a4c3c7a80349aaa).
  const live = step.pkgs
    .filter((p) => exists(path.join(cwd, p)))
    .map((p) => (p.startsWith('./') ? p : `./${p}`));
  return {
    cmd: 'go',
    args: live.length > 0 ? ['test', ...live] : ['build', './...'],
    cwd,
  };
}

/** `go list -e` format for `tagOnlyPackages`: the directory, then the counts of every file kind Go would compile or test under this run's tags. */
export const GO_LIST_FORMAT =
  '{{.Dir}}\t{{len .GoFiles}}\t{{len .CgoFiles}}\t{{len .TestGoFiles}}\t{{len .XTestGoFiles}}';

/** The packages (as spelled in `pkgs`) whose files are all excluded under the build tags of this run, read from `go list -e -f GO_LIST_FORMAT` output: Go itself reports zero files for them, and `go test` on one fails with "build constraints exclude all Go files". A package missing from the output, or a malformed line, is never dropped, so a genuine failure still reaches `go test`. */
export function tagOnlyPackages(
  listOutput: string,
  cwd: string,
  pkgs: readonly string[]
): string[] {
  const empty = new Set<string>();
  for (const line of listOutput.split('\n')) {
    const f = line.split('\t');
    if (f.length !== 5 || !f.slice(1).every((n) => /^\d+$/.test(n))) continue;
    if (f.slice(1).every((n) => n === '0')) empty.add(path.resolve(f[0]));
  }
  return pkgs.filter((p) => empty.has(path.resolve(cwd, p)));
}

/** Runs a `go` step bounded by the deadline, through `goStepCommand`. Test-only packages behind a build tag this run does not set are dropped first, each named in one output line; with none left the step passes. `env` is the test's seam for a stub `go` on PATH. */
export async function runGoStep(
  step: { cwd: string; pkgs: readonly string[] },
  root: string,
  deadline: number,
  env?: NodeJS.ProcessEnv
): Promise<Bounded> {
  const cwd = path.join(root, step.cwd);
  const live = step.pkgs.filter((p) => fs.existsSync(path.join(cwd, p)));
  let skipped: string[] = [];
  if (live.length > 0) {
    const l = await runBounded(
      'go',
      ['list', '-e', '-f', GO_LIST_FORMAT, ...live.map((p) => (p.startsWith('./') ? p : `./${p}`))],
      cwd,
      deadline,
      env
    );
    if (l.rc === 0) skipped = tagOnlyPackages(l.output, cwd, live);
  }
  const note = skipped
    .map((p) => `go: ${p} skipped: every file needs a build tag this run does not set\n`)
    .join('');
  const keep = step.pkgs.filter((p) => !skipped.includes(p));
  if (skipped.length > 0 && live.every((p) => skipped.includes(p))) {
    return { rc: 0, timedOut: false, output: note };
  }
  const c = goStepCommand({ cwd: step.cwd, pkgs: keep }, root);
  const r = await runBounded(c.cmd, c.args, c.cwd, deadline, env);
  return { ...r, output: note + r.output };
}

/**
 * The pytest command, or undefined when no repo pytest exists: the repo's own uv-tools pytest (this tree's cache, else the main checkout's), with the repo's addopts kept (`--dist loadgroup`, which XDIST_GROUP needs) and `-n <workers>`.
 * There is no `python3 -m pytest` fallback: the system python has no pytest (`No module named pytest`, lease d778be9d-1423).
 */
export function pytestCommand(
  files: readonly string[],
  root: string = REPO_ROOT,
  exists: (p: string) => boolean = fs.existsSync,
  workers: number = pytestWorkers()
): { cmd: string; args: string[] } | undefined {
  const rel = path.join('.ci', 'cache', 'toolchain', 'uv-tools', 'bin', 'pytest');
  const candidates = [path.join(root, rel)];
  try {
    const common = path.resolve(root, gitIn(root, ['rev-parse', '--git-common-dir']).trim());
    candidates.push(path.join(path.dirname(common), rel));
  } catch {
    // not a git tree: the root's own cache is the only candidate
  }
  const bin = candidates.find((c) => exists(c));
  if (!bin) return undefined;
  const n = Math.max(1, Math.min(workers, files.length));
  return { cmd: bin, args: ['-q', '-n', String(n), ...files] };
}

/**
 * The interpreter the hook control scripts run under: the uv-tools pytest venv's python (this tree's cache, else the main checkout's), the toolchain interpreter test_hooks_delegates.py runs them with (`sys.executable`), since a script may import a pytest-based fixture. No system-python fallback, as for pytest.
 */
export function hookPython(
  root: string = REPO_ROOT,
  exists: (p: string) => boolean = fs.existsSync
): string | undefined {
  const rel = path.join('.ci', 'cache', 'toolchain', 'uv-tools', 'pytest', 'bin', 'python');
  const candidates = [path.join(root, rel)];
  try {
    const common = path.resolve(root, gitIn(root, ['rev-parse', '--git-common-dir']).trim());
    candidates.push(path.join(path.dirname(common), rel));
  } catch {
    // not a git tree: the root's own cache is the only candidate
  }
  return candidates.find((c) => exists(c));
}

/** Runs FN over ITEMS with at most WIDTH in flight; results keep the items' order. */
export async function pool<T, R>(
  items: readonly T[],
  width: number,
  fn: (item: T) => Promise<R>
): Promise<R[]> {
  const out: R[] = new Array(items.length);
  let next = 0;
  const worker = async (): Promise<void> => {
    while (next < items.length) {
      const i = next++;
      out[i] = await fn(items[i]);
    }
  };
  await Promise.all(Array.from({ length: Math.max(1, Math.min(width, items.length)) }, worker));
  return out;
}

/**
 * Runs each control script once in `root`, the way test_hooks_delegates.py does (no argv, a private TMPDIR, exit 0 to pass), WIDTH at a time under the deadline (test_hooks_delegates.py and check:ci-guard-mutations run them side by side too, each in its own TMPDIR, so they share no state); the first failure in script order is the step's rc.
 * A script that passed the bound makes the step NOT FINISHED and is named; every other script still reports its own rc, and a failing script's output is kept for the step's block.
 */
export async function runHookScripts(
  scripts: readonly string[],
  deadline: number,
  root: string = REPO_ROOT,
  // The root's own python or none: an explicit `undefined` here takes this default, so it must read `root`, never this checkout (review 463aba8b.1).
  python: string | undefined = hookPython(root),
  run: BoundedRun = runBounded,
  width: number = pytestWorkers()
): Promise<Omit<Result, 'label' | 'ms'>> {
  if (!python)
    return {
      rc: 1,
      note: 'no repo python at .ci/cache/toolchain/uv-tools/pytest/bin/python; run `bash .ci/bootstrap.sh`',
    };
  const runs = await pool(scripts, width, async (script) => {
    const scratch = fs.mkdtempSync(path.join(os.tmpdir(), 'verify-hook-script-'));
    try {
      return await run(python, [script], root, deadline, { TMPDIR: scratch });
    } finally {
      fs.rmSync(scratch, { recursive: true, force: true });
    }
  });
  const lines: string[] = [];
  const failed: string[] = [];
  const late: string[] = [];
  let rc = 0;
  scripts.forEach((script, i) => {
    const r = runs[i];
    lines.push(`  script rc=${r.rc} ${script}\n`);
    if (r.timedOut) late.push(script);
    else if (r.rc !== 0) {
      failed.push(script);
      if (rc === 0) rc = r.rc;
      if (r.output) lines.push(r.output.endsWith('\n') ? r.output : `${r.output}\n`);
    }
  });
  const failNote = failed.length ? `; failed: ${failed.join(' ')}` : '';
  if (late.length > 0)
    return {
      rc: NOT_FINISHED_RC,
      notFinished: true,
      note: `${late.join(' ')} passed the bound${failNote}`,
      output: lines.join(''),
    };
  return {
    rc,
    note: `${scripts.length} script(s), ${Math.min(width, scripts.length)} at a time${failNote}`,
    output: lines.join(''),
  };
}

/** Runs each tsx test as `npx tsx <file>` from the repo root, one after another under the deadline; the first failure is the step's rc. */
export async function runTsxTests(
  tests: readonly string[],
  deadline: number,
  run: BoundedRun = runBounded,
  root: string = REPO_ROOT
): Promise<Omit<Result, 'label' | 'ms'>> {
  const failed: string[] = [];
  let rc = 0;
  let output = '';
  for (const t of tests) {
    const r = await run('npx', ['tsx', t], root, deadline);
    output += `  tsx rc=${r.rc} ${t}\n${r.rc !== 0 ? (r.output ?? '') : ''}`;
    if (r.timedOut)
      return {
        rc: NOT_FINISHED_RC,
        notFinished: true,
        note: `${t} passed the bound`,
        output,
      };
    if (r.rc !== 0) {
      failed.push(t);
      if (rc === 0) rc = r.rc;
    }
  }
  return {
    rc,
    note: `${tests.length} test(s)${failed.length ? `; failed: ${failed.join(' ')}` : ''}`,
    output,
  };
}

/** The test files a pytest junit XML (family xunit1, which carries `file`) says ran, repo-relative. */
export function pytestRanFiles(xml: string): string[] {
  const out = new Set<string>();
  for (const m of xml.matchAll(/<testcase\b[^>]*?\sfile="([^"]*)"/g))
    out.add(m[1].replace(/&amp;/g, '&'));
  return [...out];
}

/** The test files a vitest JSON report says ran, relative to `cwd` (the report names them absolute). */
export function vitestRanFiles(json: string, cwd: string): string[] {
  const data = JSON.parse(json) as { testResults?: { name: string }[] };
  return (data.testResults ?? []).map((t) => path.relative(cwd, t.name).split(path.sep).join('/'));
}

/** The vitest JSON report's ran set; undefined when the run timed out, or the file is missing, empty or not JSON, which fails closed in `missingRan`. */
export function readVitestRan(report: string, cwd: string, timedOut = false): string[] | undefined {
  if (timedOut) return undefined;
  try {
    return vitestRanFiles(fs.readFileSync(report, 'utf8'), cwd);
  } catch {
    return undefined;
  }
}

/** The required set and the argv of a vitest step: a `vitest run` step's named `.ts` files are the required set, and the JSON reporter is added beside the step's own reporters (the dot reporter keeps printing a failure), so the report can say which files ran. Any other step has no required set and keeps its argv. */
export function vitestPlan(args: readonly string[]): {
  required: string[];
  args: string[];
} {
  const required =
    args[1] === 'run' ? args.slice(2).filter((a) => !a.startsWith('--') && TS_RE.test(a)) : [];
  return {
    required,
    args: required.length ? [...args, '--reporter=json'] : [...args],
  };
}

/** The xdist worker count: the lease's own worker cap (lease_weight.py sets VITEST_MAX_WORKERS=4 in a lease), else 4. */
function pytestWorkers(): number {
  const n = Number.parseInt(process.env.VITEST_MAX_WORKERS ?? '', 10);
  return Number.isFinite(n) && n > 0 ? n : 4;
}

/** What one module of the pytest-impact map knows: the files it imports and, for a module under a test root, its string literals. */
export interface ModuleFacts {
  imports: readonly string[];
  literals: readonly string[];
}

/** Whether one string literal of a test names FILE: its path, a path suffix of it, its basename, or its stem when the stem is shaped like a name (6+ characters with `_` or `-`, pytest_impact's `_stem_is_name`). */
export function literalNames(literal: string, file: string): boolean {
  const lit = literal.replace(/^\.\//, '').replace(/\/+$/, '');
  if (!lit) return false;
  if (lit === file || file.endsWith(`/${lit}`)) return true;
  const stem = path.posix.basename(file).replace(/\.[^.]+$/, '');
  return lit === stem && stem.length >= 6 && /[_-]/.test(stem);
}

/** The test-name stems `ownTests` matches for FILE: `test_<stem>`, plus `test_<pkg>_<stem>` under `.ci/rediacc_ci/<pkg>/`; none for a non-`.py`, an `__init__` or a conftest. */
export function ownTestNames(file: string): string[] {
  if (!file.endsWith('.py')) return [];
  const stem = path.posix.basename(file).replace(/\.py$/, '');
  if (stem === '__init__' || stem === 'conftest') return [];
  const pkg = /^\.ci\/rediacc_ci\/([a-z0-9_]+)\/[^/]+\.py$/.exec(file)?.[1];
  return [`test_${stem}`, ...(pkg ? [`test_${pkg}_${stem}`] : [])];
}

/**
 * The tests named after a module: `test_<stem>.py` and `test_<stem>_*.py`, and for `.ci/rediacc_ci/<pkg>/<stem>.py` also `test_<pkg>_<stem>.py` and `test_<pkg>_<stem>_*.py` (the `.ci/rediacc_ci/tests` naming, `test_dev_land_queue.py` for `dev/land_queue.py`).
 * They run even when they reach the module only through a subprocess or a path the map cannot read.
 */
export function ownTests(file: string, tests: readonly string[]): string[] {
  const names = ownTestNames(file);
  if (names.length === 0) return [];
  return tests.filter((t) => {
    const b = path.posix.basename(t);
    return names.some(
      (n) =>
        b === `${n}.py` ||
        b.startsWith(`${n}_`) ||
        (b.startsWith(`test-${n.slice(5)}`) && /^[._-]/.test(b.slice(`test-${n.slice(5)}`.length)))
    );
  });
}

export type Narrow =
  | {
      kind: 'files';
      files: string[];
      why: Record<string, string>;
      level: string;
      /** Test files the bounded selection left out; zero for a full level. */
      skipped?: number;
      /** Every reached test file the selection did not take: the one-hop importers a direct-only level drops and the bounded level's leftovers. */
      left?: string[];
    }
  | { kind: 'too-broad'; count: number; file: string; own: string[] }
  | { kind: 'none' };

/**
 * The narrow pytest selection for a change set (module docstring, step 2). `tests` are the map's test files, `facts` the per-module imports and literals.
 * Level one: a changed test file, a test that imports a changed file, a test that names one, and a test that imports a direct importer of one. Above `cap`, level two drops the one-hop importers and keeps the direct ones (own tests and direct importers, when they fit). Above `cap` again the selection is bounded: the tests named after the file that reaches the most tests (`test_<stem>.py`, `test_<stem>_*.py`, `test-<stem>` then `.`, `_` or `-`), then its direct importers, then its one-hop importers, the cap's worth, with `skipped` counting the rest. Only an empty bounded selection is `too-broad`.
 */
export function narrowPytest(
  changed: readonly string[],
  tests: readonly string[],
  facts: Readonly<Record<string, ModuleFacts>>,
  cap: number = PYTEST_CAP
): Narrow {
  const testSet = new Set(tests);
  const importsOf = (m: string): readonly string[] => facts[m]?.imports ?? [];
  const direct = new Map<string, string>();
  const hop = new Map<string, string>();
  const perFile = new Map<string, number>();
  for (const file of changed) {
    const reached = new Set<string>();
    if (testSet.has(file)) {
      direct.set(file, 'changed test');
      continue;
    }
    for (const t of ownTests(file, tests)) {
      if (!direct.has(t)) direct.set(t, `named after ${file}`);
      reached.add(t);
    }
    const importers = Object.keys(facts).filter((m) => m !== file && importsOf(m).includes(file));
    const conftestDir =
      path.posix.basename(file) === 'conftest.py' ? path.posix.dirname(file) : undefined;
    for (const t of tests) {
      let why: string | undefined;
      if (importsOf(t).includes(file)) why = `imports ${file}`;
      else if (
        conftestDir !== undefined &&
        (conftestDir === '.' || t.startsWith(`${conftestDir}/`))
      )
        why = `under ${file}`;
      else if ((facts[t]?.literals ?? []).some((l) => literalNames(l, file))) why = `names ${file}`;
      if (why) {
        if (!direct.has(t)) direct.set(t, why);
        reached.add(t);
        continue;
      }
      const via = importers.find((m) => importsOf(t).includes(m));
      if (via) {
        if (!hop.has(t)) hop.set(t, `imports ${via}, which imports ${file}`);
        reached.add(t);
      }
    }
    perFile.set(file, reached.size);
  }
  const pick = (m: Map<string, string>, level: string): Extract<Narrow, { kind: 'files' }> => {
    const files = [...m.keys()].sort((a, b) => a.localeCompare(b));
    return { kind: 'files', files, why: Object.fromEntries(m), level };
  };
  const both = new Map([...hop, ...direct]);
  if (both.size === 0) return { kind: 'none' };
  if (both.size <= cap) return pick(both, 'importers and their importers');
  if (direct.size > 0 && direct.size <= cap)
    return {
      ...pick(direct, 'direct importers only (one-hop level above the cap)'),
      left: [...hop.keys()].filter((t) => !direct.has(t)).sort((a, b) => a.localeCompare(b)),
    };
  const [file, count] = [...perFile].sort((a, b) => b[1] - a[1])[0] ?? ['', both.size];
  const stem = path.posix.basename(file).replace(/\.py$/, '');
  const own = ownTests(file, tests);
  // Bounded level: the file's own tests first, then the direct importers, then the one-hop importers, each in name order, the cap's worth.
  const taken = new Set(own);
  const byName = (keys: Iterable<string>) =>
    [...keys].filter((t) => !taken.has(t)).sort((a, b) => a.localeCompare(b));
  const rest = byName(direct.keys());
  for (const t of rest) taken.add(t);
  const hopRest = byName(hop.keys());
  const candidates = [...own.slice().sort((a, b) => a.localeCompare(b)), ...rest, ...hopRest];
  const files = candidates.slice(0, cap);
  if (files.length === 0)
    return { kind: 'too-broad', count: Math.max(count, both.size), file, own };
  const why = Object.fromEntries(
    files.map((t) => [t, direct.get(t) ?? hop.get(t) ?? `named test_${stem}*.py`])
  );
  return {
    kind: 'files',
    files,
    why,
    level: `bounded to ${files.length} of ${candidates.length} own tests, direct importers and one-hop importers of ${file}`,
    skipped: candidates.length - files.length,
    left: candidates.slice(cap),
  };
}

/**
 * Whether `narrowPytest` would select any test for FILE alone, answered for many files at once: the per-file scan over every test's literals is too slow for a whole tree (20k files by 1.3k tests), so the literals are indexed by the keys `literalNames` accepts (the path, each path suffix after a `/`, the name-shaped stem). The same six rules: a test file itself, a test importing it, a conftest above a test, a literal naming it, a test importing a direct importer, and a test named after it (`ownTests`).
 */
export function pytestReach(
  tests: readonly string[],
  facts: Readonly<Record<string, ModuleFacts>>
): (file: string) => boolean {
  const testSet = new Set(tests);
  const importedByTest = new Set<string>();
  const named = new Set<string>();
  for (const t of tests) {
    for (const m of facts[t]?.imports ?? []) importedByTest.add(m);
    for (const l of facts[t]?.literals ?? []) {
      const lit = l.replace(/^\.\//, '').replace(/\/+$/, '');
      if (lit) named.add(lit);
    }
  }
  // `ownTests` matches a test whose basename is `<n>.py` or starts with `<n>_`: index each basename's stem and every prefix of it that ends before a `_`.
  const ownPrefixes = new Set<string>();
  for (const t of tests) {
    const b = path.posix.basename(t).replace(/\.py$/, '');
    ownPrefixes.add(b);
    for (let i = b.indexOf('_'); i > 0; i = b.indexOf('_', i + 1)) ownPrefixes.add(b.slice(0, i));
  }
  const hopReached = new Set<string>();
  for (const [m, f] of Object.entries(facts))
    if (importedByTest.has(m)) for (const i of f.imports) if (i !== m) hopReached.add(i);
  const testDirs = new Set<string>();
  for (const t of tests) {
    let d = path.posix.dirname(t);
    for (;;) {
      testDirs.add(d);
      if (d === '.') break;
      d = path.posix.dirname(d);
    }
  }
  return (file) => {
    if (testSet.has(file) || importedByTest.has(file) || hopReached.has(file)) return true;
    if (ownTestNames(file).some((n) => ownPrefixes.has(n))) return true;
    if (path.posix.basename(file) === 'conftest.py' && testDirs.has(path.posix.dirname(file)))
      return true;
    const parts = file.split('/');
    for (let i = 0; i < parts.length; i++) if (named.has(parts.slice(i).join('/'))) return true;
    const stem = path.posix.basename(file).replace(/\.[^.]+$/, '');
    return named.has(stem) && literalNames(stem, file);
  };
}

/** The `--list-unmapped` text: one count line, then one row per class (largest first, ties by name), each class's files under it when VERBOSE. */
export function unmappedReport(left: readonly string[], total: number, verbose: boolean): string {
  const byClass = new Map<string, string[]>();
  for (const f of left) byClass.set(fileClass(f), [...(byClass.get(fileClass(f)) ?? []), f]);
  const rows = [...byClass].sort((a, b) => b[1].length - a[1].length || a[0].localeCompare(b[0]));
  const out = [
    `verify: ${left.length} of ${total} tracked file(s) map to no step, in ${rows.length} class(es)`,
  ];
  for (const [cls, members] of rows) {
    out.push(`${String(members.length).padStart(6)}  ${cls}`);
    if (verbose) for (const f of members) out.push(`          ${f}`);
  }
  return `${out.join('\n')}\n`;
}

/** A file's class for the unmapped listing: its first two directories and its extension. */
export function fileClass(file: string): string {
  const dirs = file.split('/').slice(0, -1).slice(0, 2);
  const base = path.posix.basename(file);
  const ext = base.includes('.') ? base.slice(base.lastIndexOf('.')) : '(none)';
  return `${dirs.length ? dirs.join('/') : '.'}/*${ext}`;
}

/**
 * The files of FILES the floor would verify nothing for: no step plans for it alone, or only the pytest step plans and `reach` selects no test for it.
 */
export function unmappedFiles(
  files: readonly string[],
  exists: (p: string) => boolean,
  readers: ReadonlyMap<string, readonly string[]>,
  exact: ReadonlyMap<string, readonly string[]>,
  reach: (file: string) => boolean,
  hooks: HookScripts = { scripts: [], read: () => '' },
  tsx: TsxTests = { tests: [], read: () => '' },
  docs: DocReaders = NO_DOCS
): string[] {
  const form = new Set<Step['kind']>(['pytest', 'style', 'ruff', 'prose', 'markdown']);
  return files.filter((f) => {
    const steps = planSteps([f], exists, readers, hooks, exact, tsx, docs);
    // The style, ruff, prose and markdown steps check form, not behaviour: they do not map a file.
    if (steps.some((st) => !form.has(st.kind))) return false;
    return steps.length === 0 || !reach(f);
  });
}

function readJson<T>(file: string): T {
  return JSON.parse(fs.readFileSync(file, 'utf8')) as T;
}

/** The outside world `runPytest` touches, so its verdicts can be driven without the repo's map or a pytest binary. */
export interface PytestIo {
  /** Runs `rediacc_ci.pytest_impact --json` under the bound. */
  select: (
    args: string[],
    leftS: number
  ) => MaybePromise<SpawnOutcome & { stdout?: string; stderr?: string }>;
  /** The directory holding `map.json` and `facts.json`. */
  cacheDir: string;
  readJson: (file: string) => unknown;
  command: (files: readonly string[]) => { cmd: string; args: string[] } | undefined;
  run: BoundedRun;
  /** Reads the junit XML pytest wrote; undefined when none exists. */
  readText?: (file: string) => string | undefined;
  /** The selection cap; PYTEST_CAP when absent (QUEUE_DEFER_THRESHOLD under `queueFloor`). A test seam. */
  cap?: number;
  /** The land queue's floor (`--queue-floor`): the cap is QUEUE_DEFER_THRESHOLD and what is left over is deferred to the batch gate, not bounded. */
  queueFloor?: boolean;
  /** Under `queueFloor`, `--queue-budget`: the seconds of estimated pytest time the run may take; the nearest tiers that fit run and the rest is deferred, whatever their count. */
  budgetSeconds?: number;
  /** The measured per-file durations the budget reads (`readLaneDurations`); undefined with no budget. */
  durations?: LaneDurations;
  /** The xdist workers the run uses, which divide the summed per-file time. */
  workers?: number;
}

/** The measured pytest time per test file (ms), from `.ci/config/lane-durations.json`, the table `rediacc_ci.xdist_groups.unit_durations` and the CI shard planner read; or the reason it cannot be read. */
export type LaneDurations =
  | { ok: true; perFileMs: Readonly<Record<string, number>>; defaultMs: number }
  | { ok: false; problem: string };

/** The record the budget reads, relative to the checkout root. */
export const LANE_DURATIONS_FILE = '.ci/config/lane-durations.json';

/** Reads `units["pytest:<file>"]` (ms) and `defaultUnitMs["quality-pytest"]` from ROOT's lane-durations record; a record that is missing, malformed or without the default says why and never guesses. */
export function readLaneDurations(root: string): LaneDurations {
  const file = path.join(root, LANE_DURATIONS_FILE);
  let doc: unknown;
  try {
    doc = JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch (err) {
    return {
      ok: false,
      problem: `${LANE_DURATIONS_FILE} cannot be read: ${(err as Error).message}`,
    };
  }
  const rec = doc as {
    units?: Record<string, unknown>;
    defaultUnitMs?: Record<string, unknown>;
  } | null;
  const dflt = rec?.defaultUnitMs?.['quality-pytest'];
  if (typeof dflt !== 'number' || !rec?.units || typeof rec.units !== 'object')
    return {
      ok: false,
      problem: `${LANE_DURATIONS_FILE} has no units table or no defaultUnitMs for quality-pytest`,
    };
  const perFileMs: Record<string, number> = {};
  for (const [key, ms] of Object.entries(rec.units))
    if (key.startsWith('pytest:') && typeof ms === 'number') perFileMs[key.slice(7)] = ms;
  return { ok: true, perFileMs, defaultMs: dflt };
}

/** How near a selected file sits to the change: 0 a changed test or one named after it, 1 a direct importer or namer, 2 an importer of an importer. */
function tierOf(why: string): number {
  if (why === 'changed test' || why.startsWith('named after ') || why.startsWith('named test_'))
    return 0;
  return why.includes(', which imports ') ? 2 : 1;
}

/**
 * The duration-aware cut of a queue floor's pytest selection: the files in nearest-tier order (name order inside a tier) while their summed measured time over WORKERS stays inside BUDGET_S; the rest is returned as `cut`. The nearest file always runs, so a cut never selects nothing. A file with no measured entry counts the table's default.
 */
export function budgetCut(
  files: readonly string[],
  why: Readonly<Record<string, string>>,
  durations: Extract<LaneDurations, { ok: true }>,
  workers: number,
  budgetS: number
): { files: string[]; cut: string[]; estimateS: number } {
  const ordered = [...files].sort(
    (a, b) => tierOf(why[a] ?? '') - tierOf(why[b] ?? '') || a.localeCompare(b)
  );
  const kept: string[] = [];
  let ms = 0;
  let i = 0;
  for (; i < ordered.length; i++) {
    const f = ordered[i] as string;
    const next = ms + (durations.perFileMs[f] ?? durations.defaultMs);
    if (kept.length > 0 && next / Math.max(1, workers) / 1000 > budgetS) break;
    kept.push(f);
    ms = next;
  }
  return {
    files: kept.sort((a, b) => a.localeCompare(b)),
    cut: ordered.slice(i).sort((a, b) => a.localeCompare(b)),
    estimateS: ms / Math.max(1, workers) / 1000,
  };
}

/** The options `--queue-floor` and `--pytest-workers` set for one run. */
export interface FloorOpts {
  queueFloor?: boolean;
  workers?: number;
  /** `--queue-budget <s>`, read with `queueFloor`. */
  budgetSeconds?: number;
}

/** The pytest outside world of one checkout: the selector, its cache and the command all read `root`. */
export function pytestIoFor(root: string, opts: FloorOpts = {}): PytestIo {
  return {
    select: (args, left) => spawnBounded('python3', args, root, left, { PYTHONPATH: '.ci' }),
    cacheDir: path.join(root, '.ci', 'cache', 'pytest-impact'),
    readJson: (file) => readJson<unknown>(file),
    command: (files) => pytestCommand(files, root, fs.existsSync, opts.workers ?? pytestWorkers()),
    run: runBounded,
    queueFloor: opts.queueFloor,
    budgetSeconds: opts.queueFloor ? opts.budgetSeconds : undefined,
    durations:
      opts.queueFloor && opts.budgetSeconds !== undefined ? readLaneDurations(root) : undefined,
    workers: opts.workers ?? pytestWorkers(),
  };
}

export async function runPytest(
  changed: readonly string[],
  deadline: number,
  base?: string,
  ioIn?: PytestIo,
  root: string = REPO_ROOT
): Promise<Omit<Result, 'label' | 'ms'>> {
  const io = ioIn ?? pytestIoFor(root);
  // The selector runs first so the map and the per-module facts it caches describe this tree; its own verdict is the CI one and is only reported.
  const from = resolveBase(base, root);
  const args = ['-m', 'rediacc_ci.pytest_impact', '--json', ...(from ? ['--base', from] : [])];
  const left = Math.floor((deadline - Date.now()) / 1000);
  if (left <= 0)
    return {
      rc: NOT_FINISHED_RC,
      notFinished: true,
      note: 'not started: bound reached',
    };
  const started = Date.now();
  const sel = await io.select(args, left);
  const verdict = classifyBound(sel, Date.now() - started, left);
  if (verdict.timedOut)
    return {
      rc: NOT_FINISHED_RC,
      notFinished: true,
      note: 'the pytest-impact map build passed the bound',
    };
  if (verdict.rc !== 0)
    return {
      rc: verdict.rc,
      note: verdict.why ?? 'selector failed',
      output: sel.stderr,
    };
  const ci = JSON.parse(sel.stdout ?? '') as {
    pytestScope: string;
    reason: string;
    selected: number;
  };
  const ciNote = `CI selector: ${ci.pytestScope === 'full' ? `FULL (${ci.reason})` : `${ci.selected} file(s)`}`;
  const cache = io.cacheDir;
  let tests: string[];
  let facts: Record<string, ModuleFacts>;
  try {
    tests = Object.keys(
      (
        io.readJson(path.join(cache, 'map.json')) as {
          tests: Record<string, unknown>;
        }
      ).tests
    );
    facts = (
      io.readJson(path.join(cache, 'facts.json')) as {
        entries: Record<string, ModuleFacts>;
      }
    ).entries;
  } catch (err) {
    return {
      rc: 1,
      note: `the pytest-impact cache cannot be read: ${(err as Error).message}`,
    };
  }
  const queue = io.queueFloor === true;
  const cap = io.cap ?? (queue ? QUEUE_DEFER_THRESHOLD : PYTEST_CAP);
  let narrow = narrowPytest(changed, tests, facts, cap);
  let budgetNote = '';
  if (queue && io.budgetSeconds !== undefined && narrow.kind === 'files') {
    if (io.durations?.ok === true) {
      const cutAt = budgetCut(
        narrow.files,
        narrow.why,
        io.durations,
        io.workers ?? 1,
        io.budgetSeconds
      );
      if (cutAt.cut.length > 0) {
        narrow = {
          ...narrow,
          files: cutAt.files,
          left: [...cutAt.cut, ...(narrow.left ?? [])],
        };
        budgetNote = `; ${cutAt.cut.length} file(s) cut by the ${io.budgetSeconds} s time budget (${cutAt.estimateS.toFixed(0)} s estimated for the ${cutAt.files.length} that run)`;
      }
    } else {
      // No measured durations: the 200-file rule above stays the only cut, and the log says so.
      budgetNote = `; time budget not applied, the ${QUEUE_DEFER_THRESHOLD}-file rule only: ${io.durations?.problem ?? 'no duration record was read'}`;
    }
  }
  if (narrow.kind === 'none')
    return {
      rc: 0,
      skipped: true,
      note: `no test imports or names the changed files; ${ciNote}`,
    };
  if (narrow.kind === 'too-broad')
    return {
      rc: 1,
      note: `NOTHING SELECTED: ${narrow.file} reaches ${narrow.count} test file(s) but the bounded selection (cap ${cap}) holds none, so no pytest ran for it; name the unit's own acceptance test`,
    };
  const command = io.command(narrow.files);
  if (!command)
    return {
      rc: 1,
      note: 'no repo pytest at .ci/cache/toolchain/uv-tools/bin/pytest; run `bash .ci/bootstrap.sh`',
    };
  const picked = narrow.files.map((f) => `  pytest ${f} (${narrow.why[f]})\n`).join('');
  const junitDir = fs.mkdtempSync(path.join(os.tmpdir(), 'verify-pytest-'));
  const junit = path.join(junitDir, 'junit.xml');
  let r: Awaited<ReturnType<BoundedRun>>;
  let ran: string[] | undefined;
  try {
    r = await io.run(
      command.cmd,
      [...command.args, '-o', 'junit_family=xunit1', `--junitxml=${junit}`],
      root,
      deadline,
      { PYTHONPATH: '.ci' }
    );
    const readText =
      io.readText ?? ((f: string) => (fs.existsSync(f) ? fs.readFileSync(f, 'utf8') : undefined));
    const xml = readText(junit);
    if (xml !== undefined) ran = pytestRanFiles(xml);
  } finally {
    fs.rmSync(junitDir, { recursive: true, force: true });
  }
  const leftOver = narrow.left ?? [];
  if (queue) {
    // The queue's floor: what the selection left, and under a FULL verdict every other test file, is the batch gate's (`npm run ci:quick` runs FULL).
    const full = ci.pytestScope === 'full';
    const taken = new Set(narrow.files);
    const deferred = full
      ? tests.filter((t) => !taken.has(t)).sort((a, b) => a.localeCompare(b))
      : leftOver;
    return {
      rc: r.rc,
      notFinished: r.timedOut,
      required: narrow.files,
      ran,
      deferred,
      ciFull: full,
      output: `${picked}${r.output ?? ''}`,
      note: `${narrow.files.length} file(s), ${narrow.level}${deferred.length ? `; DEFERRED ${deferred.length} test file(s) to the batch gate${full ? ' (CI selector FULL)' : ` past ${cap}`}` : ''}${budgetNote}; ${ciNote}`,
    };
  }
  return {
    rc: r.rc,
    notFinished: r.timedOut,
    partial: (narrow.skipped ?? 0) > 0,
    bounded: leftOver.length,
    required: narrow.files,
    ran,
    output: `${picked}${r.output ?? ''}`,
    note: `${narrow.files.length} file(s), ${narrow.level}${narrow.skipped ? `; SKIPPED ${narrow.skipped} test file(s) past the cap ${cap}` : ''}${leftOver.length ? `; ${leftOver.length} test file(s) left to the landing floor` : ''}; ${ciNote}`,
  };
}

/**
 * The ruff the commit hook runs, in its order (githooks.py `resolve_ruff`): `RUFF_BIN` alone when set, else the bootstrap install `.ci/cache/toolchain/uv-tools/bin/ruff` of this tree, else of the main checkout, else a `ruff` on PATH (the CI lanes pip-install the pinned one there). Undefined when none is there.
 */
export function ruffBin(
  root: string = REPO_ROOT,
  env: NodeJS.ProcessEnv = process.env,
  executable: (p: string) => boolean = isExecutable
): string | undefined {
  if (env.RUFF_BIN) return executable(env.RUFF_BIN) ? env.RUFF_BIN : undefined;
  const rel = path.join('.ci', 'cache', 'toolchain', 'uv-tools', 'bin', 'ruff');
  const candidates = [path.join(root, rel)];
  try {
    const common = path.resolve(root, gitIn(root, ['rev-parse', '--git-common-dir']).trim());
    candidates.push(path.join(path.dirname(common), rel));
  } catch {
    // not a git tree: the root's own install is the only candidate
  }
  for (const dir of (env.PATH ?? '').split(path.delimiter))
    if (dir) candidates.push(path.join(dir, 'ruff'));
  return candidates.find(executable);
}

function isExecutable(p: string): boolean {
  try {
    fs.accessSync(p, fs.constants.X_OK);
    return true;
  } catch {
    return false;
  }
}

/**
 * The ruff step: `ruff check` and `ruff format --check` over FILES under the root pyproject.toml (the commit hook's and `check:ci-python-lint`'s pair, run from ROOT so ruff discovers that config), the two side by side. Either one failing fails the step and is named; no ruff is rc 1 naming the bootstrap.
 */
export async function runRuff(
  files: readonly string[],
  deadline: number,
  root: string = REPO_ROOT,
  ruff: string | null = ruffBin(root) ?? null,
  run: BoundedRun = runBounded
): Promise<Omit<Result, 'label' | 'ms'>> {
  if (!ruff)
    return {
      rc: 1,
      note: 'no ruff (RUFF_BIN, .ci/cache/toolchain/uv-tools/bin/ruff, PATH); run `bash .ci/bootstrap.sh`',
    };
  const common = ['--no-cache', '--color', 'never', '--', ...files];
  const [check, fmt] = await Promise.all([
    run(ruff, ['check', '--output-format', 'concise', ...common], root, deadline),
    run(ruff, ['format', '--check', ...common], root, deadline),
  ]);
  const output = `${check.output ?? ''}${fmt.output ?? ''}`;
  if (check.timedOut || fmt.timedOut)
    return {
      rc: NOT_FINISHED_RC,
      notFinished: true,
      note: `${check.timedOut ? 'ruff check' : 'ruff format --check'} passed the bound`,
      output,
    };
  const bad = [
    ...(check.rc !== 0 ? [`ruff check rc=${check.rc}`] : []),
    ...(fmt.rc !== 0 ? [`ruff format --check rc=${fmt.rc}`] : []),
  ];
  return {
    rc: check.rc !== 0 ? check.rc : fmt.rc,
    note: bad.length
      ? `${bad.join(', ')}; fix with \`${ruff} check --fix\` and \`${ruff} format\` on the files named`
      : `${files.length} file(s) clean`,
    output,
  };
}

async function execute(
  step: Step,
  root: string,
  changed: readonly string[],
  deadline: number,
  base?: string,
  opts: FloorOpts = {}
): Promise<Omit<Result, 'label' | 'ms'>> {
  if (Date.now() >= deadline)
    return {
      rc: NOT_FINISHED_RC,
      notFinished: true,
      note: 'not started: bound reached',
    };
  if (step.kind === 'pytest')
    return runPytest(changed, deadline, base, pytestIoFor(root, opts), root);
  if (step.kind === 'script') return runHookScripts(step.scripts, deadline, root);
  if (step.kind === 'tsx') return runTsxTests(step.tests, deadline, undefined, root);
  if (step.kind === 'ruff') return runRuff(step.files, deadline, root);
  if (step.kind === 'markdown') return checkMarkdown(step.files, root);
  let r: Bounded;
  if (step.kind === 'go') r = await runGoStep(step, root, deadline);
  else if (step.kind === 'prose')
    r = await runBounded(
      'python3',
      ['-m', 'rediacc_ci.quality.prose_style', 'check', ...step.files],
      root,
      deadline,
      { PYTHONPATH: '.ci' }
    );
  else if (step.kind === 'gate') r = await runBounded('bash', ['-c', step.run], root, deadline);
  else if (step.kind === 'vitest') {
    const cwd = path.join(root, step.cwd);
    const { required, args } = vitestPlan(step.args);
    if (required.length === 0) r = await runBounded('npx', step.args, cwd, deadline);
    else {
      const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'verify-vitest-'));
      const report = path.join(dir, 'report.json');
      try {
        r = await runBounded('npx', [...args, `--outputFile.json=${report}`], cwd, deadline);
        return {
          rc: r.rc,
          notFinished: r.timedOut,
          output: r.output,
          required,
          ran: readVitestRan(report, cwd, r.timedOut),
        };
      } finally {
        fs.rmSync(dir, { recursive: true, force: true });
      }
    }
  } else if (step.kind === 'style')
    r = await runBounded(
      'npx',
      [
        'biome',
        'check',
        '--linter-enabled=false',
        '--only=source/organizeImports',
        '--no-errors-on-unmatched',
        ...step.files,
      ],
      root,
      deadline
    );
  else {
    const cacheDir = cacheDirFor(root);
    // tree-write: safe cacheDirFor puts the directory under ~/.cache/rediacc-typecheck, outside every repository
    fs.mkdirSync(cacheDir, { recursive: true });
    const info = cacheFile(step.config, cacheDir);
    r = await runBounded(
      'npx',
      ['tsc', '--noEmit', '--incremental', '--tsBuildInfoFile', info, '-p', step.config],
      root,
      deadline
    );
  }
  return { rc: r.rc, notFinished: r.timedOut, output: r.output };
}

/**
 * The lane a step runs in. Lanes run side by side; the steps of one lane run one after another. A lane is a step kind: two typechecks or two vitest runs would each take the whole memory and core grant, and two gates may write one cache, while a pytest selection, the hook scripts, ruff, a typecheck, a vitest run and a gate share no state with each other.
 * Measured 2026-12-14 (#99bb9b17): run one after another, the hook-script step started only at 1499 s of a 1500 s bound, behind a pytest step that took the whole of it.
 */
export function laneOf(step: Step): string {
  return step.kind;
}

/**
 * Runs STEPS with EXEC, one lane per kind (`laneOf`) all started at once, each lane in plan order, EXEC told how many steps of its lane still follow (`stepDeadline` reserves a share for them); ON_DONE hears each step as it ends. Results keep the plan's order, each with its start and end in ms from the call.
 */
export async function runLanes<R extends object>(
  steps: readonly Step[],
  exec: (
    step: Step,
    stepsAfter: number,
    expect?: { laterMs?: number; ownMs?: number }
  ) => Promise<R>,
  onDone: (step: Step, r: R & { startMs: number; endMs: number }) => void = () => {},
  expectFor: (step: Step) => StepExpect | undefined = () => undefined
): Promise<(R & { startMs: number; endMs: number })[]> {
  const t0 = Date.now();
  const out: (R & { startMs: number; endMs: number })[] = new Array(steps.length);
  const lanes = new Map<string, number[]>();
  steps.forEach((s, i) => {
    lanes.set(laneOf(s), [...(lanes.get(laneOf(s)) ?? []), i]);
  });
  await Promise.all(
    [...lanes.values()].map(async (idx) => {
      for (const [n, i] of idx.entries()) {
        const startMs = Date.now() - t0;
        const later = idx.slice(n + 1).map((j) => steps[j]);
        const own = expectFor(steps[i]);
        // The reserve is measured only when the step and every later one are measured gates; any other mix keeps the flat share.
        const laterE = later.map(expectFor);
        const laterMs =
          own && laterE.every((e) => e !== undefined)
            ? laterE.reduce((a, e) => a + (e?.typicalMs ?? 0), 0)
            : undefined;
        const r = await exec(steps[i], idx.length - 1 - n, { laterMs, ownMs: own?.ownMs });
        out[i] = { ...r, startMs, endMs: Date.now() - t0 };
        onDone(steps[i], out[i]);
      }
    })
  );
  return out;
}

/**
 * The directory the one-run-per-tree locks live in: the user's own runtime dir (`XDG_RUNTIME_DIR`, when absolute), else the user's cache dir (`XDG_CACHE_HOME`, else `~/.cache`). It never follows `TMPDIR`, so two runs of one tree launched with different `TMPDIR` values still meet at one lock (review c048d222.2), and it is never the shared temp dir, where another local user could pre-create a lock (review c048d222.1).
 */
export function lockDir(env: NodeJS.ProcessEnv = process.env, home: string = os.homedir()): string {
  const run = env.XDG_RUNTIME_DIR;
  const cache = env.XDG_CACHE_HOME;
  const base =
    run && path.isAbsolute(run)
      ? run
      : cache && path.isAbsolute(cache)
        ? cache
        : path.join(home, '.cache');
  return path.join(base, 'rediacc', 'verify-changed');
}

/**
 * Creates DIR (and its parents) when absent with mode 0700, then requires it to be a real directory (not a symlink) owned by this user with no group or other bits. Anything else throws, naming the path and mode: a lock dir another user could write could hold a pre-made lock that blocks every run.
 */
export function secureLockDir(dir: string): void {
  fs.mkdirSync(path.dirname(dir), { recursive: true });
  try {
    fs.mkdirSync(dir, { mode: 0o700 });
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code !== 'EEXIST') throw err;
  }
  const st = fs.lstatSync(dir);
  const uid = process.getuid?.();
  if (!st.isDirectory() || (uid !== undefined && st.uid !== uid) || (st.mode & 0o077) !== 0)
    throw new Error(
      `verify: the lock dir ${dir} must be a real directory owned by this user with mode 0700 (it is ${st.isDirectory() ? 'a directory' : 'not a directory'}, uid ${st.uid}, mode ${(st.mode & 0o777).toString(8)}); remove it or fix its owner and mode`
    );
}

/** The one-run-per-tree lock's path: in the per-user lock dir (`lockDir`), never the tree, keyed by the tree's absolute git dir so each checkout and lease has its own. */
export function lockFile(gitDir: string, dir: string = lockDir()): string {
  const key = createHash('sha256').update(gitDir).digest('hex').slice(0, 16);
  return path.join(dir, `${key}.lock`);
}

/**
 * Take the one-run-per-tree lock of the tree at GITDIR for PID: true when taken, else the pid that holds it. A lock whose holder is dead (`alive` false) is stale and is taken over. The lock dir is checked first (`secureLockDir`), and the lock file is created 0600.
 * Two copies in one tree doubled the load and raced on the same caches (lease d778be9d-1423, two copies past 50 minutes).
 */
export function takeLock(
  gitDir: string,
  pid: number,
  alive: (pid: number) => boolean = pidAlive
): true | number {
  secureLockDir(lockDir());
  const file = lockFile(gitDir);
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      fs.writeFileSync(file, `${pid}\n`, { flag: 'wx', mode: 0o600 });
      return true;
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code !== 'EEXIST') throw err;
      const holder = Number.parseInt(fs.readFileSync(file, 'utf8'), 10);
      if (Number.isFinite(holder) && holder !== pid && alive(holder)) return holder;
      fs.rmSync(file, { force: true });
    }
  }
  return Number.parseInt(fs.readFileSync(file, 'utf8'), 10);
}

/** Drop the lock of the tree at GITDIR. */
export function releaseLock(gitDir: string): void {
  fs.rmSync(lockFile(gitDir), { force: true });
}

function pidAlive(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return true;
  } catch (err) {
    return (err as NodeJS.ErrnoException).code === 'EPERM';
  }
}

/**
 * `--list-unmapped [--verbose]`: every tracked file of this repository (submodules left out) the floor would verify nothing for, counted by class (`fileClass`), largest first; `--verbose` lists the files too. Builds the pytest-impact cache first, as the pytest step does. Exits 0: it is a report, not a gate.
 */
async function listUnmapped(
  exists: (p: string) => boolean,
  lockPath: string,
  verbose: boolean,
  root: string
): Promise<number> {
  const io = pytestIoFor(root);
  const sel = await io.select(['-m', 'rediacc_ci.pytest_impact', '--json'], DEFAULT_TIMEOUT_S);
  if (sel.status !== 0) {
    process.stderr.write(sel.stderr ?? '');
    process.stderr.write('verify: the pytest-impact selector failed; no listing\n');
    return 1;
  }
  const cache = io.cacheDir;
  const tests = Object.keys(
    readJson<{ tests: Record<string, unknown> }>(path.join(cache, 'map.json')).tests
  );
  const facts = readJson<{ entries: Record<string, ModuleFacts> }>(
    path.join(cache, 'facts.json')
  ).entries;
  const gitlinks = new Set(gitlinkPaths(root));
  const tracked = lines(gitIn(root, ['ls-files'])).filter((f) => !gitlinks.has(f) && exists(f));
  const left = unmappedFiles(
    tracked,
    exists,
    gateReaders(lockPath),
    floorGateReaders(lockPath, root),
    pytestReach(tests, facts),
    hookScriptsIn(root),
    tsxTestsIn(root),
    { prose: proseCorpus(root), gates: docGateReaders(lockPath) }
  );
  process.stdout.write(unmappedReport(left, tracked.length, verbose));
  return 0;
}

export async function main(argv: string[], root: string = REPO_ROOT): Promise<number> {
  if (!argv.includes('--changed') && !argv.includes('--list-unmapped')) {
    process.stderr.write(
      'usage: npx tsx scripts/ci-runner/verify-changed.ts --changed [--base <ref>] [--timeout <s>] [--queue-floor [--pytest-workers <n>] [--queue-budget <s>]] [--dry-run] | --list-unmapped [--verbose]\n'
    );
    return 2;
  }
  const bi = argv.indexOf('--base');
  const base = bi >= 0 ? argv[bi + 1] : undefined;
  if (bi >= 0 && !base) {
    process.stderr.write('--base needs a ref\n');
    return 2;
  }
  const ti = argv.indexOf('--timeout');
  const boundS = ti >= 0 ? Number(argv[ti + 1]) : DEFAULT_TIMEOUT_S;
  if (!Number.isInteger(boundS) || boundS <= 0) {
    process.stderr.write('--timeout needs a whole number of seconds above 0\n');
    return 2;
  }
  const queueFloor = argv.includes('--queue-floor');
  const wi = argv.indexOf('--pytest-workers');
  const workers = wi >= 0 ? Number(argv[wi + 1]) : undefined;
  if (workers !== undefined && (!Number.isInteger(workers) || workers <= 0)) {
    process.stderr.write('--pytest-workers needs a whole number above 0\n');
    return 2;
  }
  const bgi = argv.indexOf('--queue-budget');
  const budgetSeconds = bgi >= 0 ? Number(argv[bgi + 1]) : undefined;
  if (budgetSeconds !== undefined && (!Number.isInteger(budgetSeconds) || budgetSeconds <= 0)) {
    process.stderr.write('--queue-budget needs a whole number of seconds above 0\n');
    return 2;
  }
  if (budgetSeconds !== undefined && !queueFloor) {
    process.stderr.write('--queue-budget needs --queue-floor\n');
    return 2;
  }
  const opts: FloorOpts = { queueFloor, workers, budgetSeconds };
  const lockPath = path.join(root, 'scripts/ci-runner/gates.lock.json');
  const existsRel = (p: string): boolean => fs.existsSync(path.join(root, p));
  if (argv.includes('--list-unmapped'))
    return listUnmapped(existsRel, lockPath, argv.includes('--verbose'), root);
  const changed = changedFiles(base, root);
  const steps = planSteps(
    changed,
    existsRel,
    // The lock and the tree its `run` commands execute in come from the same checkout.
    gateReaders(lockPath),
    // The hook scripts a step lists are the ones the root holds, and they run there (review ca73a422.1).
    hookScriptsIn(root),
    floorReadersFor(lockPath, changed, root),
    tsxTestsIn(root),
    // A doc's judges: the root's prose corpus and the doc gates its own lock registers.
    { prose: proseCorpus(root), gates: docGateReaders(lockPath) }
  );
  if (root !== REPO_ROOT)
    process.stdout.write(`verify: root ${root} (set by ${ROOT_ENV}), not this checkout\n`);
  process.stdout.write(`verify: ${changed.length} changed file(s), ${steps.length} step(s)\n`);
  for (const f of changed) process.stdout.write(`  changed ${f}\n`);
  const docOnly = docOnlyReason(changed, steps);
  if (steps.length === 0 && docOnly) {
    process.stdout.write(`verify: NOTHING TO VERIFY (${docOnly})\n`);
    return 0;
  }
  // An OK over zero steps would read as a verified unit while nothing ran.
  if (steps.length === 0) {
    process.stderr.write(`${vacuousLine(changed)}\n`);
    return 1;
  }
  if (argv.includes('--dry-run')) {
    for (const s of steps) process.stdout.write(`  plan ${s.label}\n`);
    return 0;
  }
  const gitDir = gitIn(root, ['rev-parse', '--absolute-git-dir']).trim();
  const lock = lockFile(gitDir);
  const held = takeLock(gitDir, process.pid);
  if (held !== true) {
    process.stderr.write(
      `verify: REFUSED: another verify-changed (pid ${held}) is running in this tree; wait for it, never start a second copy (${lock})\n`
    );
    return 1;
  }
  try {
    const deadline = Date.now() + boundS * 1000;
    // The tree and base the floor is about to judge, read before it runs (review 638dea87.2): a commit made in the tree while the floor runs must not be written as judged.
    const judged = queueFloor ? floorReceipt(root, base) : undefined;
    if (queueFloor) {
      clearDeferral(gitDir);
      clearFloorReceipt(gitDir);
    }
    const lanes = new Set(steps.map(laneOf)).size;
    const commonDir = gitIn(root, [
      'rev-parse',
      '--path-format=absolute',
      '--git-common-dir',
    ]).trim();
    const durations = readGateDurations([root, path.dirname(commonDir)]);
    // The full output of every step, kept beside the lock (the entry log keeps only the tail of the run).
    const fullLog = path.join(gitDir, FULL_LOG_FILE);
    // tree-write: safe the git dir of the verified tree, which no gate reads as tree content
    fs.writeFileSync(fullLog, '');
    process.stdout.write(`verify: full output of every step: ${fullLog}\n`);
    process.stdout.write(`verify: ${steps.length} step(s) in ${lanes} lane(s), side by side\n`);
    const ran = await runLanes(
      steps,
      (step, after, expect) =>
        execute(step, root, changed, stepDeadline(Date.now(), deadline, after, expect), base, opts),
      (step, r) => {
        if (queueFloor && r.rc === 0 && !r.notFinished && r.deferred?.length) {
          const file = writeDeferral(gitDir, {
            lease: path.basename(gitDir),
            sha: gitIn(root, ['rev-parse', 'HEAD']).trim(),
            files: r.deferred,
            ciFull: r.ciFull === true,
            at: new Date().toISOString(),
          });
          process.stdout.write(
            `verify: ${r.deferred.length} test file(s) deferred to the batch gate, recorded in ${file}\n`
          );
        }
        const out = r.output ?? '';
        const block = `--- ${step.label.slice(0, 160)} (+${(r.startMs / 1000).toFixed(1)}s..+${(r.endMs / 1000).toFixed(1)}s rc=${r.rc})\n${out}${out && !out.endsWith('\n') ? '\n' : ''}`;
        process.stdout.write(block);
        // tree-write: safe the git dir of the verified tree, which no gate reads as tree content
        fs.appendFileSync(fullLog, block);
      },
      (step) => expectOf(step, durations)
    );
    const results: Result[] = ran.map((r, i) => ({
      ...r,
      label: steps[i].label,
      ms: r.endMs - r.startMs,
    }));
    for (const r of results) process.stdout.write(`${resultLine(r)}\n`);
    const sum = summarize(results, boundS, { changed, docOnly });
    process.stdout.write(`${sum.line}\n`);
    if (queueFloor && sum.rc === 0) {
      const receipt = receiptToWrite(judged, floorReceipt(root, base));
      if (receipt)
        process.stdout.write(
          `verify: floor receipt for tree ${receipt.tree.slice(0, 12)} over base ${receipt.base.slice(0, 12)} written to ${writeFloorReceipt(gitDir, receipt)}\n`
        );
      else
        process.stdout.write('verify: no floor receipt (main checkout or uncommitted changes)\n');
    }
    return sum.rc;
  } finally {
    releaseLock(gitDir);
  }
}

if (isEntryPoint(import.meta.filename))
  main(process.argv.slice(2), process.env[ROOT_ENV] || REPO_ROOT).then(
    (rc) => process.exit(rc),
    (err: unknown) => {
      process.stderr.write(`verify: ${(err as Error).stack ?? String(err)}\n`);
      process.exit(1);
    }
  );
