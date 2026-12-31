/**
 * The way back of an app that has moved with a fork: deleted at its new home, and brought back at the old one.
 *
 * The config is a real file under the real config service, whose keys always have a tag. A stand-in for the store once kept a bare
 * `shop` as it was written, and hid that the undo of an undelete did not find it. The machines are two that remember.
 *
 * Every command that rdc prints as a way on is taken from its output and run.
 */

import { WK_DATASTORE_PATH } from '@rediacc/shared/config/well-known.generated';
import { Command } from 'commander';
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

await vi.hoisted(async () => {
  const { mkdtempSync } = await import('node:fs');
  const os = await import('node:os');
  const scratch = mkdtempSync(`${os.tmpdir()}/rdc-way-back-`);
  process.env.XDG_CONFIG_HOME = scratch;
  process.env.XDG_STATE_HOME = scratch;
  process.env.XDG_CACHE_HOME = scratch;
  process.env.REDIACC_TELEMETRY_DISABLED = '1';
  delete process.env.REDIACC_CONFIG;
});

import { JobOverlapRefusedError } from '../../services/executor/job-refusals.js';
import { type CliExitError, stateMismatch } from '../../utils/cli-exit-error.js';
import type { AsideRecord } from '../repo-delete-aside.js';
import {
  END,
  entry,
  guidOf,
  machines as h,
  NEW,
  OLD,
  SHOP,
  type State,
  TEST,
} from './two-machines.js';

const said = vi.hoisted((): string[] => []);
const person = vi.hoisted(() => ({ says: true, isAgent: false }));

vi.mock('../../i18n/index.js', () => ({
  t: (key: string, params?: Record<string, unknown>) =>
    params ? `${key}:${JSON.stringify(params)}` : key,
}));

// Only the last step, the way to a machine, is a stand-in: what a job expects is put on it by the real code.
vi.mock('../../services/executor/daemon/client.js', async (orig) => {
  const { execute } = await import('./two-machines.js');
  return { ...(await orig<object>()), createDaemonExecutor: () => ({ execute }) };
});
vi.mock('../../services/account/account-client.js', () => ({
  EDGE_BLOCK_MESSAGE: 'blocked at the edge',
  accountServerFetch: () =>
    Promise.resolve({ cancelled: true, orphanedAt: END, orphanExpiresAt: END }),
}));
vi.mock('../../services/account/subscription-auth.js', () => ({
  getSubscriptionTokenState: () => ({ kind: 'ready' }),
}));
vi.mock('../../services/backup/backup-schedule.js', async (orig) => ({
  ...(await orig<object>()),
  reconcileSchedulesAfterRepoChange: () => Promise.resolve(),
}));
vi.mock('../../services/backup/repo-change-hook.js', () => ({
  reconcileBackupSchedules: () => Promise.resolve(),
}));
vi.mock('../../services/backup/backup-lines.js', () => ({
  linesOfFamily: () => Promise.resolve([]),
}));
vi.mock('../../services/backup/strategy-cover-guard.js', () => ({
  assertAgentMayBringBack: () => Promise.resolve(),
}));
vi.mock('../backup-purge-others.js', () => ({
  guestsOf: () => [],
  listGuests: () => [],
  warnOfGuests: vi.fn(),
}));
vi.mock('../../services/repo-migrate-license.js', () => ({
  assertTargetTakesRepo: () => Promise.resolve(),
  ensureTargetRepoLicense: () => Promise.resolve(),
}));
vi.mock('../../services/repo/repo-key-deployment.js', () => ({
  deployRepoKeyIfNeeded: () => Promise.resolve(),
  removeRepoKeyIfDeployed: () => Promise.resolve(),
}));
vi.mock('../repo-batch-utils.js', async (orig) => ({
  ...(await orig<object>()),
  postRepoUpTasks: () => Promise.resolve(),
}));
vi.mock('../../utils/agent-guard.js', async (orig) => ({
  ...(await orig<object>()),
  isAgentEnvironment: () => person.isAgent,
}));
vi.mock('../../utils/prompt.js', () => ({
  askConfirm: (question: string) =>
    Promise.resolve(said.push(question) > 0 && (person.says || process.env.REDIACC_YES === '1')),
  askInPerson: (question: string) => Promise.resolve(said.push(question) > 0 && person.says),
  askTyped: () => Promise.resolve(''),
}));
vi.mock('../../utils/errors.js', async (orig) => ({
  ...(await orig<object>()),
  getOutputFormat: () => 'json',
  handleError: (error: unknown) => {
    throw error;
  },
}));
vi.mock('../../services/core/output.js', async () => {
  const { setExitCode } = await import('../../services/core/request-context.js');
  const partLeft = vi.fn(() => setExitCode(17));
  const say = (text: string) => void said.push(text);
  const about = { getCommandName: () => 'repo', getWarnings: () => [], getDurationMs: () => 0 };
  const silent = { partLeft, print: vi.fn(), setTimelineRendered: vi.fn() };
  return {
    outputService: { info: say, success: say, warn: say, error: say, ...silent, ...about },
  };
});

const { createOutputState, runInRequestContext } = await import(
  '../../services/core/request-context.js'
);
const { configFileStorage } = await import('../../adapters/config-file-storage.js');
const { configService } = await import('../../services/config/config-resources.js');
const { registerRepoUndeleteCommand } = await import('../repo-undelete.js');
const { registerRepoCreateDeleteCommands } = await import('../repo-create-delete.js');
const { saySourceKept } = await import('../repo-migrate-source.js');
const { registerRepoMigrateCommand } = await import('../repo-migrate.js');
const { howFar } = await import('../repo-migrate-before.js');
const { resolveRepoRef } = await import('../../utils/repo-target.js');
const { getExecutor, resetVaultDirectives } = await import(
  '../../services/executor/executor-factory.js'
);
const { deleteArchivedAside } = await import('../repo-delete-aside.js');
const { handleRepoList } = await import('../repo-batch-utils.js');
const { registerRepoPromoteCommand } = await import('../repo-promote.js');
const { registerRepoBackupCommands } = await import('../repo-backup.js');
const { registerRepoSyncCommands } = await import('../repo-sync.js');
const { registerRepoOrphanAdopt } = await import('../repo-orphan-adopt.js');

const record = (guid: string, more: object = {}) => ({
  repositoryGuid: guid,
  credential: 'key',
  ...more,
});
const FORK = { grandGuid: SHOP, parentGuid: SHOP };
const aside = (guid: string, tag: string, on: string, more: object = {}) => ({
  ...record(guid, more),
  name: 'shop',
  tag,
  deletedAt: `2026-12-25T20:15:0${on === OLD ? 0 : 5}Z`,
  placement: { machine: on },
  asideOn: on,
  asideIn: WK_DATASTORE_PATH,
  asideUntil: END,
});

/** As a new process: nothing is remembered but the file. */
const fresh = () => {
  resetVaultDirectives();
  configService.resetResourceView();
  configFileStorage.clearCache();
};
const document = () => configFileStorage.load('rediacc');
/** The live entries of the file, each with the place of its family. */
async function live(): Promise<Record<string, unknown>> {
  fresh();
  const families = (await document()).resources?.repositories ?? {};
  return Object.fromEntries(
    Object.entries(families).flatMap(([name, { tags, placement }]) =>
      Object.keys(tags).map((tag) => [`${name}:${tag}`, placement])
    )
  );
}
const archive = async () => {
  fresh();
  const records = await configService.listArchivedRepositories();
  return records.map((r) => `${r.name}:${r.tag}@${r.asideOn}`);
};

