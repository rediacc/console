/**
 * Leaves the test markers nothing on the site reads out of the built site. The chat and run pictures shared with the
 * portal (private/account/ui) carry a `data-testid` on almost every part for the tests, and a visitor downloaded them
 * all. A marker that a stylesheet or a script of the site selects by stays, found by reading those files at build time.
 * A file that reads the attribute in a form this cannot resolve stops the build: a marker dropped by mistake breaks the
 * page without an error (the passkey demo's pointer lost its button that way on 2026-12-23).
 * Build only: dev and vitest see the source as it is. Server and client code go through it alike, so they still match.
 */
import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';

const SOURCE = /\.(?:tsx?|m?js|astro|css)$/;
/** Tests, and the build's own plugins, which name the attribute and never run on the site. */
const NOT_THE_SITE = /(?:^|\/)(?:__tests__|plugins)\/|\.test\.tsx?$/;
/** Every mention of the attribute, the `dataset` spelling included. */
const MENTION = /data-testid|\bdataset\s*(?:\.\s*|\[\s*['"`])testid/gi;
/** `[data-testid="x"]` and the prefix form `[data-testid^="x"]`, the whole value written out. */
const SELECTOR = /^\[data-testid(\^?)=(\\?['"`]?)([\w-]+)\2\]/;
/** The attribute being written, not read: in markup, or as a key of an object or a type. */
const WRITTEN = /^(?:\sdata-testid=["'{]|['"]data-testid['"]\??:)/;
/** A JSX attribute with a fixed value; one computed at run time stays. */
const ATTRIBUTE = /\s+data-testid="([\w-]+)"(?=[\s/>])/g;

export interface KeptTestIds {
  exact: Set<string>;
  prefixes: Set<string>;
}

/** Whether the attribute mentioned at the second character of `from` is written there, or read by a selector `kept` takes. */
function isResolved(from: string, kept: KeptTestIds): boolean {
  const selector = SELECTOR.exec(from);
  if (!selector) return WRITTEN.test(from);
  (selector[1] ? kept.prefixes : kept.exact).add(selector[3]);
  return true;
}

/** Adds what `code` selects by to `kept`, and returns the lines that read the attribute in any other form. */
export function readSelectors(code: string, kept: KeptTestIds): string[] {
  const lines = code.split('\n').filter((line) => !/^\s*(?:\*|\/\/|\/\*)/.test(line));
  return lines
    .filter((line) => {
      const text = ` ${line}`;
      const mentions = [...text.matchAll(MENTION)].map((m) => text.slice(m.index - 1));
      return mentions.filter((from) => !isResolved(from, kept)).length > 0;
    })
    .map((line) => line.trim());
}

/** The markers the files of `readers` select by. Throws, naming each place, when one cannot be resolved. */
export function selectedTestIds(readers: string[]): KeptTestIds {
  const kept: KeptTestIds = { exact: new Set(), prefixes: new Set() };
  const files = readers.flatMap((root) =>
    readdirSync(root, { recursive: true, encoding: 'utf8' })
      .filter((name) => SOURCE.test(name) && !NOT_THE_SITE.test(name))
      .map((name) => path.join(root, name))
  );
  const unresolved = files.flatMap((file) =>
    readSelectors(readFileSync(file, 'utf8'), kept).map((line) => `${file}: ${line}`)
  );
  if (unresolved.length > 0)
    throw new Error(
      `strip-test-ids: write the marker out in the selector, as '[data-testid="x"]', so the build knows to keep it:\n${unresolved.join('\n')}`
    );
  return kept;
}

export function stripTestIds(code: string, kept: KeptTestIds): string {
  const isKept = (id: string) =>
    kept.exact.has(id) || [...kept.prefixes].some((prefix) => id.startsWith(prefix));
  return code.replace(ATTRIBUTE, (whole, id: string) => (isKept(id) ? whole : ''));
}

/** `components`: the folders whose .tsx files are stripped. `readers`: every folder whose code runs on the site. */
export function stripTestIdsPlugin({
  components,
  readers,
}: {
  components: string[];
  readers: string[];
}) {
  let kept: KeptTestIds | undefined;
  return {
    name: 'strip-test-ids',
    apply: 'build' as const,
    enforce: 'pre' as const,
    buildStart() {
      kept = selectedTestIds(readers);
    },
    transform(code: string, id: string) {
      const file = id.split('?')[0];
      const ours = components.some((root) => file.startsWith(path.join(root, path.sep)));
      if (!kept || !ours || !file.endsWith('.tsx')) return null;
      const out = stripTestIds(code, kept);
      return out === code ? null : { code: out, map: null };
    },
  };
}
