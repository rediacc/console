/**
 * scripts/pq/mldsa-pubkey.ts exit-code contract (62d0e094): 0 with the key on stdout, 2 on an empty or invalid seed with nothing echoed, and the entry-point guard holds when the script is reached through a symlink or a path with a space.
 */
import { spawnSync } from 'node:child_process';
import { mkdtempSync, symlinkSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { generateMldsaSeed, importMldsaSeed } from '../../config-crypto/mldsa65.js';

const SCRIPT = path.resolve(__dirname, '../../../../../scripts/pq/mldsa-pubkey.ts');

// Each case starts the script twice through npx, which takes longer than the default 5 s on a busy machine.
const SCRIPT_RUNS_MS = 130_000;

function run(script: string, stdin: string) {
  return spawnSync('npx', ['tsx', script], { input: stdin, encoding: 'utf8', timeout: 60_000 });
}

describe('mldsa-pubkey script', () => {
  it(
    'prints the public key of a seed, also through a symlink in a path with a space',
    async () => {
      const seed = generateMldsaSeed();
      const expected = (await importMldsaSeed(seed)).publicKeyBase64;
      const direct = run(SCRIPT, seed);
      expect(direct.status).toBe(0);
      expect(direct.stdout.trim()).toBe(expected);
      const dir = mkdtempSync(path.join(tmpdir(), 'mldsa pubkey '));
      const link = path.join(dir, 'link.ts');
      symlinkSync(SCRIPT, link);
      const linked = run(link, seed);
      expect(linked.status).toBe(0);
      expect(linked.stdout.trim()).toBe(expected);
    },
    SCRIPT_RUNS_MS
  );

  it(
    'exits 2 on an empty or invalid seed and never echoes the input',
    () => {
      const empty = run(SCRIPT, '');
      expect(empty.status).toBe(2);
      expect(empty.stdout).toBe('');
      const bad = run(SCRIPT, 'c2VjcmV0LXNlZWQtdmFsdWU=');
      expect(bad.status).toBe(2);
      expect(bad.stdout).toBe('');
      expect(bad.stderr).not.toContain('c2VjcmV0LXNlZWQtdmFsdWU=');
    },
    SCRIPT_RUNS_MS
  );
});