/**
 * Every delete and promote in what a command has said is one that rdc takes as it stands: its name is an entry of the config by the
 * real resolver, or a disk that a machine keeps.
 */
let printed = 0;
async function assertAccepted(from: number, error?: unknown): Promise<void> {
  const told = error as { message?: string; next?: unknown } | undefined;
  const text = [...said.slice(from), told?.message ?? '', JSON.stringify(told?.next ?? '')].join(
    '\n'
  );
  fresh();
  const kept = await configService.listArchivedRepositories();
  for (const [, ref] of text.matchAll(/rdc repo (?:delete|promote) ([\w:@.-]+)/g)) {
    printed++;
    const name = ref.split('@')[0];
    const isKept = kept.some((r) =>
      [r.repositoryGuid, `${r.name}:${r.tag}`, ...(r.tag === 'latest' ? [r.name] : [])].includes(
        name
      )
    );
    const taken = await configService.resolveDestructiveTarget(name).catch((e: unknown) => e);
    if (taken instanceof Error && !isKept && ![SHOP, TEST].includes(name)) {
      throw new Error(`rdc prints a command that it refuses: ${ref}: ${taken.message}`);
    }
    expect(taken, ref).not.toMatchObject({ code: 'AMBIGUOUS' });
  }
}
const run = async (...argv: string[]) => {
  const from = said.length;
  try {
    await start(...argv);
  } catch (error) {
    await assertAccepted(from, error);
    throw error;
  }
  await assertAccepted(from);
};

/** `-y` is noted for the whole command, as the start of the real program does it. */
const start = async (...argv: string[]) => {
  fresh();
  process.exitCode = 0;
  if (argv.includes('-y')) process.env.REDIACC_YES = '1';
  else delete process.env.REDIACC_YES;
  const program = new Command().exitOverride();
  const repo = program.command('repo');
  registerRepoCreateDeleteCommands(repo);
  registerRepoUndeleteCommand(repo);
  registerRepoOrphanAdopt(repo);
  registerRepoMigrateCommand(repo);
  registerRepoPromoteCommand(repo);
  registerRepoBackupCommands(repo);
  registerRepoSyncCommands(repo);
  await program.parseAsync(['repo', ...argv], { from: 'user' });
};
const list = async (machine: string) => {
  fresh();
  await handleRepoList({ machine });
};
/** A command as it was printed. */
const runPrinted = (command: string) => run(...command.split(' ').slice(2), '-y');
const nextOf = (error: unknown): string[] =>
  (error as { next?: { options: { run: string }[] } }).next?.options.map((one) => one.run) ?? [];
const failureOf = (...argv: string[]) => run(...argv).catch((error: unknown) => error);

/** `shop` and `shop:test` live on the new machine, and the old one keeps the disk of each. */
beforeEach(async () => {
  Object.assign(h, {
    breaks: undefined,
    failed: undefined,
    refuses: undefined,
    calls: [],
    neverSent: [],
  });
  said.length = 0;
  Object.assign(person, { says: true, isAgent: false });
  h.writes = { lastWriteHere: null, lastWriteAside: null };
  h.stopped = new Set();
  h.disks = new Map<string, State>([
    [`${OLD}/${SHOP}`, 'moved'],
    [`${OLD}/${TEST}`, 'moved'],
    [`${NEW}/${SHOP}`, 'lives'],
    [`${NEW}/${TEST}`, 'lives'],
  ]);
  const before = (await configFileStorage.exists('rediacc'))
    ? await document()
    : await configFileStorage.init('rediacc');
  await configFileStorage.update('rediacc', () => ({
    ...before,
    credentials: { ssh: { privateKey: 'KEY' } },
    resources: {
      machines: {
        [OLD]: { ip: '10.1.1.1', user: 'root', port: 22 },
        [NEW]: { ip: '10.1.1.2', user: 'root', port: 22 },
      },
      repositories: {
        shop: {
          grand: 'latest',
          placement: { machine: NEW },
          tags: { latest: record(SHOP), test: record(TEST, FORK) },
        },
      },
      deletedRepositories: [aside(SHOP, 'latest', OLD), aside(TEST, 'test', OLD, FORK)],
    },
    state: { repos: { shop: { latest: { networkId: 11712 }, test: { networkId: 11776 } } } },
  }));
  fresh();
});

afterEach(() => {
  delete process.env.REDIACC_YES;
  process.exitCode = 0;
});

afterAll(() => {
  // Without one, the check above has seen nothing.
  expect(printed).toBeGreaterThan(5);
});

describe('the id of an app in the place of its name', () => {
  /** What a delete says and does, with the answer of the person. */
  const deleted = async (ref: string, says: boolean, ...options: string[]) => {
    Object.assign(person, { says });
    const from = said.length;
    const error = await failureOf('delete', ref, ...options);
    return {
      error: (error as Error | undefined)?.message,
      said: said.slice(from),
      home: [h.disks.get(`${NEW}/${SHOP}`), h.disks.get(`${NEW}/${TEST}`)],
    };
  };

  it.each([
    ['the original', SHOP, 'shop:latest'],
    ['the original on its machine', `${SHOP}@${NEW}`, `shop:latest@${NEW}`],
    ['the fork', TEST, 'shop:test'],
  ])('a delete of %s asks the question of the name, and a no keeps it', async (_what, id, name) => {
    const byName = await deleted(name, false);
    expect(byName.said.join()).toContain('commands.repo.delete.confirm');
    expect(byName.home).toEqual(['lives', 'lives']);
    expect(await deleted(id, false)).toEqual(byName);
  });

  it.each([
    ['a person', false],
    ['an AI', true],
  ])(
    '%s deletes a fork by its id as by its name, and the original stays',
    async (_who, isAgent) => {
      Object.assign(person, { isAgent });
      const byId = await deleted(TEST, true, '-y');
      expect(byId.error).toBeUndefined();
      expect(byId.home).toEqual(['lives', undefined]);
      // The question of an original is none of a fork.
      const original = await deleted('shop:latest', false);
      expect(byId.said).not.toEqual(original.said);
      expect(original.home[0]).toBe('lives');
    }
  );

  it('a delete at once is refused to an AI, as with the name', async () => {
    Object.assign(person, { isAgent: true });
    const byName = await deleted('shop:latest', true, '--now', '-y');
    expect(byName.error).toBeDefined();
    expect(await deleted(SHOP, true, '--now', '-y')).toEqual(byName);
    expect(byName.home).toEqual(['lives', 'lives']);
  });
});

