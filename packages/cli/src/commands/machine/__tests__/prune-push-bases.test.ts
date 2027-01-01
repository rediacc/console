/** `machine prune <machine> --push-bases` removes what is certainly a base copy of a push, and nothing else. */

import { Command } from 'commander';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const APP = '11111111-1111-4111-8111-111111111111';
const NOTED = '22222222-2222-4222-8222-222222222222';
const NAMED = '33333333-3333-4333-8333-333333333333';
const LOST = '44444444-4444-4444-8444-444444444444';
const COPY = '55555555-5555-4555-8555-555555555555';
const MOVE = '66666666-6666-4666-8666-666666666666';

const h = vi.hoisted(() => ({
  configs: {} as Record<string, unknown>,
  stores: [] as { path: string; error: string; bases: object[] }[],
  verdicts: {} as Record<string, string>,
  calls: [] as { functionName: string; params: Record<string, unknown>; asIs?: boolean }[],
  said: [] as string[],
  printed: [] as Record<string, unknown>[],
  asked: [] as string[],
  yes: true,
  fails: undefined as { exitCode: number; error: string } | undefined,
  meanwhile: undefined as (() => void) | undefined,
  agent: false,
  format: 'table',
}));

vi.mock('../../../utils/errors.js', async (original) => ({
  ...(await original<object>()),
  getOutputFormat: () => h.format,
  handleError: (error: unknown) => {
    throw error;
  },
}));
vi.mock('../../../utils/prompt.js', () => ({
  askConfirm: (question: string) => {
    h.asked.push(question);
    h.meanwhile?.();
    return Promise.resolve(h.yes);
  },
}));
vi.mock('../../../utils/ai-asking.js', async (original) => ({
  ...(await original<object>()),
  isAiAsking: () => h.agent,
}));
vi.mock('../../_validate.js', () => ({ assertMachineExists: () => Promise.resolve() }));
vi.mock('../../../services/core/output.js', () => ({
  outputService: {
    info: (line: string) => h.said.push(line),
    warn: (line: string) => h.said.push(`warn: ${line}`),
    success: (line: string) => h.said.push(line),
    report: (line: string) => h.said.push(line),
    print: (data: Record<string, unknown>) => h.printed.push(data),
  },
}));
vi.mock('../../../services/config/config-resources.js', () => ({
  configService: {
    getCurrent: () => Promise.resolve(structuredClone(h.configs.main)),
    getCurrentName: () => 'main',
    getEffectiveConfigName: () => 'main',
    listRepositories: () => Promise.resolve([]),
    listArchivedRepositories: () => Promise.resolve([]),
  },
}));
vi.mock('../../../adapters/config-file-storage.js', () => ({
  configFileStorage: {
    list: () => Promise.resolve(Object.keys(h.configs)),
    load: (name: string) =>
      h.configs[name] === 'broken'
        ? Promise.reject(new Error('not JSON'))
        : Promise.resolve(h.configs[name]),
  },
}));
vi.mock('../../../services/config/synced-write.js', () => ({
  updateSyncedConfig: (name: string, change: (config: object) => object) => {
    h.configs[name] = change(structuredClone(h.configs[name] as object));
    return Promise.resolve();
  },
}));
vi.mock('../../../services/executor/executor-factory.js', () => ({
  getExecutor: () => ({
    execute: (call: (typeof h.calls)[number]) => {
      h.calls.push(call);
      if (h.fails) return Promise.resolve({ success: false, ...h.fails });
      const guids = String(call.params.remove ?? '')
        .split(',')
        .filter(Boolean);
      const orders = guids.map((guid) => ({
        ...{ guid, datastore: '/data', verdict: h.verdicts[guid] ?? 'removed' },
        ...{
          bytes: 4 * 2 ** 30,
          frees: 2 ** 30,
          text: guid in h.verdicts ? 'a push is at it' : '',
        },
      }));
      const stdout = JSON.stringify({ datastores: h.stores, orders });
      return Promise.resolve({ success: true, exitCode: 0, stdout });
    },
  }),
}));

import { createOutputState, runInRequestContext } from '../../../services/core/request-context.js';
import { registerPruneCommand } from '../prune.js';

const disk = (guid: string, more: object = {}) => ({
  ...{ guid, noted: false, kind: '', app: '', peer: '', received: false },
  ...{ since: '2026-12-01T10:00:00Z', bytes: 4 * 2 ** 30, frees: 2 ** 30, same_header: [] },
  ...more,
});
const app = (guid: string, state: object = {}) => ({
  resources: { repositories: { shop: { tags: { latest: { repositoryGuid: guid } } } } },
  state,
});

