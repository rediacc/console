/**
 * The day a machine has died, from the first command to the data: a config that rdc 4.0.1 wrote, so without machine codes, the
 * app on the dead machine, a fork of it whose backup is newer, and an old copy that a third machine backs up every night.
 *
 * A person, a script and an AI agent each run the commands that read a snapshot. Whatever is printed as a way on is EXECUTED here,
 * through the real command line, and must reach the snapshot it promises.
 */

import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Command } from 'commander';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

interface Stream {
  repositoryGuid: string;
  machineId: string;
  id: string;
  at: string;
  /** Where it is not the one of the family. */
  lineage?: string;
  replaced?: boolean;
  /** Where it is not the home store. */
  store?: string;
  /** The account does not say of which stream it is. */
  unnamed?: boolean;
  /** Deleted, and kept for a time. */
  held?: boolean;
}
interface Asked {
  functionName: string;
  machineName: string;
  params: Record<string, unknown>;
}

const APP = '34dc6da3-b844-4b36-bb00-00df42df8f03';
const TEST = '5e587ce8-c437-4bd4-b5e6-cbaa48d311b6';
const GONE = '6f6f6f6f-c437-4bd4-b5e6-cbaa48d311b6';
/** `shop2`, made with `backup restore` from a snapshot of `shop`. */
const APP2 = '7a7a7a7a-c437-4bd4-b5e6-cbaa48d311b6';
const stream = (repositoryGuid: string, machineId: string, at: string, hex: string): Stream => ({
  ...{ repositoryGuid, machineId, at },
  id: `${at.replace(/[-:]|\.\d+/g, '')}-${hex.repeat(16)}`,
});
/** The backup that everybody here is looking for: the last one of the app before its machine died. */
const LAST = stream(APP, 'code-b', '2026-12-21T02:00:00.000Z', 'a');
const FORK = stream(TEST, 'code-b', '2026-12-21T03:00:00.000Z', 'f');
const OLD_COPY = stream(APP, 'code-old', '2026-12-24T02:00:00.000Z', '0');
const STRANGER = stream(GONE, 'code-b', '2026-12-20T02:00:00.000Z', 'e');

const w = vi.hoisted(() => ({
  streams: [] as Stream[],
  codes: {} as Record<string, { machineCode: string }>,
  /** The app was deleted, and its fork was not. */
  deleted: false,
  /** Its record is in the archive of the config. */
  archived: true,
  /** The order in which the account ranks the stores of the whole family. */
  ranked: ['home'],
  /** What the journal of web says is its own last snapshot. */
  journal: '',
  dead: [] as string[],
  agent: false,
  /** What the person picks from a list, by a part of its text, and says to a question. */
  picks: '',
  agrees: true,
  /** What the person types where an id is asked for. */
  types: '',
  /** The records have no disk password. */
  noPassword: false,
  /** A new workstation: nothing of `shop` is in its config. */
  unknown: false,
  /** The repositories the config has, for a name it does not have. */
  others: [] as string[],
  asked: [] as string[],
  said: [] as string[],
  /** Every snapshot that was read, as `<command> <id> on <machine>`. */
  read: [] as string[],
  added: {} as Record<string, unknown>,
  deletedIds: [] as string[],
  /** The store each of them was read from. */
  stores: [] as string[],
  /** The lineage each of them was read in, and licensed for. */
  lineages: [] as string[],
}));

const REPOS: Record<string, { repositoryGuid: string; grandGuid?: string; credential: string }> = {
  latest: { repositoryGuid: APP, credential: 'c' },
  test: { repositoryGuid: TEST, grandGuid: APP, credential: 'c' },
};
const RESTORED = { latest: { repositoryGuid: APP2, credential: 'c' } };
const placement = { machine: 'web' };
const machines = { web: { ip: '10.0.0.2' }, old: { ip: '10.0.0.3' }, fresh: { ip: '10.0.0.4' } };

