/**
 * Regression test: `rdc config init --master-password-file <empty file>` must refuse. An empty
 * password used to fall through as "no password", so the init wrote an unprotected config while
 * the operator believed it was sealed.
 */
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { t } from '../../i18n/index.js';
import { handleMasterPasswordSetup } from '../config.js';

describe('handleMasterPasswordSetup empty password', () => {
  let dir: string;
  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'rdc-init-mp-'));
  });
  afterEach(() => {
    rmSync(dir, { recursive: true, force: true });
  });

  it('refuses an empty password file and an empty --master-password', async () => {
    const file = join(dir, 'pw');
    writeFileSync(file, '\n');
    const loadId = () => Promise.resolve('00000000-0000-4000-8000-000000000001');
    await expect(handleMasterPasswordSetup({ masterPasswordFile: file }, loadId)).rejects.toThrow(
      t('commands.config.masterPassword.empty')
    );
    await expect(handleMasterPasswordSetup({ masterPassword: '' }, loadId)).rejects.toThrow(
      t('commands.config.masterPassword.empty')
    );
  });

  it('control: no password option leaves the config untouched', async () => {
    expect(await handleMasterPasswordSetup({}, () => Promise.resolve('x'))).toEqual({});
  });
});
