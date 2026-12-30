/**
 * Looking a machine up needs no SSH key: `rdc machine scan-keys` reads the public keys of a server, and a person who has no
 * key yet was refused before the scan began (Windows lane, 2026-12-30). What connects still asks for the key.
 */
import type { RdcConfig } from '@rediacc/shared/config-schema';
import { describe, expect, it, vi } from 'vitest';

await vi.hoisted(async () => {
  const { mkdtempSync } = await import('node:fs');
  const os = await import('node:os');
  const scratch = mkdtempSync(`${os.tmpdir()}/rdc-no-key-`);
  process.env.XDG_CONFIG_HOME = scratch;
  process.env.XDG_STATE_HOME = scratch;
  process.env.XDG_CACHE_HOME = scratch;
  process.env.REDIACC_TELEMETRY_DISABLED = '1';
});
vi.mock('../../account/ssh-pass.js', () => ({
  readDefaultSshKey: () => undefined,
  resolveSshIdentity: () => Promise.resolve({ privateKey: undefined }),
}));

import {
  createOutputState,
  createRequestConfigScope,
  runInRequestContext,
} from '../../core/request-context.js';
import { configService } from '../config-resources.js';

const withMachines = (machines: Record<string, { ip: string; user: string; port: number }>) => {
  const config: RdcConfig = {
    schemaVersion: 3,
    id: '00000000-0000-4000-8000-0000000000de',
    version: 1,
    resources: { machines },
    encryption: { mode: 'plaintext' },
  };
  return <T>(fn: () => Promise<T>): Promise<T> =>
    runInRequestContext(
      {
        config: createRequestConfigScope(config),
        output: createOutputState(),
        stdout: [],
        stderr: [],
      },
      fn
    );
};
const M1 = { ip: '10.1.1.1', user: 'root', port: 22 };

describe('a config with no SSH key', () => {
  it('finds a machine', async () => {
    await expect(
      withMachines({ m1: M1 })(() => configService.getLocalMachine('m1'))
    ).resolves.toMatchObject(M1);
  });

  it('still says when the machine is unknown, and when there is none', async () => {
    await expect(
      withMachines({ m1: M1 })(() => configService.getLocalMachine('m2'))
    ).rejects.toThrow(/m2/);
    await expect(withMachines({})(() => configService.getLocalMachine('m1'))).rejects.toThrow();
  });

  it('control: what connects is refused for the missing key', async () => {
    await expect(withMachines({ m1: M1 })(() => configService.getLocalConfig())).rejects.toThrow(
      /no SSH key configured/
    );
  });
});
