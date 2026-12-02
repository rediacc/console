/**
 * The machine-key options `rdc serve` checks before anything listens (serve.ts `machineKeyOnly`):
 * `--machine-key-init` prints the key and ends the command, and `--machine-key` is refused outside
 * a daemon. The key file is real, in a scratch XDG dir.
 */

import { existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { describe, expect, it, vi } from 'vitest';
import { machineKeyPath } from '../../services/serve/machine-key.js';
import { ValidationError } from '../../utils/errors.js';
import { machineKeyOnly } from '../serve.js';

await vi.hoisted(async () => {
  const { mkdtempSync } = await import('node:fs');
  const os = await import('node:os');
  const scratch = mkdtempSync(`${os.tmpdir()}/rdc-serve-machine-key-`);
  process.env.XDG_CONFIG_HOME = scratch;
  process.env.XDG_STATE_HOME = scratch;
  process.env.XDG_CACHE_HOME = scratch;
  process.env.REDIACC_TELEMETRY_DISABLED = '1';
});

describe('the serve machine-key options', () => {
  it('refuses --machine-key on a container, before anything listens', async () => {
    await expect(
      machineKeyOnly({ port: '8080', mode: 'container', machineKey: 'k1' })
    ).rejects.toBeInstanceOf(ValidationError);
  });

  it('control: --machine-key on a daemon is left to the run, and no option leaves nothing to do', async () => {
    expect(await machineKeyOnly({ port: '8080', mode: 'daemon', machineKey: 'k1' })).toBe(false);
    expect(await machineKeyOnly({ port: '8080', mode: 'container' })).toBe(false);
  });

  it('--machine-key-init creates the key file in the scratch dir and ends the command', async () => {
    expect(machineKeyPath().startsWith(tmpdir())).toBe(true);
    expect(existsSync(machineKeyPath())).toBe(false);
    expect(await machineKeyOnly({ port: '8080', mode: 'daemon', machineKeyInit: true })).toBe(true);
    expect(existsSync(machineKeyPath())).toBe(true);
  });
});
