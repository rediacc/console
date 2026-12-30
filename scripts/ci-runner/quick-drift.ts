/**
 * quick-drift: what a gate would read beyond its declared inputs since a commit, found without a trace. trace-honest.ts `--quick` traces the gates this names.
 *
 * WHY. A trace receipt covers a gate's lock entry and leaf closure. Three things widen what the gate reads and touch neither, and until 2026-12-30 only the first was looked for, so GitHub, which traces every gate against main, was the first to see the other two (run 52601453815):
 *   - a declared TS module gains an import (import-drift.ts);
 *   - a declared PYTHON module gains one: ephemeral_signing_key.py began to import core/gpg_home.py, under check:ci-proxy-linux-packages;
 *   - the tree gains a folder or a file where the gate walks: packages/shared/src/formatters/__tests__/ under four gates that list the whole tree.
 *
 * THE TRACE DECIDES. An answer here only selects a gate, so a wide answer costs one trace and never a false finding. Not seen: a file of a kind the gate has not read beside it before, and a read that follows from what a data file holds.
 */
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { catBlobs, gainedImports, makeNewImports, type NewImports } from './import-drift.js';
import { leafClosure, pyImportsOfText } from './quick-select.js';
import { declaredGlobs, isDeclared, type LockEntry, listingDeclared } from './trace-judge.js';

const byteOrder = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);
const dirOf = (p: string): string => (p.includes('/') ? p.slice(0, p.lastIndexOf('/')) : '');
const NO_LEAVES: ReadonlySet<string> = new Set();

/** What the tree gained since a commit: its new files, and the folders that held none before. */
export interface TreeGain {
  files: readonly string[];
  dirs: ReadonlySet<string>;
  /** How many files of an extension the earlier tree held in a folder (`here`) and in it or below it (`under`), by `<dir> NUL <ext>`. */
  here: ReadonlyMap<string, number>;
  under: ReadonlyMap<string, number>;
}

/** `files` counted by folder and extension: in the folder itself, or in it and every folder above. */
function countByExt(files: readonly string[], above: boolean): Map<string, number> {
  const out = new Map<string, number>();
  for (const f of files) {
    const ext = path.posix.extname(f);
    for (let d = dirOf(f); ; d = dirOf(d)) {
      const key = `${d}\0${ext}`;
      out.set(key, (out.get(key) ?? 0) + 1);
      if (!above || d === '') break;
    }
  }
  return out;
}

/** What `files` add to a tree that held `before`. */
export function treeGain(files: readonly string[], before: readonly string[]): TreeGain {
  const under = countByExt(before, true);
  const known = new Set(['', ...[...under.keys()].map((k) => k.slice(0, k.indexOf('\0')))]);
  const dirs = new Set<string>();
  for (const f of files)
    for (let d = dirOf(f); d !== '' && !known.has(d); d = dirOf(d)) dirs.add(d);
  return { files, dirs, here: countByExt(before, false), under };
}

/**
 * The new folders (`<dir>/`) and files the gate would meet and does not declare. A folder counts when the gate lists its parent. A file counts when the gate walks the folder it stands in (for a file in a new folder, the nearest one that stood before) and has read more than half the files of that extension there: those are declared by name, so the new one is not. A gate that read fewer opens them by name (an import), and a new file beside them is nothing to it.
 */
export function gainedShape(e: LockEntry, gain: TreeGain): string[] {
  const globs = declaredGlobs(e);
  const names = [...globs, ...(e.names ?? [])];
  const lists = new Set(e.lists ?? []);
  const out: string[] = [];
  for (const d of gain.dirs) {
    const parent = dirOf(d);
    if (!gain.dirs.has(parent) && lists.has(parent) && !listingDeclared(d, names))
      out.push(`${d}/`);
  }
  const literal = (e.paths ?? []).filter((p) => !p.includes('*'));
  const readHere = countByExt(literal, false);
  const readUnder = countByExt(literal, true);
  const readsMost = (d: string, ext: string, below: boolean): boolean => {
    const key = `${d}\0${ext}`;
    const read = (below ? readUnder : readHere).get(key) ?? 0;
    return read > ((below ? gain.under : gain.here).get(key) ?? 0) / 2;
  };
  const walked = new Map<string, boolean>();
  for (const f of gain.files) {
    const at = dirOf(f);
    let d = at;
    while (gain.dirs.has(d)) d = dirOf(d);
    let walks = walked.get(d);
    if (walks === undefined) {
      walks = lists.has(d) || listingDeclared(d, names);
      walked.set(d, walks);
    }
    const ext = path.posix.extname(f);
    if (walks && ext !== '' && readsMost(d, ext, d !== at) && !isDeclared(f, globs, NO_LEAVES))
      out.push(f);
  }
  return out.sort(byteOrder);
}

