/** A deleted repository, or a deleted pushed copy, takes the base copies of its pushes with it, on both machines. */

import type { RdcConfig } from '@rediacc/shared/config-schema';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const APP = '11111111-1111-4111-8111-111111111111';
const TO_B = '22222222-2222-4222-8222-222222222222';
const TO_C = '33333333-3333-4333-8333-333333333333';
const OTHER = '44444444-4444-4444-8444-444444444444';
const NEXT = '55555555-5555-4555-8555-555555555555';

type Params = { remove?: string };

const h = vi.hoisted(() => ({
  config: {} as Record<string, unknown>,
  /** The base copies on each machine. One without an entry does not answer. */
  disks: {} as Record<string, string[]>,
  /** What a machine says of a disk instead of removing it. */
  verdicts: {} as Record<string, string>,
  /** A datastore that a machine cannot read. */
  unread: {} as Record<string, string>,
  older: new Set<string>(),
  calls: [] as { machine: string; params: { remove?: string } }[],
  said: [] as string[],
  agent: false,
  /** GUIDs that some config of this computer has as an app. */
  apps: new Set<string>(),
  /** The base copies with a mark, by GUID: the app that the push was for. */
  marks: {} as Record<string, string>,
  isServed: false,
  writeFails: false,
  /** Why the configs of this computer cannot be read. */
  unreadable: undefined as string | undefined,
  /** What the config names as left at each time that a machine is asked. */
  namesWhenAsked: [] as string[][],
  /** A machine that lists, and does not answer to a removal. */
  mute: undefined as string | undefined,
}));
vi.mock('../prune.js', () => ({
  knownBases: () =>
    h.unreadable === undefined
      ? Promise.resolve({ apps: h.apps, names: new Map(), bases: new Map() })
      : Promise.reject(new Error(h.unreadable)),
}));
vi.mock('../../core/request-context.js', async (original) => ({
  ...(await original<object>()),
  currentRequestContext: () => (h.isServed ? {} : undefined),
}));

const config = () => h.config as unknown as RdcConfig;
const record = () => config().state?.repos?.shop.latest as { pushState?: Record<string, object> };

vi.mock('../../config/config-resources.js', () => ({
  configService: {
    getCurrent: () => Promise.resolve(structuredClone(h.config)),
    getEffectiveConfigName: () => 'main',
    getRepository: () =>
      Promise.resolve({
        ...config().resources?.repositories?.shop.tags.latest,
        ...structuredClone(record()),
        placement: { machine: 'a' },
      }),
    listRepositories: () =>
      Promise.resolve([
        { name: 'shop:latest', config: { repositoryGuid: APP, ...structuredClone(record()) } },
      ]),
    addRepository: (_name: string, { pushState }: { pushState?: Record<string, object> }) => {
      record().pushState = pushState;
      return Promise.resolve();
    },
  },
}));
vi.mock('../../config/synced-write.js', () => ({
  updateSyncedConfig: (_name: string, change: (config: object) => Record<string, unknown>) => {
    if (h.writeFails) return Promise.reject(new Error('read only'));
    h.config = change(structuredClone(h.config));
    return Promise.resolve();
  },
}));
vi.mock('../../core/output.js', () => ({
  outputService: {
    info: (line: string) => h.said.push(line),
    warn: (line: string) => h.said.push(`warn: ${line}`),
  },
}));
vi.mock('../../../utils/ai-asking.js', () => ({ isAiAsking: () => h.agent, logForAi: () => ({}) }));
vi.mock('../../executor/executor-factory.js', () => ({
  getExecutor: () => ({
    execute: ({ machineName, params }: { machineName: string; params: Params }) => {
      h.namesWhenAsked.push(Object.keys(left() ?? {}));
      if (params.remove !== undefined) h.calls.push({ machine: machineName, params });
      return Promise.resolve(run(machineName, params));
    },
  }),
}));

function run(machine: string, { remove }: Params) {
  if (h.older.has(machine)) {
    return { success: false, exitCode: 1, error: 'unknown function: repository_push_bases' };
  }
  const isMute = remove !== undefined && h.mute === machine;
  if (isMute || !(machine in h.disks))
    return { success: false, exitCode: 255, error: 'no route to host' };
  const orders = (remove?.split(',') ?? []).map((guid) => {
    const isThere = h.disks[machine].includes(guid);
    const verdict = isThere ? (h.verdicts[guid] ?? 'removed') : 'not_there';
    if (verdict === 'removed') h.disks[machine] = h.disks[machine].filter((one) => one !== guid);
    const size = { bytes: 4 * 2 ** 30, frees: 2 ** 30 };
    return { guid, datastore: '/data', verdict, ...size, text: verdict === 'busy' ? 'in use' : '' };
  });
  const store = { path: '/data', error: h.unread[machine] ?? '', bases: marked(machine) };
  return { success: true, exitCode: 0, stdout: JSON.stringify({ datastores: [store], orders }) };
}

