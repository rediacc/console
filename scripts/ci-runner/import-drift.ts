/**
 * import-drift: which traced gates have a stale recorded trace because a declared TS module gained an import its inputs do not name.
 *
 * WHY. trace-honest `--quick` re-traced only a gate whose lock entry or leaf closure changed. A change to a DECLARED module (a barrel gaining re-exports, a script importing a new helper) widens what the gate reads without touching either, so the gate's recorded `paths` went stale and carry stayed unsound until a by-hand rotation (2026-12-06: `check:ci-account-raw-keys` lacked 28 shared/src files; a sweep of the estate found dozens more).
 *
 * HOW. Static and cheap, no strace: each traced gate's ledger row names the tree it was traced at. The declared TS files that changed between that tree and HEAD (plus the dirty tree) are read at both ends, and an import they GAINED that the gate's `paths`, GLOBAL_INPUTS and leaf closure do not cover selects the gate for a real re-trace. Only a gained import counts, and the strace judge, not this file, decides pass or fail, so an over-approximation (an `import type`) costs one trace and never raises a false finding. Blind to a bare-package import and to a read made outside a module; the traced rotation stays the full judge. A tree missing from the clone (shallow checkout) answers null.
 */
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { GLOBAL_INPUTS, globStaticPrefix, matchGlob } from './input-hash.js';
import { leafClosure, tsImportsOfText } from './quick-select.js';
import type { LockEntry } from './trace-judge.js';

const byteOrder = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);

/** For each (gate, ledger tree) row, the imports its declared modules gained since that tree and its inputs do not cover; null for a tree missing from the clone. */
export type NewImports = (
  rows: ReadonlyArray<{ e: LockEntry; tree: string }>
) => Map<string, string[] | null>;

/** The pure core of the freshness half: the imports `now` of the `changed` declared files that were not among their `before` imports and that `covered` does not name. */
export function gainedImports(
  changed: Iterable<string>,
  before: (file: string) => readonly string[],
  now: (file: string) => readonly string[],
  covered: (imp: string) => boolean
): string[] {
  const out = new Set<string>();
  for (const f of changed) {
    const old = new Set(before(f));
    for (const imp of now(f)) if (!old.has(imp) && !covered(imp)) out.add(imp);
  }
  return [...out].sort(byteOrder);
}

/** The blobs `specs` (`<tree>:<path>`) name, read through ONE `git cat-file --batch`; a missing object is absent from the map. */
export function catBlobs(root: string, specs: readonly string[]): Map<string, string> {
  const out = new Map<string, string>();
  if (specs.length === 0) return out;
  const r = spawnSync('git', ['cat-file', '--batch'], {
    cwd: root,
    input: `${specs.join('\n')}\n`,
    maxBuffer: 1 << 30,
  });
  if (r.status !== 0) return out;
  const buf = r.stdout as Buffer;
  let pos = 0;
  for (const spec of specs) {
    const nl = buf.indexOf(10, pos);
    if (nl < 0) break;
    const head = buf.toString('utf8', pos, nl);
    pos = nl + 1;
    if (head.endsWith(' missing') || head.endsWith(' ambiguous')) continue;
    const size = Number(head.split(' ')[2]);
    out.set(spec, buf.toString('utf8', pos, pos + size));
    pos += size + 1;
  }
  return out;
}

/**
 * Builds the `newImports` reader. It is static and cheap (no strace): it diffs each ledger tree against HEAD and the working tree, takes the declared TS files that changed, and names the relative imports they gained that the gate's `paths`, GLOBAL_INPUTS and leaf closure do not cover. Only a GAINED import counts, so an over-approximation of what tsx loads (an `import type`) cannot raise a finding the trace already accepted. It cannot see a bare-package import or a read made outside a module; the traced rotation of trace-honest.ts stays the full judge. A tree missing from the clone (a shallow checkout) answers null.
 */