vi.mock('../../services/config/config-resources.js', () => ({
  configService: {
    getCurrent: () =>
      Promise.resolve({
        resources: {
          machines,
          repositories: {
            shop: w.deleted
              ? { grand: 'test', tags: { test: REPOS.test }, placement }
              : { grand: 'latest', tags: REPOS, placement },
            shop2: { grand: 'latest', tags: RESTORED, placement },
          },
        },
        state: { machines: w.codes },
      }),
    getLocalConfig: () => Promise.resolve({ machines }),
    getLocalMachine: (name: string) => Promise.resolve(machines[name as 'web']),
    getRepository: (key: string) => {
      const [name, tag = 'latest'] = key.split(':');
      if (w.unknown) return Promise.resolve(undefined);
      const known: Record<string, typeof REPOS> = { shop: REPOS, shop2: RESTORED };
      // A bare name goes to what is left of the family, as the grand pointer does.
      const own = w.deleted && name === 'shop' && tag === 'latest' ? 'test' : tag;
      const record = known[name]?.[own] as (typeof REPOS)[string] | undefined;
      const secret = w.noPassword ? { credential: undefined } : {};
      return Promise.resolve(record && { ...record, ...secret, tag: own, placement });
    },
    listArchivedRepositories: () =>
      Promise.resolve(w.archived ? [{ name: 'shop', tag: 'latest', repositoryGuid: APP }] : []),
    getEffectiveConfigName: () => 'mine',
    getRepositoryGuidMap: () =>
      Promise.resolve({
        ...(w.deleted ? {} : { [APP]: 'shop:latest' }),
        ...{ [TEST]: 'shop:test', [APP2]: 'shop2:latest' },
      }),
    listRepositories: () => Promise.resolve(w.others.map((name) => ({ name, config: {} }))),
    allocateNetworkId: () => Promise.resolve(4242),
    addRepository: (key: string, record: unknown) => {
      w.added[key] = record;
      return Promise.resolve();
    },
    removeRepository: (key: string) => {
      delete w.added[key];
      return Promise.resolve();
    },
  },
}));
vi.mock('../../services/config/network-id-discovery.js', () => ({
  ensureRepositoryNetworkId: () => Promise.resolve(4242),
  targetFloor: () => Promise.resolve(undefined),
  parseNetworkIdConflict: () => undefined,
  networkIdConflictMessage: () => '',
}));
const LISTING = JSON.stringify({
  ...{ source: 'chunk-store', truncated: false, totalSize: 9 },
  entries: [{ path: 'etc/hosts', type: 'file', size: 9 }],
});
const FREE = String(100 * 1024 ** 3);
/** What the machines do. The journal of web knows its own last snapshot. */
function renet({ functionName, machineName, params }: Asked) {
  if (w.dead.includes(machineName)) {
    return { success: false, exitCode: 1, error: `${machineName}: no route to host`, stdout: '' };
  }
  const ok = (stdout: string) => ({ success: true, exitCode: 0, state: 'succeeded', stdout });
  if (functionName === 'backup_verify') {
    return ok(JSON.stringify({ status: 'verified', snapshotId: w.journal || LAST.id }));
  }
  // Whether the app is still there, for the question of a restore; no backup is read by it.
  if (functionName === 'repository_list') return ok('[{"name":"another"}]');
  w.read.push(`${functionName} ${String(params.at)} on ${machineName}`);
  w.lineages.push(String(params.lineage));
  w.stores.push(String(params.store ?? 'home'));
  if (functionName === 'backup_restore_path') return ok(JSON.stringify({ bytesWritten: 9 }));
  return ok(functionName === 'backup_browse_at' ? LISTING : '{}');
}
vi.mock('../../services/executor/executor-factory.js', async (original) => ({
  ...(await original<object>()),
  isBackgroundRequested: () => false,
  expectRepoState: () => undefined,
  getExecutor: () => ({ execute: (asked: Asked) => Promise.resolve(renet(asked)) }),
}));
vi.mock('../../services/account/subscription-auth.js', () => ({
  getSubscriptionTokenState: () => ({
    kind: 'ready',
    token: { token: 't' },
    serverUrl: 'https://x',
  }),
  getSubscriptionServerUrl: () => 'https://x',
}));
const rowOf = (s: Stream) => ({
  ...{ snapshotId: s.id, createdAt: s.at, lineageGuid: s.lineage ?? APP },
  streamId: s.unnamed ? undefined : `s-${s.id}`,
  hasIndex: true,
  totalBytes: 9 * 1024 ** 3,
});
const statusOf = (s: Stream) => ({
  ...{ streamId: `s-${s.id}`, storeId: s.store ?? 'home', lineageGuid: s.lineage ?? APP },
  ...(s.replaced === undefined ? {} : { replaced: s.replaced }),
  ...{ repositoryGuid: s.repositoryGuid, machineId: s.machineId },
  ...{ newestSnapshotId: s.id, newestSnapshotAt: s.at },
});
/** The line of the anchor, at a time or as it is. */
function resolved(q: URLSearchParams) {
  const found = w.streams.find(
    (s) =>
      s.id === q.get('anchorSnapshotId') &&
      (!s.held || q.get('includeDeleted') === '1') &&
      (s.lineage ?? APP) === q.get('lineage') &&
      (s.store ?? 'home') === (q.get('storeId') ?? s.store ?? 'home')
  );
  if (found && found.at <= (q.get('at') ?? found.at)) return Promise.resolve(rowOf(found));
  return Promise.reject(Object.assign(new Error('none'), { status: 404 }));
}
function account({ pathname, searchParams }: URL) {
  if (pathname.endsWith('/backups/status')) {
    return Promise.resolve({ streams: w.streams.map(statusOf) });
  }
  if (pathname.endsWith('/resolve')) return resolved(searchParams);
  // No rule of its own, so a restore has none to say that the new app lacks.
  if (pathname.endsWith('/retention')) return Promise.resolve({ policies: [] });
  if (pathname.endsWith('/replication')) return Promise.resolve({ rules: [] });
  if (pathname.endsWith('/usage')) {
    const lineages = [APP, APP2].map((lineageGuid) => ({ lineageGuid, liveBytes: 7 * 1024 ** 3 }));
    return Promise.resolve({ quotaBytes: 100 * 1024 ** 3, usedBytes: 0, lineages });
  }
  return Promise.resolve({
    verificationState: 'proven',
    stores: w.ranked.map((storeId) => ({ storeId, newestSnapshotId: 'x', lastVerifyOk: true })),
    // Those of one lineage, as the real one: a restored app has some in another.
    manifests: w.streams
      .filter((s) => (s.lineage ?? APP) === (searchParams.get('lineage') ?? APP))
      .map(rowOf),
  });
}
vi.mock('../../services/account/account-client.js', () => ({
  accountServerFetch: (path: string, init?: { method?: string }) => {
    const url = new URL(path, 'https://x');
    if (init?.method !== 'DELETE') return account(url);
    const id = url.pathname.split('/').at(-1) ?? '';
    w.deletedIds.push(id);
    return Promise.resolve({ deleted: [id] });
  },
}));
vi.mock('../../services/backup/backup-runs-state.js', () => ({
  recordBackupRun: () => Promise.resolve(),
}));
vi.mock('../../services/backup/dr-nudge.js', () => ({
  warnIfConfigStorageUnenrolled: () => Promise.resolve(),
}));
vi.mock('../../utils/remote-resolve.js', () => ({
  resolveRemoteName: (name: string) => Promise.resolve({ type: 'machine', name }),
}));
vi.mock('../../services/machine/machine-connection.js', () => ({
  machineConnections: {
    acquire: (name: string) =>
      w.dead.includes(name)
        ? Promise.reject(new Error('no route to host'))
        : Promise.resolve({
            ...{
              sftp: {
                exec: (line: string) => Promise.resolve(line.startsWith('df ') ? FREE : 'absent'),
              },
              release: () => undefined,
            },
            ...{ machine: { ip: '10.0.0.9', user: 'u' }, sshPrivateKey: 'k' },
          }),
  },
}));
vi.mock('../../services/executor/repo-license-context.js', () => ({
  RESTORE_TEST_PREFIX: 'restoretest-',
  resolveRestoreLicenseContext: () => Promise.resolve({}),
  restoreLicenseAlreadyInstalled: () => Promise.resolve(true),
}));
vi.mock('../../services/repo/repo-key-deployment.js', () => ({
  deployRepoKeyIfNeeded: () => Promise.resolve(),
}));
vi.mock('../../utils/command-policy.js', () => ({
  enforceResolvedTarget: () => Promise.resolve(),
  CMD: new Proxy({}, { get: (_target, name) => String(name) }),
}));
vi.mock('../_validate.js', () => ({ assertMachineExists: () => Promise.resolve() }));
vi.mock('../backup-image-deps.js', async (original) => {
  const real = await original<typeof import('../backup-image-deps.js')>();
  return {
    ...real,
    withInterrupt: (run: (signal: AbortSignal) => unknown) => run(new AbortController().signal),
    realStoreFetchDeps: () => ({
      ...real.realStoreFetchDeps(),
      mintSession: (lineageGuid: string, store = 'home') => {
        w.lineages.push(lineageGuid);
        w.stores.push(store);
        return Promise.resolve({ token: 't', lineageGuid });
      },
      pickStores: () => Promise.resolve({ stores: w.ranked, explicit: false }),
      renetPath: () => Promise.resolve('renet'),
      readHead: () => Promise.resolve(Buffer.from('LUKS\xba\xbe\0\x02', 'latin1')),
      runRenet: (_renet: string, args: string[]) => {
        const id = args[args.indexOf('--snapshot') + 1];
        w.read.push(`download ${id}`);
        const stdout = `${JSON.stringify({ status: 'fetched', snapshotId: id, bytesFetched: 1 })}\n`;
        return Promise.resolve({ code: 0, stdout, stderr: '' });
      },
    }),
  };
});
vi.mock('../../utils/agent-guard.js', async (original) => ({
  ...(await original<object>()),
  isAgentEnvironment: () => w.agent,
}));
vi.mock('../../utils/prompt.js', async (original) => ({
  ...(await original<object>()),
  askChoice: (question: string, choices: { name: string; value: string }[]) => {
    w.asked.push([question, ...choices.map(({ name }) => name)].join('\n'));
    return Promise.resolve(choices.find(({ name }) => name.includes(w.picks))?.value ?? '');
  },
  askInput: (question: string) => {
    w.asked.push(question);
    return Promise.resolve(w.types);
  },
  askConfirm: (question: string) => {
    w.asked.push(question);
    return Promise.resolve(w.agrees);
  },
}));
vi.mock('../../utils/errors.js', async (original) => ({
  ...(await original<object>()),
  getOutputFormat: () => 'table',
  handleError: (error: unknown) => {
    throw error;
  },
}));

