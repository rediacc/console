/**
 * The listings that name machines, run as the hosted service runs them: the real command on the slice its rule cuts
 * and on the whole config must answer the same, so a narrower slice loses nothing (finding #dc29a962).
 */

import { getCommand } from '@rediacc/shared/cli-contract';
import type { RdcConfig } from '@rediacc/shared/config-schema';
import {
  cuttableLeaves,
  documentFromSections,
  resolveSlice,
  wireSections,
} from '@rediacc/shared/config-slices';
import type { EffectivePolicy } from '@rediacc/shared/policy';
import { describe, expect, it } from 'vitest';
import type { Executor } from '../../../services/executor/types.js';
import { dispatchCommand, prepareCommand } from '../../../services/serve/command-dispatch.js';
import { SliceIntentRecorder } from '../../../services/serve/sliced-config.js';

const ID = '00000000-0000-0000-0000-0000000005c4';
const strategy = (schedule: string) => ({
  destinations: [{ kind: 'hosted-service', name: 'd', target: 'store' }],
  schedule,
});

const doc = {
  schemaVersion: 3,
  id: ID,
  version: 4,
  account: { accountServer: 'https://eu.example', team: 'core' },
  defaults: { machine: 'prod', language: 'en' },
  credentials: { ssh: { privateKey: 'PRIVATE', publicKey: 'ssh-ed25519 AAA' } },
  resources: {
    machines: {
      prod: {
        ip: '10.0.0.1',
        user: 'rediacc',
        port: 2222,
        datastore: '/mnt/own',
        backupStrategies: ['nightly'],
      },
      dev: { ip: '10.0.0.2', user: 'ops', backupStrategies: ['nightly'] },
      node: { ip: '10.0.0.3', user: 'rediacc', cluster: { cluster: 'k3', pool: 'agents' } },
    },
    datastores: { pg: { backend: { kind: 'local', machine: 'prod', path: '/mnt/d' } } },
    clusters: { k3: { provider: 'kvm', pools: [{ name: 'agents', role: 'k8s-agent', count: 1 }] } },
    repositories: {
      shop: {
        placement: { machine: 'prod' },
        grand: 'latest',
        tags: {
          latest: { repositoryGuid: '00000000-0000-4000-8000-000000000002', credential: 'p' },
        },
      },
    },
    backupStrategies: { idle: strategy('0 4 * * 0'), nightly: strategy('0 3 * * *') },
  },
  state: { repos: { shop: { latest: { networkId: 2816 } } } },
} as unknown as RdcConfig;

const whole = wireSections(doc);

function sectionsOf(pointers: string[]): Record<string, unknown> {
  const opened: Record<string, Record<string, unknown>> = {};
  for (const leaf of cuttableLeaves(pointers, whole).leaves) {
    const [, section, child] = leaf.split('/');
    opened[section] = {
      ...opened[section],
      [child]: (whole[section] as Record<string, unknown>)[child],
    };
  }
  return opened;
}

async function answer(
  sections: Record<string, unknown>,
  pathKey: string,
  params: Record<string, unknown>,
  positionals: Record<string, unknown>
) {
  const recorder = new SliceIntentRecorder(
    documentFromSections(structuredClone(sections), { id: ID, version: 4 }),
    { storeId: 's', configId: ID, teamId: null },
    4,
    {} as EffectivePolicy
  );
  const outcome = await dispatchCommand({
    prepared: prepareCommand(pathKey, params, positionals),
    executor: {} as Executor,
    onEvent: () => undefined,
    config: recorder.config,
  });
  expect(outcome.result.success, outcome.stderr).toBe(true);
  return (JSON.parse(outcome.stdout) as { data: Record<string, unknown>[] }).data;
}

async function both(
  pathKey: string,
  params: Record<string, unknown> = {},
  positionals: Record<string, unknown> = {}
) {
  const entry = getCommand(pathKey);
  if (!entry) throw new Error(`no contract command ${pathKey}`);
  const { pointers } = resolveSlice(entry, { pathKey, params, positionals }, whole);
  return {
    pointers,
    sliced: await answer(sectionsOf(pointers), pathKey, params, positionals),
    full: await answer(whole, pathKey, params, positionals),
  };
}

describe('machine list', () => {
  it('reads the machines only', async () => {
    const { pointers } = await both('machine list');
    expect(pointers).toEqual(['/machines/dev', '/machines/node', '/machines/prod']);
  });

  it.each([
    [{}, ['dev', 'node', 'prod']],
    [{ search: 'd' }, ['dev', 'node', 'prod']],
    [{ sort: 'port', desc: true }, ['prod', 'dev', 'node']],
    [{ sort: 'datastore' }, undefined],
  ])('answers on its slice what it answers on the whole config: %j', async (params, names) => {
    const { sliced, full } = await both('machine list', params);
    expect(sliced).toEqual(full);
    expect(full).toHaveLength(3);
    if (names) expect(new Set(full.map((row) => row.name))).toEqual(new Set(names));
  });
});

describe('backup strategy list and show', () => {
  it.each([
    ['backup strategy list', {}],
    ['backup strategy show', {}],
    ['backup strategy show', { strategy: 'nightly' }],
  ])('%s %j names the machines that bind a strategy', async (pathKey, positionals) => {
    const { sliced, full } = await both(pathKey, {}, positionals);
    expect(sliced).toEqual(full);
    expect(sliced.find((row) => row.name === 'nightly')?.machines).toBe('dev,prod');
  });

  it('control: a strategy no machine binds still says that it does not run', async () => {
    const { sliced } = await both('backup strategy show', {}, { strategy: 'idle' });
    expect(sliced[0].machines).toBe('none (does not run)');
  });
});