const prune = (...args: string[]) => {
  const program = new Command().exitOverride();
  registerPruneCommand(program);
  return program.parseAsync(['node', 'rdc', 'prune', 'm1', '--push-bases', ...args]);
};
/** What renet was told to remove. */
const ordered = () => h.calls.flatMap(({ params }) => (params.remove ? [params.remove] : []));
const said = () => h.said.join('\n');

beforeEach(() => {
  h.configs = {
    main: app(APP, {
      repos: { shop: { latest: { pushState: { m1: { verifiedBase: NAMED } } } } },
    }),
  };
  h.stores = [
    {
      ...{ path: '/data', error: '' },
      bases: [disk(NOTED, { noted: true, kind: 'push', app: APP }), disk(NAMED)],
    },
  ];
  Object.assign(h, { verdicts: {}, calls: [], said: [], printed: [], asked: [] });
  Object.assign(h, {
    fails: undefined,
    yes: true,
    meanwhile: undefined,
    agent: false,
    format: 'table',
  });
});
afterEach(() => {
  process.exitCode = 0;
});

describe('a disk that is not certainly a base copy stays', () => {
  it('a real app whose record is gone', async () => {
    h.stores[0].bases = [disk(LOST)];
    await prune('--yes');
    expect(ordered()).toEqual([]);
    expect(said()).toMatch(new RegExp(`never removed by this command.*\\n.*${LOST}`));
  });

  it('a pushed copy of a fork without an entry, which has the disk header of the app', async () => {
    h.stores[0].bases = [disk(COPY, { same_header: [APP] }), disk(NAMED)];
    await prune('--yes');
    expect(ordered()).toEqual([NAMED]);
    expect(said()).toMatch(
      new RegExp(`fork that was pushed here on purpose.*\\n.*${COPY}: of shop:latest`)
    );
  });

  it('one that another config has as an app, in use or archived, though a push record names it', async () => {
    h.configs.other = app(NAMED);
    await prune('--yes');
    h.configs.other = {
      resources: { deletedRepositories: [{ repositoryGuid: NAMED, deletedAt: 'then' }] },
    };
    await prune('--yes');
    expect(ordered()).toEqual([NOTED, NOTED]);
  });

  it('one that an open move needs', async () => {
    h.stores[0].bases = [disk(MOVE, { noted: true, kind: 'move', app: APP })];
    await prune('--yes');
    expect(ordered()).toEqual([]);
    expect(said()).toContain(MOVE);
  });

  it('all of them, when one config cannot be read', async () => {
    h.configs.other = 'broken';
    await expect(prune('--yes')).rejects.toThrow(/other/);
    expect(h.calls).toEqual([]);
  });

  it('one that became an app in a config while the question was open', async () => {
    h.meanwhile = () => void (h.configs.other = app(NAMED));
    await prune();
    expect(ordered()).toEqual([NOTED]);
    expect(said()).toMatch(new RegExp(`warn: ${NAMED} on /data, .* stays: a config .* has an app`));
  });
});

