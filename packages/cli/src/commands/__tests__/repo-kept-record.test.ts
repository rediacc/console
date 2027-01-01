import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  WK_ACCOUNT_DEFAULT_ORIGIN,
  WK_ACCOUNT_DEV_PORT,
  WK_BENCH_ORIGIN,
  WK_DATASTORE_PATH,
} from '@rediacc/shared/config/well-known.generated';
import { Command } from 'commander';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * The archived record of a repository whose disk a machine still keeps: it holds the only key of that disk. The config
 * service is the real one over a store in memory, and the machines answer with the examples of the contract.
 */
const SHOP = '0b1e2c3d-4e5f-4a6b-8c7d-9e0f1a2b3c4d';
const BLOG = 'e9304ffc-0c96-47f2-a2fb-6076c1df6f52';
const OLD = '260f0a05-1111-4222-8333-444455556666';
const example = (name: string): Record<string, unknown> =>
  JSON.parse(
    readFileSync(
      join(
        import.meta.dirname,
        '../../services/repo/__tests__/fixtures/deleted-week',
        `${name}.json`
      ),
      'utf8'
    )
  );

interface Row {
  repositoryGuid: string;
  name: string;
  tag: string;
  credential: string;
  deletedAt: string;
  grandGuid?: string;
  asideUntil?: string;
  asideOn?: string;
  asideIn?: string;
  placement?: object;
}

const h = vi.hoisted(() => ({
  archive: [] as Row[],
  live: {} as Record<string, object>,
  machines: {} as Record<string, object>,
  /** What the config says of itself: its account server, and which machine a named datastore is attached to. */
  more: {} as Record<string, object>,
  /** What each machine's list says; an Error for one that does not answer. */
  lists: {} as Record<string, object | Error>,
  answers: {} as Record<string, object>,
  /** The GUIDs that live on each machine. */
  living: {} as Record<string, string[]>,
  calls: [] as { functionName: string; machineName: string; params: object; datastore?: string }[],
  marks: [] as unknown[],
  said: [] as string[],
  printed: [] as unknown[],
  questions: [] as string[],
  answer: true,
  typed: '',
  agent: false,
  format: 'json',
}));

vi.mock('../../i18n/index.js', () => ({
  t: (key: string, params?: Record<string, unknown>) =>
    params ? `${key}:${JSON.stringify(params)}` : key,
}));
vi.mock('../../adapters/config-file-storage.js', () => ({ configFileStorage: {} }));
vi.mock('../../services/config/config-base.js', () => ({
  ConfigServiceBase: class {
    requireSelfHosted() {}
    getEffectiveConfigName() {
      return 'test';
    }
    applyDefaults() {
      return Promise.resolve({ team: 't' });
    }
    getCurrent() {
      return Promise.resolve({ version: 1, resources: { machines: h.machines }, ...h.more });
    }
    getResourceState() {
      return Promise.resolve({
        getRepositories: () => h.live,
        getDeletedRepositories: () => h.archive,
        setDeletedRepositories: (next: Row[]) => Promise.resolve(void (h.archive = next)),
      });
    }
  },
}));
/** What a machine says to a call: the living ones, the deleted ones, or the answer to a delete. */
const answerOf = vi.hoisted(() => (call: (typeof h.calls)[number]): unknown => {
  if (call.functionName === 'repository_list') {
    const isDefault = [undefined, WK_DATASTORE_PATH].includes(call.datastore);
    const place = isDefault ? call.machineName : `${call.machineName}:${call.datastore}`;
    return (h.living[place] ?? []).map((name) => ({ name }));
  }
  h.calls.push(call);
  return call.functionName === 'repository_deleted_list'
    ? (h.lists[call.machineName] ?? { deleted: [], error: null })
    : h.answers[call.functionName];
});
vi.mock('../../services/executor/executor-factory.js', () => ({
  getExecutor: () => ({
    execute: (call: (typeof h.calls)[number]) => {
      const said = answerOf(call);
      return Promise.resolve(
        said instanceof Error
          ? { success: false, exitCode: 255, error: said.message }
          : { success: true, exitCode: 0, stdout: JSON.stringify(said) }
      );
    },
  }),
}));
// The mark and the purge take the passkey of a person, so one is here; without one: backup-delete-approval.test.ts.
vi.mock('../../utils/person-here.js', async (original) => ({
  ...(await original<object>()),
  personIsHere: () => true,
}));
vi.mock('../../services/account/account-client.js', () => ({
  accountServerFetch: (path: string, init?: { body?: { keptUntil?: string } }) => {
    if (path.endsWith('/orphan')) h.marks.push(init?.body);
    return Promise.resolve({
      orphanedAt: init?.body?.keptUntil ?? '2027-01-10T09:15:00Z',
      orphanExpiresAt: '2027-04-10T09:15:00Z',
    });
  },
}));
vi.mock('../../services/account/subscription-auth.js', () => ({
  getSubscriptionTokenState: () => ({ kind: 'ready' }),
}));
vi.mock('../backup-purge-others.js', () => ({
  guestsOf: () => [],
  listGuests: () => [],
  warnOfGuests: vi.fn(),
}));
vi.mock('../_validate.js', () => ({ assertMachineExists: vi.fn().mockResolvedValue(undefined) }));
vi.mock('../repo-archive-backups.js', () => ({
  storedBackupsOf: () => Promise.resolve({ is: 'none' }),
}));
vi.mock('../../utils/agent-guard.js', async (orig) => ({
  ...(await orig<object>()),
  isAgentEnvironment: () => h.agent,
}));
vi.mock('../../utils/prompt.js', () => ({
  askConfirm: (question: string) => {
    h.questions.push(question);
    return Promise.resolve(h.answer);
  },
  askTyped: (question: string) => {
    h.questions.push(question);
    return Promise.resolve(h.typed);
  },
}));
vi.mock('../../utils/errors.js', async (orig) => ({
  ...(await orig<object>()),
  getOutputFormat: () => h.format,
  handleError: (error: unknown) => {
    throw error;
  },
}));
vi.mock('../../services/core/output.js', () => ({
  outputService: {
    info: (text: string) => void h.said.push(text),
    success: (text: string) => void h.said.push(text),
    warn: (text: string) => void h.said.push(text),
    error: (text: string) => void h.said.push(text),
    report: (text: string) => void h.said.push(text),
    formatTable: (rows: unknown) => rows,
    print: (value: unknown) => void h.printed.push(value),
  },
}));

