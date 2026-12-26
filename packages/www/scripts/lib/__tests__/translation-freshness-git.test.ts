import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { detectChangedFiles } from '../translation-freshness-git.js';

const PAGE = 'packages/www/src/content/docs/en/page.md';
let root = '';

function git(...args: string[]) {
  const identity = ['-c', 'user.name=t', '-c', 'user.email=t@example.com'];
  execFileSync('git', [...identity, ...args], { cwd: root, stdio: 'ignore' });
}

function put(file: string) {
  mkdirSync(path.dirname(path.join(root, file)), { recursive: true });
  writeFileSync(path.join(root, file), `${file}\n`);
}

function commit(message: string) {
  git('add', '-A');
  git('commit', '--no-verify', '-m', message);
}

afterEach(() => {
  vi.unstubAllEnvs();
  rmSync(root, { recursive: true, force: true });
});

describe('detectChangedFiles', () => {
  it('names every page of a branch whose file list is longer than one mebibyte', () => {
    vi.stubEnv('TRANSLATION_FRESHNESS_CHANGED_FILES', '');
    vi.stubEnv('GITHUB_BASE_REF', '');
    root = mkdtempSync(path.join(tmpdir(), 'freshness-git-'));
    git('init', '-b', 'main');
    put('base.txt');
    commit('base');
    git('checkout', '-b', 'work');
    put(PAGE);
    const long = 'x'.repeat(230);
    for (let i = 0; i < 4800; i += 1) put(`bulk/${long}-${i}`);
    commit('the page and a long list');
    put('last.txt');
    commit('the last commit names one file');

    const changed = detectChangedFiles(root);
    expect(changed.join('\n').length).toBeGreaterThan(1024 * 1024);
    expect(changed).toContain(PAGE);
  }, 60_000);
});
