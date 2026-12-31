/** `repo down <name>@<machine>` of the copy that a push left on another machine. */

import type { RdcConfig } from '@rediacc/shared/config-schema';
import { Command } from 'commander';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const GUID = '11111111-1111-4111-8111-111111111111';
const GRAND = '22222222-2222-4222-8222-222222222222';

interface Call {
  functionName: string;
  machineName: string;
  params: Record<string, unknown>;
}

const h = vi.hoisted(() => ({
  /** The list of each machine. A machine without one does not answer. */
  rows: {} as Record<string, Record<string, unknown>[] | undefined>,
  aside: {} as Record<string, object[]>,
  jobs: [] as Call[],
  asked: [] as Call[],
  answer: {} as Record<string, unknown>,
  configs: {} as Record<string, unknown>,
  said: [] as string[],
  printed: [] as object[],
  json: false,
  agent: false,
  served: false,
}));

const ids: Record<string, string> = { latest: GRAND, test: GUID };
const entryOf = (key: string) => {
  const tag = key.split(':')[1] ?? 'latest';
  if (!(tag in ids)) return undefined;
  return {
    repositoryGuid: ids[tag],
    ...(tag === 'test' && { grandGuid: GRAND }),
    networkId: 2816,
    tag,
    placement: { machine: 'home' },
    pushState: { away: {}, lost: {} },
  };
};

