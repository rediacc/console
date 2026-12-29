/**
 * A command that refuses inside its run, because nobody approved exactly this run with the passkey, says so with the code
 * PASSKEY_REQUIRED on its result, and no machine is asked to change anything. The real command tree and the real dispatch run;
 * only the machine is faked.
 */

import type { RdcConfig } from '@rediacc/shared/config-schema';
import { describe, expect, it, vi } from 'vitest';

await vi.hoisted(async () => {
  const { mkdtempSync } = await import('node:fs');
  const os = await import('node:os');
  const scratch = mkdtempSync(`${os.tmpdir()}/rdc-passkey-required-`);
  for (const name of ['XDG_CONFIG_HOME', 'XDG_STATE_HOME', 'XDG_CACHE_HOME']) {
    process.env[name] = scratch;
  }
  process.env.REDIACC_TELEMETRY_DISABLED = '1';
});
// The command service never runs under an AI agent, and a test may.
vi.mock('../../../utils/agent-guard.js', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../../utils/agent-guard.js')>()),
  isAgentEnvironment: () => false,
}));

import type { ExecuteOptions } from '../../executor/types.js';
import { dispatchCommand, prepareCommand } from '../command-dispatch.js';

const ORIGINAL = '11111111-1111-4111-8111-111111111111';
const COPY = '22222222-2222-4222-8222-222222222222';
const config = {
  schemaVersion: 3,
  id: '00000000-0000-4000-8000-0000000000bb',
  version: 1,
  credentials: { ssh: { privateKey: 'KEY' } },
  resources: {
    machines: { m1: { ip: '10.1.1.1', user: 'root', port: 22 } },
    repositories: {
      shop: {
        grand: 'latest',
        placement: { machine: 'm1' },
        tags: {
          latest: { repositoryGuid: ORIGINAL },
          trial: { repositoryGuid: COPY, grandGuid: ORIGINAL, parentGuid: ORIGINAL },
        },
      },
    },
  },
  state: { repos: { shop: { latest: { networkId: 2816 }, trial: { networkId: 2880 } } } },
  encryption: { mode: 'plaintext' },
} as unknown as RdcConfig;

const CHANGES = [
  'repository_policy_set',
  'repository_gpu_grant',
  'repository_permission_grant',
] as const;

async function run(pathKey: string, params: object, agent: boolean) {
  const asked: string[] = [];
  const { result } = await dispatchCommand({
    prepared: {
      ...prepareCommand(pathKey, { ...params }, { ref: 'shop:trial' }),
      proof: { sealed: true, approved: false },
    },
    executor: {
      execute: (call: ExecuteOptions) => {
        asked.push(call.functionName);
        return Promise.resolve({ success: true, exitCode: 0, durationMs: 1, stdout: 'ok' });
      },
    },
    onEvent: () => undefined,
    config: structuredClone(config),
    agent,
  });
  expect(CHANGES.filter((one) => asked.includes(one))).toEqual([]);
  expect(result.success).toBe(false);
  return result.errorCode;
}

describe('a run that only lacks the passkey', () => {
  it.each([
    ['repo policy set', { egress: 'open' }],
    ['repo gpu grant', { device: 'nvidia.com/gpu=all' }],
    ['repo privilege grant', { root: true }],
  ])('of `%s` says so on its result, to a person and not to an AI', async (pathKey, params) => {
    expect(await run(pathKey, params, false)).toBe('PASSKEY_REQUIRED');
    expect(await run(pathKey, params, true)).not.toBe('PASSKEY_REQUIRED');
  });
});
