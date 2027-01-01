/** `repo delete <name>@<machine>` of the copy that a push left on another machine. */

import { WK_DATASTORE_PATH } from '@rediacc/shared/config/well-known.generated';
import type { RdcConfig } from '@rediacc/shared/config-schema';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const GUID = '11111111-1111-4111-8111-111111111111';
const GRAND = '22222222-2222-4222-8222-222222222222';
const UNTIL = '2027-01-05T10:00:00Z';

type Row = Record<string, unknown>;
type Entry = { repositoryGuid: string; grandGuid?: string; pushState?: Record<string, object> };
interface Said {
  success?: boolean;
  stdout?: string;
  error?: string;
}

const h = vi.hoisted(() => ({
  /** What each machine has: the rows of its list, and what lies aside. */
  rows: {} as Record<string, Record<string, unknown>[]>,
  aside: {} as Record<string, object[]>,
  silent: new Set<string>(),
  calls: [] as { functionName: string; machineName: string; params: Record<string, unknown> }[],
  /** What a delete answers; it takes the row away unless it is refused. */
  answers: {} as Record<string, { success?: boolean; stdout?: string; error?: string }>,
  configs: {} as Record<string, unknown>,
  archived: [] as string[],
  /** The base copies that were cleared, and whether the push record was still there. */
  cleared: [] as string[],
  asides: [] as object[],
  said: [] as string[],
  printed: [] as object[],
  asked: [] as string[],
  yes: true,
  /** What happens on the machine while the question waits. */
  meanwhile: undefined as (() => void) | undefined,
  agent: false,
  served: false,
  saveFails: false,
}));

const current = () => h.configs.main as RdcConfig;
const tagsOf = () =>
  current().resources?.repositories?.shop?.tags as unknown as Record<string, Entry>;
const entryOf = (key: string) => {
  const entry = tagsOf()[key.split(':')[1] ?? 'latest'];
  return entry && { ...entry, placement: { machine: 'home' }, tag: key.split(':')[1] };
};