describe('a bare name that could mean the app or its fork', () => {
  it('is refused with the whole command for each, and each of them is taken', async () => {
    const error = await failureOf('delete', `shop@${NEW}`, '-y');
    expect(error).toMatchObject({ code: 'AMBIGUOUS', exitCode: 11 });
    expect(nextOf(error)).toEqual([
      `rdc repo delete shop:latest@${NEW}`,
      `rdc repo delete shop:test@${NEW}`,
    ]);
    expect(h.disks.get(`${NEW}/${SHOP}`)).toBe('lives');
    await runPrinted(nextOf(error)[1]);
    // A fork gets no week.
    expect(h.disks.has(`${NEW}/${TEST}`)).toBe(false);
    expect(h.disks.get(`${NEW}/${SHOP}`)).toBe('lives');
  });

  it('an original under another tag than latest has that tag in every command', async () => {
    const { state, resources } = await document();
    const { latest, ...forks } = resources!.repositories!.shop.tags;
    const shop = {
      ...resources!.repositories!.shop,
      grand: 'main',
      tags: { main: latest, ...forks },
    };
    const { latest: runtime, ...others } = state!.repos!.shop;
    await configFileStorage.update('rediacc', (config) => ({
      ...config,
      resources: { ...config.resources, repositories: { shop } },
      state: { ...config.state, repos: { shop: { main: runtime, ...others } } },
    }));
    fresh();
    const error = await failureOf('delete', `shop@${NEW}`, '-y');
    expect(nextOf(error)).toEqual([
      `rdc repo delete shop:main@${NEW}`,
      `rdc repo delete shop:test@${NEW}`,
    ]);
    const from = said.length;
    await runPrinted(nextOf(error)[0]);
    expect(h.disks.get(`${NEW}/${SHOP}`)).toBe('kept');
    expect(said.slice(from).join('\n')).toContain(`rdc repo delete shop:main@${NEW} --now`);
    expect(said.slice(from).join('\n')).not.toContain('shop:latest');
  });

  it('promote names the fork alone', async () => {
    const error = await failureOf('promote', 'shop', '-y');
    expect(nextOf(error)).toEqual(['rdc repo promote shop:test']);
  });

  it('a name that nothing has is not found, and nothing of rdc is at fault', async () => {
    await expect(configService.resolveDestructiveTarget('nothing')).rejects.toMatchObject({
      code: 'NOT_FOUND',
      exitCode: 5,
    });
  });
});

describe('an app that moved with a fork', () => {
  it.each([[`shop@${OLD}`], [`shop:latest@${OLD}`], [`${SHOP}@${OLD}`]])(
    'deleted at the new home, %s comes back at the old one',
    async (ref) => {
      await run('delete', `shop:latest@${NEW}`, '-y');
      expect(await live()).toEqual({ 'shop:test': { machine: NEW } });
      expect((await archive()).sort()).toEqual([
        `shop:latest@${OLD}`,
        `shop:latest@${NEW}`,
        `shop:test@${OLD}`,
      ]);

      await run('undelete', ref, '-y');
      const asked = h.calls.filter((c) => c.functionName === 'repository_undelete');
      expect(asked.map((c) => c.params.although_moved)).toEqual([undefined, true]);
      expect(await live()).toEqual({
        'shop:latest': { machine: OLD },
        'shop:test': { machine: OLD },
      });
      // The disk at the new home still has its record, and so its key.
      expect((await archive()).sort()).toEqual([`shop:latest@${NEW}`, `shop:test@${OLD}`]);
      expect(h.disks.get(`${NEW}/${SHOP}`)).toBe('kept');
      expect(h.disks.get(`${OLD}/${SHOP}`)).toBe('lives');
    }
  );

  it('refused by the machine: the config is as it was, and what the machine said is not lost', async () => {
    await run('delete', `shop:latest@${NEW}`, '-y');
    const before = structuredClone((await document()).resources);
    h.breaks = 'repository_arriving_drop';
    await expect(run('undelete', `shop@${OLD}`, '-y')).rejects.toThrow('movedUnknown');
    const after = (await document()).resources;
    expect(after?.repositories).toEqual(before?.repositories);
    expect((await archive()).sort()).toEqual([
      `shop:latest@${OLD}`,
      `shop:latest@${NEW}`,
      `shop:test@${OLD}`,
    ]);
  });

  it('an AI hears what kind of fault it is, and that a second try can go well', async () => {
    await run('delete', `shop:latest@${NEW}`, '-y');
    Object.assign(h, { breaks: 'repository_arriving_drop' });
    person.isAgent = true;
    const error = await failureOf('undelete', `shop@${OLD}`, '-y');
    expect(error).toMatchObject({ retryable: true });
    expect((error as Error).message).toContain('services.machineFault.notReached');
    expect((error as Error).message).not.toContain('connection lost');
    h.breaks = undefined;
    person.isAgent = false;
    for (const command of nextOf(error)) await runPrinted(command);
    expect(await live()).toMatchObject({ 'shop:latest': { machine: OLD } });
  });

  it('a machine that does not say its network numbers: the entry never goes live, and the machine is not told to bring it back', async () => {
    await run('delete', `shop:latest@${NEW}`, '-y');
    const before = [structuredClone((await document()).resources?.repositories), await archive()];
    const live = vi.spyOn(configService, 'restoreArchivedRepository');
    h.breaks = 'network_used';
    const error = await failureOf('undelete', `shop@${OLD}`, '-y');
    const wentLive = live.mock.calls.length;
    live.mockRestore();
    expect(error).toMatchObject({ message: expect.stringContaining('networkIdsUnknown') });
    expect(wentLive).toBe(0);
    expect(h.calls.map((c) => c.functionName)).not.toContain('repository_undelete');
    expect([(await document()).resources?.repositories, await archive()]).toEqual(before);
  });

  it('an undo that cannot be saved says so, with the words of the machine and the way on', async () => {
    await run('delete', `shop:latest@${NEW}`, '-y');
    const undo = vi.spyOn(configService, 'undoRestore').mockRejectedValue(new Error('disk full'));
    const error = await failureOf('undelete', `shop@${OLD}`, '-y');
    undo.mockRestore();
    expect(error).toMatchObject({ message: expect.stringContaining('notUndone') });
    const { message } = error as Error;
    expect(message).toContain('disk full');
    // What the machine had said: the code `moved`, in the words of rdc or its own.
    expect(message.toLowerCase()).toContain('moved');
    expect(message).toContain(`rdc repo undelete ${SHOP}@${OLD}`);
    // And that way on works from the state it leaves.
    await runPrinted(`rdc repo undelete ${SHOP}@${OLD}`);
    expect(await live()).toMatchObject({ 'shop:latest': { machine: OLD } });
  });

  it('what the end of a move prints works as it stands, one after the other', async () => {
    const kept = { ...entry(SHOP, 'moved'), endless: false } as never;
    // The name that the move itself has for the app of a family with forks.
    await saySourceKept({ guid: SHOP, name: 'shop', from: OLD, to: NEW }, kept);
    const line = said.find((text) => text.includes('migrate.wayBack')) ?? '';
    const { first, then } = JSON.parse(line.slice(line.indexOf('{'))) as Record<string, string>;
    expect(first).toBe(`rdc repo delete shop:latest@${NEW}`);
    await runPrinted(first);
    await runPrinted(then);
    expect(h.neverSent).toEqual([]);
    expect(h.calls.map((c) => c.functionName)).toContain('repository_arriving_drop');
    expect(h.disks.get(`${OLD}/${SHOP}`)).toBe('lives');
    expect(h.disks.get(`${NEW}/${TEST}`)).toBe('lives');
  });

  it('the fork alone comes back without taking the place of the family with it', async () => {
    await run('delete', `shop:test@${NEW}`, '-y');
    expect(await live()).toEqual({ 'shop:latest': { machine: NEW } });
    await run('undelete', `shop:test@${OLD}`, '-y');
    expect(h.disks.get(`${OLD}/${TEST}`)).toBe('lives');
    expect(await live()).toEqual({
      'shop:latest': { machine: NEW },
      'shop:test': { machine: NEW },
    });
  });
});