const { registerBackupCommands } = await import('../backup.js');
const { outputService } = await import('../../services/core/output.js');

let dir: string;
const terminal = { in: process.stdin.isTTY, out: process.stdout.isTTY };
type Reader = 'a person' | 'a script' | 'an agent';
function as(reader: Reader): void {
  w.agent = reader === 'an agent';
  process.stdin.isTTY = process.stdout.isTTY = reader === 'a person';
}

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'ways-on-'));
  Object.assign(w, {
    ...{ streams: [LAST, FORK, OLD_COPY], codes: {}, dead: ['web'], picks: LAST.id, agrees: true },
    ...{ asked: [], said: [], read: [], added: {} },
    ...{ types: '', unknown: false, others: [], noPassword: false },
    ...{ deletedIds: [], deleted: false, archived: true, ranked: ['home'], journal: '' },
  });
  as('a script');
  for (const level of ['info', 'success', 'warn', 'error', 'print'] as const) {
    vi.spyOn(outputService, level).mockImplementation(
      (line: unknown) => void w.said.push(String(line))
    );
  }
});
afterEach(() => {
  vi.restoreAllMocks();
  rmSync(dir, { recursive: true, force: true });
  [process.stdin.isTTY, process.stdout.isTTY] = [terminal.in, terminal.out];
  process.exitCode = 0;
});

/** Run one line as it is typed, and get everything it says, its error included. */
async function rdc(line: string): Promise<string> {
  w.said = [];
  w.read = [];
  w.lineages = [];
  w.stores = [];
  const program = new Command().exitOverride();
  registerBackupCommands(program);
  const error = await program.parseAsync(line.split(' ').slice(1), { from: 'user' }).then(
    () => '',
    (e: unknown) => (e instanceof Error ? e.message : String(e))
  );
  return [...w.said, error].join('\n');
}

const NOW = '2026-12-25T00:00:00Z';
const COMMANDS = {
  restore: 'rdc backup restore shop@web -m fresh --as back',
  'restore --at <time>': `rdc backup restore shop@web -m fresh --as back --at ${NOW}`,
  check: 'rdc backup check shop',
  browse: `rdc backup browse shop --at ${NOW}`,
  download: 'rdc backup download shop --store --to <directory>',
};
type Name = keyof typeof COMMANDS;
const NAMES = Object.keys(COMMANDS) as Name[];
/** Fill in what a person fills in. */
const typed = (line: string, id = ''): string =>
  line
    .replaceAll('<directory>', dir)
    .replaceAll('<id>', id)
    .replaceAll('-m <machine>', '-m fresh')
    .replaceAll('@<machine>', '@web')
    .replaceAll('<name>', 'again');

