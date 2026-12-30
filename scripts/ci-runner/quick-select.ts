/**
 * `--quick` diff selection: a slow gate joins the quick lane when the change set since the last push touches it, and runs in the same pass as the fast gates.
 *
 * WHY. The quick lane deferred every `slow: true` gate unconditionally, so a slow gate whose own inputs had just changed was the one gate guaranteed not to judge them before the push. On 2026-10-01 that let a TS2322 reach CI through the deferred `check:types`.
 *
 * ONE PASS, NO BUDGET (agent/plans/PLAN-prepush-full-cpu.md part 2, operator ruling 2026-10-05). A 90 s p90 wall budget used to admit touched slow gates cheapest first and drop the rest as `budget` or `unpriced`, which made every pre-push two scheduler passes: the lane, then a `--only` run of each drop. The drops are gone; every touched slow gate is admitted, and the cores scheduler starts the long ones at t=0 so the fast gates fill around them.
 *
 * WHAT "TOUCHED" MEANS, in the inclusive direction on purpose (a false touch costs a gate's run; a missed one is a deferral nobody sees):
 *   1. any declared `paths` glob matches a changed file, or a changed file lies inside GLOBAL_INPUTS (input-hash.ts hashes those into every scoped gate, so a scoped gate, `lists`/`names` ones included, is touched by them; a whole-tree gate is left to rule 4). Under `ownGlobal` (`--narrow`) a runner file (`RUNNER_OWN_GLOBS`) is no such input: it touches the gates whose own paths or leaves reach it, the `RUNNER_MECHANISM_GATES`, and for a lock change the gates whose rows moved (finding #90ddbb41);
 *   2. a `leaves` entry that is a repo file changed, or any file it imports, followed transitively (TS/JS relative specifiers, Python `rediacc_ci.*` and relative imports). Command leaves (`tsc`, `biome`, `knip`) name no file and add nothing;
 *   3. package.json changed AND the gate's npm script text differs from the base, following `npm run <x>` references, which is how parity resolves a `run` to its leaves;
 *   1b. NAME-SHAPED INPUTS (PLAN-ciquick-cpu W2.4, input-hash.ts): a changed file lies anywhere under a `lists` directory ('' is the root), or matches a `names` glob, or the gate declares `refs` and the change set is not empty. The change set is a list of paths with no add/edit split, and a file deeper than a listed directory may sit in a NEW child directory, so any path under it counts: an edit is a false touch, a missed added child would be a deferral nobody sees;
 *   4. the gate declares NO `paths`, `lists` or `names` (input-hash.ts `isWholeTree`; `refs` alone does not scope a gate) and the change set is not empty: the `--changed` contract (select.ts), fail open on scope. Leaves name the gate's CODE, not what it reads: a corpus gate (prose style, python types, lint, the dist checks) reads files no leaf imports, so on 2026-10-01 a push that deleted files check:ci-prose-style scans passed this lane as "deferred, untouched" and CI went red on the stale baseline it left. Rules 1-3 still run first, because their reason is the more specific one to print.
 *
 * WHAT "THE LAST PUSH" MEANS: the merge-base of HEAD with the first ref that resolves among `@{push}`, `origin/<branch>`, `@{upstream}`, then `origin/main` (a branch never pushed has everything since main unpushed). `@{push}` and `@{upstream}` count only when they name THIS branch: on 2026-10-03 a push clone's branch tracked the already merged `origin/0930-1`, and the diff against that merge-base held 244 files. A tracking ref named for another branch is skipped and the skip is printed as a WARNING. The change set is that merge-base against the WORKTREE plus untracked files, since the quick lane judges the worktree. When none resolves, no slow gate is selected and the run SAYS so with the refs it tried: the quick lane is still the whole fast lane, so refusing it outright would punish a fresh clone for a question the fast gates do not need answered.
 *
 * THE TREE, THE ONE DROP LEFT: a slow gate that declares a tree write (`writesTree`, or a `tree:` claim in `mutex`) is not admitted in a shared checkout, and is named as dropped. A pre-push check that appends to a tracked ledger in a shared worktree changes the tree it is judging. In a clean, disposable clone (a `--receipt-out` outside the checkout, and an empty `git status` at selection) nobody else reads that tree, so a writer is admitted like any other gate.
 *
 * EVERY TOUCHED GATE THAT IS DROPPED reaches the push receipt as `droppedTouched`, with kind `tree` and the exact command that runs it. The push guard refuses while any of them lacks a passing entry in `droppedVerified`, which a `--only` run of that gate writes into the same receipt. In the push clone the list is `[]` by construction.
 */
import fs from 'node:fs';
import path from 'node:path';
import { GLOBAL_INPUTS, lockfileReachedBy } from './input-hash';

export interface SlowCandidate {
  readonly id: string;
  readonly run: string;
  readonly paths?: readonly string[];
  /** Directories whose listing the gate reads (GateSpec.lists). */
  readonly lists?: readonly string[];
  /** Globs whose matching names the gate reads (GateSpec.names). */
  readonly names?: readonly string[];
  /** Refs whose commit the gate reads (GateSpec.refs). */
  readonly refs?: readonly string[];
  readonly leaves: readonly string[];
  /** CI-only (GateSpec.ciOnly): never touched, so never admitted to the quick lane and never recorded as dropped. */
  readonly ciOnly?: string;
}