describe('an app that comes back without its forks', () => {
  const printed = async () => {
    const { outputService } = await import('../../services/core/output.js');
    return vi.mocked(outputService.print).mock.calls.at(-1)?.[0];
  };
  const everythingAt = async (machine: string) => {
    expect(await live()).toEqual({ 'shop:latest': { machine }, 'shop:test': { machine } });
    expect(h.disks.get(`${machine}/${SHOP}`)).toBe('lives');
    expect(h.disks.get(`${machine}/${TEST}`)).toBe('lives');
  };
  beforeEach(async () => await run('delete', `shop:latest@${NEW}`, '-y'));

  it('is refused where nobody can answer, and the first command loses nothing', async () => {
    const before = new Map(h.disks);
    const error = await failureOf('undelete', `shop@${OLD}`);
    expect(error).toMatchObject({ exitCode: 12 });
    expect(h.disks).toEqual(before);
    expect(said.join('\n')).toMatch(/newerUntil:.*"there":"r401b"/);
    expect(said.join('\n')).toMatch(/apartStays:.*"name":"shop:test","there":"r401b"/);
    const [newer, anyway] = nextOf(error);
    expect(newer).toBe(`rdc repo undelete ${SHOP}@${NEW}`);
    expect(anyway).toBe(`rdc repo undelete ${SHOP}@${OLD} --yes`);
    await runPrinted(newer);
    await everythingAt(NEW);
    expect(process.exitCode).toBe(0);
  });

  it('with --yes it comes back where it was asked for, and each fork has the commands that settle it', async () => {
    await run('undelete', `shop@${OLD}`, '-y');
    expect(h.disks.get(`${OLD}/${SHOP}`)).toBe('lives');
    // It has not taken the newer copy instead, and it has not touched the fork.
    expect(h.disks.get(`${NEW}/${SHOP}`)).toBe('kept');
    expect(h.disks.get(`${NEW}/${TEST}`)).toBe('lives');
    expect(process.exitCode).toBe(17);
    const commands = [`rdc repo delete shop:test@${NEW}`, `rdc repo undelete ${TEST}@${OLD}`];
    expect(await printed()).toMatchObject({
      forksElsewhere: [{ name: 'shop:test', guid: TEST, machine: NEW, isSure: true, commands }],
      newerCopy: { is: 'kept', machine: NEW, until: END },
    });
    const { outputService } = await import('../../services/core/output.js');
    const [message, next] = vi.mocked(outputService.partLeft).mock.calls.at(-1) ?? [];
    expect(message).toMatch(/partLeftBack:.*"machine":"r401a".*partLeftStill:.*"name":"shop:test"/);
    expect(message).not.toMatch(/fail/i);
    // The same commands, in the place where the next step of every answer stands.
    expect(next?.options?.map(({ run: one }) => one)).toEqual(commands);
    for (const command of commands) await runPrinted(command);
    await everythingAt(OLD);
  });

  describe('the fork that stayed is deleted by its name and its machine', () => {
    const THERE = `shop:test@${NEW}`;
    const left = {
      record: { ...record(TEST, FORK), name: 'shop', tag: 'test', deletedAt: END, asideLeft: 'x' },
      machine: NEW,
    } as unknown as AsideRecord;
    const ends = () => h.calls.filter((c) => c.functionName.startsWith('repository_delete'));
    const isEnding = (name: string) => /_delete(_keep|_end)?$/.test(name);
    const questionOf = (from: number) =>
      said.slice(from).filter((text) => /commands\.repo\.delete\.confirm/.test(text));
    beforeEach(async () => {
      await run('undelete', `shop@${OLD}`, '-y');
      h.calls = [];
    });

    it('a no: the person has read what is lost and that it runs, and nothing was asked of the machine but to look', async () => {
      const from = said.length;
      person.says = false;
      await run('delete', THERE);
      expect(questionOf(from)).toHaveLength(1);
      expect(questionOf(from)[0]).toMatch(
        /delete\.runsThere:.*"machine":"r401b".*delete\.copyLoses:.*"repository":"shop:test".*delete\.confirm:/
      );
      expect(questionOf(from)[0]).not.toContain('confirmWeek');
      expect(h.disks.get(`${NEW}/${TEST}`)).toBe('lives');
      expect(ends().filter((c) => isEnding(c.functionName))).toEqual([]);
      expect(said.at(-1)).toContain('status.cancelled');
    });

    it('a yes: asked once, then gone, and no word of source images', async () => {
      const from = said.length;
      await run('delete', THERE);
      expect(questionOf(from)).toHaveLength(1);
      expect(h.disks.has(`${NEW}/${TEST}`)).toBe(false);
      const text = said.slice(from).join('\n');
      expect(text).toMatch(/delete\.starting:.*"repository":"shop:test"/);
      expect(text).toMatch(/delete\.copyDeleted:.*"repository":"shop:test","machine":"r401b"/);
      expect(text).not.toContain('sourceDeleted');
    });

    it('one that does not run is not said to run', async () => {
      h.stopped = new Set([`${NEW}/${TEST}`]);
      const from = said.length;
      person.says = false;
      await run('delete', THERE);
      expect(questionOf(from)[0]).toContain('copyLoses');
      expect(questionOf(from)[0]).not.toContain('runsThere');
    });

    it('a machine that does not say whether it runs: that is said, and not that it stands still', async () => {
      h.breaks = 'repository_list';
      const from = said.length;
      person.says = false;
      await deleteArchivedAside(left, {});
      expect(questionOf(from)[0]).toMatch(/delete\.runsUnknown:.*copyLoses/);
      await deleteArchivedAside(left, { dryRun: true });
      expect(await printed()).toMatchObject({ runs: null });
    });

    it('-y goes on without a question, and says first that it is deleted', async () => {
      const from = said.length;
      await run('delete', THERE, '-y');
      expect(h.disks.has(`${NEW}/${TEST}`)).toBe(false);
      expect(said.slice(from).join('\n')).toMatch(/delete\.starting:/);
      const deletes = h.calls.filter(({ functionName }) => functionName === 'repository_delete');
      expect(deletes.at(-1)).toMatchObject({ params: { repository: TEST, network_id: 0 } });
    });

    it('--dry-run changes nothing, and does not call a living fork one that lies aside', async () => {
      await run('delete', THERE, '--dry-run');
      expect(h.disks.get(`${NEW}/${TEST}`)).toBe('lives');
      expect(await printed()).toMatchObject({
        ...{ dryRun: true, repository: 'shop:test', machine: NEW, guid: TEST },
        ...{ alreadyAside: false, asideUntil: null, now: true, runs: true },
      });
    });

    it('--purge-backups is refused: its snapshots are in the line of its app', async () => {
      const refused = await failureOf('delete', THERE, '--now', '--purge-backups', '-y');
      expect(String(refused)).toContain('purgeForkRefused');
      expect(h.disks.get(`${NEW}/${TEST}`)).toBe('lives');
    });

    it('--now of an AI is refused, and nothing is deleted', async () => {
      person.isAgent = true;
      expect(await failureOf('delete', THERE, '--now', '-y')).toMatchObject({
        code: 'PERMISSION_DENIED',
      });
      expect(h.disks.get(`${NEW}/${TEST}`)).toBe('lives');
    });
  });

  it.each([
    ['shop:test', TEST, 'wayBackFork'],
    ['shop:latest', SHOP, 'wayBack'],
  ])(
    'after a move the second way back of %s says what is lost with it',
    async (name, guid, key) => {
      const from = said.length;
      const kept = { until: END, earliestEnd: END, endless: false };
      await saySourceKept({ guid, name, from: OLD, to: NEW } as never, kept as never);
      const line = said.slice(from).find((text) => text.includes('migrate.wayBack'));
      expect(line?.split(':')[0]).toBe(`commands.repo.migrate.${key}`);
    }
  );

  it('an app that the config calls no fork is asked about with its week, and is never deleted as a copy', async () => {
    // Both lie at the new home, and the config has the family at the old one.
    await run('undelete', `shop@${NEW}`, '-y');
    await configFileStorage.update('rediacc', (config) => {
      const shop = config.resources!.repositories!.shop;
      shop.placement = { machine: OLD };
      const { repositoryGuid, credential } = shop.tags.test;
      shop.tags.test = { repositoryGuid, credential };
      return config;
    });
    const from = said.length;
    const refused = await failureOf('delete', `shop:test@${NEW}`);
    expect(said.slice(from).find((text) => text.includes('delete.confirm'))).toMatch(/confirmWeek/);
    // The machine says that it is a copy, which a yes to a week does not cover.
    expect(String(refused)).toMatch(/isACopy.*copyOrApp:.*"machine":"r401b"/);
    expect(h.disks.get(`${NEW}/${TEST}`)).toBe('lives');
  });

  it('the question before the delete of a fork says first what is lost', async () => {
    await run('delete', `shop:test@${NEW}`);
    const question = said.find((text) => text.includes('commands.repo.delete.confirm'));
    expect(question).toMatch(/^commands\.repo\.delete\.copyLoses:.*"repository":"shop:test"/);
  });

  it('a machine that does not answer is said to be unknown, never to keep nothing', async () => {
    h.breaks = 'repository_deleted_list';
    const { newerCopyOn } = await import('../../services/repo/family-apart.js');
    expect(await newerCopyOn(NEW, SHOP)).toEqual({ is: 'unknown', machine: NEW });
  });

  it('control: without forks and without a newer copy it comes back clean', async () => {
    h.disks.delete(`${NEW}/${SHOP}`);
    h.disks.delete(`${NEW}/${TEST}`);
    await run('undelete', `shop@${OLD}`);
    expect(process.exitCode).toBe(0);
    expect(await printed()).not.toHaveProperty('forksElsewhere');
  });
});