const { createRepoAdminCommand } = await import('../repo-admin.js');
const { registerRepoCreateDeleteCommands } = await import('../repo-create-delete.js');
const { registerRepoDeletedCommands } = await import('../repo-deleted.js');
const { SENTENCES } = await import('../repo-deleted-reason.js');
const { configService } = await import('../../services/config/config-resources.js');

const run = async (...argv: string[]) => {
  const program = new Command().exitOverride();
  const repo = program.command('repo');
  registerRepoCreateDeleteCommands(repo);
  registerRepoDeletedCommands(repo);
  createRepoAdminCommand(repo, program);
  await program.parseAsync(['repo', ...argv], { from: 'user' });
};
const purge = (...argv: string[]) => run('admin', 'archive', 'purge', ...argv);
const row = (repositoryGuid: string, name: string, more: Partial<Row> = {}): Row => ({
  repositoryGuid,
  name,
  tag: 'latest',
  credential: `key-of-${name}`,
  deletedAt: '2026-12-25T20:15:00Z',
  ...more,
});
const ASIDE = {
  asideUntil: '2027-01-01T20:15:00Z',
  asideOn: 'm1',
  asideIn: WK_DATASTORE_PATH,
};
const kept = () => h.archive.map((r) => r.name);
const said = () => h.said.join('\n');
const asked = () => h.calls.map((c) => `${c.functionName}@${c.machineName}`);

beforeEach(() => {
  Object.assign(h, {
    archive: [row(SHOP, 'shop', ASIDE), row(BLOG, 'blog')],
    live: {},
    machines: { m1: {}, m2: {} },
    more: {},
    typed: '',
    lists: { m1: example('deleted_list') },
    living: {},
    answers: {
      repository_delete_keep: example('delete_keep-already-aside'),
      repository_delete_end: example('delete_end-now'),
    },
    calls: [],
    marks: [],
    said: [],
    printed: [],
    questions: [],
    answer: true,
    agent: false,
    format: 'json',
  });
});
afterEach(() => {
  process.exitCode = 0;
});

