/**
 * Review 723bbcdf.1: the registry generator must not leave an unformatted file on disk when biome fails. `--check` compares parsed JSON, so an unformatted write would read as current and only the failed run's exit code would show it.
 */
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const cliRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const target = path.resolve(cliRoot, '../shared/src/mcp/tools.generated.json');
const script = path.join(cliRoot, 'scripts/generate-mcp-registry.ts');
const tsx = path.resolve(cliRoot, '../../node_modules/.bin/tsx');

function run(biome?: string, out?: string) {
  return spawnSync(tsx, [script], {
    cwd: cliRoot,
    encoding: 'utf-8',
    env: {
      ...process.env,
      ...(biome ? { REDIACC_BIOME_BIN: biome } : {}),
      ...(out ? { REDIACC_MCP_REGISTRY_TARGET: out } : {}),
    },
  });
}

describe('generate-mcp-registry formatter failure', () => {
  it('leaves the output byte-identical when biome fails, and rewrites it when biome works, on a scratch copy and never the tracked file', () => {
    const committed = fs.readFileSync(target, 'utf-8');
    const committedMtime = fs.statSync(target).mtimeMs;
    // Under the gitignored `.tmp`, so the scratch file never shows in `git status` while a land reads the tree.
    const dir = path.join(cliRoot, '.tmp', `mcp-registry-${process.pid}`);
    fs.mkdirSync(dir, { recursive: true });
    const scratch = path.join(dir, 'tools.generated.json');
    try {
      // Plant a stale tail so a write on the failing path is visible even when the registry is current.
      fs.writeFileSync(scratch, `${committed}\n\n`, 'utf-8');
      const planted = fs.readFileSync(scratch, 'utf-8');

      const failed = run('/bin/false', scratch);
      expect(failed.status).toBe(1);
      expect(failed.stderr).toContain('biome format failed');
      expect(fs.readFileSync(scratch, 'utf-8')).toBe(planted);

      // Control: the real formatter rewrites the planted file. Biome leaves a gitignored path unformatted, so the bytes are judged by content (a registry with its tools) and by the tail (one newline, not the planted two).
      const ok = run(undefined, scratch);
      expect(ok.status).toBe(0);
      const rewritten = fs.readFileSync(scratch, 'utf-8');
      expect((JSON.parse(rewritten) as { tools: unknown[] }).tools.length).toBeGreaterThan(0);
      expect(rewritten.endsWith('}\n')).toBe(true);

      // The tracked file was never touched, so a land reading the tree meanwhile sees no change.
      expect(fs.readFileSync(target, 'utf-8')).toBe(committed);
      expect(fs.statSync(target).mtimeMs).toBe(committedMtime);
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  }, 120_000);
});