vi.mock('../../i18n/index.js', () => ({
  t: (key: string, params?: Record<string, unknown>) =>
    params ? `${key}:${JSON.stringify(params)}` : key,
}));
vi.mock('../../services/config/config-resources.js', () => ({
  configService: {
    getCurrent: () => Promise.resolve(structuredClone(current())),
    getCurrentName: () => 'main',
    getEffectiveConfigName: () => 'main',
    getRepository: (key: string) => Promise.resolve(entryOf(key)),
    getLiveGrand: (key: string) => Promise.resolve(entryOf(key)),
    getLocalMachine: () => Promise.resolve({}),
    listRepositories: () =>
      Promise.resolve(
        Object.keys(tagsOf()).map((tag) => ({ name: `shop:${tag}`, config: entryOf(`x:${tag}`) }))
      ),
    listArchivedRepositories: () => Promise.resolve([]),
    addRepository: (key: string, { pushState }: Entry) => {
      if (h.saveFails) return Promise.reject(new Error('disk full'));
      const entry = tagsOf()[key.split(':')[1]];
      if (pushState) entry.pushState = pushState;
      else delete entry.pushState;
      return Promise.resolve();
    },
    archiveRepository: (key: string) => {
      h.archived.push(key);
      return Promise.resolve();
    },
    setArchivedAside: (news: object[]) => {
      h.asides.push(...news);
      return Promise.resolve();
    },
  },
}));
vi.mock('../../services/config/synced-write.js', () => ({
  updateSyncedConfig: (name: string, change: (config: object) => object) => {
    if (h.saveFails) return Promise.reject(new Error('disk full'));
    h.configs[name] = change(structuredClone(h.configs[name] as object));
    return Promise.resolve();
  },
}));
vi.mock('../../services/repo/push-bases.js', () => ({
  clearPushBases: ({ name, only }: { name: string; only?: string }) => {
    const isRecorded = only !== undefined && only in (entryOf(name)?.pushState ?? {});
    h.cleared.push(`${name} on ${only}, still recorded: ${isRecorded}`);
    return Promise.resolve();
  },
}));
vi.mock('../../adapters/config-file-storage.js', () => ({
  configFileStorage: {
    list: () => Promise.resolve(Object.keys(h.configs)),
    load: (name: string) =>
      h.configs[name] === 'broken'
        ? Promise.reject(new Error('not JSON'))
        : Promise.resolve(h.configs[name]),
  },
}));
vi.mock('../../services/core/request-context.js', async (original) => ({
  ...(await original<object>()),
  currentRequestContext: () => (h.served ? { agent: h.agent } : undefined),
}));
vi.mock('../../utils/agent-guard.js', async (original) => ({
  ...(await original<object>()),
  isAgentEnvironment: () => h.agent,
}));
vi.mock('../../services/core/output.js', () => ({
  outputService: {
    info: (line: string) => h.said.push(line),
    success: (line: string) => h.said.push(line),
    warn: (line: string) => h.said.push(line),
    error: (line: string) => h.said.push(line),
    print: (data: object) => h.printed.push(data),
    setTimelineRendered: vi.fn(),
  },
}));
vi.mock('../../utils/prompt.js', () => ({
  askConfirm: (question: string) => {
    h.asked.push(question);
    h.meanwhile?.();
    return Promise.resolve(h.yes);
  },
}));
vi.mock('../../services/repo/disk-whereabouts.js', () => ({
  whereIsDisk: (_key: string, guid: string, machineName: string) => {
    if (h.silent.has(machineName) || !(machineName in h.rows)) {
      return Promise.resolve('unknown');
    }
    const isThere = h.rows[machineName].some((row) => row.name === guid);
    return Promise.resolve(isThere ? 'there' : 'gone');
  },
}));
vi.mock('../../services/executor/executor-factory.js', () => ({
  getExecutor: () => ({
    execute: (call: (typeof h.calls)[number]) => {
      h.calls.push(call);
      return Promise.resolve({ exitCode: 0, stdout: '', stderr: '', durationMs: 1, ...run(call) });
    },
  }),
}));
vi.mock('../../utils/errors.js', async (original) => ({
  ...(await original<object>()),
  handleError: (error: unknown) => {
    throw error;
  },
}));

function run({ functionName, machineName, params }: (typeof h.calls)[number]): Said {
  if (h.silent.has(machineName)) return { success: false, error: 'no route' };
  const rows = h.rows[machineName] ?? [];
  if (functionName === 'repository_list') return { success: true, stdout: JSON.stringify(rows) };
  if (functionName === 'repository_deleted_list') {
    const lives = params.repository ? rows.some((row) => row.name === params.repository) : null;
    const list = { deleted: h.aside[machineName] ?? [], error: null, lives };
    return { success: true, stdout: JSON.stringify(list) };
  }
  const answer = h.answers[functionName] ?? { success: true };
  if (answer.success !== false) {
    h.rows[machineName] = rows.filter((row) => row.name !== params.repository);
  }
  return { success: true, ...answer };
}

import { handleRepoDelete } from '../repo-create-delete-teardown.js';

const closed = (guid = GUID): Row => ({
  ...{ name: guid, mounted: false, docker_running: false, containers_running: false },
  container_count: 0,
});

const configOf = (home: string, machines: Record<string, string>, tags: Record<string, Entry>) =>
  ({
    schemaVersion: 3,
    id: '00000000-0000-0000-0000-000000000000',
    version: 1,
    resources: {
      machines: Object.fromEntries(
        Object.entries(machines).map(([name, ip]) => [name, { ip, user: 'u' }])
      ),
      repositories: { shop: { grand: 'latest', placement: { machine: home }, tags } },
    },
  }) as unknown as RdcConfig;

/** How the current config reaches its two machines. */
const setServers = (home: object, away: object) =>
  Object.assign(current().resources ?? {}, { machines: { home, away } });