export interface Touch {
  readonly id: string;
  /** Human reason: the first changed file and how it reached the gate. */
  readonly why: string;
}

/** `npm run <id>` with nothing else, the shape of every manifest `run`. */
function npmScriptOf(run: string): string | undefined {
  return /^npm run (\S+)$/.exec(run.trim())?.[1];
}

/** The script text of `id` and of every `npm run <x>` it reaches, joined in visit order. Undefined when `id` is absent. */
export function scriptClosure(
  scripts: Readonly<Record<string, string>>,
  id: string
): string | undefined {
  if (scripts[id] === undefined) return undefined;
  const seen = new Set<string>();
  const out: string[] = [];
  const visit = (name: string): void => {
    if (seen.has(name)) return;
    seen.add(name);
    const body = scripts[name];
    if (body === undefined) {
      out.push(`${name}=<absent>`);
      return;
    }
    out.push(`${name}=${body}`);
    for (const m of body.matchAll(/npm run (?:-s |--silent )?([\w:.-]+)/g)) visit(m[1]);
  };
  visit(id);
  return out.join('\n');
}

const TS_EXT = ['.ts', '.tsx', '.mts', '.cts', '.js', '.mjs', '.cjs'];

function resolveTs(root: string, fromFile: string, spec: string): string | undefined {
  const base = path.posix.normalize(path.posix.join(path.posix.dirname(fromFile), spec));
  const stem = base.replace(/\.(m|c)?js$/, '');
  const tries = [base, ...TS_EXT.map((e) => stem + e), ...TS_EXT.map((e) => `${base}/index${e}`)];
  return tries.find(
    (t) => fs.existsSync(path.join(root, t)) && fs.statSync(path.join(root, t)).isFile()
  );
}

function resolvePy(root: string, fromFile: string, mod: string): string[] {
  const out: string[] = [];
  let parts: string[];
  if (mod.startsWith('.')) {
    const dots = /^\.+/.exec(mod)?.[0].length ?? 1;
    let dir = path.posix.dirname(fromFile);
    for (let i = 1; i < dots; i += 1) dir = path.posix.dirname(dir);
    parts = [dir, ...mod.slice(dots).split('.').filter(Boolean)];
  } else if (mod.startsWith('rediacc_ci')) {
    parts = ['.ci', ...mod.split('.')];
  } else {
    return out;
  }
  const p = parts.join('/');
  for (const t of [`${p}.py`, `${p}/__init__.py`]) {
    if (fs.existsSync(path.join(root, t))) out.push(t);
  }
  return out;
}

