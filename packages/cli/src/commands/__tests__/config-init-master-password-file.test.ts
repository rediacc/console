/**
 * `rdc config init --master-password-file <path>` (review 1121-1 49a70f64.2): a non-empty password
 * file yields a v2 verifier under a fresh 600k kdf and the master-password mode, and the trailing
 * newline of the file is not part of the password.
 */
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { checkVerifier } from '../../services/core/master-password.js';
import { handleMasterPasswordSetup } from '../config.js';

vi.mock('../../utils/stdin.js', () => ({ readStdinValue: async () => PASSWORD }));

const CONFIG_ID = '00000000-0000-4000-8000-000000000002';
const PASSWORD = 'throwaway-init-password-1';

describe('handleMasterPasswordSetup with a password file', () => {
  let dir: string;
  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'rdc-init-mpf-'));
  });
  afterEach(() => {
    rmSync(dir, { recursive: true, force: true });
  });

  it('writes a v2 verifier under a 600k kdf that opens with the file password only', async () => {
    const file = join(dir, 'pw');
    writeFileSync(file, `${PASSWORD}\n`);

    const result = await handleMasterPasswordSetup({ masterPasswordFile: file }, () =>
      Promise.resolve(CONFIG_ID)
    );

    expect(result.encryption?.mode).toBe('master-password');
    expect(result.encryption?.kdf?.iterations).toBe(600000);
    const verifier = result.credentials?.masterPasswordVerifier ?? '';
    expect(verifier.startsWith('v2:')).toBe(true);
    // The trailing newline is stripped: the bare password opens it, a wrong one does not.
    expect(await checkVerifier(CONFIG_ID, verifier, result.encryption?.kdf, PASSWORD)).toBe(true);
    expect(await checkVerifier(CONFIG_ID, verifier, result.encryption?.kdf, 'wrong')).toBe(false);
    expect(await checkVerifier(CONFIG_ID, verifier, result.encryption?.kdf, `${PASSWORD}\n`)).toBe(
      false
    );
  });

  it('reads the password from stdin for `--master-password -`, and never takes the `-` itself', async () => {
    const result = await handleMasterPasswordSetup({ masterPassword: '-' }, () =>
      Promise.resolve(CONFIG_ID)
    );
    const verifier = result.credentials?.masterPasswordVerifier ?? '';
    expect(await checkVerifier(CONFIG_ID, verifier, result.encryption?.kdf, PASSWORD)).toBe(true);
    expect(await checkVerifier(CONFIG_ID, verifier, result.encryption?.kdf, '-')).toBe(false);
  });
});