describe('the key of a kept disk is not purged', () => {
  it('one: refused while the machine names it, with the way to see it and the way to insist', async () => {
    await expect(purge('shop', '-y')).rejects.toMatchObject({
      exitCode: 12,
      message: expect.stringContaining('purge.kept:'),
      next: {
        options: [
          { run: 'rdc repo deleted list --machine m1' },
          { run: `rdc repo admin archive purge ${SHOP} --kept-disks` },
        ],
      },
    });
    expect(kept()).toEqual(['shop', 'blog']);
    // Only the machine that the record names is asked.
    expect(asked()).toEqual(['repository_deleted_list@m1']);
  });

  it('one: a record that lost its fields is asked about everywhere, and gets them back', async () => {
    h.archive = [row(SHOP, 'shop')];
    await expect(purge('shop', '-y')).rejects.toThrow('purge.kept:');
    expect(asked().sort()).toEqual(['repository_deleted_list@m1', 'repository_deleted_list@m2']);
    expect(h.archive[0]).toMatchObject({ ...ASIDE, asideUntil: '2027-01-03T09:15:00Z' });
  });

  it.each([
    ['does not answer', new Error('no route to host'), 'no route to host'],
    ['is not complete', example('deleted_list-incomplete'), 'permission denied'],
  ])('one: refused when the list %s', async (_what, list, reason) => {
    h.lists.m1 = list;
    await expect(purge('shop', '-y')).rejects.toThrow(reason);
    expect(kept()).toEqual(['shop', 'blog']);
    expect(h.archive[0].asideUntil).toBeDefined();
  });

  it('one: an empty list proves something about the datastore that was asked about, and about no other', async () => {
    h.lists.m1 = { deleted: [], error: null };
    await run('deleted', 'list', '--machine', 'm1');
    // Its datastore can be attached and not mounted. The week runs, so the record keeps its fields, and its key.
    expect(h.archive[0]).toMatchObject(ASIDE);
    h.calls = [];
    await purge('shop', '-y');
    expect(h.calls).toMatchObject([{ machineName: 'm1', datastore: WK_DATASTORE_PATH }]);
    expect(kept()).toEqual(['blog']);
  });

  it('a list without it is enough once its known end is past', async () => {
    h.lists.m1 = { deleted: [], error: null };
    h.archive[0].asideUntil = '2026-12-01T00:00:00Z';
    await run('deleted', 'list', '--machine', 'm1');
    expect(h.archive[0]).not.toHaveProperty('asideUntil');
  });

  it('one that was brought back on the machine is missing in the list too, and keeps its key and its backups', async () => {
    h.lists.m1 = { deleted: [], error: null };
    h.living.m1 = [SHOP];
    await expect(purge('shop', '-y')).rejects.toThrow('purge.livesAgain');
    await expect(run('delete', 'shop', '--now', '--purge-backups', '-y')).rejects.toThrow(
      `asideLives:{"repository":"shop","machine":"m1","command":"rdc repo undelete ${SHOP}@m1"}`
    );
    // Also once its known end is past, and as one of all.
    h.archive[0].asideUntil = '2026-12-01T00:00:00Z';
    await run('deleted', 'list');
    h.typed = '1';
    await purge('--all');
    expect(h.archive).toEqual([expect.objectContaining({ name: 'shop', asideOn: 'm1' })]);
    expect(h.marks).toEqual([]);
  });

  it('an old record without a mark does not expire while its disk lies aside', async () => {
    const { purgeExpiredRecords } = await import('../../services/repo/kept-disks.js');
    const deletedAt = '2020-01-01T00:00:00Z';
    // Another entry holds the same keys, else the records would stay for that alone.
    h.live = {
      'a:latest': { repositoryGuid: 'a', credential: 'key-of-shop' },
      'b:latest': { repositoryGuid: 'b', credential: 'key-of-blog' },
    };
    h.archive = [row(SHOP, 'shop', { deletedAt }), row(BLOG, 'blog', { deletedAt })];
    expect(await purgeExpiredRecords()).toMatchObject({ expired: [{ name: 'blog' }] });
    expect(h.archive).toMatchObject([{ name: 'shop', asideOn: 'm1' }]);
    // Nor while a machine cannot say.
    h.archive = [row(BLOG, 'blog', { deletedAt })];
    h.lists.m2 = new Error('no route to host');
    expect(await purgeExpiredRecords()).toMatchObject({ expired: [] });
    // Nor when nobody can be asked.
    h.machines = {};
    expect(await purgeExpiredRecords()).toMatchObject({ expired: [] });
    expect(kept()).toEqual(['blog']);
  });

  it('its deploy secrets go with the disk, and stay as long as that', async () => {
    const secrets = { TOKEN: { mode: 'env', value: 'sealed' } };
    Object.assign(h.archive[0], { secrets });
    await run('deleted', 'list');
    expect(h.archive[0]).toMatchObject({ secrets });
    await run('delete', 'shop', '--now', '-y');
    expect(h.archive[0]).not.toHaveProperty('secrets');
    expect(h.archive[0].credential).toBe('key-of-shop');
  });

  it('one: goes once the week is over, and only that one', async () => {
    h.lists.m1 = { deleted: [], error: null };
    await purge('shop', '-y');
    expect(kept()).toEqual(['blog']);
  });

  it.each([
    ['its machine left the config', { m2: {} }, ASIDE, 'machineNotInConfig'],
    [
      'the machine it was placed on left the config, and the others do not know it',
      { m2: {} },
      { placement: { machine: 'm1' } },
      'machineNotInConfig',
    ],
    ['the config has no machine', {}, {}, 'noMachines'],
  ])('one: stays when nobody could be asked, since %s', async (_why, machines, more, reason) => {
    h.machines = machines;
    h.archive = [row(SHOP, 'shop', more as Partial<Row>)];
    await expect(purge('shop', '-y')).rejects.toThrow(reason);
    expect(kept()).toEqual(['shop']);
    // The word of a person lets it go.
    await purge('shop', '--kept-disks', '-y');
    expect(kept()).toEqual([]);
  });

  it('one without a mark that lives in a named datastore of a machine keeps its key', async () => {
    h.lists = {};
    h.archive = [row(SHOP, 'shop')];
    h.more = { state: { datastores: { fast: { attachedTo: 'm2' } } } };
    const { namedDatastoreMount } = await import('../../services/cluster/cluster-target.js');
    h.living = { [`m2:${namedDatastoreMount('fast')}`]: [SHOP] };
    await expect(purge('shop', '-y')).rejects.toThrow('purge.livesAgain');
    // Control: attached nowhere, it is not asked about.
    h.more = {};
    await purge('shop', '-y');
    expect(kept()).toEqual([]);
  });

  it('one: goes with the word of a person, who is told what is lost', async () => {
    h.lists.m1 = new Error('gone');
    await purge('shop', '--kept-disks');
    expect(h.questions[0]).toContain('purge.keptDisksLost');
    expect(kept()).toEqual(['blog']);
  });

  it('control: --yes alone is not that word, and an agent has none', async () => {
    await expect(purge('shop', '--yes')).rejects.toThrow('purge.kept:');
    h.agent = true;
    await expect(purge('shop', '--kept-disks', '-y')).rejects.toMatchObject({
      code: 'PERMISSION_DENIED',
    });
    expect(kept()).toEqual(['shop', 'blog']);
  });

  it('--all: passes over it, names it, and counts only the others', async () => {
    h.typed = '1';
    await purge('--all');
    expect(kept()).toEqual(['shop']);
    expect(said()).toContain(`purge.kept:{"name":"shop","guid":"${SHOP}"`);
    expect(said()).toContain('purge.keptPassed');
    expect(h.questions).toEqual(['commands.repo.admin.archive.purge.confirmAll:{"count":1}']);
  });

  it('--all with a machine away: what could lie there stays, and a copy goes, since it is never kept', async () => {
    h.archive.push(row(OLD, 'fork', { tag: 'test', grandGuid: BLOG }));
    h.lists.m2 = new Error('no route to host');
    h.typed = '1';
    await purge('--all');
    expect(kept()).toEqual(['shop', 'blog']);
    expect(said()).toContain('purge.keptUnknown:{"name":"blog"');
  });

  it('--all --kept-disks takes every one and asks no machine', async () => {
    h.typed = '2';
    await purge('--all', '--kept-disks');
    expect(h.questions[0]).toContain('purge.keptDisksLost');
    expect(kept()).toEqual([]);
    expect(asked()).toEqual([]);
  });

  it('no expiry takes it, however old it is', async () => {
    const deletedAt = '2020-01-01T00:00:00Z';
    h.archive = [row(SHOP, 'shop', { ...ASIDE, deletedAt }), row(BLOG, 'blog', { deletedAt })];
    h.live = {
      'a:latest': { repositoryGuid: 'a', credential: 'key-of-shop' },
      'b:latest': { repositoryGuid: 'b', credential: 'key-of-blog' },
    };
    expect((await configService.expiredArchives()).expired).toMatchObject([{ name: 'blog' }]);
  });
});