describe('a start that another job refuses reaches the person as it was thrown', () => {
  const overlap = {
    ...{ action: 'refuse', jobId: 'j1-abcdef01', function: 'backup_snapshot' },
    ...{ repoGuid: SHOP, lockClass: 'repo-shared' },
  };
  const busy = () => new JobOverlapRefusedError([overlap as never], { machineName: NEW });
  const other = () => stateMismatch('not now', { details: ['why'] });
  const COMMANDS: [string, string[]][] = [
    ['repository_delete_keep', ['delete', 'shop:latest', '-y']],
    ['repository_delete', ['delete', 'shop:test', '-y']],
    ['repository_undelete', ['undelete', `shop@${OLD}`, '-y']],
    ['repository_migrate', ['migrate', 'shop', '--to', OLD, '-y']],
    ['repository_promote', ['promote', 'shop:test', '-y']],
    ['backup_push', ['push', 'shop', '--to', OLD]],
  ];

  const prepare = async (functionName: string) => {
    if (functionName === 'repository_undelete') await run('delete', 'shop:latest', '-y');
    if (functionName !== 'repository_migrate') return;
    for (const guid of [SHOP, TEST]) h.disks.delete(`${OLD}/${guid}`);
  };

  it.each(COMMANDS)('%s', async (functionName, argv) => {
    await prepare(functionName);
    const before = await live();
    for (const make of [busy, other]) {
      h.refuses = { functionName, error: make() };
      const { code, exitCode, message, details, retryable, next } = make();
      const error = await failureOf(...argv);
      expect(error).toMatchObject({ code, exitCode, ...(details && { details }) });
      expect(error).toMatchObject({ message: expect.stringContaining(message) });
      expect((error as CliExitError).retryable).toBe(retryable);
      const runs = next?.options?.map(({ run }) => run) ?? [];
      expect(nextOf(error).slice(0, runs.length)).toEqual(runs);
      // Nothing was started, so the config is as it was.
      expect(await live()).toEqual(before);
    }
  });
});

describe('the app lives on the machine where an older disk of it is aside', () => {
  const HERE = `shop:latest@${NEW}`;
  const END_OLDER = `rdc repo delete shop@${NEW} --old-disk`;
  const at = () => h.disks.get(`${NEW}/${SHOP}`);
  const functions = () => h.calls.map(({ functionName }) => functionName);
  /** What would have cost the app in use, or its entry. */
  const expectUntouched = async (state: State) => {
    expect(at()).toBe(state);
    expect(functions()).not.toContain('repository_delete');
    expect(Object.keys(await live())).toContain('shop:latest');
  };

  describe.each<State>(['both', 'bothEndless'])('%s', (state) => {
    beforeEach(() => void h.disks.set(`${NEW}/${SHOP}`, state));

    /** Nothing of the family lies on the machine that it goes to. */
    const prepare = () => {
      for (const guid of [SHOP, TEST]) h.disks.delete(`${OLD}/${guid}`);
    };

    it.each([
      ['a delete', ['delete', HERE, '-y']],
      ['a delete at once', ['delete', HERE, '--now', '-y']],
      ['a delete at once of the backups too', ['delete', HERE, '--now', '--archive-config', '-y']],
      ['a move', ['migrate', 'shop', '--to', OLD, '-y']],
    ])('%s takes neither and names both ways, which work', async (_what, argv) => {
      if (argv[0] === 'migrate') prepare();
      const refused = await failureOf(...argv);
      expect(refused).toMatchObject({ code: 'STATE_MISMATCH', data: { code: 'old_disk_aside' } });
      await expectUntouched(state);
      expect(functions()).not.toContain('repository_delete_end');
      const [older, then] = nextOf(refused);
      expect(older.replace(':latest', '')).toBe(END_OLDER);
      await runPrinted(older);
      expect(at()).toBe('lives');
      expect(Object.keys(await live())).toContain('shop:latest');
      if (argv[0] === 'migrate') {
        // The stand-in knows moves away from the old machine alone, so here the command only has to get as far as the machine.
        await runPrinted(then).catch(() => undefined);
        expect(functions()).toContain('repository_migrate');
        return;
      }
      await runPrinted(then);
      expect(at()).not.toBe('lives');
    });

    it('its older disk ends by the word of a person, and nothing of the app does', async () => {
      await run('delete', HERE, '--old-disk');
      expect(h.calls.at(-1)).toMatchObject({
        functionName: 'repository_delete_end',
        params: { repository: SHOP, now: true, by: 'person' },
      });
      await expectUntouched('lives');
    });

    it('a no, -y without a word, a preview and an AI change nothing', async () => {
      person.says = false;
      await run('delete', HERE, '--old-disk', '-y');
      await run('delete', HERE, '--old-disk', '--dry-run');
      Object.assign(person, { says: true, isAgent: true });
      const refused = await failureOf('delete', HERE, '--old-disk', '-y');
      expect(refused).toMatchObject({ code: 'PERMISSION_DENIED' });
      expect(functions()).not.toContain('repository_delete_end');
      await expectUntouched(state);
    });

    it('an AI hears of no command that ends a disk', async () => {
      person.isAgent = true;
      const refused = await failureOf('delete', HERE, '-y');
      expect(nextOf(refused)).toEqual([`rdc repo deleted list -m ${NEW}`]);
      expect(JSON.stringify([refused, (refused as Error).message])).not.toMatch(/--old-disk|--now/);
    });
  });

  it.each([
    ['2026-12-20T08:00:00Z', '2026-12-24T09:30:00Z', 'asideIsLater'],
    ['2026-12-24T09:30:00Z', '2026-12-20T08:00:00Z', 'writes'],
    ['2026-12-24T09:30:00Z', null, 'writesUnknown'],
    [null, '2026-12-24T09:30:00Z', 'writesUnknown'],
  ])('written last at %s and at %s: the question begins with %s', async (here, older, key) => {
    h.disks.set(`${NEW}/${SHOP}`, 'both');
    h.writes = { lastWriteHere: here, lastWriteAside: older };
    await run('delete', HERE, '--old-disk');
    expect(said.find((text) => text.includes('oldDisk.confirm'))).toMatch(
      new RegExp(`^services\\.twoDisks\\.${key}(:|\\s)`)
    );
  });

  it('a move to such a machine copies nothing', async () => {
    h.disks.set(`${OLD}/${SHOP}`, 'both');
    const refused = await failureOf('migrate', 'shop', '--to', OLD, '-y');
    expect((refused as Error).message).toContain('migrate.bothThere');
    expect(nextOf(refused)).toEqual([`rdc repo deleted list -m ${OLD}`]);
    expect(functions()).not.toContain('repository_migrate');
  });

  it('control: without an older disk nothing is asked, and a lone deleted disk is not taken for one', async () => {
    await run('delete', HERE, '--old-disk');
    expect(said.join()).toContain('oldDisk.none');
    const { outputService } = await import('../../services/core/output.js');
    expect(vi.mocked(outputService.print).mock.calls.at(-1)?.[0]).toMatchObject({
      ...{ oldDisk: false, changed: false },
    });
    h.disks.set(`${NEW}/${SHOP}`, 'kept');
    expect(await failureOf('delete', HERE, '--old-disk')).toMatchObject({ code: 'STATE_MISMATCH' });
    expect(functions()).not.toContain('repository_delete_end');
  });
});

