import { execFileSync } from 'node:child_process';
import { copyFileSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const ROOT = resolve(fileURLToPath(new URL('.', import.meta.url)), '../../../..');
const SCHEMA = join(ROOT, 'packages/ai-knowledge/src/schema.ts');
const EXCLUSION = '!packages/ai-knowledge/src/schema.ts';
const PLUGIN = join(ROOT, 'biome-plugins/no-exported-type-alias.grit');

/** Line numbers the exported-type-alias plugin flags in a copy of schema.ts, run with the plugin alone. */
function flaggedLines(): number[] {
  const dir = mkdtempSync(join(tmpdir(), 'biome-exclusion-'));
  try {
    writeFileSync(
      join(dir, 'biome.json'),
      JSON.stringify({ linter: { enabled: true }, plugins: [PLUGIN] })
    );
    copyFileSync(SCHEMA, join(dir, 'schema.ts'));
    let out = '';
    try {
      execFileSync(
        join(ROOT, 'node_modules/.bin/biome'),
        ['lint', `--config-path=${dir}`, join(dir, 'schema.ts')],
        {
          encoding: 'utf8',
          stdio: ['ignore', 'pipe', 'pipe'],
        }
      );
    } catch (e) {
      const err = e as { stdout?: string; stderr?: string };
      out = `${err.stdout ?? ''}${err.stderr ?? ''}`;
    }
    return [...out.matchAll(/schema\.ts:(\d+):\d+ plugin/g)].map((m) => Number(m[1]));
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

describe('biome.json exclusion of packages/ai-knowledge/src/schema.ts from the exported-type-alias plugin', () => {
  it('is still listed in the plugin override', () => {
    expect(readFileSync(join(ROOT, 'biome.json'), 'utf8')).toContain(EXCLUSION);
  });

  it('is still needed, and covers only zod-inferred aliases', () => {
    const lines = readFileSync(SCHEMA, 'utf8').split('\n');
    const flagged = flaggedLines();
    // Needed: without the exclusion the plugin reports the file. When this reaches 0, drop the exclusion.
    expect(flagged.length).toBeGreaterThan(0);
    // Narrow: every alias the exclusion hides is the inference of a schema, with no original type to name.
    for (const n of flagged) {
      expect(lines[n - 1]).toMatch(/^export type \w+ = z\.infer<typeof \w+>;$/);
    }
  });
});