describe('the certain ones', () => {
  it('go after a question with the app, the room, the time and what the next push costs', async () => {
    await prune();
    expect(h.asked).toHaveLength(1);
    expect(h.asked[0]).toContain(`${NOTED}: of shop:latest, at least 1G, since 2026-12-01`);
    expect(h.asked[0]).toContain(`${NAMED}: of shop:latest`);
    expect(h.asked[0]).toContain('Room that becomes free: at least 2G');
    expect(h.asked[0]).toContain('sends the whole image once: shop:latest.');
    expect(ordered()).toEqual([`${NOTED},${NAMED}`]);
  });

  it('are the only thing that this option touches', async () => {
    await prune('--yes');
    expect(new Set(h.calls.map(({ functionName }) => functionName))).toEqual(
      new Set(['repository_push_bases'])
    );
  });

  it('are listed before they go also with --yes', async () => {
    await prune('--yes');
    expect(h.asked).toEqual([]);
    expect(said()).toMatch(new RegExp(`${NOTED}: of shop:latest[^]*Removed base copies: 2`));
  });

  it('stay without a yes', async () => {
    h.yes = false;
    await prune();
    expect(ordered()).toEqual([]);
  });

  it.each(['busy', 'failed'])(
    'are said one by one when the machine left one, and the command fails then: %s',
    async (verdict) => {
      h.verdicts[NAMED] = verdict;
      await prune('--yes');
      expect(said()).toMatch(
        new RegExp(`warn: ${NAMED} on /data, of \\S+, stays: a push is at it`)
      );
      expect(process.exitCode).toBe(1);
    }
  );

  it('leave the list of what is left once the machine has settled them, and one that stays keeps its name', async () => {
    const note = (...machines: string[]) => ({
      ...{ repository: 'shop:latest', guid: APP, since: 'then' },
      machines,
    });
    const pushBases = {
      [NAMED]: note('m1'),
      [COPY]: note('m1', 'm2'),
      [LOST]: note('m1'),
      [MOVE]: note('m1'),
    };
    h.configs.main = { ...app(APP), leftCopies: { pushBases } };
    h.stores[0].bases = [disk(NAMED), disk(COPY), disk(LOST)];
    h.verdicts[LOST] = 'busy';
    await prune('--yes');
    expect(ordered()).toEqual([`${NAMED},${COPY},${LOST}`]);
    // One goes, one is still on another machine, one is in use, and of the last this machine has said nothing.
    expect(h.configs.main).toHaveProperty('leftCopies.pushBases', {
      [COPY]: note('m2'),
      [LOST]: note('m1'),
      [MOVE]: note('m1'),
    });
  });

  it('are listed only with --dry-run, for an AI and inside a service, also with --yes', async () => {
    await prune('--dry-run', '--yes');
    h.agent = true;
    await prune('--yes');
    h.agent = false;
    await runInRequestContext({ output: createOutputState(), stdout: [], stderr: [] }, () =>
      prune('--yes')
    );
    expect(ordered()).toEqual([]);
    expect(h.asked).toEqual([]);
    // A look changes nothing on the machine, its renet included.
    expect(h.calls.map(({ asIs }) => asIs)).toEqual([true, true, true]);
    expect(said().split(NOTED)).toHaveLength(4);
    expect(said()).toContain('an AI gets the list, and a person removes them');
  });

  it('are for a person: an AI hears so with --dry-run too, and when nothing is certain', async () => {
    h.agent = true;
    await prune('--dry-run');
    h.stores[0].bases = [disk(LOST)];
    await prune('--yes');
    expect(said().split('gets the list, and a person removes')).toHaveLength(3);
    expect(said()).not.toContain('Without --dry-run');
    expect(ordered()).toEqual([]);
  });
});

it('names a datastore that cannot be read, and goes on with the others', async () => {
  h.stores.push({ path: '/mnt/tier1', error: 'not attached', bases: [] });
  await prune('--yes');
  expect(said()).toContain('warn: The datastore /mnt/tier1 could not be read');
  expect(ordered()).toEqual([`${NOTED},${NAMED}`]);
});

it('an older renet is named as such, also to a person who said yes, and nothing is removed', async () => {
  h.fails = { exitCode: 1, error: 'unknown function: repository_push_bases' };
  await expect(prune('--yes')).rejects.toThrow(/renet on m1 is older.*rdc machine setup m1/);
  expect(ordered()).toEqual([]);
});

it('a machine that does not answer fails the command', async () => {
  h.fails = { exitCode: 255, error: 'no route to host' };
  await expect(prune('--yes')).rejects.toThrow('no route to host');
});

it('JSON has the three groups, what was not read, and what became of each', async () => {
  h.format = 'json';
  h.stores[0].bases.push(disk(LOST), disk(COPY, { same_header: [APP] }));
  await prune('--yes');
  expect(h.printed).toEqual([
    {
      ...{ machine: 'm1', dry_run: false, unread: [] },
      certain: [
        expect.objectContaining({ guid: NOTED, of: 'shop:latest', datastore: '/data' }),
        expect.objectContaining({ guid: NAMED }),
      ],
      likely: [expect.objectContaining({ guid: COPY })],
      unproven: [expect.objectContaining({ guid: LOST })],
      orders: [
        expect.objectContaining({ guid: NOTED, verdict: 'removed' }),
        expect.objectContaining({ guid: NAMED, verdict: 'removed' }),
      ],
    },
  ]);
});

it.each(['--orphaned-repos', '--prune-unknown', '--force', '--force-delete-mounted'])(
  'is refused together with %s',
  async (option) => {
    await expect(prune(option)).rejects.toThrow(/--push-bases/);
    await expect(prune('--grace-days', '0')).rejects.toThrow(/--push-bases/);
    expect(h.calls).toEqual([]);
  }
);