/** The machine code of each machine, as the state of the current config has it. */
const setCodes = (codes: Record<string, object>, config = current()) =>
  Object.assign(config, { state: { machines: codes } });

const deletes = () => h.calls.filter(({ functionName }) => /_delete(_keep)?$/.test(functionName));
const all = () => h.said.join('\n');
const refusedAsCopy = {
  success: false,
  error: JSON.stringify({ code: 'is_a_copy', message: 'a copy', guid: GUID, appStopped: false }),
};

beforeEach(() => {
  const machines = { home: '10.0.0.1', away: '10.0.0.2' };
  h.configs = {
    main: configOf('home', machines, {
      latest: { repositoryGuid: GRAND, pushState: { away: {} } },
      test: { repositoryGuid: GUID, grandGuid: GRAND, pushState: { away: {} } },
    }),
  };
  h.rows = { home: [closed(), closed(GRAND)], away: [closed(), closed(GRAND)] };
  h.aside = {};
  h.silent = new Set();
  h.answers = { repository_delete_keep: refusedAsCopy };
  for (const list of [h.cleared, h.calls, h.archived, h.asides, h.said, h.printed, h.asked])
    list.length = 0;
  Object.assign(h, {
    yes: true,
    meanwhile: undefined,
    agent: false,
    served: false,
    saveFails: false,
  });
});

