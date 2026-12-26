import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const here = (rel: string) => fileURLToPath(new URL(rel, import.meta.url));

describe('one command reference page (R60, CT20)', () => {
  it('the per-command page generator is retired', () => {
    expect(fs.existsSync(here('../generate-cli-command-pages.js'))).toBe(false);
  });
  it('no per-command page file sits beside cli-application', () => {
    const docs = fs.readdirSync(here('../../src/content/docs/en'));
    expect(docs.filter((f) => /^(cli-command|command-)/.test(f))).toEqual([]);
  });
  it('the www workspace answers `npm run build:www` run from its own directory', () => {
    const pkg = JSON.parse(fs.readFileSync(here('../../package.json'), 'utf-8'));
    expect(pkg.scripts['build:www']).toBe('npm run build');
  });
});
