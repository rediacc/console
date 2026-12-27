/** Every file outside the package that the app is built from starts a build of both phones, so the download page never names an older state. */
import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const SRC = path.resolve(import.meta.dirname, '..');
const ROOT = path.resolve(SRC, '../../..');
const PACKAGE = path.resolve(SRC, '..');
const IMPORT = /from '(\.{1,2}\/[^']+)'/g;

/** The files that `file` imports by a path, followed to the end. */
function importsOf(file: string, seen = new Set<string>()): Set<string> {
  for (const [, target = ''] of readFileSync(file, 'utf8').matchAll(IMPORT)) {
    const found = path.resolve(path.dirname(file), target).replace(/\.js$/, '.ts');
    if (seen.has(found)) continue;
    seen.add(found);
    importsOf(found, seen);
  }
  return seen;
}

const outside = [
  ...new Set(
    readdirSync(SRC)
      .filter((name) => name.endsWith('.ts'))
      .flatMap((name) => [...importsOf(path.join(SRC, name))])
      .filter((file) => !file.startsWith(PACKAGE))
      .map((file) => path.relative(ROOT, file))
  ),
];

describe('the builds of the phone apps', () => {
  it('knows the shared files of the app', () => {
    expect(outside).toContain('packages/shared/src/config/well-known.generated.ts');
  });

  it.each(['android', 'ios'])('start for %s when a shared file of the app changes', (phone) => {
    const workflow = readFileSync(
      path.join(ROOT, `.github/workflows/ci-mobile-${phone}.yml`),
      'utf8'
    );
    const lists = workflow.split(/^ {4}paths:$/m).slice(1);
    expect(lists).toHaveLength(2);
    for (const list of lists) {
      const paths = /^(?: {6}- .*\n)+/.exec(list.trimStart().replace(/^/, '      '))?.[0] ?? '';
      expect(outside.filter((file) => !paths.includes(`- ${file}\n`))).toEqual([]);
    }
  });
});