vi.mock('../../i18n/index.js', () => ({
  t: (key: string, params?: Record<string, unknown>) =>
    params ? `${key}:${JSON.stringify(params)}` : key,
}));
vi.mock('../../services/config/config-resources.js', () => ({
  configService: {
    getCurrent: () => Promise.resolve(structuredClone(h.configs.main)),
    getCurrentName: () => 'main',
    getRepository: (key: string) => Promise.resolve(entryOf(key)),
    getLiveGrand: (key: string) => Promise.resolve(entryOf(key)),
    getLocalMachine: () => Promise.resolve({}),
    listRepositories: () =>
      Promise.resolve(
        Object.keys(ids).map((tag) => ({ name: `shop:${tag}`, config: entryOf(`x:${tag}`) }))
      ),
    listArchivedRepositories: () => Promise.resolve([]),
  },
}));
vi.mock('../../adapters/config-file-storage.js', () => ({
  configFileStorage: {
    list: () => Promise.resolve(Object.keys(h.configs)),
    load: (name: string) => Promise.resolve(h.configs[name]),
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
vi.mock('../../services/executor/executor-factory.js', async (original) => ({
  ...(await original<object>()),
  getExecutor: () => ({
    execute: (call: Call) => {
      h.asked.push(call);
      const rows = h.rows[call.machineName];
      if (!rows) return Promise.resolve({ success: false, exitCode: 1, error: 'no route' });
      const deleted = h.aside[call.machineName] ?? [];
      const answer =
        call.functionName === 'repository_list' ? rows : { deleted, error: null, lives: null };
      return Promise.resolve({ success: true, exitCode: 0, stdout: JSON.stringify(answer) });
    },
  }),
}));
vi.mock('../../services/jobs/command-job.js', async (original) => ({
  ...(await original<object>()),
  runCommandJob: (_verb: string, call: Call) => {
    h.jobs.push(call);
    return Promise.resolve({
      kind: 'finished',
      result: { success: true, exitCode: 0, stdout: '', stderr: '', durationMs: 1, ...h.answer },
    });
  },
}));
vi.mock('../../utils/errors.js', async (original) => ({
  ...(await original<object>()),
  getOutputFormat: () => (h.json ? 'json' : 'table'),
  handleError: (error: unknown) => {
    throw error;
  },
}));

import { registerRepoCommands } from '../repo.js';

const open = { name: GUID, mounted: true, docker_running: true, network_id: 3008 };

const configOf = (home: string, machines: Record<string, string>) =>
  ({
    schemaVersion: 3,
    id: '00000000-0000-0000-0000-000000000000',
    version: 1,
    resources: {
      machines: Object.fromEntries(
        Object.entries(machines).map(([name, ip]) => [name, { ip, user: 'u' }])
      ),
      repositories: {
        shop: {
          grand: 'latest',
          placement: { machine: home },
          tags: { latest: { repositoryGuid: GRAND }, test: { repositoryGuid: GUID } },
        },
      },
    },
  }) as unknown as RdcConfig;

async function down(...args: string[]): Promise<void> {
  const program = new Command().exitOverride();
  registerRepoCommands(program);
  await program.parseAsync(['repo', 'down', ...args], { from: 'user' });
}
const all = () => h.said.join('\n');

beforeEach(() => {
  h.configs = { main: configOf('home', { home: '10.0.0.1', away: '10.0.0.2' }) };
  h.rows = { home: [], away: [open, { ...open, name: GRAND, network_id: 3072 }] };
  h.aside = {};
  h.answer = {};
  for (const list of [h.jobs, h.asked, h.said, h.printed]) list.length = 0;
  Object.assign(h, { json: false, agent: false, served: false });
});

describe('repo down of a pushed copy', () => {
  it('stops the disk on the named machine, in the network that the machine says', async () => {
    await down('shop:test@away', '--unmount');
    expect(h.jobs).toEqual([
      expect.objectContaining({
        functionName: 'repository_down',
        machineName: 'away',
        params: { repository: GUID, network_id: 3008, unmount: true },
      }),
    ]);
    expect(all()).toMatch(/down\.pushed\.closed:.*rdc repo delete shop:test@away/);
  });

  it('leaves the network to the machine when its list does not name one', async () => {
    h.rows.away = [{ ...open, network_id: undefined }];
    await down('shop:test@away');
    expect(h.jobs[0].params).toEqual({ repository: GUID, network_id: 0 });
    expect(all()).toContain('down.pushed.stopped');
  });

  it('says that the machine starts it again, with the command that ends it', async () => {
    h.answer = { stdout: '{"down_result":{"autostart":true}}' };
    h.json = true;
    await down('shop:test@away', '--unmount');
    expect(all()).toMatch(/down\.pushed\.startsAgain:.*rdc repo delete shop:test@away/);
    expect(all()).not.toContain('autostart disable');
    expect(h.printed).toEqual([
      expect.objectContaining({ machine: 'away', action: 'unmount', autostart: true }),
    ]);
  });

  it('refuses when another config has its home there, and while a move is open', async () => {
    h.configs.other = configOf('srv', { srv: '10.0.0.2' });
    await expect(down('shop:test@away')).rejects.toThrow(/pushed\.homeThere.*other/);
    delete h.configs.other;
    const move = { to: 'away', step: 'written', keepSource: false, family: [], needs: [] };
    h.aside.home = [{ guid: GUID, move }];
    await expect(down('shop:test@away')).rejects.toThrow('pushed.moveOpen');
    h.rows.home = undefined;
    await expect(down('shop:test@away')).rejects.toThrow('pushed.moveUnknown');
    expect(h.jobs).toEqual([]);
  });

  it('refuses the server of the repository itself under a second name, and takes two ports for two machines', async () => {
    h.configs.main = configOf('home', { home: '10.0.0.1', away: '10.0.0.1' });
    await expect(down('shop:test@away')).rejects.toThrow(/pushed\.homeThere.*main/);
    expect(h.jobs).toEqual([]);
    const { machines } = (h.configs.main as RdcConfig).resources ?? {};
    Object.assign(machines?.away ?? {}, { port: 2222 });
    await down('shop:test@away');
    expect(h.jobs).toHaveLength(1);
  });

  it('refuses a second address of its server, which has the same code, and takes two codes for two machines', async () => {
    const codes = (away: object) =>
      Object.assign(h.configs.main as RdcConfig, {
        state: { machines: { home: { machineCode: 'A' }, away } },
      });
    codes({ machineCode: 'A' });
    await expect(down('shop:test@away')).rejects.toThrow(/pushed\.homeThere.*main/);
    expect(h.jobs).toEqual([]);
    codes({ machineCode: 'B' });
    await down('shop:test@away');
    codes({});
    await down('shop:test@away');
    expect(h.jobs).toHaveLength(2);
  });

  it('refuses a copy that is not there, and a machine that does not answer or is not in the config', async () => {
    h.rows.away = [];
    await expect(down('shop:test@away')).rejects.toThrow('down.pushed.notThere');
    h.rows.away = undefined;
    await expect(down('shop:test@away')).rejects.toThrow('pushed.');
    await expect(down('shop:test@lost')).rejects.toThrow('down.pushed.machineGone');
    expect(h.jobs).toEqual([]);
  });

  it('leaves the copy of an original to a person, and the copy of a fork to an AI as well', async () => {
    h.agent = true;
    await expect(down('shop:latest@away')).rejects.toThrow('down.pushed.personOnly');
    expect(h.asked).toEqual([]);
    await down('shop:test@away', '--unmount');
    expect(h.jobs).toHaveLength(1);
    // The command that deletes is for a person.
    expect(all()).toContain('down.pushed.closed');
    expect(all()).not.toContain('rdc repo delete');
  });

  it('refuses a service, with the command for a terminal', async () => {
    h.served = true;
    await expect(down('shop:test@away', '--unmount')).rejects.toThrow(
      /pushed\.atTerminal.*rdc repo down shop:test@away --unmount/
    );
    expect(h.asked).toEqual([]);
  });

  it('changes nothing with --dry-run', async () => {
    await down('shop:test@away', '--unmount', '--dry-run');
    expect(h.printed).toEqual([
      expect.objectContaining({ dryRun: true, pushedCopy: true, machine: 'away', home: 'home' }),
    ]);
    expect(h.jobs).toEqual([]);
  });

  it('a machine without a push record is a contradiction, as before', async () => {
    h.configs.main = configOf('home', { home: '10.0.0.1', away: '10.0.0.2', third: '10.0.0.3' });
    await expect(down('shop:test@third')).rejects.toThrow(/shop is placed at home/);
    expect(h.jobs).toEqual([]);
  });
});