const marked = (machine: string) =>
  h.disks[machine].flatMap((guid) =>
    guid in h.marks ? [{ guid, noted: true, kind: 'push', app: h.marks[guid] }] : []
  );

import { basesNamedBy, noteBasesOf } from '../../config/left-push-bases.js';
import { basesAmong, clearPushBases, roomOf } from '../push-bases.js';

const gone = (more: object = {}) => clearPushBases({ name: 'shop:latest', guid: APP, ...more });
const left = () => config().leftCopies?.pushBases;
const said = () => h.said.join('\n');

beforeEach(() => {
  const push = (verifiedBase: string) => ({ verifiedBase, lastPushAt: 'then', method: 'delta' });
  h.config = {
    resources: {
      machines: { a: {}, b: {}, c: {} },
      repositories: {
        shop: { placement: { machine: 'a' }, tags: { latest: { repositoryGuid: APP } } },
      },
    },
    state: { repos: { shop: { latest: { pushState: { b: push(TO_B), c: push(TO_C) } } } } },
  };
  h.disks = { a: [TO_B, TO_C, OTHER], b: [TO_B], c: [TO_C] };
  Object.assign(h, {
    verdicts: {},
    unread: {},
    calls: [],
    said: [],
    agent: false,
    isServed: false,
  });
  Object.assign(h, { marks: {}, apps: new Set() });
  h.older.clear();
  Object.assign(h, {
    writeFails: false,
    unreadable: undefined,
    namesWhenAsked: [],
    mute: undefined,
  });
});

describe('the base copies of a deleted repository', () => {
  it('go from its own machine and from each one that it was pushed to, and no other disk does', async () => {
    await gone();
    expect(h.disks).toEqual({ a: [OTHER], b: [], c: [] });
    expect(h.calls).toEqual([
      { machine: 'a', params: { remove: `${TO_B},${TO_C}` } },
      { machine: 'b', params: { remove: TO_B } },
      { machine: 'c', params: { remove: TO_C } },
    ]);
    // The record still says where the pushed copies are.
    expect(record().pushState).toEqual({
      b: { lastPushAt: 'then', method: 'delta' },
      c: { lastPushAt: 'then', method: 'delta' },
    });
    expect(left()).toBeUndefined();
    expect(said()).toMatch(/removed too.*at least 4G/);
  });

  it('go as well when only the mark on the machine says whose they are', async () => {
    h.disks.b = [TO_B, OTHER, NEXT];
    h.marks = { [OTHER]: APP, [NEXT]: TO_C };
    await gone();
    expect(h.disks.b).toEqual([NEXT]);
  });

  it('stay when a config of this computer has one as an app', async () => {
    h.apps = new Set([TO_B, OTHER]);
    h.marks = { [OTHER]: APP };
    await gone();
    expect(h.disks).toEqual({ a: [TO_B, OTHER], b: [TO_B], c: [] });
    expect(left()).toBeUndefined();
  });

  it('stay everywhere, with their names in the config, where one config alone is known', async () => {
    h.isServed = true;
    const before = structuredClone(h.disks);
    await gone();
    expect(h.disks).toEqual(before);
    expect(left()).toMatchObject({
      [TO_B]: { machines: ['a', 'b'] },
      [TO_C]: { machines: ['a', 'c'] },
    });
    expect(said()).toMatch(/still on b: .*one config only/);
  });

  it('stay everywhere, with their names in the config, when a config of this computer cannot be read', async () => {
    h.unreadable = 'other (not JSON)';
    const before = structuredClone(h.disks);
    await gone();
    expect(h.disks).toEqual(before);
    expect(left()).toMatchObject({
      [TO_B]: { machines: ['a', 'b'] },
      [TO_C]: { machines: ['a', 'c'] },
    });
    expect(said()).toMatch(/still on b: other \(not JSON\)/);
  });

  it('have their names in the list before any machine is asked, so that a run that ends early keeps them', async () => {
    await gone();
    expect(h.namesWhenAsked[0]).toEqual([TO_B, TO_C]);
    expect(left()).toBeUndefined();
  });

  it.each([
    ['uses it', () => void (h.verdicts[OTHER] = 'busy'), 'in use'],
    ['does not answer any more', () => void (h.mute = 'b'), 'no route to host'],
  ])(
    'are named also when only a mark says whose one is and the machine %s',
    async (_what, prepare, why) => {
      h.disks.b = [TO_B, OTHER];
      h.disks.a = [TO_B, TO_C];
      h.marks = { [OTHER]: APP };
      prepare();
      await gone();
      expect(h.disks.b).toContain(OTHER);
      expect(left()?.[OTHER]).toMatchObject({
        repository: 'shop:latest',
        guid: APP,
        machines: ['b'],
      });
      expect(said()).toMatch(new RegExp(`still on b: .*${why}`));
    }
  );

  it('ask no machine when no push has kept one', async () => {
    record().pushState = { b: { lastPushAt: 'then', method: 'rsync' } };
    await gone();
    expect(h.calls).toEqual([]);
    expect(h.said).toEqual([]);
  });

  it.each([
    ['does not answer', () => void delete h.disks.b, 'no route to host'],
    ['has an older renet', () => void h.older.add('b'), 'is older'],
    ['uses one', () => void (h.verdicts[TO_B] = 'busy'), 'in use'],
    [
      'cannot read a datastore',
      () => void Object.assign(h, { unread: { b: 'not mounted' }, disks: { ...h.disks, b: [] } }),
      'not mounted',
    ],
    ['has left the config', () => void delete config().resources?.machines?.b, 'not in the config'],
  ])(
    'are named, with the machine, and stay in the config when it %s',
    async (_what, prepare, why) => {
      prepare();
      if (why === 'in use') h.disks.a = [TO_C, OTHER];
      await gone();
      expect(left()).toEqual({
        [TO_B]: {
          repository: 'shop:latest',
          guid: APP,
          machines: ['b'],
          since: expect.any(String),
        },
      });
      expect(said()).toMatch(new RegExp(`warn: .*shop:latest.* still on b: .*${why}`));
      expect(said()).toContain('rdc machine prune b --push-bases');
      expect(record().pushState?.b).not.toHaveProperty('verifiedBase');
    }
  );

  it('keep their names in the push record when the list cannot be written', async () => {
    delete h.disks.b;
    h.writeFails = true;
    await gone();
    expect(record().pushState?.b).toHaveProperty('verifiedBase', TO_B);
    expect(record().pushState?.c).not.toHaveProperty('verifiedBase');
  });

  it('count as settled when one was opened there, since it is an app then', async () => {
    h.verdicts[TO_B] = 'is_app';
    await gone();
    expect(h.disks.b).toEqual([TO_B]);
    expect(left()).toBeUndefined();
    expect(said()).not.toContain('warn');
  });

  it('are left alone when the name belongs to another repository by now', async () => {
    await gone({ guid: OTHER });
    expect(h.calls).toEqual([]);
  });

  it('give an AI no command that deletes', async () => {
    delete h.disks.b;
    h.agent = true;
    await gone();
    expect(said()).toMatch(/warn: .* still on b/);
    expect(said()).not.toContain('machine prune');
  });

  it('never fail the delete', async () => {
    h.config.resources = null;
    await expect(gone()).resolves.toBeUndefined();
  });
});

