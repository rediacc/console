/**
 * Leaves the test markers nothing on the site reads out of the built site. The chat and run pictures shared with the
 * portal (private/account/ui) carry a `data-testid` on almost every part for the tests, and a visitor downloaded them
 * all. A marker that a stylesheet or a script of the site selects by stays, found by reading those files at build time.
 * Build only: dev and vitest see the source as it is. Server and client code go through it alike, so they still match.
 */
import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';

const SOURCE = /\.(?:tsx?|astro|css)$/;
const TEST = /(?:^|\/)__tests__\/|\.test\.tsx?$/;
/** `[data-testid="x"]`, with any quotes and any operator: a prefix keeps every marker that starts with it. */
const SELECTOR = /\[data-testid[~|^$*]?=\\?['"`]?([\w-]+)/g;
/** A JSX attribute with a fixed value; one computed at run time stays. */
const ATTRIBUTE = /\s+data-testid="([\w-]+)"(?=[\s/>])/g;

/** The markers the files of `roots` select by, tests left out. */
export function selectedTestIds(roots: string[]): Set<string> {
  const ids = new Set<string>();
  for (const root of roots)
    for (const file of readdirSync(root, { recursive: true, encoding: 'utf8' })) {
      if (!SOURCE.test(file) || TEST.test(file)) continue;
      for (const [, id] of readFileSync(path.join(root, file), 'utf8').matchAll(SELECTOR))
        ids.add(id);
    }
  return ids;
}

export function stripTestIds(code: string, kept: ReadonlySet<string>): string {
  const isKept = (id: string) => [...kept].some((k) => id.includes(k));
  return code.replace(ATTRIBUTE, (whole, id: string) => (isKept(id) ? whole : ''));
}

/** `roots`: the folders whose components are stripped and whose selectors are kept. */
export function stripTestIdsPlugin(roots: string[]) {
  let kept: ReadonlySet<string> = new Set();
  return {
    name: 'strip-test-ids',
    apply: 'build' as const,
    enforce: 'pre' as const,
    buildStart() {
      kept = selectedTestIds(roots);
    },
    transform(code: string, id: string) {
      const file = id.split('?')[0];
      if (!file.endsWith('.tsx') || !roots.some((root) => file.startsWith(root + path.sep)))
        return null;
      const out = stripTestIds(code, kept);
      return out === code ? null : { code: out, map: null };
    },
  };
}