describe('an agent may purge a record of a test config, and no other', () => {
  const VM = { ip: '192.168.111.12' };
  const LOCAL = { account: { accountServer: 'http://localhost:4801' } };
  const ON_M1 = { placement: { machine: 'm1' } };
  beforeEach(() => {
    h.agent = true;
    h.lists = {};
    h.machines = { m1: VM };
    h.more = LOCAL;
    h.archive = [row(SHOP, 'shop', ON_M1), row(BLOG, 'blog', ON_M1)];
  });

  it.each([
    ['http://localhost:4801'],
    [`http://127.0.0.1:${WK_ACCOUNT_DEV_PORT}`],
    ['http://192.168.111.254:4900'],
  ])(
    'on a test VM, with the account server %s: exactly the one it names',
    async (accountServer) => {
      h.more = { account: { accountServer } };
      await purge('shop', '-y');
      expect(kept()).toEqual(['blog']);
    }
  );

  it.each([
    [
      'the account server is production',
      { more: { account: { accountServer: WK_ACCOUNT_DEFAULT_ORIGIN } } },
    ],
    ['the account server is the bench', { more: { account: { accountServer: WK_BENCH_ORIGIN } } }],
    [
      'the name of the server only begins like a test address',
      { more: { account: { accountServer: 'https://192.168.111.254.example.com' } } },
    ],
    ['the config names no account server', { more: {} }],
    ['the machine has another address', { machines: { m1: { ip: '203.0.113.9' } } }],
    ['the machine has no address', { machines: { m1: {} } }],
    ['the machine left the config', { machines: {} }],
    ['the record names no machine', { archive: [row(SHOP, 'shop')] }],
    [
      'its disk lies on another machine',
      { archive: [row(SHOP, 'shop', { ...ON_M1, ...ASIDE, asideOn: 'm9' })] },
    ],
  ])('is refused when %s', async (_why, state) => {
    Object.assign(h, state);
    const before = kept();
    await expect(purge('shop', '-y')).rejects.toMatchObject({ code: 'PERMISSION_DENIED' });
    expect(kept()).toEqual(before);
  });

  it('is refused for a kept disk and for the whole archive, and hears of no command for either', async () => {
    await expect(purge('shop', '--kept-disks', '-y')).rejects.toMatchObject({
      code: 'PERMISSION_DENIED',
    });
    const refusal = await purge('--all', '-y').catch((error: Error) => error.message);
    expect(refusal).toBe('commands.repo.admin.archive.purge.allForPerson');
    h.lists = { m1: example('deleted_list') };
    const kept1 = await purge('shop', '-y').catch((error: unknown) => JSON.stringify(error));
    expect(kept1).not.toContain('--kept-disks');
    expect(kept()).toEqual(['shop', 'blog']);
  });
});

