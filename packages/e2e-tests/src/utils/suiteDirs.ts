import fs from 'node:fs';
import path from 'node:path';

/**
 * Subdirectories of tests/ that no playwright.<suite>.config.ts owns, each run by pointing Playwright at the file by hand.
 * ops-lifecycle stops and starts the VMs the shared topology uses, so no config selects it (see its file header).
 */
export const UNOWNED_SUITE_DIRS: ReadonlySet<string> = new Set(['ops-lifecycle']);

/** Every subdirectory of `testsDir`, by name. */
export function suiteDirectories(testsDir: string): string[] {
  return fs
    .readdirSync(testsDir, { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => entry.name);
}

/** The `tests/<dir>` names that the `playwright.<suite>.config.ts` files in `packageDir` take as their `testDir`. */
export function ownedSuiteDirs(packageDir: string): Set<string> {
  const owned = new Set<string>();
  for (const file of fs.readdirSync(packageDir)) {
    if (!/^playwright\..+\.config\.ts$/.test(file)) continue;
    const text = fs.readFileSync(path.join(packageDir, file), 'utf8');
    for (const m of text.matchAll(/testDir:\s*['"]\.\/tests\/([^'"/]+)\/?['"]/g)) owned.add(m[1]);
  }
  return owned;
}

/** The subdirectories of tests/ that neither a suite config owns nor `unowned` names: a suite dropped from every run. */
export function orphanSuiteDirs(
  packageDir: string,
  unowned: ReadonlySet<string> = UNOWNED_SUITE_DIRS
): string[] {
  const owned = ownedSuiteDirs(packageDir);
  return suiteDirectories(path.join(packageDir, 'tests')).filter(
    (name) => !owned.has(name) && !unowned.has(name)
  );
}

/**
 * The base config's `testIgnore`: every subdirectory of tests/. It throws when one has no owning config, so a new suite
 * directory fails the config load instead of leaving every CI leg silently.
 */
export function subdirectoryIgnores(packageDir: string): string[] {
  const orphans = orphanSuiteDirs(packageDir);
  if (orphans.length > 0) {
    throw new Error(
      `tests/${orphans.join(', tests/')}: no playwright.<suite>.config.ts takes it as testDir and it is not in UNOWNED_SUITE_DIRS (src/utils/suiteDirs.ts); the default config ignores every subdirectory, so it would run nowhere`
    );
  }
  return suiteDirectories(path.join(packageDir, 'tests')).map((name) => `**/${name}/**`);
}