export function makeNewImports(root: string): NewImports {
  const git = (args: string[]): string | null => {
    const r = spawnSync('git', args, { cwd: root, encoding: 'utf8', maxBuffer: 1 << 28 });
    return r.status === 0 ? r.stdout : null;
  };
  const tracked = (git(['ls-files']) ?? '')
    .split('\n')
    .filter((f) => /\.(m|c)?[jt]sx?$/.test(f))
    .sort(byteOrder);
  if (tracked.length === 0) {
    throw new Error(
      `import-drift: VACUOUS, git ls-files under ${root} listed no TypeScript or JavaScript file, so no gained import could be seen`
    );
  }
  const dirtyChanged = (git(['diff', '--name-only', 'HEAD', '--']) ?? '')
    .split('\n')
    .filter(Boolean);
  const changedSince = new Map<string, string[] | null>();
  const changedOf = (tree: string): string[] | null => {
    if (!changedSince.has(tree)) {
      const out = git(['diff-tree', '-r', '--name-only', tree, 'HEAD^{tree}']);
      changedSince.set(
        tree,
        out === null ? null : [...new Set([...out.split('\n').filter(Boolean), ...dirtyChanged])]
      );
    }
    return changedSince.get(tree) ?? null;
  };
  /** The tracked TS files a glob reaches, scanning only the sorted range under its static prefix. */
  const reach = (glob: string): string[] => {
    const prefix = globStaticPrefix(glob);
    let lo = 0;
    let hi = tracked.length;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (tracked[mid] < prefix) lo = mid + 1;
      else hi = mid;
    }
    const out: string[] = [];
    for (let i = lo; i < tracked.length && tracked[i].startsWith(prefix); i += 1) {
      if (matchGlob(glob, tracked[i])) out.push(tracked[i]);
    }
    return out;
  };
  return (rows) => {
    // VACUOUS guard: an empty tracked listing makes every glob reach nothing, so every gate would read "no import gained" and be carried on a trace nobody re-judged. Unknown is a failure, never a clean answer.
    if (rows.length > 0 && tracked.length === 0) {
      throw new Error(
        `VACUOUS: git ls-files in ${root} listed no .js/.ts file, so no declared module could be read for ${rows.length} gate(s); the drift answer would mean nothing`
      );
    }
    const result = new Map<string, string[] | null>();
    const plan: Array<{
      e: LockEntry;
      tree: string;
      touched: string[];
      declared: Set<string>;
    }> = [];
    const wanted = new Set<string>();
    for (const { e, tree } of rows) {
      const changed = changedOf(tree);
      if (changed === null) {
        result.set(e.id, null);
        continue;
      }
      const declared = new Set((e.paths ?? []).flatMap(reach));
      const touched = changed.filter((f) => declared.has(f));
      for (const f of touched) wanted.add(`${tree}:${f}`);
      plan.push({ e, tree, touched, declared });
    }
    const blobs = catBlobs(root, [...wanted]);
    const memo = new Map<string, readonly string[]>();
    const edgesAt = (tree: string, f: string): readonly string[] => {
      const key = `${tree}:${f}`;
      let v = memo.get(key);
      if (v === undefined) {
        const text = blobs.get(key);
        v = text === undefined ? [] : tsImportsOfText(root, f, text);
        memo.set(key, v);
      }
      return v;
    };
    const edgesNow = (f: string): readonly string[] => {
      let v = memo.get(f);
      if (v === undefined) {
        try {
          v = tsImportsOfText(root, f, fs.readFileSync(path.join(root, f), 'utf8'));
        } catch {
          v = [];
        }
        memo.set(f, v);
      }
      return v;
    };
    for (const { e, tree, touched, declared } of plan) {
      const paths = e.paths ?? [];
      const leaf =
        touched.length === 0 ? new Set<string>() : leafClosure(root, e.leaves ?? []).files;
      result.set(
        e.id,
        gainedImports(
          touched,
          (f) => edgesAt(tree, f),
          edgesNow,
          (imp) =>
            declared.has(imp) ||
            leaf.has(imp) ||
            paths.some((g) => matchGlob(g, imp)) ||
            GLOBAL_INPUTS.some((g) => matchGlob(g, imp))
        )
      );
    }
    return result;
  };
}