describe('repo delete of one that lies aside, found by its record in the archive', () => {
  it.each([['shop'], [SHOP], ['shop@m1']])('%s: the first date, and no new week', async (ref) => {
    await run('delete', ref, '-y');
    expect(h.calls.at(-1)).toMatchObject({
      functionName: 'repository_delete_keep',
      machineName: 'm1',
      params: { repository: SHOP },
      datastore: WK_DATASTORE_PATH,
    });
    expect(said()).toContain('delete.keptAlready:');
    expect(h.printed.at(-1)).toMatchObject({
      next: { options: [{ run: expect.stringMatching(/^rdc repo undelete \S+:\S+@\S+$/) }] },
    });
    // For a server that did not get it: the first mark stays.
    expect(h.marks).toEqual([{ keptUntil: '2027-01-03T09:15:00Z' }]);
    expect(h.printed).toEqual([
      expect.objectContaining({ alreadyAside: true, repository: 'shop', machine: 'm1' }),
    ]);
  });

  it('--now ends the week after a question, and marks the backups from now', async () => {
    await run('delete', 'shop', '--now');
    expect(h.questions[0]).toContain('delete.confirm:');
    expect(h.calls.at(-1)).toMatchObject({
      functionName: 'repository_delete_end',
      params: { repository: SHOP, now: true },
    });
    expect(h.marks).toEqual([undefined]);
    expect(h.archive[0]).not.toHaveProperty('asideUntil');
    // The key stays, since a copy or a backup elsewhere may need it, and the way to erase it is named.
    expect(said()).toContain(`rdc repo admin archive purge ${SHOP}`);
    expect(h.printed[0]).toMatchObject({
      next: { options: [{ run: `rdc repo admin archive purge ${SHOP}` }] },
    });
    expect(h.archive[0].credential).toBe('key-of-shop');
  });

  it('--now ends nothing while the machine has the app in use beside that disk', async () => {
    h.lists.m1 = example('deleted_list-lives-and-aside');
    await expect(run('delete', 'shop', '--now', '-y')).rejects.toThrow('asideLives');
    expect(asked()).toEqual(['repository_deleted_list@m1']);
    expect(h.marks).toEqual([]);
  });

  it('--now: a no, an agent and a preview end nothing', async () => {
    h.answer = false;
    await run('delete', 'shop', '--now');
    await run('delete', 'shop', '--now', '--dry-run');
    h.agent = true;
    await expect(run('delete', 'shop', '--now', '-y')).rejects.toThrow('nowAgentRefused');
    expect(h.calls).toEqual([]);
    expect(h.archive[0].asideUntil).toBeDefined();
  });

  it('says that it is gone once the week is over, and the record says so too', async () => {
    h.lists.m1 = { deleted: [], error: null };
    await run('delete', 'shop', '-y');
    expect(asked()).toEqual(['repository_deleted_list@m1']);
    expect(said()).toContain('delete.asideEnded');
    expect(h.marks).toEqual([]);
    expect(h.archive[0]).not.toHaveProperty('asideUntil');
  });

  it.each([
    ['not complete', example('deleted_list-incomplete'), 'asideUnlisted'],
    ['not there', new Error('no route to host'), 'no route to host'],
  ])('a list that is %s changes nothing', async (_what, list, words) => {
    h.lists.m1 = list;
    await expect(run('delete', 'shop', '--now', '-y')).rejects.toThrow(words);
    expect(h.marks).toEqual([]);
    expect(h.archive[0].asideUntil).toBeDefined();
  });

  it('a machine that is not in the config any more cannot be asked', async () => {
    h.machines = {};
    await expect(run('delete', 'shop', '-y')).rejects.toThrow('asideMachineGone');
  });

  it('two of one name are refused, and the GUID names one', async () => {
    h.archive.push(row(OLD, 'shop', ASIDE));
    await expect(run('delete', 'shop', '-y')).rejects.toThrow('deleted.ambiguous');
    await run('delete', SHOP, '-y');
    expect(said()).toContain('keptAlready');
  });
});

describe('two disks of one app, after a move from m1 to m2', () => {
  const LIVE = {
    repositoryGuid: SHOP,
    tag: 'latest',
    credential: 'key-of-shop',
    placement: { machine: 'm2' },
  };
  beforeEach(() => {
    h.live = { 'shop:latest': LIVE };
    h.archive = [row(SHOP, 'shop', ASIDE)];
  });

  it.each([['shop@m1'], [`${SHOP}@m1`]])(
    '%s --now ends the old disk alone: no mark on the backups, and no word about erasing the key',
    async (ref) => {
      await run('delete', ref, '--now', '-y');
      expect(h.calls.at(-1)).toMatchObject({
        functionName: 'repository_delete_end',
        machineName: 'm1',
      });
      expect(h.marks).toEqual([]);
      expect(said()).not.toContain('eraseKey');
      // Its record goes, since the live entry has the same key.
      expect(h.archive).toEqual([]);
      expect(h.live['shop:latest']).toEqual(LIVE);
    }
  );

  it('the name alone with --now names both places, says which is in use, and asks for the machine', async () => {
    const { assertOnePlace } = await import('../repo-delete-aside.js');
    await expect(assertOnePlace('shop:latest', 'm2', SHOP)).rejects.toMatchObject({
      message: expect.stringContaining('"machine":"m2","others":"m1"'),
      next: {
        options: [
          {
            description: expect.stringContaining('InUse'),
            run: 'rdc repo delete shop@m2 --now',
          },
          { run: 'rdc repo delete shop@m1 --now' },
        ],
      },
    });
    // Control: with one place the name is enough.
    h.archive = [];
    await assertOnePlace('shop:latest', 'm2', SHOP);
  });

  it('the backups of the app cannot go with the old disk', async () => {
    await expect(run('delete', 'shop@m1', '--now', '--purge-backups', '-y')).rejects.toThrow(
      'purgeOtherPlace'
    );
    expect(h.calls).toEqual([]);
  });

  it('asked again without --now, the old disk keeps its date and the backups stay unmarked', async () => {
    await run('delete', 'shop@m1', '-y');
    expect(said()).toContain('delete.keptAlready');
    expect(h.marks).toEqual([]);
  });

  it('when the new one is deleted as well, each keeps its record, and the key goes with neither end', async () => {
    h.live = {};
    h.archive = [
      row(SHOP, 'shop', ASIDE),
      row(SHOP, 'shop', { ...ASIDE, asideOn: 'm2', deletedAt: '2026-12-26T00:00:00Z' }),
    ];
    h.archive[1].asideUntil = '2099-01-01T00:00:00Z';
    h.lists.m2 = h.lists.m1;
    await expect(run('delete', 'shop', '--now', '-y')).rejects.toThrow('deleted.ambiguous');
    await run('delete', 'shop@m1', '--now', '-y');
    expect(h.archive).toEqual([
      expect.objectContaining({ asideOn: 'm2', credential: 'key-of-shop' }),
    ]);
    // The backups wait for the disk that is left, also when nobody ever ends that one by hand.
    expect(h.marks).toEqual([{ keptUntil: '2099-01-01T00:00:00Z' }]);
    h.marks = [];
    // The last one: its backups are marked now, and its key stays in the archive.
    await run('delete', 'shop@m2', '--now', '-y');
    expect(h.marks).toEqual([undefined]);
    expect(h.archive).toEqual([expect.objectContaining({ credential: 'key-of-shop' })]);
    expect(h.archive[0]).not.toHaveProperty('asideOn');
  });

  it('the key is not purged while one of the two machines cannot say', async () => {
    h.live = {};
    h.archive = [
      row(SHOP, 'shop', ASIDE),
      row(SHOP, 'shop', { ...ASIDE, asideOn: 'm2', deletedAt: '2026-12-26T00:00:00Z' }),
    ];
    h.lists = { m1: { deleted: [], error: null }, m2: new Error('no route to host') };
    await expect(purge(SHOP, '-y')).rejects.toThrow('purge.keptUnknown');
    expect(h.archive.length).toBeGreaterThan(0);
  });

  it('a list makes the record that a served run could not write, with the key of the live entry', async () => {
    h.archive = [];
    await run('deleted', 'list');
    expect(h.archive).toEqual([
      expect.objectContaining({
        repositoryGuid: SHOP,
        asideOn: 'm1',
        credential: 'key-of-shop',
        placement: { machine: 'm1' },
      }),
    ]);
    expect(h.live['shop:latest']).toEqual(LIVE);
  });
});