describe('every printed way back works', () => {
  it('while the app lives at the new home, the refusal has both steps', async () => {
    const steps = nextOf(await failureOf('undelete', `shop@${OLD}`, '-y'));
    expect(steps).toHaveLength(2);
    for (const step of steps) await runPrinted(step);
    expect(await live()).toMatchObject({ 'shop:latest': { machine: OLD } });
  });

  it.each([['shop:latest'], ['shop:test']])(
    'the end of a move of %s: delete there, undelete here',
    async (name) => {
      const guid = guidOf(name);
      const kept = { ...entry(guid, 'moved'), endless: false } as never;
      await saySourceKept({ guid, name, from: OLD, to: NEW }, kept);
      const line = said.find((line) => line.includes('migrate.wayBack')) ?? '';
      const { first, then } = JSON.parse(line.slice(line.indexOf('{'))) as Record<string, string>;
      await runPrinted(first);
      await runPrinted(then);
      expect(h.disks.get(`${OLD}/${guid}`)).toBe('lives');
      expect(h.disks.get(`${NEW}/${guid}`)).not.toBe('lives');
    }
  );

  it.each([['shop:latest'], ['shop:test']])(
    'the end of a move of %s: the command that ends the old disk ends that one alone',
    async (name) => {
      const guid = guidOf(name);
      const kept = { ...entry(guid, 'moved'), endless: false } as never;
      await saySourceKept({ guid, name, from: OLD, to: NEW }, kept);
      const line = said.find((line) => line.includes('sourceEndNow')) ?? '';
      const { command } = JSON.parse(line.slice(line.indexOf('{'))) as Record<string, string>;
      await runPrinted(command);
      expect(h.disks.has(`${OLD}/${guid}`)).toBe(false);
      expect(h.disks.size).toBe(3);
      expect(await archive()).toHaveLength(1);
    }
  );
});

/** The commands of the refusal when `from` wants to give the app to `to`. */
const refusedMove = async (from: string, to: string): Promise<string[]> => {
  fresh();
  const member = { guid: SHOP, name: 'shop:latest', from, to };
  return nextOf(await howFar([member]).catch((error: unknown) => error));
};

describe('a move back within the seven days', () => {
  const back = (guid: string, name: string) =>
    howFar([{ guid, name, from: NEW, to: OLD }]).then((said) => said.map(({ is }) => is));

  it.each([
    [SHOP, 'shop:latest'],
    [TEST, 'shop:test'],
  ])('the disk that %s has left behind there is no obstacle', async (guid, name) => {
    fresh();
    h.disks.set(`${OLD}/${guid}`, 'moved');
    await expect(back(guid, name)).resolves.toEqual(['here']);
    expect(h.disks.get(`${OLD}/${guid}`)).toBe('moved');
  });

  it('control: one that was deleted there, or whose move is not done, still is', async () => {
    fresh();
    for (const state of ['kept', 'decided', 'released'] as const) {
      h.disks.set(`${OLD}/${SHOP}`, state);
      await expect(back(SHOP, 'shop:latest')).rejects.toMatchObject({ code: 'STATE_MISMATCH' });
    }
  });

  it('a renet that does not know an app with two disks: refused as ever, before anything is sent', async () => {
    fresh();
    h.disks.set(`${OLD}/${SHOP}`, 'moved');
    h.knowsTwo = false;
    try {
      await expect(back(SHOP, 'shop:latest')).rejects.toThrow('migrate.oldThere:');
    } finally {
      h.knowsTwo = true;
    }
    await expect(back(SHOP, 'shop:latest')).resolves.toEqual(['here']);
    expect(h.calls.every(({ functionName }) => functionName.endsWith('_list'))).toBe(true);
  });

  it('the end of a move names the move back with the data of today', async () => {
    const kept = { ...entry(TEST, 'moved'), endless: false } as never;
    await saySourceKept({ guid: TEST, name: 'shop:test', from: OLD, to: NEW }, kept);
    const line = said.find((text) => text.includes('migrate.wayBack')) ?? '';
    // The whole family moves, so the command names the app.
    expect(line).toContain(`rdc repo migrate shop --to ${OLD}`);
  });
});

describe('a move that meets an old disk', () => {
  it('at the target: the two steps that take the old one back', async () => {
    h.disks.set(`${OLD}/${SHOP}`, 'kept');
    const [first, then] = await refusedMove(NEW, OLD);
    await runPrinted(first);
    await runPrinted(then);
    expect(h.disks.get(`${OLD}/${SHOP}`)).toBe('lives');
    expect(await live()).toMatchObject({ 'shop:latest': { machine: OLD } });
  });

  it('at the target: the command that gives the old one up touches nothing else', async () => {
    h.disks.set(`${OLD}/${SHOP}`, 'kept');
    const now = (await refusedMove(NEW, OLD)).at(-1) ?? '';
    await runPrinted(now);
    expect(new Set(h.disks.keys())).toEqual(
      new Set([`${OLD}/${TEST}`, `${NEW}/${SHOP}`, `${NEW}/${TEST}`])
    );
    expect(await live()).toMatchObject({ 'shop:latest': { machine: NEW } });
  });

  it.each([
    [0, 'lives'],
    [1, undefined],
  ])('at the source: command %i', async (at, state) => {
    // A delete there could not save the config, so the config has it still.
    h.disks.set(`${NEW}/${SHOP}`, 'kept');
    h.disks.delete(`${OLD}/${SHOP}`);
    const commands = await refusedMove(NEW, OLD);
    expect(commands).toHaveLength(2);
    await runPrinted(commands[at]);
    expect(h.disks.get(`${NEW}/${SHOP}`)).toBe(state);
    expect(h.disks.get(`${NEW}/${TEST}`)).toBe('lives');
  });
});

it('adopt: a deleted disk under a bare name gets its record, beside a fork that lives', async () => {
  await configFileStorage.update('rediacc', (config) => ({
    ...config,
    resources: {
      ...config.resources,
      repositories: {
        shop: { grand: 'test', placement: { machine: NEW }, tags: { test: record(TEST, FORK) } },
      },
      deletedRepositories: [],
    },
  }));
  h.disks = new Map<string, State>([
    [`${NEW}/${SHOP}`, 'kept'],
    [`${NEW}/${TEST}`, 'lives'],
  ]);
  await run('adopt', `${SHOP}@${NEW}`, '--key-of', 'shop:test');
  expect(await live()).toEqual({ 'shop:test': { machine: NEW } });
  expect(await archive()).toEqual([`shop:latest@${NEW}`]);
});

