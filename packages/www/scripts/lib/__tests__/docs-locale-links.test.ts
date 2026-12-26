/**
 * Every internal link of a docs or blog page stays in the language of its page. The rule, its planted-defect control and
 * the list of findings live in scripts/gates/check-docs-locale-links.ts; this file runs it in the www unit tests, over
 * the real tree and through its selftest with the fixture harness.
 */
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../../..');
const SCRIPT = path.join(REPO, 'scripts/gates/check-docs-locale-links.ts');

function run(...args: string[]): { status: number | null; output: string } {
  const r = spawnSync(path.join(REPO, 'node_modules/.bin/tsx'), [SCRIPT, ...args], {
    cwd: REPO,
    encoding: 'utf8',
    maxBuffer: 32 * 1024 * 1024,
  });
  return { status: r.status, output: `${r.stdout}${r.stderr}` };
}

describe('docs and blog links name a page of their own language', () => {
  it('holds on every page of the site', () => {
    const { status, output } = run();
    expect(output).toContain('control fired');
    expect(status, output).toBe(0);
  }, 120_000);

  it('is judged by an instrument whose own controls pass', () => {
    const { status, output } = run('--selftest');
    expect(status, output).toBe(0);
  }, 180_000);
});