describe('the base copies of a deleted pushed copy', () => {
  it('go from both machines, and those of the other pushes stay', async () => {
    await gone({ only: 'b' });
    expect(h.disks).toEqual({ a: [TO_C, OTHER], b: [], c: [TO_C] });
    expect(h.calls).toEqual([
      { machine: 'a', params: { remove: TO_B } },
      { machine: 'b', params: { remove: TO_B } },
    ]);
    expect(record().pushState?.c).toHaveProperty('verifiedBase', TO_C);
  });
});

describe('the names of base copies', () => {
  it('go to the list when an entry is archived with its push records', async () => {
    await noteBasesOf('main', [
      ['shop:latest', { repositoryGuid: APP, placement: { machine: 'a' }, ...record() } as never],
    ]);
    expect(left()).toMatchObject({
      [TO_B]: { machines: ['a', 'b'] },
      [TO_C]: { machines: ['a', 'c'] },
    });
  });

  it('come with the machine that has the datastore of the entry', () => {
    const state = { datastores: { tier1: { attachedTo: 'z' } } } as never;
    const entry = { repositoryGuid: APP, placement: { datastore: 'tier1' }, ...record() } as never;
    expect(basesNamedBy({ state }, 'shop:latest', entry, ['b'])).toMatchObject([
      { base: TO_B, machines: ['z', 'b'] },
    ]);
  });

  it('are no apps, unless some config of this computer has an app with the GUID', async () => {
    h.apps = new Set([TO_B]);
    expect([...(await basesAmong([TO_B, TO_C.toUpperCase(), OTHER]))]).toEqual([TO_C]);
  });

  it('are certain only when every config can be read, which nobody needs for other disks', async () => {
    h.unreadable = 'other (not JSON)';
    await expect(basesAmong([TO_B])).rejects.toThrow('not JSON');
    expect([...(await basesAmong([OTHER]))]).toEqual([]);
  });

  it('stop the entry from leaving when they cannot be written down', async () => {
    h.writeFails = true;
    const entry = { repositoryGuid: APP, placement: { machine: 'a' }, ...record() } as never;
    await expect(noteBasesOf('main', [['shop:latest', entry]])).rejects.toThrow('read only');
  });
});

it('the room is a promise only where it was measured', () => {
  const measured = { bytes: 4 * 2 ** 30, frees: 2 ** 30 };
  expect(roomOf([measured, measured])).toBe('at least 2G');
  expect(roomOf([measured, { bytes: 2 ** 30, frees: null }])).toBe('up to 5G');
});
