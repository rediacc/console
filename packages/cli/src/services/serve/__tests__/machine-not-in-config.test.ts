/**
 * A console run is handed the slice of the config its request names, so a machine the config does not hold leaves the
 * run with no machine at all. The answer says that this machine is not in the config, never that the config has none
 * (bench 2026-12-22: `machine status hostinger` on a config of two machines).
 */
import type { RdcConfig } from '@rediacc/shared/config-schema';
import type { EffectivePolicy } from '@rediacc/shared/policy';
import { describe, expect, it } from 'vitest';
import { configService } from '../../config/config-resources.js';
import {
  createOutputState,
  createRequestConfigScope,
  runInRequestContext,
} from '../../core/request-context.js';
import { machineStatusJob } from '../../machine/machine-status.js';
import { SliceIntentRecorder } from '../sliced-config.js';

const TARGET = { storeId: 's', configId: 'c', teamId: null };

function documentOf(machines: Record<string, unknown>): RdcConfig {
  return {
    schemaVersion: 3,
    id: 'c',
    version: 1,
    encryption: { mode: 'plaintext' },
    credentials: { ssh: { privateKey: 'KEY' } },
    resources: { machines, repositories: {} },
  } as unknown as RdcConfig;
}

/** Run `body` as a dispatch on `config`, with the slice pointers a sliced run carries. */
function run<T>(config: RdcConfig, pointers: string[] | null, body: () => Promise<T>): Promise<T> {
  if (pointers) {
    new SliceIntentRecorder(config, TARGET, 1, {} as EffectivePolicy, new Set(pointers));
  }
  return runInRequestContext(
    {
      output: createOutputState(),
      stdout: [],
      stderr: [],
      config: createRequestConfigScope(config),
    },
    body
  );
}

const asked = ['/clusters/hostinger', '/credentials/ssh', '/machines/hostinger'];

describe('a machine the config does not hold', () => {
  it('is named as not in the config when the run was handed no machine', async () => {
    const failure = run(documentOf({}), asked, () => machineStatusJob('hostinger'));
    await expect(failure).rejects.toMatchObject({
      message: 'Machine "hostinger" is not in this config.',
      code: 'NOT_FOUND',
      details: ['/machines/hostinger'],
    });
  });

  it('never lists the slice as if it were the config when the run was handed another machine', async () => {
    const one = documentOf({ 'prod-1': { ip: '10.0.0.1', user: 'deploy' } });
    const pointers = [...asked, '/machines/prod-1'];
    const lookups: (() => Promise<unknown>)[] = [
      () => machineStatusJob('hostinger'),
      () => configService.getLocalMachine('hostinger'),
    ];
    for (const lookup of lookups) {
      await expect(run(one, pointers, lookup)).rejects.toMatchObject({
        message: 'Machine "hostinger" is not in this config.',
        details: ['/machines/hostinger'],
      });
    }
  });

  it('CONTROL: a config with no machine still says so when no machine was named', async () => {
    await expect(
      run(documentOf({}), ['/credentials/ssh'], () => configService.getLocalConfig())
    ).rejects.toThrow('has no machines configured');
  });

  it('CONTROL: a run on the whole config lists the machines it holds', async () => {
    const two = documentOf({
      'prod-1': { ip: '10.0.0.1', user: 'deploy' },
      'prod-2': { ip: '10.0.0.2', user: 'deploy' },
    });
    await expect(run(two, null, () => machineStatusJob('hostinger'))).rejects.toThrow(
      'Machine "hostinger" not found. Available: prod-1, prod-2'
    );
  });
});