/** `text` with every import list in parentheses on one line and its comments gone, the shape pyImportsOfText reads. */
export function flatImports(text: string): string {
  return text.replace(
    /^(\s*from\s+[\w.]+\s+import\s*)\(([^)]*)\)/gm,
    (_, head: string, body: string) => `${head}${body.replace(/#[^\n]*/g, '').replace(/\s+/g, ' ')}`
  );
}

/** A gate whose recorded trace is longer than this is not selected for a new folder or file alone (seconds). One such trace spends the whole budget of `--quick`, and the lane on GitHub leaves the same gates out. */
export const LONG_TRACE_S = 300;

/**
 * import-drift.ts `makeNewImports` widened by Python imports and the tree's shape. A commit this clone does not hold answers null, as there. `secondsOf` is a gate's recorded trace time; one over LONG_TRACE_S is named by `warn` where its walk met something new, and selected by its imports only.
 */
export function makeDrift(
  root: string,
  secondsOf: (id: string) => number | undefined = () => undefined,
  warn: (line: string) => void = console.error
): NewImports {
  const git = (args: string[]): string[] | null => {
    const r = spawnSync('git', ['-c', 'core.quotePath=false', ...args], {
      cwd: root,
      encoding: 'utf8',
      maxBuffer: 1 << 28,
    });
    return r.status === 0 ? r.stdout.split('\n').filter(Boolean) : null;
  };
  const tsDrift = makeNewImports(root);
  const dirty = git(['diff', '--name-only', 'HEAD', '--']) ?? [];
  const dirtyNew =
    git(['diff', '--name-only', '--no-renames', '--diff-filter=A', 'HEAD', '--']) ?? [];
  const since = new Map<string, { gain: TreeGain; py: string[] } | null>();
  const sinceOf = (tree: string): { gain: TreeGain; py: string[] } | null => {
    let v = since.get(tree);
    if (v === undefined) {
      const added = git(['diff-tree', '-r', '--name-only', '--diff-filter=A', tree, 'HEAD^{tree}']);
      const changed = git(['diff-tree', '-r', '--name-only', tree, 'HEAD^{tree}']);
      const before = git(['ls-tree', '-r', '--name-only', tree]);
      v =
        added === null || changed === null || before === null
          ? null
          : {
              gain: treeGain([...new Set([...added, ...dirtyNew])], before),
              py: [...new Set([...changed, ...dirty])].filter((f) => f.endsWith('.py')),
            };
      since.set(tree, v);
    }
    return v;
  };
  return (rows) => {
    const out = tsDrift(rows);
    const plan = rows.flatMap(({ e, tree }) => {
      const s = sinceOf(tree);
      if (s === null || (out.get(e.id) ?? null) === null) {
        out.set(e.id, null);
        return [];
      }
      const globs = declaredGlobs(e);
      const touched = s.py.filter((f) => isDeclared(f, globs, NO_LEAVES));
      return [{ e, tree, gain: s.gain, touched }];
    });
    const blobs = catBlobs(root, [
      ...new Set(plan.flatMap((p) => p.touched.map((f) => `${p.tree}:${f}`))),
    ]);
    const now = (f: string): readonly string[] => {
      let text: string;
      try {
        text = fs.readFileSync(path.join(root, f), 'utf8');
      } catch {
        // A deleted module imports nothing.
        return [];
      }
      return pyImportsOfText(root, f, flatImports(text));
    };
    for (const { e, tree, gain, touched } of plan) {
      const globs = declaredGlobs(e);
      const leaf = touched.length === 0 ? NO_LEAVES : leafClosure(root, e.leaves ?? []).files;
      const imports = gainedImports(
        touched,
        (f) => pyImportsOfText(root, f, flatImports(blobs.get(`${tree}:${f}`) ?? '')),
        now,
        (imp) => isDeclared(imp, globs, leaf)
      );
      let shape = gainedShape(e, gain);
      const seconds = secondsOf(e.id) ?? 0;
      if (shape.length > 0 && seconds > LONG_TRACE_S) {
        warn(
          `trace-honest: NOT JUDGED ${e.id}: the tree gained ${shape.slice(0, 2).join(', ')} where it walks, and its recorded trace is ${Math.round(seconds)} s, over ${LONG_TRACE_S} s; by name: npx tsx scripts/ci-runner/trace-honest.ts --mode trace --gate ${e.id}`
        );
        shape = [];
      }
      out.set(e.id, [...new Set([...(out.get(e.id) ?? []), ...imports, ...shape])]);
    }
    return out;
  };
}