describe('repo delete of a pushed copy', () => {
  it('deletes the disk on the named machine by its GUID, and leaves the repository where it is', async () => {
    await handleRepoDelete('shop:test@away', {});
    expect(deletes().map(({ functionName }) => functionName)).toEqual([
      'repository_delete_keep',
      'repository_delete',
    ]);
    for (const { machineName, params } of deletes()) {
      expect(machineName).toBe('away');
      // 0: the config has the network ID of the repository at its own place, and the machine knows that of the copy.
      expect(params).toMatchObject({ repository: GUID, network_id: 0 });
    }
    expect(tagsOf().test.pushState).toBeUndefined();
    expect(h.archived).toEqual([]);
    expect(h.cleared).toEqual(['shop:test on away, still recorded: true']);
    expect(all()).toContain('pushed.deleted');
  });

  it('asks which of the two goes, and says that the other one stays', async () => {
    h.yes = false;
    await handleRepoDelete('shop:test@away', {});
    expect(h.asked).toHaveLength(1);
    expect(h.asked[0]).toContain('pushed.home.there');
    expect(h.asked[0]).toContain('pushed.meanwhile');
    expect(h.asked[0]).toContain('pushed.confirm');
    expect(deletes()).toEqual([]);
    expect(tagsOf().test.pushState).toEqual({ away: {} });
  });

  it('says until when the machine keeps a copy that it cannot prove to be a fork, and records it', async () => {
    const answer = { guid: GUID, until: UNTIL, earliestEnd: UNTIL, datastore: WK_DATASTORE_PATH };
    h.answers.repository_delete_keep = { stdout: JSON.stringify(answer) };
    await handleRepoDelete('shop:test@away', {});
    expect(deletes()).toHaveLength(1);
    expect(all()).toMatch(/pushed\.kept:.*2027-01-05/);
    expect(h.asides).toEqual([
      expect.objectContaining({
        guid: GUID,
        machine: 'away',
        aside: expect.objectContaining({ asideOn: 'away' }),
      }),
    ]);
    expect(tagsOf().test.pushState).toBeUndefined();
  });

  it('archives the entry of a fork when its home does not have it any more', async () => {
    h.rows.home = [closed(GRAND)];
    await handleRepoDelete('shop:test@away', {});
    expect(h.asked[0]).toContain('pushed.home.gone');
    expect(h.asked[0]).toContain('pushed.home.last');
    expect(h.archived).toEqual(['shop:test']);
  });

  it('keeps the entry while another machine has a copy, or while the home does not answer', async () => {
    tagsOf().test.pushState = { away: {}, third: {} };
    h.rows.home = [closed(GRAND)];
    await handleRepoDelete('shop:test@away', {});
    expect(tagsOf().test.pushState).toEqual({ third: {} });
    expect(h.archived).toEqual([]);
  });

  it('keeps the entry of a fork whose home nobody can ask', async () => {
    delete (h.configs.main as { resources: { machines: Record<string, object> } }).resources
      .machines.home;
    delete h.rows.home;
    await handleRepoDelete('shop:test@away', {});
    expect(h.asked[0]).toContain('pushed.home.unknown');
    expect(tagsOf().test.pushState).toBeUndefined();
    expect(h.archived).toEqual([]);
    expect(all()).toContain('pushed.entryStays');
  });

  it('keeps the entry of an original whose copy is gone', async () => {
    h.rows.home = [closed()];
    h.answers.repository_delete_keep = {
      stdout: JSON.stringify({ guid: GRAND, until: UNTIL, earliestEnd: UNTIL }),
    };
    await handleRepoDelete('shop:latest@away', {});
    expect(h.archived).toEqual([]);
    expect(all()).toContain('pushed.originalStays');
  });

  it.each([
    ['is mounted', { mounted: true }, 'inUse'],
    ['has a Docker that runs', { docker_running: true }, 'inUse'],
    ['has containers', { container_count: 2 }, 'inUse'],
    ['could not be read whole', { look_error: 'no answer' }, 'unknown'],
    ['does not say whether it is mounted', { mounted: undefined }, 'unknown'],
  ])('refuses a copy that %s', async (_what, fields, code) => {
    h.rows.away = [{ ...closed(), ...fields }];
    await expect(handleRepoDelete('shop:test@away', { yes: true })).rejects.toThrow(
      `pushed.${code}`
    );
    expect(deletes()).toEqual([]);
    expect(tagsOf().test.pushState).toEqual({ away: {} });
  });

  it('looks once more after the question', async () => {
    h.meanwhile = () => {
      h.rows.away = [{ ...closed(), mounted: true }];
    };
    await expect(handleRepoDelete('shop:test@away', {})).rejects.toThrow(
      /pushed\.inUse.*rdc repo down shop:test@away --unmount/
    );
    expect(h.asked).toHaveLength(1);
    expect(deletes()).toEqual([]);
  });

  it('refuses when another config has its home there under another name, and when one cannot be read', async () => {
    h.configs.other = configOf(
      'srv',
      { srv: '10.0.0.2' },
      { test: { repositoryGuid: GUID.toUpperCase() } }
    );
    await expect(handleRepoDelete('shop:test@away', { yes: true })).rejects.toThrow(
      /pushed\.homeThere.*other/
    );
    h.configs.other = 'broken';
    await expect(handleRepoDelete('shop:test@away', { yes: true })).rejects.toThrow(
      'unreadableConfigs'
    );
    expect(deletes()).toEqual([]);
  });

  it.each([
    ['with no port', {}, {}],
    ['with the usual port written out', {}, { port: 22 }],
    ['with the same other port', { port: 2222 }, { port: 2222 }],
  ])(
    'refuses the server of the repository itself under a second name, %s',
    async (_what, home, away) => {
      setServers({ ip: '10.0.0.1', ...home }, { ip: '10.0.0.1', ...away });
      await expect(handleRepoDelete('shop:test@away', { yes: true })).rejects.toThrow(
        /pushed\.homeThere.*main/
      );
      expect(deletes()).toEqual([]);
      expect(tagsOf().test.pushState).toEqual({ away: {} });
    }
  );

  it.each([
    ['two ports at one address', { ip: '10.0.0.1' }, { ip: '10.0.0.1', port: 2222 }],
    ['two names without an address', {}, {}],
    ['a name without an address', { ip: '10.0.0.1' }, {}],
  ])('takes %s for two machines', async (_what, home, away) => {
    setServers(home, away);
    await handleRepoDelete('shop:test@away', { yes: true });
    expect(deletes()).toHaveLength(2);
  });

  it.each([
    ['', { machineCode: 'A' }],
    [' from before', { machineCode: 'B', earlierCodes: ['A'] }],
  ])('refuses a second address of its server, which has the same code%s', async (_when, away) => {
    setCodes({ home: { machineCode: 'A' }, away });
    await expect(handleRepoDelete('shop:test@away', { yes: true })).rejects.toThrow(
      /pushed\.homeThere.*main.* commands\.repo\.delete\.pushed\.sameCode:{"home":"home","machine":"away"}/
    );
    expect(deletes()).toEqual([]);
    expect(tagsOf().test.pushState).toEqual({ away: {} });
  });

  it.each([
    ['two codes', { home: { machineCode: 'A' }, away: { machineCode: 'B' } }],
    ['one name without a code', { home: { machineCode: 'A' }, away: {} }],
    ['no code', {}],
  ])('takes two addresses with %s for two machines', async (_what, codes) => {
    setCodes(codes);
    await handleRepoDelete('shop:test@away', { yes: true });
    expect(deletes()).toHaveLength(2);
  });

  it('refuses the same address with two codes', async () => {
    setServers({ ip: '10.0.0.1' }, { ip: '10.0.0.1' });
    setCodes({ home: { machineCode: 'A' }, away: { machineCode: 'B' } });
    // The address says it, so there is no word about a code.
    await expect(handleRepoDelete('shop:test@away', { yes: true })).rejects.toThrow(
      /pushed\.homeThere:{[^}]*"configs":"main"}$/
    );
    expect(deletes()).toEqual([]);
  });

  it('refuses when another config has its home there under another address and the same code', async () => {
    const other = configOf('srv', { srv: 'srv.example.com' }, { test: { repositoryGuid: GUID } });
    h.configs.other = other;
    setCodes({ away: { machineCode: 'A' } });
    setCodes({ srv: { machineCode: 'A' } }, other);
    await expect(handleRepoDelete('shop:test@away', { yes: true })).rejects.toThrow(
      /pushed\.homeThere.*other.*pushed\.sameCode:{"home":"srv","machine":"away"}/
    );
    expect(deletes()).toEqual([]);
  });

  it('goes on when another config has it on another machine', async () => {
    h.configs.other = configOf('away', { away: '10.0.0.9' }, { test: { repositoryGuid: GUID } });
    await handleRepoDelete('shop:test@away', { yes: true });
    expect(deletes()).toHaveLength(2);
  });

  it('refuses while a move is open, and while the home does not say', async () => {
    const move = { to: 'away', step: 'written', keepSource: false, family: [], needs: [] };
    h.aside.home = [{ guid: GUID, move }];
    await expect(handleRepoDelete('shop:test@away', { yes: true })).rejects.toThrow(
      'pushed.moveOpen'
    );
    h.silent.add('home');
    await expect(handleRepoDelete('shop:test@away', { yes: true })).rejects.toThrow(
      'pushed.moveUnknown'
    );
    expect(deletes()).toEqual([]);
  });

  it('leaves the copy of an original to a person, and the copy of a fork to an AI as well', async () => {
    h.agent = true;
    await expect(handleRepoDelete('shop:latest@away', { yes: true })).rejects.toThrow(
      'pushed.personOnly'
    );
    expect(h.calls).toEqual([]);
    await handleRepoDelete('shop:test@away', { yes: true });
    expect(deletes()).toHaveLength(2);
    h.rows.away = [{ ...closed(), mounted: true }];
    tagsOf().test.pushState = { away: {} };
    const refusal = await handleRepoDelete('shop:test@away', { yes: true }).catch(String);
    expect(refusal).toContain('pushed.inUse');
    expect(refusal).not.toContain('rdc repo down');
  });

  it('refuses a service, with the command for a terminal', async () => {
    h.served = true;
    await expect(handleRepoDelete('shop:test@away', { yes: true })).rejects.toThrow(
      /pushed\.atTerminal.*rdc repo delete shop:test@away/
    );
    expect(h.calls).toEqual([]);
  });

  it('takes no option that is about the repository itself', async () => {
    for (const option of [{ archiveConfig: true }, { purgeBackups: true }]) {
      await expect(handleRepoDelete('shop:test@away', option)).rejects.toThrow('pushed.copyAlone');
    }
    expect(h.calls).toEqual([]);
  });

  it('settles the record of a copy that is gone already, without a delete', async () => {
    h.rows.away = [];
    await handleRepoDelete('shop:test@away', {});
    expect(h.asked).toEqual([]);
    expect(deletes()).toEqual([]);
    expect(tagsOf().test.pushState).toBeUndefined();
  });

  it('keeps the name of a base copy that nobody has settled when the record goes', async () => {
    const verifiedBase = '33333333-3333-4333-8333-333333333333';
    tagsOf().test.pushState = { away: { verifiedBase } };
    h.saveFails = true;
    await expect(handleRepoDelete('shop:test@away', { yes: true })).rejects.toThrow('notRecorded');
    expect(tagsOf().test.pushState).toEqual({ away: { verifiedBase } });
    h.saveFails = false;
    await handleRepoDelete('shop:test@away', { yes: true });
    expect(tagsOf().test.pushState).toBeUndefined();
    expect(current().leftCopies?.pushBases).toMatchObject({
      [verifiedBase]: { repository: 'shop:test', guid: GUID, machines: ['home', 'away'] },
    });
  });

  it('names the same command when the config cannot be saved', async () => {
    h.saveFails = true;
    await expect(handleRepoDelete('shop:test@away', { yes: true })).rejects.toThrow(
      /pushed\.notRecorded.*rdc repo delete shop:test@away/
    );
  });

  it('changes nothing with --dry-run', async () => {
    await handleRepoDelete('shop:test@away', { dryRun: true });
    expect(h.printed).toEqual([
      expect.objectContaining({ dryRun: true, pushedCopy: true, machine: 'away', home: 'home' }),
    ]);
    expect(deletes()).toEqual([]);
    expect(tagsOf().test.pushState).toEqual({ away: {} });
  });

  it.each([
    [
      'the disk is gone at home: the entry of the fork is archived',
      true,
      ['shop:test'],
      'archived',
    ],
    ['the machine at home is out of the config as well: the entry stays', false, [], 'entryStays'],
  ])(
    'drops the record of a second name that has left the config, and %s',
    async (_what, hasHome, archived, said) => {
      const server = { ip: '10.0.0.1', user: 'u' };
      setServers(server, server);
      h.rows.home = [];
      await expect(handleRepoDelete('shop:test@away', { yes: true })).rejects.toThrow('homeThere');
      Object.assign(current().resources ?? {}, { machines: hasHome ? { home: server } : {} });
      if (!hasHome) h.silent.add('home');
      await handleRepoDelete('shop:test@away', { yes: true });
      expect(tagsOf().test.pushState).toBeUndefined();
      expect(h.archived).toEqual(archived);
      expect(all()).toContain('pushed.recordDropped');
      expect(all()).toContain(said);
      expect(deletes()).toEqual([]);
    }
  );

  it('drops the record alone when the machine is not in the config, and says that nothing was deleted', async () => {
    tagsOf().test.pushState = { lost: {} };
    await handleRepoDelete('shop:test@lost', {});
    expect(h.asked[0]).toContain('pushed.confirmRecord');
    expect(all()).toContain('pushed.recordDropped');
    expect(tagsOf().test.pushState).toBeUndefined();
    expect(h.calls.filter(({ machineName }) => machineName === 'lost')).toEqual([]);
    expect(deletes()).toEqual([]);
  });
});