describe('the old disk of a moved app that could not be set aside', () => {
  const LEFT = { ...ASIDE, asideUntil: '2026-12-25T20:15:00Z', asideLeft: 'disk is broken' };
  beforeEach(() => {
    h.live = {
      'shop:latest': {
        ...{ repositoryGuid: SHOP, tag: 'latest', credential: 'key-of-shop' },
        placement: { machine: 'm2' },
      },
    };
    h.archive = [row(SHOP, 'shop', LEFT as Partial<Row>)];
    h.lists = { m1: { deleted: [], error: null } };
    h.living.m1 = [SHOP];
  });

  it('a delete with its machine tries again, says where the app went, and the record is an ordinary one then', async () => {
    h.answers.repository_delete_keep = example('delete_keep');
    await run('delete', 'shop@m1', '-y');
    expect(h.calls.at(-1)).toMatchObject({
      functionName: 'repository_delete_keep',
      machineName: 'm1',
      params: { moved_to: 'm2', network_id: 0, expect: expect.stringContaining('"name":"shop') },
    });
    expect(h.archive).toEqual([expect.objectContaining({ asideOn: 'm1' })]);
    expect(h.archive[0]).not.toHaveProperty('asideLeft');
    expect(h.marks).toEqual([]);
  });

  it('--now of a person deletes it in its place, and touches neither the app nor its backups', async () => {
    h.answers.repository_delete = { name: 'shop', deleted: true, now: true };
    await run('delete', 'shop@m1', '--now', '-y');
    expect(h.calls.at(-1)).toMatchObject({
      functionName: 'repository_delete',
      machineName: 'm1',
      params: {
        ...{ repository: SHOP, network_id: 0, now: true },
        expect: expect.stringContaining('"name":"shop'),
      },
    });
    expect(h.archive).toEqual([]);
    expect(h.live['shop:latest']).toBeDefined();
    expect(h.marks).toEqual([]);
  });

  it('--now that the machine answers with an end has deleted nothing, and the key stays', async () => {
    h.answers.repository_delete = example('delete_keep');
    await run('delete', 'shop@m1', '--now', '-y');
    expect(h.archive).toEqual([
      expect.objectContaining({ asideOn: 'm1', credential: 'key-of-shop' }),
    ]);
    expect(h.archive[0]).not.toHaveProperty('asideLeft');
  });

  it('the app is gone at its new home too: no mark while the disk that is left has no end', async () => {
    h.live = {};
    const gone = { ...ASIDE, asideOn: 'm2' };
    h.archive.push(row(SHOP, 'shop', gone));
    h.lists.m2 = example('deleted_list');
    for (const flags of [['-y'], ['--now', '-y']]) await run('delete', 'shop@m2', ...flags);
    expect(h.marks).toEqual([]);
    expect(said()).toContain('backupsBelongElsewhere:{"repository":"shop","places":"m1"}');
  });

  it('an app in a datastore that is attached to the named machine is the app in use, and no disk that is left', async () => {
    h.archive = [];
    h.more = { state: { datastores: { fast: { attachedTo: 'm1' } } } };
    h.live['shop:latest'] = { ...h.live['shop:latest'], placement: { datastore: 'fast' } };
    const { findArchivedAside } = await import('../repo-delete-aside.js');
    expect(await findArchivedAside('shop@m1')).toBeUndefined();
    // Attached nowhere, nobody can say what lies there.
    h.more = {};
    expect(await findArchivedAside('shop@m1')).toBeUndefined();
  });

  it('is found by its machine when no record names it, unless repo push has put it there', async () => {
    h.archive = [];
    h.answers.repository_delete_keep = example('delete_keep');
    h.live['shop:latest'] = { ...h.live['shop:latest'], pushState: { m1: {} } };
    await expect(run('delete', 'shop@m1', '-y')).rejects.toThrow();
    expect(h.calls.map((c) => c.functionName)).not.toContain('repository_delete_keep');
    h.live['shop:latest'] = { ...h.live['shop:latest'], pushState: {} };
    await run('delete', 'shop@m1', '-y');
    expect(h.calls.at(-1)).toMatchObject({ machineName: 'm1', params: { moved_to: 'm2' } });
    expect(h.archive).toEqual([expect.objectContaining({ asideOn: 'm1' })]);
  });

  it('the list shows it with the command, a list alone does not make it forgotten, and its key stays', async () => {
    await run('deleted', 'list');
    expect(h.printed[0]).toMatchObject({
      deleted: [
        { machine: 'm1', guid: SHOP, problem: 'not_set_aside', problemText: 'disk is broken' },
      ],
    });
    expect(said()).toContain(`"again":"rdc repo delete ${SHOP}@m1"`);
    expect(h.archive).toHaveLength(1);
    await expect(purge('shop', '-y')).rejects.toThrow('purge.neverAside');
  });

  it('an AI sees that it is there, without the words of the machine', async () => {
    h.agent = true;
    await run('deleted', 'list');
    expect(JSON.stringify(h.printed)).toContain('not_set_aside');
    expect(JSON.stringify(h.printed) + said()).not.toContain('disk is broken');
  });
});

