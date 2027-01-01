/** The codes the settings keep, so that a machine that is gone can still be taken off the plan (N39). */
import { beforeEach, describe, expect, it, vi } from 'vitest';

const h = vi.hoisted(() => ({ config: {} as Record<string, unknown>, writes: 0, fails: false }));
vi.mock('../../../adapters/config-file-storage.js', () => ({
  configFileStorage: {
    updateState: (_name: string, change: (c: typeof h.config) => typeof h.config) => {
      if (h.fails) return Promise.reject(new Error('read-only'));
      h.writes += 1;
      h.config = change(h.config);
      return Promise.resolve();
    },
  },
}));
vi.mock('../../config/config-resources.js', () => ({
  configService: {
    getCurrent: () => Promise.resolve(h.config),
    getEffectiveConfigName: () => 'dev',
  },
}));
vi.mock('../../telemetry/telemetry.js', () => ({ telemetryService: { trackError: vi.fn() } }));

import { machineCodesOf, machineNamesByCode, rememberMachineCode } from '../machine-codes.js';

const [A, B] = ['a'.repeat(64), 'b'.repeat(64)];

describe('machine codes in the settings', () => {
  beforeEach(() => {
    h.config = { state: { machines: { web: { lastSeenAt: 'x' } }, reconciledAt: 'y' } };
    h.writes = 0;
    h.fails = false;
  });

  it('keeps the code before a reinstall beside the new one, and everything else', async () => {
    await rememberMachineCode('web', A);
    await rememberMachineCode('web', B);
    expect(await machineCodesOf('web')).toEqual([B, A]);
    expect(h.config).toEqual({
      state: {
        machines: { web: { lastSeenAt: 'x', machineCode: B, earlierCodes: [A] } },
        reconciledAt: 'y',
      },
    });
    expect(await machineNamesByCode()).toEqual(
      new Map([
        [B, 'web'],
        [A, 'web'],
      ])
    );
    // Back to the first code: no code is listed twice.
    await rememberMachineCode('web', A);
    expect(await machineCodesOf('web')).toEqual([A, B]);
  });

  it('writes nothing when the code is known already', async () => {
    await rememberMachineCode('web', A);
    await rememberMachineCode('web', A);
    expect(h.writes).toBe(1);
  });

  it('never fails the license when the settings cannot be written', async () => {
    h.fails = true;
    await expect(rememberMachineCode('web', A)).resolves.toBeUndefined();
  });
});