/** The repo files a TS module's source `text` imports directly through a relative specifier (one hop, `import type` included: a static over-approximation of what tsx loads), resolved against the tree at `root`. Empty for any other file kind. */
export function tsImportsOfText(root: string, file: string, text: string): string[] {
  if (!/\.(m|c)?[jt]sx?$/.test(file)) return [];
  const specs = [
    ...text.matchAll(/(?:import|export)\s[^'"`;]*?from\s*['"](\.{1,2}\/[^'"]+)['"]/g),
    ...text.matchAll(/(?:import|require)\s*\(\s*['"](\.{1,2}\/[^'"]+)['"]\s*\)/g),
    ...text.matchAll(/^\s*import\s+['"](\.{1,2}\/[^'"]+)['"]/gm),
  ].map((m) => m[1]);
  const out = new Set<string>();
  for (const sp of specs) {
    const hit = resolveTs(root, file, sp);
    if (hit !== undefined) out.add(hit);
  }
  return [...out];
}

/** The repo files a Python module's source `text` imports (one hop): relative imports and those of the rediacc_ci package, resolved against the tree at `root`. An import list in parentheses is read when it stands on one line. Empty for any other file kind. */
export function pyImportsOfText(root: string, file: string, text: string): string[] {
  if (!file.endsWith('.py')) return [];
  const out = new Set<string>();
  for (const m of text.matchAll(
    /^\s*from\s+(\.+[\w.]*|rediacc_ci[\w.]*)\s+import\s+([\w, ()]+)/gm
  )) {
    const mod = m[1];
    for (const hit of resolvePy(root, file, mod)) out.add(hit);
    // `from rediacc_ci.quality import foo` may name a MODULE foo, not a symbol.
    for (const name of m[2]
      .replace(/[()]/g, '')
      .split(',')
      .map((s) => s.trim().split(/\s+/)[0])) {
      if (name === '') continue;
      const sub = mod.endsWith('.') ? `${mod}${name}` : `${mod}.${name}`;
      for (const hit of resolvePy(root, file, sub)) out.add(hit);
    }
  }
  for (const m of text.matchAll(/^\s*import\s+(rediacc_ci[\w.]*)/gm))
    for (const hit of resolvePy(root, file, m[1])) out.add(hit);
  return [...out];
}

/**
 * The repo files a gate's file leaves reach through imports, leaves included. Bounded by `cap` so a pathological graph cannot stall the lane; hitting the cap is reported by the caller as a touch on the leaf itself, which is the inclusive answer.
 */
export function leafClosure(
  root: string,
  leaves: readonly string[],
  cap = 4000
): { files: Set<string>; capped: boolean } {
  const files = new Set<string>();
  const queue = leaves.filter((l) => {
    const abs = path.join(root, l);
    return !path.isAbsolute(l) && fs.existsSync(abs) && fs.statSync(abs).isFile();
  });
  while (queue.length > 0) {
    const file = queue.shift() as string;
    if (files.has(file)) continue;
    files.add(file);
    if (files.size >= cap) return { files, capped: true };
    let text: string;
    try {
      text = fs.readFileSync(path.join(root, file), 'utf-8');
    } catch {
      continue;
    }
    if (/\.(m|c)?[jt]sx?$/.test(file)) {
      const specs = [
        ...text.matchAll(/(?:import|export)\s[^'"`;]*?from\s*['"](\.{1,2}\/[^'"]+)['"]/g),
        ...text.matchAll(/(?:import|require)\s*\(\s*['"](\.{1,2}\/[^'"]+)['"]\s*\)/g),
        ...text.matchAll(/^\s*import\s+['"](\.{1,2}\/[^'"]+)['"]/gm),
      ].map((m) => m[1]);
      for (const s of specs) {
        const hit = resolveTs(root, file, s);
        if (hit !== undefined && !files.has(hit)) queue.push(hit);
      }
    } else if (file.endsWith('.py')) {
      for (const hit of pyImportsOfText(root, file, text)) if (!files.has(hit)) queue.push(hit);
    }
  }
  return { files, capped: false };
}

/** The GLOBAL_INPUTS a narrow reading scopes to the gates that declare them (`ownGlobal`): the runner's own sources and its lock. The root lockfiles, the toolchain pin and pyproject.toml stay wide, since a dependency or toolchain bump can move what any gate does. */
export const RUNNER_OWN_GLOBS: readonly string[] = ['scripts/ci-runner/**'];
/** The gates lock, whose rows a narrow reading diffs (`lockRowsChanged`). */
export const LOCK_FILE = 'scripts/ci-runner/gates.lock.json';
/** The gates that judge how gates are selected and run, selected by any runner change under `ownGlobal`: the runner's selftests, the gate contract, and gen-gates (the lock against the manifest, and check-ci-parity). */
export const RUNNER_MECHANISM_GATES: readonly string[] = [
  'check:ci-runner-selftest',
  'check:ci-gate-contract',
  'check:ci-gen-gates',
];

/** The gate ids whose rows differ between two texts of gates.lock.json: changed, added or removed, in first-seen order (after, then the removed ones). Undefined when either side is missing, unparseable or not an array of rows, which the caller reads as "every scoped gate" and says so. */
export function lockRowsChanged(
  before: string | undefined,
  after: string | undefined
): string[] | undefined {
  const rows = (text: string | undefined): Map<string, string> | undefined => {
    if (text === undefined) return undefined;
    let doc: unknown;
    try {
      doc = JSON.parse(text);
    } catch {
      return undefined;
    }
    if (!Array.isArray(doc)) return undefined;
    const out = new Map<string, string>();
    for (const row of doc) {
      const id = (row as { id?: unknown } | null)?.id;
      if (typeof id !== 'string') return undefined;
      out.set(id, JSON.stringify(row));
    }
    return out;
  };
  const a = rows(before);
  const b = rows(after);
  if (a === undefined || b === undefined) return undefined;
  const ids = [...b.keys()].filter((id) => a.get(id) !== b.get(id));
  for (const id of a.keys()) if (!b.has(id)) ids.push(id);
  return ids;
}

/** The own scope of GLOBAL_INPUTS (finding #90ddbb41): a changed file matching `globs` selects only the gates whose own paths or leaves reach it, the `mechanism` gates, and, when the lock changed, the gates `lockRows` names (every scoped gate when `lockRows` is undefined). */
export interface OwnGlobal {
  readonly globs: readonly string[];
  readonly mechanism: readonly string[];
  readonly lockRows: readonly string[] | undefined;
}

export interface TouchInputs {
  readonly root: string;
  readonly changed: readonly string[];
  readonly matches: (file: string, globs: readonly string[]) => boolean;
  /** package.json scripts now and at the base; base undefined when it could not be read, which counts every npm script as changed if package.json changed. */
  readonly scriptsNow: Readonly<Record<string, string>>;
  readonly scriptsBase: Readonly<Record<string, string>> | undefined;
  /** Rule 4, the whole-tree fail-open: a gate with no `paths` is touched by any change. Default true (the `--quick` lane must not drop a gate it cannot place); `--narrow` passes false, since it would otherwise select every path-less gate on any edit. */
  readonly failOpen?: boolean;
  /** The own scope of GLOBAL_INPUTS (`OwnGlobal`): `--narrow` passes it, so a runner file runs the gates that declare it and the mechanism gates rather than every scoped gate. Absent (the `--quick` lane), every GLOBAL_INPUTS file touches every scoped gate, as the input hash does. */
  readonly ownGlobal?: OwnGlobal;
}

/** The first changed file a candidate's `lists`, `names` or `refs` reaches, with the reason, or undefined (rule 1b). */
function nameTouch(
  c: SlowCandidate,
  changed: readonly string[],
  matches: TouchInputs['matches']
): string | undefined {
  for (const d of c.lists ?? []) {
    const hit = changed.find((f) => d === '' || f.startsWith(`${d}/`));
    if (hit !== undefined)
      return `${hit} lies under the listed directory '${d}' (a child may have been added or removed)`;
  }
  if ((c.names ?? []).length > 0) {
    const hit = changed.find((f) => matches(f, c.names ?? []));
    if (hit !== undefined) return `${hit} matches its names`;
  }
  if ((c.refs ?? []).length > 0 && changed.length > 0)
    return `it reads refs ${(c.refs ?? []).join(', ')}, and ${changed.length} change(s) since the last push may have moved them`;
  return undefined;
}

/** No `paths` (an empty list counts as none), `lists` or `names`: the gate reads the whole tree, the same test as input-hash.ts `isWholeTree`, so a gate the hash reads whole is selected by any change. */
function readsWholeTree(c: SlowCandidate): boolean {
  return (
    (c.paths ?? []).length === 0 && (c.lists ?? []).length === 0 && (c.names ?? []).length === 0
  );
}

/** Which candidates the change set touches, each with the reason. Order follows `candidates`. */
export function touchedSlow(candidates: readonly SlowCandidate[], input: TouchInputs): Touch[] {
  const changed = new Set(input.changed);
  const pkgChanged = changed.has('package.json');
  const touches: Touch[] = [];
  for (const c of candidates) {
    if (c.ciOnly !== undefined) continue;
    if (c.paths !== undefined) {
      const hit = input.changed.find((f) => input.matches(f, c.paths ?? []));
      if (hit !== undefined) {
        touches.push({ id: c.id, why: `${hit} matches its paths` });
        continue;
      }
    }
    const own = input.ownGlobal;
    const ownHit =
      own === undefined ? undefined : input.changed.find((f) => input.matches(f, own.globs));
    if (own !== undefined && ownHit !== undefined) {
      if (own.mechanism.includes(c.id)) {
        touches.push({
          id: c.id,
          why: `${ownHit} is a runner file, and this gate judges how gates are selected and run`,
        });
        continue;
      }
      if (
        changed.has(LOCK_FILE) &&
        (own.lockRows === undefined ? !readsWholeTree(c) : own.lockRows.includes(c.id))
      ) {
        touches.push({
          id: c.id,
          why:
            own.lockRows === undefined
              ? `${LOCK_FILE} changed and its rows could not be compared with the base, so every scoped gate counts (the wide fallback)`
              : `its row in ${LOCK_FILE} changed`,
        });
        continue;
      }
    }
    if (!readsWholeTree(c)) {
      // Under `ownGlobal` a file its globs match is no wide input: it reached this gate above, or reaches it through the gate's own paths or leaves.
      const globalHit = input.changed.find(
        (f) =>
          input.matches(f, GLOBAL_INPUTS) && !(own !== undefined && input.matches(f, own.globs))
      );
      if (globalHit !== undefined) {
        touches.push({
          id: c.id,
          why: `${globalHit} is a GLOBAL_INPUTS file every scoped gate hashes`,
        });
        continue;
      }
      // K8: a nested workspace lockfile is hashed into the gates whose paths or leaves reach its directory (input-hash.ts lockfileReachedBy), so a change to it touches exactly those.
      const lockHit = input.changed.find((f) => lockfileReachedBy(f, c.paths ?? [], c.leaves));
      if (lockHit !== undefined) {
        touches.push({
          id: c.id,
          why: `${lockHit} is a workspace lockfile its paths or leaves reach`,
        });
        continue;
      }
    }
    const named = nameTouch(c, input.changed, input.matches);
    if (named !== undefined) {
      touches.push({ id: c.id, why: named });
      continue;
    }
    const closure = leafClosure(input.root, c.leaves);
    const leafHit = [...closure.files].find((f) => changed.has(f));
    if (leafHit !== undefined) {
      const direct = c.leaves.includes(leafHit);
      touches.push({
        id: c.id,
        why: `${leafHit} ${direct ? 'is a leaf' : 'is imported by a leaf'}`,
      });
      continue;
    }
    if (closure.capped) {
      touches.push({
        id: c.id,
        why: 'its leaf import graph exceeded the walk cap, counted as touched',
      });
      continue;
    }
    const script = npmScriptOf(c.run);
    if (pkgChanged && script !== undefined) {
      const now = scriptClosure(input.scriptsNow, script);
      const before =
        input.scriptsBase === undefined ? undefined : scriptClosure(input.scriptsBase, script);
      if (input.scriptsBase === undefined || now !== before) {
        touches.push({ id: c.id, why: `its npm script '${script}' changed in package.json` });
        continue;
      }
    }
    if (input.failOpen !== false && readsWholeTree(c) && input.changed.length > 0) {
      touches.push({
        id: c.id,
        why: 'it declares no paths, so any change may reach what it reads (the --changed fail-open rule)',
      });
    }
  }
  return touches;
}

/** Why a touched candidate left the lane. One kind remains: a tree writer outside a disposable clone, refused at any price. */
export type DropKind = 'tree';

export interface Dropped {
  readonly id: string;
  readonly reason: string;
  readonly kind: DropKind;
}

interface AdmitVerdict {
  readonly admitted: readonly string[];
  readonly dropped: readonly Dropped[];
}

/**
 * Every touched candidate is admitted unless `refuse` names a reason it cannot run here; a refused one is dropped BY NAME with that reason, in the order touched.
 */
export function admitTouched(
  touched: readonly string[],
  refuse: (id: string) => string | undefined
): AdmitVerdict {
  const admitted: string[] = [];
  const dropped: Dropped[] = [];
  for (const id of touched) {
    const refusal = refuse(id);
    if (refusal === undefined) admitted.push(id);
    else dropped.push({ id, reason: refusal, kind: 'tree' });
  }
  return { admitted, dropped };
}

export interface BaseResolution {
  readonly ref?: string;
  readonly via?: string;
  readonly mergeBase?: string;
  readonly tried: readonly string[];
  /** Tracking refs skipped because they name another branch, one sentence each. Empty when none was skipped. */
  readonly warnings: readonly string[];
}

/** `origin/0930-1` -> `0930-1`: the branch a tracking ref names, remote prefix stripped. */
function branchOfRef(name: string): string {
  const slash = name.indexOf('/');
  return slash < 0 ? name : name.slice(slash + 1);
}

/** `git` answers stdout trimmed, or undefined on any failure. */
export function resolvePushBase(
  git: (args: readonly string[]) => string | undefined,
  branch: string | undefined
): BaseResolution {
  const named = branch !== undefined && branch !== '';
  const candidates: [string, string][] = [['@{push}', '@{push}']];
  if (named) candidates.push([`origin/${branch}`, 'origin/<branch>']);
  candidates.push(['@{upstream}', '@{upstream}']);
  candidates.push(['origin/main', 'origin/main (never pushed: everything since main)']);
  const tried: string[] = [];
  // A tracking ref named for ANOTHER branch is not this branch's last push (2026-10-03: an upstream of origin/0930-1, already merged, widened the diff to 244 files). Judged up front, so the skip is reported even when origin/<branch> wins first.
  const warnings: string[] = [];
  const foreign = new Set<string>();
  for (const ref of ['@{push}', '@{upstream}']) {
    if (git(['rev-parse', '--verify', '--quiet', `${ref}^{commit}`]) === undefined) continue;
    const name = git(['rev-parse', '--abbrev-ref', ref]) ?? ref;
    if (named && branchOfRef(name) === branch) continue;
    foreign.add(ref);
    if (!warnings.some((w) => w.includes(` is ${name},`)))
      warnings.push(`${ref} is ${name}, not origin/${named ? branch : '<branch>'}; ignored`);
  }
  for (const [ref, via] of candidates) {
    tried.push(ref);
    if (foreign.has(ref)) continue;
    if (git(['rev-parse', '--verify', '--quiet', `${ref}^{commit}`]) === undefined) continue;
    const name = ref.startsWith('@') ? (git(['rev-parse', '--abbrev-ref', ref]) ?? ref) : ref;
    const mergeBase = git(['merge-base', 'HEAD', ref]);
    if (mergeBase === undefined || mergeBase === '') continue;
    return { ref: name, via, mergeBase, tried, warnings };
  }
  return { tried, warnings };
}

/** The selftest, run from `run.ts --selftest`. Fixtures only; nothing here reads the real tree except a temp directory it creates. */
export function quickSelectSelftest(
  tmpRoot: string,
  matches: (file: string, globs: readonly string[]) => boolean
): { failures: string[]; assertions: number } {
  const failures: string[] = [];
  let assertions = 0;
  const check = (cond: boolean, message: string): void => {
    assertions += 1;
    if (!cond) failures.push(message);
  };
  // tree-write: safe the only caller passes os.tmpdir(), so the fixture lives outside the repository
  const root = fs.mkdtempSync(path.join(tmpRoot, 'quick-select-'));
  try {
    fs.mkdirSync(path.join(root, 'g', 'lib'), { recursive: true });
    fs.mkdirSync(path.join(root, '.ci', 'rediacc_ci', 'quality'), { recursive: true });
    fs.writeFileSync(
      path.join(root, 'g', 'touched.ts'),
      "import { x } from './lib/helper';\nexport const y = x;\n"
    );
    fs.writeFileSync(path.join(root, 'g', 'lib', 'helper.ts'), 'export const x = 1;\n');
    fs.writeFileSync(path.join(root, 'g', 'untouched.ts'), 'export const z = 2;\n');
    fs.writeFileSync(path.join(root, '.ci', 'rediacc_ci', '__init__.py'), '');
    fs.writeFileSync(path.join(root, '.ci', 'rediacc_ci', 'quality', '__init__.py'), '');
    fs.writeFileSync(path.join(root, '.ci', 'rediacc_ci', 'quality', 'core.py'), 'X = 1\n');
    fs.writeFileSync(path.join(root, '.ci', 'gate.py'), 'from rediacc_ci.quality import core\n');
    const cands: SlowCandidate[] = [
      // Every leaf-tracked fixture DECLARES paths: rule 4 selects a gate without them on any change, which would mask the leaf rules this selftest proves.
      {
        id: 'slow:touched',
        run: 'npm run slow:touched',
        paths: ['src/**'],
        leaves: ['g/touched.ts', 'tsc'],
      },
      {
        id: 'slow:untouched',
        run: 'npm run slow:untouched',
        paths: ['other/**'],
        leaves: ['g/untouched.ts'],
      },
      { id: 'slow:paths', run: 'npm run slow:paths', paths: ['docs/**'], leaves: ['biome'] },
      { id: 'slow:py', run: 'npm run slow:py', paths: ['py/**'], leaves: ['.ci/gate.py'] },
    ];
    const corpus: SlowCandidate = {
      id: 'slow:corpus',
      run: 'npm run slow:corpus',
      leaves: ['g/untouched.ts'],
    };
    const scripts = { 'slow:touched': 'a', 'slow:untouched': 'b && npm run inner', inner: 'c' };
    const pick = (
      changed: string[],
      m = matches,
      base: Record<string, string> | undefined = scripts
    ): string[] =>
      touchedSlow(cands, { root, changed, matches: m, scriptsNow: scripts, scriptsBase: base }).map(
        (t) => t.id
      );

    // A TOUCHED slow gate is selected and an UNTOUCHED one stays deferred.
    const direct = pick(['g/touched.ts']);
    // A CI-only gate is never touched, even when its own leaf changed, so the quick lane neither runs it nor records it as dropped.
    const ciOnlyPick = touchedSlow(
      [{ ...cands[0], id: 'slow:ci-only', ciOnly: 'fixture: CI runs it in its own job' }],
      {
        root,
        changed: ['g/touched.ts', 'src/a.ts'],
        matches,
        scriptsNow: scripts,
        scriptsBase: scripts,
      }
    );
    check(
      ciOnlyPick.length === 0,
      'a ciOnly slow gate must never be touched, even by its own leaf'
    );
    check(direct.includes('slow:touched'), 'a slow gate whose leaf changed must be selected');
    check(!direct.includes('slow:untouched'), 'a slow gate nothing touched must stay deferred');
    // Through an import, and through a Python module named in `from pkg import module`.
    check(
      pick(['g/lib/helper.ts']).join() === 'slow:touched',
      'a change to a file a leaf imports must select it'
    );
    check(
      pick(['.ci/rediacc_ci/quality/core.py']).join() === 'slow:py',
      'a change to a Python module a leaf imports must select it'
    );
    check(pick(['docs/a.md']).join() === 'slow:paths', 'a declared paths glob must still select');
    // RULE 1, GLOBAL_INPUTS: input-hash.ts hashes them into every scoped gate, so a change inside them touches every scoped gate (the twin of select.ts globalTouched, review 9a666914.1).
    const globalPick = pick(['scripts/ci-runner/manifest.ts']);
    check(
      ['slow:touched', 'slow:untouched', 'slow:paths', 'slow:py'].every((id) =>
        globalPick.includes(id)
      ),
      `a change inside GLOBAL_INPUTS must select every path-scoped slow gate, got ${globalPick.join(',')}`
    );
    const globalNamed = touchedSlow(
      [{ id: 'slow:listed', run: 'npm run slow:listed', lists: ['cfg'], leaves: [] }],
      {
        root,
        changed: ['uv.lock'],
        matches,
        scriptsNow: scripts,
        scriptsBase: scripts,
        failOpen: false,
      }
    );
    // K8 (review 6f1df5d5.2): a nested workspace lockfile touches exactly the gates whose paths or leaves reach its directory.
    check(
      pick(['g/package-lock.json']).join() === 'slow:touched,slow:untouched' &&
        pick(['other/package-lock.json']).join() === 'slow:untouched',
      'a nested lockfile must select the gates whose leaf files (g/) or paths (other/) reach its directory, and only those'
    );
    check(
      pick(['zz/package-lock.json']).length === 0,
      'CONTROL: a nested lockfile no paths glob and no leaf reaches selects no path-scoped slow gate'
    );
    check(
      globalNamed.length === 1,
      'a change inside GLOBAL_INPUTS must select a lists-scoped gate with no paths, under --narrow too'
    );
    // THE OWN SCOPE (`ownGlobal`, what --narrow passes, finding #90ddbb41): a runner file counts only for the gates that declare it, plus the mechanism gates; a lock change adds the gates whose rows moved.
    const runnerCands: SlowCandidate[] = [
      ...cands,
      {
        id: 'slow:declares',
        run: 'npm run slow:declares',
        paths: ['scripts/ci-runner/**'],
        leaves: [],
      },
      { id: 'slow:mech', run: 'npm run slow:mech', leaves: [] },
    ];
    const ownPick = (changed: string[], lockRows?: readonly string[]): string[] =>
      touchedSlow(runnerCands, {
        root,
        changed,
        matches,
        scriptsNow: scripts,
        scriptsBase: scripts,
        failOpen: false,
        ownGlobal: { globs: RUNNER_OWN_GLOBS, mechanism: ['slow:mech'], lockRows },
      }).map((t) => t.id);
    check(
      ownPick(['scripts/ci-runner/trace-ledger.ts']).join() === 'slow:declares,slow:mech',
      `under ownGlobal a runner file must select only the gates that declare it and the mechanism gates, got ${ownPick(['scripts/ci-runner/trace-ledger.ts']).join(',')}`
    );
    check(
      ownPick([LOCK_FILE], ['slow:paths']).join() === 'slow:paths,slow:declares,slow:mech',
      `under ownGlobal a lock change must add exactly the gates whose rows moved, got ${ownPick([LOCK_FILE], ['slow:paths']).join(',')}`
    );
    const blindLock = ownPick([LOCK_FILE], undefined);
    check(
      [
        'slow:touched',
        'slow:untouched',
        'slow:paths',
        'slow:py',
        'slow:declares',
        'slow:mech',
      ].every((id) => blindLock.includes(id)),
      `CONTROL: a lock change whose rows cannot be compared must fall back to every scoped gate, got ${blindLock.join(',')}`
    );
    check(
      ownPick(['uv.lock']).join() ===
        'slow:touched,slow:untouched,slow:paths,slow:py,slow:declares',
      `CONTROL: a root lockfile stays a wide input under ownGlobal (a dependency can move any gate), got ${ownPick(['uv.lock']).join(',')}`
    );
    check(
      ownPick(['g/touched.ts']).join() === 'slow:touched',
      'CONTROL: under ownGlobal a gate leaf change still selects its gate, and nothing runner-shaped'
    );
    check(
      ownPick(['docs/a.md']).join() === 'slow:paths',
      'CONTROL: under ownGlobal a docs change selects only its paths gate'
    );
    check(
      lockRowsChanged(
        JSON.stringify([{ id: 'a', paths: ['x'] }, { id: 'b' }, { id: 'c' }]),
        JSON.stringify([{ id: 'a', paths: ['y'] }, { id: 'b' }, { id: 'd' }])
      )?.join() === 'a,d,c',
      'lockRowsChanged must name a changed row, a removed row and an added row, and no unchanged one'
    );
    check(
      lockRowsChanged(undefined, '[]') === undefined &&
        lockRowsChanged('[]', '{ nope') === undefined &&
        lockRowsChanged('{}', '[]') === undefined,
      'CONTROL: an unreadable or non-array lock side gives undefined (the wide fallback), never an empty diff'
    );
    check(
      touchedSlow([corpus], {
        root,
        changed: ['uv.lock'],
        matches,
        scriptsNow: scripts,
        scriptsBase: scripts,
        failOpen: false,
      }).length === 0,
      'CONTROL: under failOpen false a whole-tree gate is not selected by a GLOBAL_INPUTS change (it is no scoped gate)'
    );
    // The npm script half, both directions.
    check(
      pick(['package.json'], matches, { ...scripts, inner: 'c-old' }).join() === 'slow:untouched',
      'a changed npm script reached through `npm run` must select its gate, and only that gate'
    );
    check(
      pick(['package.json']).length === 0,
      'CONTROL: package.json changed elsewhere must select nothing'
    );

    // CONTROL, THE MUTANT: a selector that ignores the diff. If this fixture could not tell it apart from the real one, the two assertions above would pass on a broken selector.
    const mutant = pick(['g/touched.ts'], () => true);
    check(
      mutant.includes('slow:paths'),
      'CONTROL: under a matcher that ignores the diff the untouched path-scoped gate must be selected, or the fixture cannot see a broken selector'
    );
    check(pick([]).length === 0, 'CONTROL: an empty change set must select no slow gate');

    // RULE 4: a gate that declares no paths is selected by a change no leaf reaches (its corpus), and an empty change set still selects nothing.
    const withCorpus = (changed: string[]): string[] =>
      touchedSlow([corpus], {
        root,
        changed,
        matches,
        scriptsNow: scripts,
        scriptsBase: scripts,
      }).map((t) => t.id);
    check(
      withCorpus(['docs/deleted.md']).join() === 'slow:corpus',
      'a slow gate that declares no paths must be selected by any change (the --changed fail-open rule)'
    );
    check(
      touchedSlow(
        [{ id: 'slow:emptypaths', run: 'npm run slow:emptypaths', paths: [], leaves: [] }],
        {
          root,
          changed: ['docs/deleted.md'],
          matches,
          scriptsNow: scripts,
          scriptsBase: scripts,
        }
      ).length === 1,
      'a gate declaring `paths: []` reads the whole tree in input-hash.ts, so any change must select it here too'
    );
    check(
      withCorpus([]).length === 0,
      'CONTROL: an empty change set must not select a gate without paths'
    );

    // RULE 1b (W2.4): lists, names, refs. Each fixture declares no paths, so rule 4 would select it on any change if it still counted the gate as whole-tree: the unrelated-change controls prove it does not.
    const nameCands: SlowCandidate[] = [
      { id: 'slow:lists', run: 'npm run slow:lists', lists: ['cfg'], leaves: ['g/untouched.ts'] },
      { id: 'slow:root', run: 'npm run slow:root', lists: [''], leaves: ['g/untouched.ts'] },
      {
        id: 'slow:names',
        run: 'npm run slow:names',
        names: ['tpl/*.md'],
        leaves: ['g/untouched.ts'],
      },
      {
        id: 'slow:refs',
        run: 'npm run slow:refs',
        paths: ['refdocs/**'],
        refs: ['HEAD'],
        leaves: ['g/untouched.ts'],
      },
    ];
    const pickNamed = (changed: string[]): string[] =>
      touchedSlow(nameCands, {
        root,
        changed,
        matches,
        scriptsNow: scripts,
        scriptsBase: scripts,
      }).map((t) => t.id);
    check(
      pickNamed(['cfg/new-child.json']).includes('slow:lists'),
      'a child added to a listed directory must select the lists gate'
    );
    check(
      pickNamed(['cfg/sub/new.json']).includes('slow:lists'),
      'a file below a listed directory (possibly in a new child directory) must select the lists gate'
    );
    check(
      !pickNamed(['cfgx/a.json']).includes('slow:lists') &&
        !pickNamed(['other/x.ts']).includes('slow:lists'),
      'CONTROL: a change outside the listed directory (cfgx/ is not cfg/) must not select the lists gate'
    );
    check(
      pickNamed(['anything.txt']).includes('slow:root'),
      "lists: [''] lists the root, so any change selects it"
    );
    check(
      pickNamed(['tpl/new.md']).includes('slow:names') &&
        !pickNamed(['tpl/deep/x.md']).includes('slow:names'),
      'a names glob match selects; a path the glob does not match does not'
    );
    check(
      pickNamed(['x.txt']).includes('slow:refs') &&
        touchedSlow([nameCands[3]], {
          root,
          changed: [],
          matches,
          scriptsNow: scripts,
          scriptsBase: scripts,
        }).length === 0,
      'a refs gate is selected by any change and, CONTROL, not by an empty change set'
    );

    // ONE PASS: every touched candidate is admitted whatever it would cost, and a refused one is dropped BY NAME with kind tree. The control admits the same set with no refusal, so the drop is about the refusal and not about the candidate.
    const v = admitTouched(['dear', 'cheap', 'huge'], () => undefined);
    check(
      v.admitted.join() === 'dear,cheap,huge' && v.dropped.length === 0,
      `every touched candidate must be admitted, admitted ${v.admitted.join()}, dropped ${v.dropped.map((d) => d.id).join()}`
    );
    const refused = admitTouched(['cheap', 'dear'], (id) =>
      id === 'cheap' ? 'writes the tracked tree' : undefined
    );
    check(
      refused.admitted.join() === 'dear' &&
        refused.dropped.length === 1 &&
        refused.dropped[0]?.id === 'cheap' &&
        refused.dropped[0]?.reason === 'writes the tracked tree' &&
        refused.dropped[0]?.kind === 'tree',
      `a refused candidate must be dropped BY NAME with its reason and kind tree, got ${JSON.stringify(refused)}`
    );

    // THE BASE: ordered fallback, and unresolved names what it tried.
    const answers = (ok: Record<string, string>) => (args: readonly string[]) => {
      if (args[0] === 'rev-parse' && args[1] === '--verify')
        return ok[args[3].replace('^{commit}', '')];
      if (args[0] === 'merge-base') return ok[args[2]] === undefined ? undefined : `mb-${args[2]}`;
      if (args[0] === 'rev-parse' && args[1] === '--abbrev-ref')
        return ok[`name:${args[2]}`] ?? 'origin/b';
      return undefined;
    };
    check(
      resolvePushBase(answers({ '@{push}': 'x', 'origin/main': 'y' }), 'b').via === '@{push}',
      '@{push} must win when it resolves'
    );
    check(
      resolvePushBase(answers({ 'origin/main': 'y' }), 'b').mergeBase === 'mb-origin/main',
      'with no upstream the base must fall back to origin/main'
    );
    // AN UPSTREAM NAMED FOR ANOTHER BRANCH is skipped and said, whether origin/<branch> exists or only origin/main does.
    const foreign = resolvePushBase(
      answers({
        '@{upstream}': 'x',
        'name:@{upstream}': 'origin/0930-1',
        'origin/b': 'z',
        'origin/main': 'y',
      }),
      'b'
    );
    check(
      foreign.via === 'origin/<branch>' &&
        foreign.warnings.some((w) => w.includes('origin/0930-1')),
      `an upstream named for another branch must lose to origin/<branch>, with a warning naming it; got ${foreign.via} ${foreign.warnings.join('; ')}`
    );
    const foreignOnly = resolvePushBase(
      answers({ '@{upstream}': 'x', 'name:@{upstream}': 'origin/0930-1', 'origin/main': 'y' }),
      'b'
    );
    check(
      foreignOnly.ref === 'origin/main' &&
        foreignOnly.warnings.some((w) => w.includes('origin/0930-1')),
      `with no origin/<branch>, a foreign upstream must fall to origin/main with the same warning; got ${foreignOnly.ref}`
    );
    const own = resolvePushBase(
      answers({ '@{upstream}': 'x', 'name:@{upstream}': 'origin/b', 'origin/main': 'y' }),
      'b'
    );
    check(
      own.via === '@{upstream}' && own.warnings.length === 0,
      `CONTROL: an upstream named origin/<branch> must win with no warning; got ${own.via} ${own.warnings.join('; ')}`
    );
    const none = resolvePushBase(answers({}), 'b');
    check(
      none.mergeBase === undefined && none.tried.length === 4,
      'with nothing resolvable the base must be undefined and name all four refs tried'
    );
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
  return { failures, assertions };
}
