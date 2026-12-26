/**
 * The path of a dependency's executable as Node resolves the package: the nearest `node_modules/.bin/<name>` at or
 * above the tree root. A lease tree (`.claude/worktrees/<id>`) has no `node_modules/.bin` of its own and resolves its
 * dependencies from the main checkout above it, so a test that spawned `<repo>/node_modules/.bin/<name>` found no
 * binary there and failed with an undefined status (stdio-e2e, guard-pipeline, secret-fence, 2026-12-22).
 */

import { existsSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';

/** The tree root above packages/cli: the main checkout, or a lease tree whose own node_modules holds no binaries. */
const TREE_ROOT = resolve(import.meta.dirname, '..', '..', '..', '..');

/** The nearest `node_modules/<sub>` at or above `from` (the tree root by default); throws when none exists. */
export function nearestNodeModules(sub: string, from: string = TREE_ROOT): string {
  let dir = resolve(from);
  for (;;) {
    const candidate = join(dir, 'node_modules', sub);
    if (existsSync(candidate)) return candidate;
    const parent = dirname(dir);
    if (parent === dir) throw new Error(`no node_modules/${sub} at or above ${from}`);
    dir = parent;
  }
}

/** The nearest `node_modules/.bin/<name>` at or above `from` (the tree root by default); throws when none exists. */
export function nodeBin(name: string, from: string = TREE_ROOT): string {
  return nearestNodeModules(join('.bin', name), from);
}