describe('a bare name of deleted ones', () => {
  /** Both are deleted, and one machine keeps both. */
  const bothOn = async (rows: object[]) => {
    await configFileStorage.update('rediacc', (config) => ({
      ...config,
      resources: { ...config.resources, repositories: {}, deletedRepositories: rows as never },
    }));
    fresh();
    h.disks = new Map<string, State>([
      [`${OLD}/${SHOP}`, 'kept'],
      [`${OLD}/${TEST}`, 'kept'],
      [`${NEW}/${SHOP}`, 'kept'],
    ]);
  };
  const FAMILY = [aside(SHOP, 'latest', OLD), aside(TEST, 'test', OLD, FORK)];

  it('undelete takes the original, and the fork stays deleted', async () => {
    await bothOn(FAMILY);
    await run('undelete', 'shop');
    expect(await live()).toEqual({ 'shop:latest': { machine: OLD } });
    expect(await archive()).toEqual([`shop:test@${OLD}`]);
  });

  it('delete --now ends the original, and the fork stays kept', async () => {
    await bothOn(FAMILY);
    await run('delete', `shop@${OLD}`, '--now', '-y');
    expect(h.disks.has(`${OLD}/${SHOP}`)).toBe(false);
    expect(h.disks.get(`${OLD}/${TEST}`)).toBe('kept');
  });

  it.each([['undelete'], ['delete']])(
    '%s: one app on two machines is refused, and each printed command means one of them',
    async (verb) => {
      const rows = [...FAMILY, aside(SHOP, 'latest', NEW)];
      for (const machine of [OLD, NEW]) {
        await bothOn(rows);
        h.calls = [];
        const error = await failureOf(verb, 'shop');
        expect(error).toMatchObject({ exitCode: 11 });
        const command = `rdc repo ${verb} ${SHOP}@${machine}`;
        expect(nextOf(error)).toHaveLength(2);
        expect(nextOf(error)).toContain(command);
        expect(h.calls).toEqual([]);
        await runPrinted(command);
        const changing = h.calls.filter((c) => /undelete|delete_keep/.test(c.functionName));
        expect(changing.map((c) => c.machineName)).toEqual([machine]);
      }
    }
  );
});

/** The disks of the app and of its fork, on the old and on the new machine, and where the config has the family. */
interface Broken {
  what: string;
  app: [State, State?];
  fork: [State, State?];
  place: string;
}
const BROKEN: Broken[] = [
  { what: 'aside, and the copy waits', app: ['decided', 'waiting'], fork: ['lives'], place: OLD },
  { what: 'aside, and it lives there', app: ['released', 'lives'], fork: ['lives'], place: OLD },
  { what: 'the config has the new place', app: ['released', 'lives'], fork: ['lives'], place: NEW },
  { what: 'the app gone, the fork not', app: ['moved', 'lives'], fork: ['lives'], place: NEW },
  {
    what: 'the app gone, the fork aside',
    app: ['moved', 'lives'],
    fork: ['decided', 'waiting'],
    place: NEW,
  },
  {
    what: 'the app gone, the fork there',
    app: ['moved', 'lives'],
    fork: ['released', 'lives'],
    place: NEW,
  },
  { what: 'the fork gone, the app not', app: ['lives'], fork: ['released', 'lives'], place: OLD },
];

