/** What the steps of a list would make is known to its later steps, on a copy of the config. */
import type { AiApprovalCommand } from '@rediacc/shared/cli-contract/wire';
import type { RdcConfig } from '@rediacc/shared/config-schema';
import { expect, it } from 'vitest';
import { appOf, configAfter } from '../planned-config.js';

const guid = (n: number) => `00000000-0000-4000-8000-00000000000${n}`;
const CONFIG = {
  resources: {
    machines: { m1: { ip: '10.0.0.1' }, m2: { ip: '10.0.0.2' } },
    repositories: {
      shop: {
        ...{ grand: 'latest', placement: { machine: 'm1' } },
        tags: { latest: { repositoryGuid: guid(1) } },
      },
    },
  },
} as unknown as RdcConfig;
const run = (pathKey: string, positionals: object, params: object = {}): AiApprovalCommand => ({
  ...{ pathKey, positionals: { ...positionals }, params: { ...params } },
});

it('knows a fork by its name, on the machine of its app, and as a fork', () => {
  const before = structuredClone(CONFIG);
  const after = configAfter(CONFIG, run('repo fork', { ref: 'shop' }, { tag: 'try' }), 0);
  expect(appOf(after, 'shop:try')?.record).toMatchObject({
    ...{ grandGuid: guid(1), parentGuid: guid(1), placement: { machine: 'm1' } },
  });
  // The original stays what it was, and so does the config itself.
  expect(appOf(after, 'shop')?.record.repositoryGuid).toBe(guid(1));
  expect(CONFIG).toEqual(before);
  expect(appOf(CONFIG, 'shop:try')).toBeUndefined();
});

it('knows a fork on another machine by the name that it gets there', () => {
  const after = configAfter(
    CONFIG,
    run('repo fork', { ref: 'shop@m1' }, { tag: 'try', to: 'm2' }),
    0
  );
  expect(appOf(after, 'shop-m2:try')?.record.placement).toEqual({ machine: 'm2' });
});

it('knows a fork of a fork that an earlier step made', () => {
  const one = configAfter(CONFIG, run('repo fork', { ref: 'shop' }, { tag: 'a' }), 0);
  const two = configAfter(one, run('repo fork', { ref: 'shop:a' }, { tag: 'b' }), 1);
  const [a, b] = [appOf(two, 'shop:a'), appOf(two, 'shop:b')].map((app) => app?.record);
  expect(b?.parentGuid).toBe(a?.repositoryGuid);
  expect(b?.repositoryGuid).not.toBe(a?.repositoryGuid);
  expect(b?.grandGuid).toBe(guid(1));
});

it('knows a new app and a new machine, and leaves the config alone for any other command', () => {
  const app = configAfter(CONFIG, run('repo create', { name: 'wiki' }, { machine: 'm2' }), 0);
  expect(appOf(app, 'wiki')?.record.placement).toEqual({ machine: 'm2' });
  const machine = configAfter(CONFIG, run('machine add', { name: 'm3' }, { ip: '10.0.0.3' }), 0);
  expect(Object.keys(machine.resources?.machines ?? {})).toEqual(['m1', 'm2', 'm3']);
  expect(configAfter(CONFIG, run('repo up', { ref: 'shop' }), 0)).toBe(CONFIG);
  expect(configAfter(CONFIG, run('repo fork', { ref: 'nobody' }, { tag: 'x' }), 0)).toBe(CONFIG);
});
