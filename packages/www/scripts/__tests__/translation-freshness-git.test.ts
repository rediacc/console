import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
// @ts-expect-error a plain script without types
import { detectChangedFiles } from '../lib/translation-freshness-git.js';

/** The gate compares the English pages of a branch with their translations, so it has to see every file of the branch. */
describe('the files that a branch changed', () => {
  let repo: string;
  const git = (...args: string[]) =>
    execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@example.com', ...args], {
      cwd: repo,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
    });
  const commit = (files: string[]) => {
    for (const file of files) writeFileSync(join(repo, file), 'x');
    git('add', '-A');
    git('commit', '-qm', 'files');
  };

  beforeEach(() => {
    vi.stubEnv('GITHUB_BASE_REF', '');
    vi.stubEnv('TRANSLATION_FRESHNESS_CHANGED_FILES', '');
    repo = mkdtempSync(join(tmpdir(), 'freshness-'));
    git('init', '-q', '-b', 'main');
    commit(['base.md']);
    git('checkout', '-qb', 'work');
  });
  afterEach(() => {
    vi.unstubAllEnvs();
    rmSync(repo, { recursive: true, force: true });
  });

  it('are all found when their names are longer than one megabyte', () => {
    const folder = 'd'.repeat(200);
    mkdirSync(join(repo, folder));
    commit(['first.md']);
    commit(Array.from({ length: 5000 }, (_, i) => `${folder}/${i}-${'n'.repeat(20)}.md`));
    commit(['last.md']);
    const found: string[] = detectChangedFiles(repo);
    expect(found).toHaveLength(5002);
    expect(found).toContain('first.md');
  });

  it('are those of the last commit only where no base is known (control)', () => {
    commit(['first.md']);
    commit(['last.md']);
    git('branch', '-m', 'main', 'other');
    expect(detectChangedFiles(repo)).toEqual(['last.md']);
  });
});