const DIRECT = /rdc backup [a-z]+ [^.,"]*?(?=\. |, or |$)/gm;
/** The commands a text offers for `name`: complete ones, and the one that is to be repeated with more. */
function waysIn(text: string, command: Name): string[] {
  const last = text.slice(text.lastIndexOf('Nothing was read.'));
  const again = COMMANDS[command].replace(/ --at \S+/, '');
  const repeats = [...last.matchAll(/repeat the command with (--at <id>(?: --any-stream)?)/g)].map(
    ([, more]) => `${again} ${more}`
  );
  return [...repeats, ...(last.match(DIRECT) ?? [])];
}
/** What a person was asked, without the question of every restore: a copy, or the app itself (backup-restore-lineage). */
const asked = () => w.asked.filter((question) => !question.includes('a copy, or the app itself'));
const idsRead = () => w.read.map((line) => line.split(' ').find((word) => /^\d{8}T/.test(word)));

describe('the machine has died, and the config is from 4.0.1', () => {
  it.each(NAMES)(
    '%s: a script gets the list, and each printed way reaches what it names',
    async (name) => {
      const text = await rdc(typed(COMMANDS[name]));
      // Nothing is taken for the newest: not the fork, and not the old copy that is backed up every night.
      expect(w.read).toEqual([]);
      expect(w.added).toEqual({});
      expect(text).toContain(LAST.id);
      expect(text).toContain(OLD_COPY.id);
      expect(text).toContain('The latest of them is not always the right one');
      // The one for a script names a machine and no snapshot: 'download names its machine', below.
      const ways = waysIn(text, name).filter((way) => way.includes('--at'));
      expect(ways.length, text).toBeGreaterThan(0);
      let reached = 0;
      for (const way of ways) {
        const said = await rdc(typed(way, LAST.id));
        if (way.includes('backup browse')) {
          // It reads on the machine itself. For a dead one the text has the other way.
          expect(said, way).toContain('no route to host');
          expect(text).toContain('If "web" does not run any more: rdc backup download');
          w.dead = [];
          await rdc(typed(way, LAST.id));
          w.dead = ['web'];
        } else reached++;
        expect(idsRead(), way).toEqual([LAST.id]);
        expect(said, way).toContain(
          `Snapshot ${LAST.id}: shop (the app) on a machine that is not in this config`
        );
      }
      expect(reached, 'a way that needs no dead machine').toBeGreaterThan(0);
    }
  );

  it.each(NAMES)('%s: a person picks from the list, and that is read', async (name) => {
    as('a person');
    const said = await rdc(typed(COMMANDS[name]));
    expect(asked()).toEqual([expect.stringContaining('The latest of them is not always')]);
    expect(said).toContain(`Snapshot ${LAST.id}: shop (the app)`);
    if (name === 'check' || name === 'browse') {
      // These read on it, which is dead: said by the machine, and nothing else was read in its place.
      expect(w.read).toEqual([]);
    } else expect(idsRead()).toEqual([LAST.id]);
  });

  it.each(NAMES)(
    '%s: an agent gets the list, is told to ask, and has the command for the person',
    async (name) => {
      as('an agent');
      const text = await rdc(typed(COMMANDS[name]));
      expect(text).toContain(LAST.id);
      expect(text).toMatch(/question for the person: show them this list and ask/);
      expect(w.read).toEqual([]);
      const isRestore = name.startsWith('restore');
      expect(text.includes('An id from you is refused')).toBe(isRestore);
      const ways = waysIn(text, name).filter((way) => way.includes('--at'));
      expect(ways.length, text).toBeGreaterThan(0);
      for (const way of ways) {
        w.dead = way.includes('backup browse') ? [] : ['web'];
        as('an agent');
        await rdc(typed(way, LAST.id));
        expect(idsRead(), way).toEqual(isRestore ? [] : [LAST.id]);
        as('a person');
        await rdc(typed(way, LAST.id));
        expect(idsRead(), way).toEqual([LAST.id]);
      }
    }
  );

  it('an agent that types the id all the same is refused', async () => {
    as('an agent');
    const text = await rdc(`${COMMANDS.restore} --at ${LAST.id} --any-stream`);
    expect(text).toContain('question for the person');
    expect([w.read, w.added]).toEqual([[], {}]);
    for (const [line, { id }] of [
      [`${COMMANDS.restore} --at ${LAST.id}`, LAST],
      [`${COMMANDS.restore} --at ${FORK.id} --any-stream`, FORK],
      [`rdc backup browse shop --at ${FORK.id}`, FORK],
      [typed(`${COMMANDS.download} --at ${FORK.id}`), FORK],
    ] as const) {
      as('an agent');
      const [way] = waysIn(await rdc(line), 'restore');
      expect(way, line).toContain(id);
      as('a person');
      w.dead = [];
      await rdc(typed(way));
      expect(idsRead(), way).toEqual([id]);
    }
  });
});

describe('an id that was typed is a choice', () => {
  const restore = (id: string, more = '') => rdc(`${COMMANDS.restore} --at ${id}${more}`);

  it('the app from a machine that is known to be another one: a script goes on, a person is asked', async () => {
    w.codes = { web: { machineCode: 'code-b' }, old: { machineCode: 'code-old' } };
    expect(await restore(OLD_COPY.id)).toContain('shop (the app) on old, which is not its place');
    expect(idsRead()).toEqual([OLD_COPY.id]);
    as('a person');
    await restore(OLD_COPY.id);
    expect(asked()).toEqual([expect.stringContaining('not a backup of "shop" from "web"')]);
    w.agrees = false;
    expect(await restore(OLD_COPY.id)).toContain('Nothing was read');
    expect(w.read).toEqual([]);
  });

  it('a fork: a script is told what says that it is meant, and that works', async () => {
    expect(await restore(FORK.id)).toMatch(
      /not a backup of "shop"\. Nothing was read\..*add --any-stream/
    );
    expect(w.read).toEqual([]);
    await restore(FORK.id, ' --any-stream');
    expect(idsRead()).toEqual([FORK.id]);
    const text = await rdc(typed(`${COMMANDS.download} --at ${FORK.id}`));
    expect(text).toContain('name that repository: shop:test');
    await rdc(typed(`rdc backup download shop:test --store --to <directory> --at ${FORK.id}`));
    expect(idsRead()).toEqual([FORK.id]);
  });
});

describe('a copy or the app itself, said beforehand', () => {
  it.each(['fork', 'original'])('--lineage %s is not asked about', async (lineage) => {
    as('a person');
    const line = `rdc backup restore shop@web -m fresh --as back --at ${LAST.id}`;
    await rdc(line);
    expect(w.asked.join()).toContain('a copy, or the app itself');
    w.asked = [];
    await rdc(`${line} --lineage ${lineage}`);
    expect(w.asked).toEqual([]);
  });
});

describe('only what is in the list is offered', () => {
  const lastSentence = async (command: Name, more = '') => {
    const text = await rdc(typed(COMMANDS[command]) + more);
    return text.slice(text.lastIndexOf('Nothing was read.'));
  };

  it('a machine only where the config has a name for it, and naming it works', async () => {
    expect(await lastSentence('restore')).not.toContain('name the machine');
    w.codes = { old: { machineCode: 'code-old' } };
    expect(await lastSentence('restore')).toContain('Or name the machine: shop@old');
    await rdc('rdc backup restore shop@old -m fresh --as back');
    expect(idsRead()).toEqual([OLD_COPY.id]);
  });

  it('a fork only where there is one, by its name', async () => {
    expect(await lastSentence('restore')).not.toContain('--any-stream');
    expect(await lastSentence('restore', ' --any-stream')).toContain('--at <id> --any-stream');
    w.streams = [FORK];
    for (const name of ['browse', 'download', 'check'] as const) {
      const text = await rdc(typed(COMMANDS[name]));
      expect(text).toContain('"shop" has no backup of its own');
      const ways = waysIn(text, name).filter((way) => way.includes('download'));
      expect(ways).toEqual(['rdc backup download shop:test --store --to <directory> --at <id>']);
      await rdc(typed(ways[0], FORK.id));
      expect(idsRead()).toEqual([FORK.id]);
    }
  });

  it('a repository without a name in the config can only be restored, and that way works', async () => {
    w.streams = [STRANGER];
    for (const name of ['browse', 'download', 'check'] as const) {
      const ways = waysIn(await rdc(typed(COMMANDS[name])), name);
      expect(ways).toHaveLength(1);
      expect(ways[0]).toContain('rdc backup restore shop@');
      await rdc(typed(ways[0], STRANGER.id));
      expect(idsRead()).toEqual([STRANGER.id]);
    }
  });
});

describe('the machine runs', () => {
  it.each(NAMES.filter((name) => name !== 'download'))(
    '%s: it says itself which backups are its own, and nobody is asked',
    async (name) => {
      w.dead = [];
      await rdc(typed(COMMANDS[name]));
      expect(new Set(idsRead())).toEqual(new Set([LAST.id]));
      expect(w.asked).toEqual([]);
    }
  );
});

describe('a restored app, and the state from before its licence was its own', () => {
  const EARLY = { ...stream(APP2, 'code-b', '2026-12-05T02:00:00.000Z', 'b'), replaced: true };
  const OWN = {
    ...stream(APP2, 'code-b', '2026-12-20T02:00:00.000Z', 'c'),
    ...{ lineage: APP2, replaced: false },
  };
  const THEN = '2026-12-06T00:00:00Z';
  beforeEach(() => {
    w.streams = [LAST, FORK, EARLY, OWN];
    w.codes = { web: { machineCode: 'code-b' } };
    w.dead = [];
  });

  it('restore and download find it by the name of the app, and read it where it lies', async () => {
    for (const reader of ['a person', 'a script', 'an agent'] as const) {
      as(reader);
      for (const line of [
        `rdc backup restore shop2@web -m fresh --as back --at ${THEN}`,
        `rdc backup download shop2 --store --to ${dir} --at ${THEN}`,
      ]) {
        const said = await rdc(line);
        expect(idsRead(), `${reader}: ${line}: ${said}`).toEqual([EARLY.id]);
        expect(w.lineages, line).toEqual([APP]);
        expect(said).toContain('stored with those of the app it was restored from');
      }
    }
    expect(asked()).toEqual([]);
  });

  it('what its first backup will upload is asked where the snapshot lies', async () => {
    for (const at of [` --at ${THEN}`, '']) {
      const said = await rdc(`rdc backup restore shop2@web -m fresh --as back${at}`);
      expect(idsRead()).toEqual([at ? EARLY.id : OWN.id]);
      expect(said).toMatch(/back becomes an app of its own.*up to 7G/);
      expect(said).not.toContain('could not be read');
      // Where it was read is kept, for the key of its first listings.
      const { restored } = w.added['back:latest'] as { restored: object };
      expect(restored).toMatchObject({ from: APP2, lineage: at ? APP : APP2 });
    }
  });

  it('without a time it is the newest of its own', async () => {
    await rdc('rdc backup restore shop2@web -m fresh --as back');
    expect([idsRead(), w.lineages]).toEqual([[OWN.id], [APP2]]);
    await rdc('rdc backup check shop2');
    expect(new Set(idsRead())).toEqual(new Set([OWN.id]));
    expect(new Set(w.lineages)).toEqual(new Set([APP2]));
  });

  it.each([
    `rdc backup browse shop2 --at ${THEN}`,
    `rdc backup browse shop2 --at ${EARLY.id}`,
    `rdc backup restore shop2@web --at ${THEN} --path etc/hosts`,
  ])('%s: its licence does not open it, and both printed ways do', async (line) => {
    const text = await rdc(line);
    expect(w.read).toEqual([]);
    const ways = text.slice(text.lastIndexOf('Nothing was read.')).match(DIRECT) ?? [];
    expect(ways, text).toHaveLength(2);
    for (const way of ways) {
      const said = await rdc(typed(way));
      expect(idsRead(), `${way}: ${said}`).toEqual([EARLY.id]);
      expect(w.lineages, way).toEqual([APP]);
    }
  });

  it('the listing says where its early one is, also before the server calls it at rest', async () => {
    for (const replaced of [true, false, undefined]) {
      w.streams = [LAST, { ...EARLY, replaced }];
      const said = await rdc('rdc backup manifests shop2');
      expect(said).toContain(
        'Its earlier backups are stored with those of the app it was restored from'
      );
      const [way] = /rdc backup restore .*/.exec(said) ?? [];
      await rdc(typed(String(way)).replace('<time>', THEN));
      expect(idsRead(), way).toEqual([EARLY.id]);
    }
  });

  it('an older server has only the early line: it is the newest there is', async () => {
    w.streams = [LAST, FORK, { ...EARLY, replaced: undefined }];
    await rdc('rdc backup restore shop2@web -m fresh --as back');
    expect([idsRead(), w.lineages]).toEqual([[EARLY.id], [APP]]);
  });
});

describe('the app was deleted, and its fork was not', () => {
  beforeEach(() => {
    Object.assign(w, { deleted: true, dead: [], streams: [LAST, FORK] });
    w.codes = { web: { machineCode: 'code-b' } };
  });

  it.each([
    'rdc backup restore shop@web -m fresh --as back',
    `rdc backup restore shop@web --at ${NOW} --path etc/hosts`,
    `rdc backup browse shop --at ${NOW}`,
    'rdc backup check shop',
    'rdc backup verify shop --restore-test',
    'rdc backup download shop --store --to /tmp/x',
    'rdc backup download shop@web --to /tmp/x',
    'rdc backup verify shop',
    'rdc backup snapshot shop',
    'rdc backup churn shop',
    'rdc backup toc-key sync shop',
  ])('%s: the bare name is not the fork, for nobody', async (line) => {
    for (const reader of ['a person', 'a script', 'an agent'] as const) {
      as(reader);
      const text = await rdc(line);
      expect([w.read, w.added, w.asked], `${reader}: ${text}`).toEqual([[], {}, []]);
      expect(text).toContain('"shop" is not in this config any more');
      expect(text).toContain(`rdc repo admin archive restore ${APP}`);
      expect(text).toContain('shop:test');
    }
  });

  it('its record is gone too: the fork has its password, and the printed command brings the app back', async () => {
    w.archived = false;
    w.streams = [LAST, OLD_COPY, FORK];
    for (const reader of ['a person', 'a script', 'an agent'] as const) {
      as(reader);
      const text = await rdc('rdc backup restore shop@web -m fresh --as back');
      expect(text).not.toMatch(/archive restore|password was/);
      const ways = text.match(/rdc backup restore .*?--any-stream/g) ?? [];
      expect(ways, text).toHaveLength(2);
      if (reader === 'an agent') as('a person');
      for (const [i, { id }] of [LAST, OLD_COPY].entries()) {
        await rdc(typed(ways[i]));
        expect(idsRead(), ways[i]).toEqual([id]);
        expect(w.added).toEqual({ 'again:latest': expect.objectContaining({ credential: 'c' }) });
        w.added = {};
      }
    }
  });

  it('the fork has no password either: it is said that it is missing, and no command that cannot work', async () => {
    w.archived = false;
    w.noPassword = true;
    const text = await rdc('rdc backup restore shop@web -m fresh --as back');
    expect(text).toContain('its disk password was in that record');
    expect(text).not.toMatch(/rdc backup restore|archive restore/);
  });

  it('the fork by its name is read as before', async () => {
    await rdc('rdc backup restore shop:test@web -m fresh --as back');
    expect(idsRead()).toEqual([FORK.id]);
  });
});

describe('two stores', () => {
  /** The app writes to the office since the summer; its fork still writes to home, which the account ranks first for that. */
  const SUMMER = stream(APP, 'code-b', '2026-07-01T02:00:00.000Z', '7');
  const NOW_THERE = { ...stream(APP, 'code-b', '2026-12-22T02:00:00.000Z', '9'), store: 'office' };
  beforeEach(() => {
    Object.assign(w, { dead: [], streams: [SUMMER, NOW_THERE, FORK], ranked: ['home', 'office'] });
    w.codes = { web: { machineCode: 'code-b' } };
  });

  it.each([
    'rdc backup restore shop@web -m fresh --as back',
    `rdc backup restore shop@web --at ${NOW} --path etc/hosts`,
    `rdc backup browse shop --at ${NOW}`,
    'rdc backup check shop',
    'rdc backup download shop --store --to <directory>',
  ])('%s: the newest of the app itself, from the store that has it', async (line) => {
    const said = await rdc(typed(line));
    expect(new Set(idsRead()), said).toEqual(new Set([NOW_THERE.id]));
    expect(new Set(w.stores)).toEqual(new Set(['office']));
  });

  it('an id that is only in the second store is found there', async () => {
    for (const line of [
      `rdc backup restore shop@web -m fresh --as back --at ${NOW_THERE.id}`,
      `rdc backup download shop --store --to <directory> --at ${NOW_THERE.id}`,
      `rdc backup browse shop --at ${NOW_THERE.id}`,
    ]) {
      await rdc(typed(line));
      expect([idsRead(), w.stores], line).toEqual([[NOW_THERE.id], ['office']]);
    }
  });

  it('an id that is in both: every command says from which one it was read', async () => {
    w.streams = [LAST, { ...LAST, store: 'office' }];
    for (const line of [
      `rdc backup restore shop@web -m fresh --as back --at ${LAST.id}`,
      `rdc backup restore shop@web --at ${LAST.id} --path etc/hosts`,
      `rdc backup browse shop --at ${LAST.id}`,
      `rdc backup download shop --store --to <directory> --at ${LAST.id}`,
    ]) {
      expect(await rdc(typed(line)), line).toContain('Read from backup store home');
    }
  });

  it('--from is kept to', async () => {
    await rdc('rdc backup restore shop@web -m fresh --as back --from home');
    expect([idsRead(), w.stores]).toEqual([[SUMMER.id], ['home']]);
  });

  it('a list says where each one is', async () => {
    w.codes = {};
    w.dead = ['web'];
    w.streams = [NOW_THERE, OLD_COPY];
    const text = await rdc('rdc backup restore shop@web -m fresh --as back');
    expect(text).toMatch(new RegExp(`${NOW_THERE.id}.*in the store office`));
    expect(text).not.toMatch(new RegExp(`${OLD_COPY.id}.*in the store`));
  });
});

describe('the machine was installed anew, and this config knows only its old code', () => {
  const NEW = stream(APP, 'code-new', '2026-12-23T02:00:00.000Z', '5');
  const RESTORE = 'rdc backup restore shop@web -m fresh --as back';
  beforeEach(() => {
    Object.assign(w, { streams: [LAST, NEW], codes: { web: { machineCode: 'code-b' } } });
  });

  it('a script is refused with both, and an agent too', async () => {
    for (const reader of ['a script', 'an agent'] as const) {
      as(reader);
      const text = await rdc(RESTORE);
      expect(w.read).toEqual([]);
      expect(text).toContain('newer backups from a machine that this config does not know');
      for (const { id } of [LAST, NEW]) expect(text).toContain(id);
    }
  });

  it('a person chooses', async () => {
    as('a person');
    w.picks = NEW.id;
    await rdc(RESTORE);
    expect(idsRead()).toEqual([NEW.id]);
  });

  it('the machine runs, and says itself which are its own', async () => {
    w.dead = [];
    w.journal = NEW.id;
    for (const line of [RESTORE, 'rdc backup check shop']) {
      await rdc(line);
      expect(new Set(idsRead()), line).toEqual(new Set([NEW.id]));
    }
    // A copy on a machine that nobody knows is no reason to doubt a machine that says that it has the old ones.
    w.journal = LAST.id;
    await rdc(RESTORE);
    expect(idsRead()).toEqual([LAST.id]);
    expect(w.asked).toEqual([]);
  });

  it('for a time before the new one there is no doubt', async () => {
    await rdc(`${RESTORE} --at 2026-12-22T00:00:00Z`);
    expect(idsRead()).toEqual([LAST.id]);
  });
});

describe('download names its machine', () => {
  const downloadAt = (place: string) => `rdc backup download shop${place} --store --to <directory>`;

  it('shop@old is the copy on old', async () => {
    w.codes = { web: { machineCode: 'code-b' }, old: { machineCode: 'code-old' } };
    await rdc(typed(downloadAt('@old')));
    expect(idsRead()).toEqual([OLD_COPY.id]);
    await rdc(typed(downloadAt('')));
    expect(idsRead()).toEqual([LAST.id]);
  });

  it('a script that lasts: no code is known and the machine is dead, and the list says what to write once', async () => {
    w.streams = [LAST, OLD_COPY];
    const text = await rdc(typed(downloadAt('')));
    expect(w.read).toEqual([]);
    const ways = [
      ...text.matchAll(/rdc backup download shop@\S+ --store --to <directory>(?! --at)/g),
    ];
    expect(ways).toHaveLength(2);
    const read: string[] = [];
    for (const [line] of ways) {
      await rdc(typed(line));
      read.push(...(idsRead() as string[]));
      // The next night there is a newer one, and the same line takes it.
      const [{ machineId }] = w.streams.filter(({ id }) => id === read.at(-1));
      const later = stream(APP, machineId, '2026-12-24T12:00:00.000Z', '4');
      const before = w.streams;
      w.streams = w.streams.map((s) => (s.machineId === machineId ? later : s));
      await rdc(typed(line));
      expect(idsRead()).toEqual([later.id]);
      w.streams = before;
    }
    expect(new Set(read)).toEqual(new Set([LAST.id, OLD_COPY.id]));
  });
});

describe('a snapshot is deleted by its id', () => {
  const remove = (ref: string, { id }: Stream) => rdc(`rdc backup snapshots delete ${ref} ${id}`);

  it('of the named app, from whichever machine', async () => {
    await remove('shop', LAST);
    await remove('shop', OLD_COPY);
    expect(w.deletedIds).toEqual([LAST.id, OLD_COPY.id]);
  });

  it('the one of a fork is refused under the name of the app, and its own name is said', async () => {
    const text = await remove('shop', FORK);
    expect(w.deletedIds).toEqual([]);
    expect(text).toContain('shop:test');
    expect(text).toContain('Nothing was deleted');
    await remove('shop:test', FORK);
    expect(w.deletedIds).toEqual([FORK.id]);
  });

  it('a restored app: its early one is its own, and the one of the app it came from is not', async () => {
    const early = { ...stream(APP2, 'code-b', '2026-12-05T02:00:00.000Z', 'b'), replaced: true };
    const own = { ...stream(APP2, 'code-b', '2026-12-20T02:00:00.000Z', 'c'), lineage: APP2 };
    w.streams = [LAST, early, own];
    expect(await remove('shop2', LAST)).toContain('is a backup of shop (the app) on');
    expect(w.deletedIds).toEqual([]);
    await remove('shop2', early);
    await remove('shop2', own);
    expect(w.deletedIds).toEqual([early.id, own.id]);
  });

  it('one that is deleted already, and only kept for a time, is not deleted again', async () => {
    w.streams = [{ ...LAST, held: true }];
    expect(await remove('shop', LAST)).toContain('is not in the stored history');
    expect(w.deletedIds).toEqual([]);
  });

  it('the account does not say whose it is: refused', async () => {
    w.streams = [{ ...LAST, unnamed: true }];
    expect(await remove('shop', LAST)).toContain('does not say whose backup');
    expect(w.deletedIds).toEqual([]);
  });

  it('the app is gone, and its fork is not: refused, and the printed way deletes the one of the app', async () => {
    Object.assign(w, { deleted: true, archived: false });
    const text = await remove('shop', LAST);
    expect(text).toContain('is not in this config any more');
    expect(w.deletedIds).toEqual([]);
    const [way] = /rdc backup snapshots delete \S+ \S+[0-9a-f]/.exec(text) ?? [];
    as('a person');
    w.types = LAST.id;
    await rdc(String(way));
    expect(w.deletedIds, text).toEqual([LAST.id]);
  });

  describe('one that no name in the config leads to', () => {
    const line = `rdc backup snapshots delete shop ${STRANGER.id}`;
    beforeEach(() => void (w.streams = [LAST, STRANGER]));

    it.each(['a script', 'an agent'] as const)('%s is refused', async (reader) => {
      as(reader);
      w.types = STRANGER.id;
      expect(await rdc(line)).toMatch(/Nothing was deleted\. .*a person .*types the id/s);
      expect([w.deletedIds, w.asked]).toEqual([[], []]);
    });

    it('a person types its id, and nothing else is taken for a yes', async () => {
      as('a person');
      for (const types of ['', 'yes', LAST.id]) {
        w.types = types;
        expect(await rdc(line)).toContain('Nothing was deleted');
        expect(w.deletedIds).toEqual([]);
      }
      w.types = STRANGER.id;
      await rdc(line);
      expect(w.deletedIds).toEqual([STRANGER.id]);
      expect(w.asked[0]).toContain(GONE);
    });
  });
});

it('a restore test reads the snapshot from the store that has it', async () => {
  const inOffice = { ...stream(APP, 'code-b', '2026-12-22T02:00:00.000Z', '9'), store: 'office' };
  Object.assign(w, { dead: [], streams: [LAST, inOffice], journal: inOffice.id });
  const said = await rdc('rdc backup verify shop --restore-test');
  const restores = w.read.map((line, i) => [line, w.stores[i]] as const);
  expect(
    restores.find(([line]) => line.startsWith('backup_restore')),
    said
  ).toEqual([`backup_restore ${inOffice.id} on web`, 'office']);
});

describe('what a refusal prints is not refused in its turn', () => {
  const codes = { web: { machineCode: 'code-b' }, old: { machineCode: 'code-old' } };
  const NEW = stream(APP, 'code-new', '2026-12-24T12:00:00.000Z', '5');
  const EARLY = { ...stream(APP2, 'code-b', '2026-12-05T02:00:00.000Z', 'b'), replaced: true };
  const STATES: Record<string, object> = {
    'the config is from 4.0.1': {},
    'another machine is known': { codes: { old: codes.old } },
    'a machine nobody knows has newer ones': {
      ...{ codes, streams: [LAST, OLD_COPY, NEW], dead: ['web', 'old'] },
    },
    'the same, and only one is known': { codes: { web: codes.web }, streams: [LAST, NEW] },
    'only a fork has one': { streams: [FORK] },
    'only one without a name has one': { streams: [STRANGER] },
    'no backup from its machine': { codes, streams: [OLD_COPY, FORK] },
    'two stores': { streams: [LAST, { ...OLD_COPY, store: 'office' }] },
    'the app is deleted': { deleted: true, archived: false, streams: [LAST, OLD_COPY, FORK] },
    'the family has an early one of another app': { streams: [LAST, OLD_COPY, EARLY] },
  };
  /** Every whole command, the repeated ones, and those with another machine. */
  function printed(text: string, name: Name): string[] {
    const last = text.slice(text.search(/Nothing was (?:read|done)\./));
    const [, places = ''] = /Or name the machine: ([^.]*)/.exec(last) ?? [];
    const elsewhere = places.split(', ').filter(Boolean);
    return [
      ...(last.match(/rdc backup [a-z]+ [^.,"()]*?(?=\. |, or |, |; | \(|\.?$)/gm) ?? []),
      ...waysIn(text, name).filter((way) => !last.includes(way)),
      ...elsewhere.map((ref) => COMMANDS[name].replace('shop@web', ref)),
    ];
  }

  /** What each id of the list comes to with this command. */
  async function outcomesOf(way: string, ids: string[]): Promise<string[]> {
    const outcomes: string[] = [];
    for (const id of way.includes('<id>') ? new Set(ids) : ['']) {
      w.added = {};
      const said = await rdc(typed(way, id));
      outcomes.push(goes(said) ? 'goes' : said);
    }
    return outcomes;
  }
  /** It read, or it was on its way to a machine that is dead. A refusal can also tell that a machine did not answer. */
  const goes = (said: string) =>
    w.read.length > 0 ||
    (said.includes('no route to host') && !/Nothing was (?:read|done)\./.test(said));

  describe.each(Object.entries(STATES))('%s', (_state, state) => {
    it.each(NAMES.flatMap((name) => [[name, 'a script'] as const, [name, 'an agent'] as const]))(
      '%s, %s',
      async (name, reader) => {
        Object.assign(w, state);
        as(reader);
        const text = await rdc(typed(COMMANDS[name]));
        if (goes(text)) return;
        const ways = printed(text, name);
        expect(ways.length, text).toBeGreaterThan(0);
        // A restore that an agent gets is for the person.
        if (reader === 'an agent') as('a person');
        const ids = text.match(/\d{8}T\d{6}Z-[0-9a-f]{16}/g) ?? [];
        for (const way of ways) {
          expect(await outcomesOf(way, ids), `${way}\n${text}`).toContain('goes');
        }
      }
    );
  });
});

describe('a new workstation, whose config has never had the app', () => {
  it.each([
    ...Object.values(COMMANDS),
    `rdc backup restore shop@web --at ${NOW} --path etc/hosts`,
    'rdc backup verify shop --restore-test',
  ])('%s: it says what is missing, where it can be, and how it comes back', async (line) => {
    w.unknown = true;
    w.archived = false;
    const text = await rdc(typed(line));
    expect(w.read).toEqual([]);
    expect(text).toContain('"shop" is not in this config');
    expect(text).toMatch(/disk password.*not in the account/s);
    expect(text).not.toContain('mistyped');
    expect(text).toMatch(/mine\.json/);
    for (const step of ['rdc auth login', 'rdc vault enable']) expect(text).toContain(step);
  });

  it('a config that has others asks first whether the name was mistyped', async () => {
    w.unknown = true;
    w.archived = false;
    w.others = ['web', 'shopp', ...Array.from({ length: 9 }, (_, i) => `z${i}`)];
    const text = await rdc(typed(Object.values(COMMANDS)[0]));
    expect(text).toMatch(
      /mistyped: this config has shopp, web, z0.* and 3 more, see rdc repo list/
    );
    expect(text.indexOf('mistyped')).toBeLessThan(text.indexOf('disk password'));
  });

  it('it was deleted here: its record comes back first', async () => {
    w.unknown = true;
    const text = await rdc(COMMANDS.restore);
    expect(text).toContain(`rdc repo admin archive restore ${APP}`);
    expect(text).not.toContain('vault enable');
  });
});