describe('repo deleted list', () => {
  it('asks every machine, answers with the fields of renet, and writes the records anew', async () => {
    h.archive[0].asideUntil = '2026-12-30T00:00:00Z';
    await run('deleted', 'list');
    const { deleted } = example('deleted_list') as { deleted: object[] };
    expect(h.printed).toEqual([
      {
        deleted: deleted.map((entry, n) => ({ machine: 'm1', ...entry, inConfig: n === 0 })),
        error: null,
      },
    ]);
    expect(asked()).toEqual(['repository_deleted_list@m1', 'repository_deleted_list@m2']);
    expect(h.archive[0].asideUntil).toBe('2027-01-03T09:15:00Z');
  });

  it('names a machine that cannot say, shows the others, and is not a success', async () => {
    h.lists.m2 = new Error('no route to host');
    await run('deleted', 'list');
    expect(h.printed).toEqual([
      expect.objectContaining({
        deleted: [expect.anything(), expect.anything()],
        error: expect.stringContaining('no route to host'),
      }),
    ]);
    expect(process.exitCode).toBe(1);
  });

  it('is loud about an entry that never ends by itself, with what a person can do', async () => {
    const [, broken] = (example('deleted_list') as { deleted: { guid: string }[] }).deleted;
    await run('deleted', 'list');
    expect(said()).toContain(`list.whyNoNote:{"name":"${broken.guid}"`);
    expect(said()).toContain('problemNoRecord');
    h.archive.push(row(broken.guid, 'lost'));
    await run('deleted', 'list');
    expect(said()).toContain(`"again":"rdc repo delete ${broken.guid}@m1"`);
  });

  const again = `rdc repo delete ${SHOP}@m1`;
  const reasons: [code: string, why: string, ways: string[]][] = [
    ['no_end', 'whyCutOff', [`"again":"${again}"`, `"back":"rdc repo undelete ${SHOP}@m1"`]],
    ['note_unreadable', 'whyNoNote', ['wayAnew', `"again":"${again}"`]],
    ['not_counted', 'whyNotCounted', ['of the machine', 'wayCounted', `"again":"${again}"`]],
    ['not_this_datastore', 'whyOtherDatastore', [`${again} --now`]],
    ['not_this_image', 'whyOtherDisk', [`${again} --now`]],
    ['ending_failed', 'whyEnding', []],
    ['runs_nowhere', 'whyRunsNowhere', ['of the machine']],
    ['not_set_aside', 'neverAside', ['wayAgain', `"again":"${again}"`]],
    // It can be a reason for which nobody may end the disk, so no delete is named to a person either.
    ['of_tomorrow', 'whyUnknown', ['"code":"of_tomorrow"', 'wayUpdate', 'rdc update']],
  ];
  it.each(reasons)('says the reason %s in a sentence of its own', async (code, why, ways) => {
    const [shop] = (example('deleted_list') as { deleted: object[] }).deleted;
    const entry = { ...shop, problem: code, problemText: 'of the machine' };
    h.lists.m1 = { deleted: [entry], error: null };
    await run('deleted', 'list');
    for (const part of [`list.${why}:`, ...ways]) expect(said()).toContain(part);
    // A code is said only when rdc has no sentence for it, and what cannot be ended or must not be is offered no end.
    expect(said().includes(code)).toBe(why === 'whyUnknown');
    expect(said().includes('--now')).toBe(ways.some((way) => way.includes('--now')));
    expect(said().includes('rdc repo')).toBe(ways.some((way) => way.includes('rdc repo')));

    h.said = [];
    h.agent = true;
    await run('deleted', 'list');
    expect(said()).toContain(`list.${why}:`);
    expect(said().includes('finishPerson')).toBe(why === 'whyCutOff');
    expect(said()).not.toMatch(/of the machine|rdc repo|way[A-Z]/);
  });

  it.each([...Object.keys(SENTENCES), 'of_tomorrow'])(
    'names no command to an AI for the reason %s',
    async (problem) => {
      const { default: texts } = await import('../../i18n/locales/en/cli.json');
      const list: Record<string, string> = texts.commands.repo.deleted.list;
      const [shop] = (example('deleted_list') as { deleted: object[] }).deleted;
      h.agent = true;
      for (const livesHere of [false, true]) {
        h.said = [];
        const entry = { ...shop, problem, problemText: 'rdc repo delete shop --now', livesHere };
        h.lists.m1 = { deleted: [entry], error: null };
        await run('deleted', 'list');
        const keys = [...said().matchAll(/deleted\.list\.(\w+)/g)].map(([, key]) => key);
        expect(keys.length).toBeGreaterThan(0);
        // Neither in what is put into the sentence nor in the sentence itself.
        expect(said()).not.toContain('rdc ');
        for (const key of keys)
          expect(list[key], key).not.toMatch(/rdc (repo|machine|update)|\{\{(again|back|command)/);
      }
    }
  );

  it('says a problem below the table, and not in it', async () => {
    const [shop] = (example('deleted_list') as { deleted: object[] }).deleted;
    h.lists.m1 = { deleted: [{ ...shop, problem: 'not_this_image' }], error: null };
    h.format = 'table';
    await run('deleted', 'list');
    expect(h.printed).toHaveLength(1);
    expect(JSON.stringify(h.printed)).not.toMatch(/problem|not_this_image|whyOtherDisk/);
    expect(said()).toContain('list.whyOtherDisk:');
    expect(said()).toContain(`${again} --now`);
  });

  it('ends each sentence about a reason as a sentence, or with the command that it names', async () => {
    const { default: texts } = await import('../../i18n/locales/en/cli.json');
    const list: Record<string, string> = texts.commands.repo.deleted.list;
    const said = Object.entries(list).filter(([key]) => /^(why|way|finish)[A-Z]/.test(key));
    expect(said).toHaveLength(15);
    for (const [key, text] of said) expect(text, key).toMatch(/(\.|\{\{(again|back)\}\})$/);
  });

  it.each([null, 'no_end'])(
    'of an older disk beside the app in use it names the way to end that one: %s',
    async (problem) => {
      const both = example('deleted_list-lives-and-aside') as { deleted: object[] };
      h.lists.m1 = { ...both, deleted: [{ ...both.deleted[0], problem }] };
      await run('deleted', 'list');
      expect(said()).toContain(`rdc repo delete ${SHOP}@m1 --old-disk`);
      expect(said()).not.toContain('--now');
      h.said = [];
      h.agent = true;
      await run('deleted', 'list');
      expect(said()).toContain(problem ? 'finishPerson' : 'problemPerson');
      expect(said()).not.toContain('--old-disk');
    }
  );

  it.each([false, true])(
    'one of which no note can be written still ends, so no way to end it is named, AI: %s',
    async (isAi) => {
      const [shop] = (example('deleted_list') as { deleted: object[] }).deleted;
      const earliestEnd = '2027-01-03T09:15:00Z';
      const problem = { problem: 'note_not_written', problemText: 'of the machine', earliestEnd };
      h.lists.m1 = { deleted: [{ ...shop, ...problem }], error: null };
      h.agent = isAi;
      await run('deleted', 'list');
      expect(said()).toContain('list.notNoted');
      expect(said()).toContain(`"when":"${earliestEnd}"`);
      expect(said()).not.toMatch(/problemEnd|problemPerson|list\.why|--now/);
    }
  );

  it('says for each one which ports stay reserved, to an AI as well', async () => {
    const [shop, other] = (example('deleted_list') as { deleted: object[] }).deleted;
    const ports = { reservedPorts: [{ port: 25, protocol: 'tcp' }], reservedPortsText: 'Port 25' };
    h.lists.m1 = { deleted: [{ ...shop, ...ports }, other], error: null };
    h.agent = true;
    await run('deleted', 'list');
    expect(h.said.filter((line) => line.includes('list.ports'))).toEqual([
      'commands.repo.deleted.list.ports:{"name":"shop","machine":"m1","ports":"Port 25"}',
    ]);
    expect(h.printed).toEqual([
      expect.objectContaining({ deleted: [expect.objectContaining(ports)] }),
    ]);
  });

  it('shows an AI only what this config has a record of, and none of the words of the machine', async () => {
    h.agent = true;
    const broken = { ...(example('deleted_list') as { deleted: object[] }).deleted[0] };
    Object.assign(broken, {
      problem: 'not_counted',
      problemText: 'end it: rdc repo delete x --now',
    });
    h.lists.m1 = {
      deleted: [broken, (example('deleted_list') as { deleted: object[] }).deleted[1]],
      error: null,
    };
    await run('deleted', 'list');
    const [{ deleted }] = h.printed as { deleted: object[] }[];
    expect(deleted).toEqual([
      expect.objectContaining({
        guid: SHOP,
        reason: null,
        problem: 'not_counted',
        problemText: null,
      }),
    ]);
    expect(said()).toContain('problemPerson');
    expect(JSON.stringify(h.printed) + said()).not.toContain('--now');
    h.lists.m2 = { deleted: [], error: 'take rdc repo delete x --now' };
    await run('deleted', 'list');
    expect(said()).toContain('list.incompleteForAi:{"machine":"m2"}');
    expect(JSON.stringify(h.printed) + said()).not.toContain('--now');
    h.lists.m2 = { deleted: [], error: null };
    // Control: a live entry is one of this config as well.
    h.printed = [];
    h.archive = [];
    h.live = { 'shop:latest': { repositoryGuid: SHOP } };
    await run('deleted', 'list');
    expect((h.printed as { deleted: object[] }[])[0].deleted).toHaveLength(1);
  });

  it('a list that is not complete takes no field from a record', async () => {
    h.lists.m1 = example('deleted_list-incomplete');
    await run('deleted', 'list', '--machine', 'm1');
    expect(h.archive[0]).toMatchObject(ASIDE);
    expect(asked()).toEqual(['repository_deleted_list@m1']);
  });

  it('as a table: a dash for what nobody knows, and a sentence when nothing is kept', async () => {
    h.format = 'table';
    await run('deleted', 'list');
    expect(h.printed[0]).toMatchObject([
      { machine: 'm1', name: 'shop', guid: SHOP.slice(0, 8), ends: '2027-01-03 09:15 UTC' },
      {
        name: 'commands.repo.deleted.list.otherConfig:{"name":"-"}',
        ends: '-',
      },
    ]);
    expect(said()).toContain('list.whyNoNote');
    h.lists = {};
    await run('deleted', 'list');
    expect(said()).toContain('deleted.list.none');
  });
});