describe('a move that broke off', () => {
  const breakOff = async ({ app, fork, place }: Broken) => {
    h.disks = new Map<string, State>();
    for (const [guid, states] of [
      [SHOP, app],
      [TEST, fork],
    ] as const) {
      for (const [i, state] of states.entries()) {
        if (state) h.disks.set(`${[OLD, NEW][i]}/${guid}`, state);
      }
    }
    await configFileStorage.update('rediacc', (config) => {
      const { repositories, ...resources } = config.resources ?? {};
      const shop = { ...repositories?.shop, placement: { machine: place } } as never;
      return {
        ...config,
        resources: { ...resources, repositories: { shop }, deletedRepositories: [] },
      };
    });
    fresh();
  };
  const GO_ON = `rdc repo migrate shop --to ${NEW}`;

  it.each(BROKEN)('$what: the one command brings both over', async (broken) => {
    await breakOff(broken);
    await runPrinted(GO_ON);
    expect(Object.fromEntries(h.disks)).toEqual({
      [`${OLD}/${SHOP}`]: 'moved',
      [`${OLD}/${TEST}`]: 'moved',
      [`${NEW}/${SHOP}`]: 'lives',
      [`${NEW}/${TEST}`]: 'lives',
    });
    expect(await live()).toEqual({
      'shop:latest': { machine: NEW },
      'shop:test': { machine: NEW },
    });
    // The old disk of each has its record. That of one that was done before is written by the run that did it.
    const doneBefore = [broken.app, broken.fork].filter(([state]) => state === 'moved').length;
    expect(await archive()).toHaveLength(2 - doneBefore);
  });

  it.each(BROKEN.filter(({ app }) => app[0] === 'decided' || app[0] === 'released'))(
    '$what: the way back of the app, or each printed step to it',
    async (broken) => {
      await breakOff(broken);
      let error: unknown = await failureOf('undelete', `shop@${OLD}`, '-y');
      for (let round = 0; error !== undefined && round < 3; round++) {
        const steps = nextOf(error);
        expect(steps.length).toBeGreaterThan(0);
        for (const command of steps) await runPrinted(command);
        error =
          h.disks.get(`${OLD}/${SHOP}`) === 'lives'
            ? undefined
            : await failureOf('undelete', `shop@${OLD}`, '-y');
      }
      expect(h.disks.get(`${OLD}/${SHOP}`)).toBe('lives');
      expect(h.disks.get(`${NEW}/${SHOP}`)).not.toBe('lives');
      expect(await live()).toMatchObject({ 'shop:latest': { machine: OLD } });
    }
  );

  /** The way of every command that needs the repository: from its name to its machine, and the first job there. */
  const use = async (ref: string, functionName = 'repository_down') => {
    fresh();
    const { repoKey, machineName } = await resolveRepoRef(ref);
    return await getExecutor().execute({
      functionName,
      machineName,
      params: { repository: repoKey },
    });
  };

  it.each(BROKEN.flatMap((broken) => ['shop', 'shop:test'].map((ref) => ({ ...broken, ref }))))(
    '$what: a command for $ref works, or its refusal has the commands after which it does',
    async ({ ref, ...broken }) => {
      await breakOff(broken);
      const states = ref === 'shop' ? broken.app : broken.fork;
      const isInPlace = states[broken.place === OLD ? 0 : 1] === 'lives';
      const error = await use(ref).then(
        () => undefined,
        (thrown: unknown) => thrown
      );
      expect(error === undefined).toBe(isInPlace);
      if (isInPlace) return;
      expect(error).toMatchObject({ exitCode: 12 });
      expect((error as Error).message).not.toContain('config reconcile');
      const [command] = nextOf(error);
      expect(command).toBe(GO_ON);
      await runPrinted(command);
      await expect(use(ref)).resolves.toMatchObject({ success: true });
    }
  );

  it('all has moved, and only the config has the old place: the same command writes the new one', async () => {
    await breakOff({ what: '', app: ['moved', 'lives'], fork: ['moved', 'lives'], place: OLD });
    for (const ref of ['shop', 'shop:test']) {
      const error = await use(ref).catch((thrown: unknown) => thrown);
      expect(nextOf(error)).toEqual([GO_ON]);
    }
    await runPrinted(GO_ON);
    for (const ref of ['shop', 'shop:test']) {
      await expect(use(ref)).resolves.toMatchObject({ success: true });
    }
  });

  it('the app came back alone: a fork is named with its machine, and the way back of it does not move the app', async () => {
    await breakOff(BROKEN[6]);
    const error = await failureOf('undelete', `shop:test@${OLD}`);
    expect(nextOf(error)).toEqual([
      `rdc repo delete shop:test@${NEW}`,
      `rdc repo undelete ${TEST}@${OLD}`,
    ]);
    for (const command of nextOf(error)) await runPrinted(command);
    expect(h.disks.get(`${OLD}/${SHOP}`)).toBe('lives');
    expect(h.disks.get(`${OLD}/${TEST}`)).toBe('lives');
    await expect(use('shop:test')).resolves.toMatchObject({ success: true });
  });

  it('a fork that only another machine has keeps its entry, and the printed delete ends that one', async () => {
    await breakOff(BROKEN[6]);
    h.disks.delete(`${OLD}/${TEST}`);
    const error = await failureOf('delete', 'shop:test', '--archive-config', '-y');
    expect(error).toMatchObject({ message: expect.stringContaining('livesThere') });
    expect(await live()).toHaveProperty('shop:test');
    expect(await archive()).toEqual([]);
    const [command] = nextOf(error);
    await runPrinted(command);
    expect(h.disks.get(`${NEW}/${TEST}`)).not.toBe('lives');
  });

  it('a job that fails with the app stopped: the printed start works', async () => {
    await breakOff({ what: '', app: ['lives'], fork: ['lives'], place: OLD });
    h.breaks = 'repository_migrate';
    h.failed = 'stopped';
    const { message } = (await failureOf('migrate', 'shop', '--to', NEW, '-y')) as Error;
    h.breaks = undefined;
    const command = /rdc repo up [\w:]+/.exec(message)?.[0] ?? '';
    expect(command).not.toBe('');
    await use(command.split(' ')[3], 'repository_up');
    expect(h.calls.at(-1)).toMatchObject({ functionName: 'repository_up', machineName: OLD });
  });

  it('an app that is on neither machine: refused by what the machines say, and nothing is moved', async () => {
    await breakOff({ what: '', app: ['lives'], fork: ['lives'], place: OLD });
    h.disks.delete(`${OLD}/${SHOP}`);
    h.calls = [];
    await expect(runPrinted(GO_ON)).rejects.toThrow('sourceUnknown');
    expect(h.calls.filter((c) => /migrate|move_|_up$/.test(c.functionName))).toEqual([]);
  });

  describe('an app runs on another machine than the one of the config', () => {
    const LIVES = ['lives'] as const;
    const ONLY_THERE = [undefined, 'lives'];
    const BOTH = ['lives', 'lives'] as const;
    const about = async (machine: string) => {
      said.length = 0;
      await list(machine);
      return said.filter((line) => line.includes('elsewhere.')).join('\n');
    };
    const waysIn = (text: string) => [...text.matchAll(/: (rdc .*)$/gm)].map(([, way]) => way);
    const settle = (app: unknown, fork: unknown, place = OLD) =>
      breakOff({ what: '', app, fork, place } as Broken);

    it('nothing is said where the config has it, and none of the two machines is asked for more', async () => {
      await settle(LIVES, LIVES);
      h.calls = [];
      expect(await about(OLD)).toBe('');
      expect(h.calls.map((c) => c.functionName)).toEqual(['repository_list']);
    });

    it('both machines are named, with the last start, and the machine of the config is asked once', async () => {
      await settle(ONLY_THERE, ONLY_THERE);
      h.calls = [];
      const text = await about(NEW);
      expect(text).toContain('runsSince');
      for (const word of [`"machine":"${NEW}"`, `"home":"${OLD}"`, '2026-12-24']) {
        expect(text).toContain(word);
      }
      expect(text).toContain('onlyHere');
      expect(waysIn(text)).toContain('rdc config reconcile --accept-observed');
      const lists = h.calls.filter((c) => c.functionName === 'repository_deleted_list');
      expect(lists.filter((c) => c.params.repository === undefined)).toHaveLength(1);
    });

    it('two of it: the printed delete ends the one that is named, and the other one stays', async () => {
      await settle(BOTH, LIVES);
      const text = await about(NEW);
      expect(text).toContain('onBoth');
      const [see, end] = waysIn(text);
      expect(see).toBe(`rdc repo list -m ${OLD}`);
      await runPrinted(end);
      expect(h.disks.get(`${NEW}/${SHOP}`)).not.toBe('lives');
      expect(h.disks.get(`${OLD}/${SHOP}`)).toBe('lives');
      expect(await about(NEW)).toBe('');
    });

    it('an AI hears of the two and gets no command that ends one', async () => {
      await settle(BOTH, LIVES);
      person.isAgent = true;
      const text = await about(NEW);
      expect(text).toContain('onBoth');
      expect(text).not.toContain('repo delete');
    });

    it('a machine that does not answer is asked once, and nobody claims to know what it has', async () => {
      await settle(BOTH, BOTH);
      h.breaks = 'repository_deleted_list';
      h.calls = [];
      const text = await about(NEW);
      expect(text.match(/elsewhere\.unknown/g)).toHaveLength(2);
      expect(h.calls.filter((c) => c.machineName === OLD)).toHaveLength(1);
    });

    it('a connection with limits hears the id alone, and the other machine is not asked', async () => {
      await settle(BOTH, BOTH);
      h.stopped = new Set([`${NEW}/${TEST}`]);
      h.calls = [];
      const limited = {
        output: createOutputState(),
        stdout: [],
        stderr: [],
        limits: { machines: [NEW] },
      };
      const text = await runInRequestContext(limited, () => about(NEW));
      const only = JSON.stringify({ guid: SHOP, machine: NEW });
      expect(text).toBe(`commands.repo.list.elsewhere.runsOutside:${only}`);
      expect(h.calls.map((c) => c.machineName)).toEqual([NEW]);
      // Control: a connection without limits hears both.
      const whole = { output: createOutputState(), stdout: [], stderr: [] };
      expect(await runInRequestContext(whole, () => about(NEW))).toContain(`"home":"${OLD}"`);
    });

    it('a pushed copy that nobody runs is no reason for a word', async () => {
      await settle(BOTH, BOTH);
      h.stopped = new Set([`${NEW}/${SHOP}`, `${NEW}/${TEST}`]);
      expect(await about(NEW)).toBe('');
      // A machine that takes the pushed copies of an app has them stopped, and its list asks no other machine for that.
      h.disks.delete(`${NEW}/${TEST}`);
      h.calls = [];
      await about(NEW);
      expect(h.calls.map((c) => c.functionName)).toEqual(['repository_list']);
    });

    it('one that waits for its name or lies aside is no reason either', async () => {
      await settle(['lives', 'waiting'], ['lives', 'kept']);
      expect(await about(NEW)).toBe('');
    });

    it('a fork that stayed behind is named until it is settled, running or not', async () => {
      await settle(['lives', 'moved'], ['moved', 'lives']);
      for (const stopped of [[], [`${NEW}/${TEST}`]]) {
        h.stopped = new Set(stopped);
        const text = await about(NEW);
        expect(text).toContain('services.move.split');
        expect(waysIn(text)).toHaveLength(2);
      }
      await runPrinted(waysIn(await about(NEW))[1]);
      expect(await about(NEW)).toBe('');
    });
  });
});
