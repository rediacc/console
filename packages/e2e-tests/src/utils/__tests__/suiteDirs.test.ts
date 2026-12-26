import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import {
  orphanSuiteDirs,
  ownedSuiteDirs,
  subdirectoryIgnores,
  UNOWNED_SUITE_DIRS,
} from '../suiteDirs';

const packageDir = path.resolve(__dirname, '../../..');
const made: string[] = [];

function fixture(dirs: string[], configs: Record<string, string>): string {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'suite-dirs-'));
  made.push(root);
  for (const d of dirs) fs.mkdirSync(path.join(root, 'tests', d), { recursive: true });
  for (const [name, text] of Object.entries(configs)) fs.writeFileSync(path.join(root, name), text);
  return root;
}

afterEach(() => {
  for (const d of made.splice(0)) fs.rmSync(d, { recursive: true, force: true });
});

describe('tests/ subdirectory ownership', () => {
  it('every real subdirectory has an owning config or is named unowned', () => {
    expect(orphanSuiteDirs(packageDir)).toEqual([]);
    expect(ownedSuiteDirs(packageDir).has('multicluster')).toBe(true);
  });

  it('refuses a new subdirectory no config owns', () => {
    const root = fixture(['kube', 'fresh'], {
      'playwright.k8s.config.ts': "export default { testDir: './tests/kube' };",
    });
    expect(orphanSuiteDirs(root, new Set())).toEqual(['fresh']);
    expect(() => subdirectoryIgnores(root)).toThrow(/tests\/fresh/);
  });

  it('control: owned and named-unowned subdirectories pass and are all ignored', () => {
    const [unowned] = [...UNOWNED_SUITE_DIRS];
    const root = fixture(['kube', unowned], {
      'playwright.k8s.config.ts': "export default { testDir: './tests/kube' };",
      'playwright.config.ts': "export default { testDir: './tests' };",
    });
    expect(new Set(subdirectoryIgnores(root))).toEqual(new Set(['**/kube/**', `**/${unowned}/**`]));
  });
});
