/**
 * Review 723bbcdf.1: the registry generator must not leave an unformatted file on disk when biome fails. `--check` compares parsed JSON, so an unformatted write would read as current and only the failed run's exit code would show it.
 */
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { nodeBin } from './node-bin.js';

const cliRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const target = path.resolve(cliRoot, '../shared/src/mcp/tools.generated.json');
const script = path.join(cliRoot, 'scripts/generate-mcp-registry.ts');
const tsx = nodeBin('tsx');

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
  it('leaves the output byte-identical when biome fails, and rewrites it to the committed registry content when biome exits 0, on a scratch copy and never the tracked file', () => {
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

      // Control: a successful run rewrites the planted file. Biome leaves a gitignored path unformatted, so the real run shows biome exiting 0 and the write happening, and a stand-in formatter that prefixes a marker shows the written bytes are the formatter's stdout; the bytes are judged by content (the committed registry) and by the tail (one newline, not the planted two).
      const marker = path.join(dir, 'fake-biome.sh');
      fs.writeFileSync(marker, '#!/bin/sh\nprintf "%s\\n" "FORMATTED-BY-BIOME"\ncat\n', {
        mode: 0o755,
      });
      const marked = run(marker, scratch);
      expect(marked.status).toBe(0);
      expect(fs.readFileSync(scratch, 'utf-8').startsWith('FORMATTED-BY-BIOME\n{')).toBe(true);

      const ok = run(undefined, scratch);
      expect(ok.status).toBe(0);
      const rewritten = fs.readFileSync(scratch, 'utf-8');
      expect(JSON.parse(rewritten)).toEqual(JSON.parse(committed));
      expect(rewritten.endsWith('}\n')).toBe(true);

      // The tracked file was never touched, so a land reading the tree meanwhile sees no change.
      expect(fs.readFileSync(target, 'utf-8')).toBe(committed);
      expect(fs.statSync(target).mtimeMs).toBe(committedMtime);
      expect(ok.stderr).toContain('REDIACC_MCP_REGISTRY_TARGET is set');
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  }, 120_000);

  it('with no override the generator resolves the tracked registry as its target and finds it current', () => {
    const before = fs.readFileSync(target, 'utf-8');
    const beforeMtime = fs.statSync(target).mtimeMs;
    const checked = spawnSync(tsx, [script, '--check'], {
      cwd: cliRoot,
      encoding: 'utf-8',
      env: { ...process.env, REDIACC_MCP_REGISTRY_TARGET: '' },
    });
    expect(checked.status).toBe(0);
    expect(checked.stdout).toContain('tools.generated.json is current');
    expect(fs.readFileSync(target, 'utf-8')).toBe(before);
    expect(fs.statSync(target).mtimeMs).toBe(beforeMtime);
  }, 120_000);
});
