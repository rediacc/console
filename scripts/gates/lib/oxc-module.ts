/**
 * The oxc plumbing the account portal gates share: parse a module or fail loudly, turn an offset into a line,
 * and list a directory's TypeScript sources. check-account-no-raw-fetch, check-account-live-state-leases and
 * check-account-bounded-lists each held a copy until check:ci-shape-duplication counted the third on 2026-11-30.
 */
import fs from 'node:fs';
import path from 'node:path';
import { parseSync } from 'oxc-parser';
import type { Node } from './page-reachability.js';

/**
 * The module's program node. Throws when oxc reports a parse error, so a file a gate cannot read fails the run
 * instead of scanning as clean: an unparsed file is an unscanned file.
 */
export function parseModule(file: string, src: string): Node {
  const res = parseSync(file, src, { sourceType: 'module' });
  if (res.errors.length > 0)
    throw new Error(
      `${file}: oxc could not parse it (${res.errors[0]?.message ?? 'unknown error'}), so it was not scanned`
    );
  return res.program as unknown as Node;
}

/** The 1-based line of a source offset. */
export function lineAt(src: string, offset: number): number {
  let line = 1;
  for (let i = 0; i < offset && i < src.length; i++) if (src.charCodeAt(i) === 10) line++;
  return line;
}

/**
 * Every `.ts`/`.tsx` file under `dir` (no `.d.ts`, no node_modules), `base`-relative with forward slashes. A missing
 * `dir` throws as VACUOUS rather than answering an empty list: every caller names a portal directory that exists, so
 * a missing one means the tree moved and the caller would judge nothing while printing a pass.
 */
export function sourceFiles(dir: string, base: string): string[] {
  const out: string[] = [];
  if (!fs.existsSync(dir))
    throw new Error(
      `VACUOUS: ${dir} does not exist, so there are no source files to scan under it`
    );
  for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
    const abs = path.join(dir, ent.name);
    if (ent.isDirectory()) {
      if (ent.name !== 'node_modules') out.push(...sourceFiles(abs, base));
    } else if (/\.tsx?$/.test(ent.name) && !ent.name.endsWith('.d.ts'))
      out.push(path.relative(base, abs).split(path.sep).join('/'));
  }
  return out;
}
