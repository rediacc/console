import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { WK_DATASTORE_PATH } from '@rediacc/shared/config/well-known.generated';
import { Command } from 'commander';
import { afterEach, beforeEach, describe, expect, it, onTestFinished, vi } from 'vitest';

/**
 * `repo undelete`: the config entry, the machine and the cloud backups come back together, or stay as they were. The config
 * service is the real one over a store in memory, and the machines answer with the examples of the contract.
 */
const SHOP = '0b1e2c3d-4e5f-4a6b-8c7d-9e0f1a2b3c4d';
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

interface Call {
  functionName: string;
  machineName: string;
  datastore?: string;
  params: Record<string, unknown>;
}
type Doc = {
  resources: { machines: Record<string, object> };
  state: { openMarkCancels?: Record<string, object> };
};

const h = vi.hoisted(() => ({
  doc: {} as Doc,
  live: {} as Record<string, Record<string, unknown>>,
  archive: [] as Record<string, unknown>[],
  /** What `repository_undelete` says, one answer after the other; the last one stays. */
  undelete: [] as unknown[],
  lists: {} as Record<string, object | Error>,
  autostart: true,
  /** What the machine says of the autostart when it is on. */
  autostartState: undefined as string | undefined,
  calls: [] as Call[],
  /** What the account server does with a cancel. */
  server: undefined as unknown,
  sent: [] as string[],
  schedules: [] as string[],
  lines: [] as object[],
  questions: [] as string[],
  answer: true,
  /** What `repository_arriving_drop` says, and what a person types as the name. */
  drop: undefined as unknown,
  typed: 'shop',
  agent: false,
  said: [] as string[],
  printed: [] as Record<string, unknown>[],
}));

vi.mock('../../i18n/index.js', () => ({
  t: (key: string, params?: Record<string, unknown>) =>
    params ? `${key}:${JSON.stringify(params)}` : key,
}));
vi.mock('../../adapters/config-file-storage.js', () => ({
  configFileStorage: {
    exists: () => Promise.resolve(true),
    load: () => Promise.resolve(h.doc),
    updateState: (_name: string, edit: (doc: Doc) => Doc) => {
      h.doc = edit(h.doc);
      return Promise.resolve(h.doc);
    },
  },
}));
vi.mock('../../services/config/config-base.js', () => ({
  ConfigServiceBase: class {
    requireSelfHosted() {}
    getEffectiveConfigName() {
      return 'test';
    }
    getCurrent() {
      return Promise.resolve(h.doc);
    }
    setRepositoryPlacement(family: string, placement: object) {
      for (const [key, entry] of Object.entries(h.live))
        if (key.split(':')[0] === family) h.live[key] = { ...entry, placement };
      return Promise.resolve();
    }
    getResourceState() {
      return Promise.resolve({
        getRepositories: () => h.live,
        getDeletedRepositories: () => h.archive,
        setRepositories: (next: typeof h.live) => Promise.resolve(void (h.live = next)),
        setDeletedRepositories: (next: typeof h.archive) =>
          Promise.resolve(void (h.archive = next)),
        setRepositoriesAndArchive: (live: typeof h.live, archive: typeof h.archive) =>
          Promise.resolve(void Object.assign(h, { live, archive })),
      });
    }
  },
}));
const nextUndelete = vi.hoisted(
  () => (): unknown => (h.undelete.length > 1 ? h.undelete.shift() : h.undelete[0])
);
/** Of the autostart: its list, or the answer to switching it on. */
const autostartOf = vi.hoisted(() => (functionName: string): unknown => {
  if (functionName === 'repository_autostart_list') {
    return { repositories: [{ name: SHOP, state: h.autostartState }] };
  }
  return h.autostart ? {} : new Error('no');
});
const answerOf = vi.hoisted(() => (call: Call): unknown => {
  h.calls.push(call);
  if (call.functionName === 'repository_undelete') {
    return nextUndelete();
  }
  if (call.functionName === 'repository_deleted_list') return h.lists[call.machineName];
  if (call.functionName === 'repository_arriving_drop') return h.drop;
  if (call.functionName === 'network_used') return { ids: [] };
  return autostartOf(call.functionName);
});
vi.mock('../../services/executor/executor-factory.js', () => ({
  isBackgroundRequested: () => false,
  getExecutor: () => ({
    execute: (call: Call) => {
      const said = answerOf(call);
      if (said instanceof Error) {
        const at = said.message.startsWith('{') ? 'stderr' : 'error';
        return Promise.resolve({ success: false, exitCode: 1, [at]: said.message });
      }
      return Promise.resolve({ success: true, exitCode: 0, stdout: JSON.stringify(said) });
    },
  }),
}));
vi.mock('../../services/config/network-id-discovery.js', async (orig) => ({
  ...(await orig<object>()),
  targetFloor: () => Promise.resolve([11712]),
  allocateNetworkIdWithFloor: () => Promise.resolve(11776),
  recordNetworkId: (key: string, networkId: number) =>
    Promise.resolve(void (h.live[key] = { ...h.live[key], networkId })),
}));
vi.mock('../../services/account/account-client.js', () => ({
  EDGE_BLOCK_MESSAGE: 'blocked at the edge',
  accountServerFetch: (path: string) => {
    h.sent.push(path);
    return h.server instanceof Error ? Promise.reject(h.server) : Promise.resolve(h.server);
  },
}));
vi.mock('../../services/account/subscription-auth.js', () => ({
  getSubscriptionTokenState: () => ({ kind: 'ready' }),
}));
vi.mock('../../services/backup/backup-schedule.js', () => ({
  reconcileSchedulesAfterRepoChange: (machine: string) =>
    Promise.resolve(void h.schedules.push(machine)),
}));
vi.mock('../../services/backup/backup-lines.js', () => ({
  linesOfFamily: () => Promise.resolve(h.lines),
}));
vi.mock('../../services/backup/strategy-cover-guard.js', () => ({
  assertAgentMayBringBack: vi.fn().mockResolvedValue(undefined),
}));
vi.mock('../../utils/prompt.js', () => {
  const ask = (question: string) => {
    h.questions.push(question);
    return Promise.resolve(h.answer);
  };
  const askTyped = async (question: string) => {
    await ask(question);
    return h.typed;
  };
  return { askConfirm: ask, askInPerson: ask, askTyped };
});
vi.mock('../../utils/agent-guard.js', async (orig) => ({
  ...(await orig<object>()),
  isAgentEnvironment: () => h.agent,
}));
vi.mock('../../utils/errors.js', async (orig) => ({
  ...(await orig<object>()),
  getOutputFormat: () => 'json',
  handleError: (error: unknown) => {
    throw error;
  },
}));
vi.mock('../../services/core/output.js', () => {
  const say = (text: string) => void h.said.push(text);
  const print = (value: Record<string, unknown>) => void h.printed.push(value);
  const about = {
    getCommandName: () => 'repo undelete',
    getWarnings: () => [],
    getDurationMs: () => 0,
  };
  return { outputService: { info: say, success: say, warn: say, error: say, print, ...about } };
});

const { registerRepoUndeleteCommand } = await import('../repo-undelete.js');
const { setWaitClock } = await import('../../services/repo/machine-again.js');
const { dropOpenCancel, repeatOpenCancels } = await import(
  '../../services/backup/open-mark-cancels.js'
);

const run = async (...argv: string[]) => {
  const repo = new Command('repo').exitOverride();
  registerRepoUndeleteCommand(repo);
  await repo.parseAsync(['undelete', ...argv], { from: 'user' });
};
const RECORD = {
  repositoryGuid: SHOP,
  name: 'shop',
  tag: 'latest',
  credential: 'key',
  placement: { machine: 'm1' },
  deletedAt: '2026-12-25T20:15:00Z',
  asideUntil: '2027-01-03T09:15:00Z',
  asideOn: 'm1',
  asideIn: WK_DATASTORE_PATH,
  secrets: { TOKEN: { mode: 'env', value: 'sealed' } },
};
const said = () => h.said.join('\n');
const undeletes = () => h.calls.filter((c) => c.functionName === 'repository_undelete');
const refusal = (name: string, more: object = {}) =>
  new Error(JSON.stringify({ ...example(name), ...more }));
const LIVES = { deleted: [], error: null, lives: true };
const GONE = { deleted: [], error: null, lives: false };

beforeEach(() => {
  Object.assign(h, {
    doc: { resources: { machines: { m1: {}, box2: {} } }, state: {} },
    live: {},
    archive: [structuredClone(RECORD)],
    undelete: [example('undelete')],
    lists: { m1: { ...example('deleted_list'), lives: false }, box2: GONE },
    autostart: true,
    autostartState: undefined,
    calls: [],
    server: { cancelled: true },
    sent: [],
    schedules: [],
    lines: [],
    questions: [],
    answer: true,
    drop: { guid: SHOP, dropped: false, lives: false },
    typed: 'shop',
    agent: false,
    said: [],
    printed: [],
  });
});

describe('repo undelete', () => {
  it.each([['shop'], [SHOP], ['shop@m1']])(
    '%s: entry, disk, backups and schedule come back',
    async (ref) => {
      await run(ref);
      expect(undeletes()).toMatchObject([
        {
          machineName: 'm1',
          datastore: WK_DATASTORE_PATH,
          params: { repository: SHOP, new_network_id: 11776 },
        },
      ]);
      expect(h.archive).toEqual([]);
      const { secrets, credential, placement } = RECORD;
      expect(h.live['shop:latest']).toMatchObject({
        repositoryGuid: SHOP,
        credential,
        placement,
        secrets,
      });
      expect(h.live['shop:latest']).toMatchObject({ networkId: 11712 });
      expect(h.live['shop:latest']).not.toHaveProperty('asideOn');
      expect(h.sent).toEqual([`/account/api/v1/backups/lineages/${SHOP}/orphan/cancel`]);
      expect(h.schedules).toEqual(['m1']);
      // It starts nothing, and says how.
      expect(h.calls.map((c) => c.functionName)).not.toContain('repository_up');
      expect(said()).toContain('rdc repo up shop');
      expect(h.printed).toEqual([
        expect.objectContaining({
          ...example('undelete'),
          repository: 'shop',
          machine: 'm1',
          backupsMark: 'cancelled',
          autostart: true,
        }),
      ]);
    }
  );

  it('a refusal leaves the config as it was, with the mark of the kept disk and its secrets', async () => {
    h.undelete = [refusal('refusal', { appStopped: false })];
    const out = vi.spyOn(process.stdout, 'write').mockImplementation(() => true);
    await run('shop');
    const envelope = out.mock.calls.map(([text]) => String(text)).join('');
    out.mockRestore();
    expect(h.live).toEqual({});
    const { deletedAt, ...rest } = RECORD;
    expect(h.archive).toEqual([expect.objectContaining(rest)]);
    expect(Date.parse(deletedAt)).toBeLessThanOrEqual(Date.parse(String(h.archive[0].deletedAt)));
    expect([h.sent, h.schedules]).toEqual([[], []]);
    expect(envelope).toContain('refusal.stillOpen');
    expect(process.exitCode).toBe(1);
    process.exitCode = 0;
  });

  it('a call that was cut off is looked at again: back is back, and else nothing is changed', async () => {
    let now = 0;
    setWaitClock({ now: () => now, sleep: (ms) => Promise.resolve(void (now += ms)) });
    onTestFinished(() => setWaitClock());
    h.undelete = [new Error('connection lost')];
    h.lists.m1 = LIVES;
    await run('shop');
    expect(h.live['shop:latest']).toMatchObject({ credential: 'key' });
    expect(h.schedules).toEqual(['m1']);
    // It is back as well when an older disk of it lies aside there.
    Object.assign(h, { live: {}, archive: [structuredClone(RECORD)], schedules: [] });
    h.undelete = [new Error('connection lost')];
    h.lists.m1 = example('deleted_list-lives-and-aside');
    await run('shop');
    expect(h.live['shop:latest']).toMatchObject({ credential: 'key' });
    Object.assign(h, { live: {}, archive: [structuredClone(RECORD)], schedules: [] });
    h.undelete = [new Error('connection lost')];
    h.lists.m1 = new Error('no route to host');
    await run('shop');
    expect(h.archive).toHaveLength(1);
    expect(h.schedules).toEqual([]);
  });

  it('one that the machine brought back already only gets its entry back', async () => {
    h.undelete = [refusal('refusal', { code: 'not_aside' })];
    h.lists.m1 = LIVES;
    await run('shop');
    expect(h.live['shop:latest']).toMatchObject({ repositoryGuid: SHOP });
    expect(h.sent).toHaveLength(1);
  });

  it('an entry that is still live, after a delete that could not save the config, works too', async () => {
    h.archive = [];
    h.live = {
      'shop:latest': { repositoryGuid: SHOP, credential: 'key', placement: { machine: 'm1' } },
    };
    await run('shop');
    expect(undeletes()).toMatchObject([{ params: { repository: SHOP } }]);
    expect(h.live['shop:latest']).toMatchObject({ credential: 'key' });
  });

  it('nothing kept: an error that names the list, and no call that changes something', async () => {
    h.archive = [];
    await expect(run('shop')).rejects.toMatchObject({
      code: 'NOT_FOUND',
      next: { options: [{ run: 'rdc repo deleted list' }] },
    });
    expect(undeletes()).toEqual([]);
  });

  describe('a machine that cannot say', () => {
    const UNMARKED = { ...RECORD, asideUntil: undefined, asideOn: undefined, asideIn: undefined };
    beforeEach(() => void (h.archive = [structuredClone(UNMARKED)]));

    it.each([
      ['does not answer', new Error('no route to host'), 'no route to host'],
      ['has a list that is not complete', { ...GONE, error: 'permission denied' }, 'permission'],
    ])('%s: it is named with its reason, and "not found" is not said', async (_what, list, why) => {
      h.lists = { m1: GONE, box2: list };
      await expect(run('shop')).rejects.toMatchObject({
        exitCode: 12,
        message: expect.stringMatching(new RegExp(`couldNotSay.*"machines":"box2 \\(.*${why}`)),
      });
      // Asked about by its machine, only that one counts.
      await expect(run('shop@box2')).rejects.toThrow('couldNotSay');
      await expect(run('shop@m1')).rejects.toThrow('undelete.notFound');
      expect(undeletes()).toEqual([]);
    });

    it('control: not found when all of them have answered', async () => {
      h.lists = { m1: GONE, box2: GONE };
      await expect(run('shop')).rejects.toThrow('undelete.notFound');
    });

    it('found on one, it comes back, whoever else is silent', async () => {
      h.lists.box2 = new Error('no route to host');
      await run('shop');
      expect(undeletes()).toHaveLength(1);
    });

    it('nor of an entry that is still live', async () => {
      h.archive = [];
      h.live = {
        'shop:latest': { repositoryGuid: SHOP, credential: 'key', placement: { machine: 'm1' } },
      };
      h.lists.m1 = { ...GONE, lives: null };
      await expect(run('shop')).rejects.toThrow(/couldNotSay.*noWord/);
      h.lists.m1 = GONE;
      await expect(run('shop')).rejects.toThrow('undelete.notFound');
    });
  });

  it('two of one name are refused, each with its GUID and machine', async () => {
    h.archive.push({ ...RECORD, repositoryGuid: 'other', asideOn: 'box2' });
    await expect(run('shop')).rejects.toThrow(`${SHOP}@m1`);
    await run('shop@m1');
    expect(undeletes()).toHaveLength(1);
  });
});

describe('a name or a number that is taken', () => {
  it('the name in this config: refused before anything, and --as takes another one', async () => {
    h.live = { 'shop:latest': { repositoryGuid: 'new', tag: 'latest', credential: 'other' } };
    await expect(run('shop')).rejects.toMatchObject({
      next: { options: [{ run: 'rdc repo undelete shop --as shop-restored' }] },
    });
    expect(h.calls).toEqual([]);
    await run('shop', '--as', 'shop2');
    expect(undeletes()).toMatchObject([{ params: { repository: SHOP, as: 'shop2' } }]);
    expect(h.live['shop:latest']).toMatchObject({ repositoryGuid: 'new', credential: 'other' });
  });

  it('a fork under `latest` is offered a name with a tag of its own', async () => {
    h.archive = [{ ...RECORD, grandGuid: 'app', parentGuid: 'app' }];
    h.live = { 'shop:latest': { repositoryGuid: 'new', tag: 'latest', credential: 'other' } };
    await expect(run('shop:latest')).rejects.toMatchObject({
      next: { options: [{ run: 'rdc repo undelete shop:latest --as shop-restored:copy' }] },
    });
    await run('shop:latest', '--as', 'shop-restored:copy');
    expect(undeletes()).toMatchObject([{ params: { repository: SHOP, as: 'shop-restored:copy' } }]);
  });

  it('a fork that lives on is no other repository of that name', async () => {
    h.live = {
      'shop:test': { repositoryGuid: 'fork', grandGuid: SHOP, tag: 'test', credential: 'key' },
    };
    await run('shop');
    expect(h.live['shop:latest']).toMatchObject({ repositoryGuid: SHOP });
    expect(h.live['shop:test']).toMatchObject({ repositoryGuid: 'fork' });
  });

  it('the name on the machine: refused, undone, and --as is offered', async () => {
    h.undelete = [refusal('refusal', { code: 'name_in_use' })];
    await expect(run('shop')).rejects.toMatchObject({
      next: { options: [{ run: 'rdc repo undelete shop --as shop-restored' }] },
    });
    expect(h.archive).toHaveLength(1);
  });

  it('the network number: both are named, and the files with the old one', async () => {
    h.undelete = [example('undelete-other-network')];
    await run('shop');
    expect(h.live['shop:latest']).toMatchObject({ networkId: 11776 });
    expect(said()).toContain('networkOther:{"name":"shop","old":11712,"now":11776}');
    expect(said()).toContain('app/config/settings.ini');
    // Not every file was searched, and the grants are shown and not given back.
    expect(said()).toContain('networkNotSearched');
    expect(said()).toContain('undelete.grants');
    expect(h.calls.map((c) => c.functionName)).not.toContain('repository_docker_grants');
  });

  it('says that the autostart is on and the machine cannot start the app by itself', async () => {
    await run('shop');
    expect(said()).not.toContain('staysDown');
    Object.assign(h, { live: {}, archive: [structuredClone(RECORD)], said: [] });
    h.autostartState = 'needs-secrets';
    h.undelete = [example('undelete')];
    await run('shop');
    expect(said()).toMatch(/enable\.staysDown:.*"name":"shop","command":"rdc repo up shop"/);
  });

  it('says so when it got no number, and when the autostart could not be switched on', async () => {
    h.undelete = [example('undelete-network-taken')];
    await run('shop');
    expect(said()).toContain('networkNone');
    Object.assign(h, { live: {}, archive: [structuredClone(RECORD)], said: [], autostart: false });
    h.undelete = [example('undelete')];
    await run('shop');
    expect(said()).toContain('autostartFailed');
  });
});

describe('the mark on the cloud backups', () => {
  const open = () => Object.keys(h.doc.state.openMarkCancels ?? {});
  /** The clock goes on by that many minutes. */
  const later = (minutes: number) => vi.setSystemTime(Date.now() + minutes * 60_000);
  beforeEach(() => void vi.useFakeTimers({ toFake: ['Date'] }));
  afterEach(() => void vi.useRealTimers());

  it.each([
    ['there was none', { cancelled: false }],
    ['the server has no backups of it', Object.assign(new Error('no'), { status: 404 })],
  ])('nothing is left open when %s', async (_what, server) => {
    h.server = server;
    await run('shop');
    expect(open()).toEqual([]);
    expect(h.printed[0]).toMatchObject({ backupsMark: 'none' });
  });

  it('server away: it is back all the same, the next command sends it once, and the one after not', async () => {
    h.server = new Error('fetch failed');
    await run('shop');
    expect(h.live['shop:latest']).toBeDefined();
    expect(said()).toContain(`"command":"rdc repo undelete ${SHOP}"`);
    expect(open()).toEqual([SHOP]);
    h.sent = [];
    // Not at once: each command would wait for the server.
    await repeatOpenCancels();
    expect(h.sent).toEqual([]);
    later(11);
    await repeatOpenCancels();
    expect(h.sent).toHaveLength(1);
    expect(open()).toEqual([SHOP]);
    // And after that try it is left alone again.
    await repeatOpenCancels();
    expect(h.sent).toHaveLength(1);
    later(11);
    h.server = { cancelled: true };
    await repeatOpenCancels();
    await repeatOpenCancels();
    expect(h.sent).toHaveLength(2);
    expect(open()).toEqual([]);
  });

  it('server away with three open: one try ends the round, and the next one sends them all', async () => {
    const since = '2026-01-01T00:00:00Z';
    h.doc.state.openMarkCancels = { a: { since }, b: { since }, c: { since } };
    h.server = new Error('fetch failed');
    await repeatOpenCancels();
    await repeatOpenCancels();
    expect(h.sent).toHaveLength(1);
    expect(open()).toEqual(['a', 'b', 'c']);
    expect(h.said).toEqual([]);
    later(11);
    h.server = { cancelled: true };
    await repeatOpenCancels();
    expect(h.sent).toHaveLength(4);
    expect(open()).toEqual([]);
  });

  describe('a server that refuses', () => {
    const denied = (more: object = {}) =>
      Object.assign(new Error('not of this organization'), { status: 403, ...more });

    it('at once: said, and nothing is left open', async () => {
      h.server = denied();
      await run('shop');
      expect(h.live['shop:latest']).toBeDefined();
      expect(said()).toContain('backupsRefused:{"name":"shop","reason":"not of this organization"');
      expect(open()).toEqual([]);
    });

    it('a later command: said once, the others are still sent, and it is not asked again', async () => {
      const since = '2026-01-01T00:00:00Z';
      h.doc.state.openMarkCancels = { a: { since }, b: { since } };
      h.server = denied();
      await repeatOpenCancels();
      await repeatOpenCancels();
      expect(h.sent).toHaveLength(2);
      expect(h.said).toHaveLength(2);
      expect(said()).toContain('"command":"rdc repo undelete a"');
      expect(open()).toEqual([]);
    });

    it('control: the network edge, or an address that the token is not for, is no refusal for good', async () => {
      const { TOKEN_IP_MISMATCH } = await import('@rediacc/shared/subscription/types');
      for (const more of [{ code: TOKEN_IP_MISMATCH }, { message: 'blocked at the edge' }]) {
        Object.assign(h, { live: {}, archive: [structuredClone(RECORD)], server: denied(more) });
        await run('shop');
        expect(open()).toEqual([SHOP]);
      }
      expect(said()).not.toContain('backupsRefused');
    });
  });

  it('a new delete drops the open request', async () => {
    h.server = new Error('fetch failed');
    await run('shop');
    await dropOpenCancel(SHOP);
    h.sent = [];
    later(11);
    await repeatOpenCancels();
    expect(h.sent).toEqual([]);
  });
});

describe('one that was moved', () => {
  const MOVED = refusal('refusal-moved');
  /** What renet says while the move is not finished: `moved` comes only after the word that the app runs there. */
  const NOT_FINISHED = refusal('refusal-move-not-finished');

  const WAITING = { ...GONE, arriving: [{ guid: SHOP, datastore: WK_DATASTORE_PATH, size: 1 }] };
  const DROPPED = { guid: SHOP, dropped: true, lives: false };
  const drops = () => h.calls.filter((c) => c.functionName === 'repository_arriving_drop');
  /** This machine's note of the move, as far as `step`. */
  const noted = (step: string, more: object[] = []) => {
    const own = { guid: SHOP, name: 'shop', place: 'between', command: null };
    const move = { to: 'box2', step, keepSource: false, family: [own, ...more], needs: [] };
    const [entry] = example('deleted_list').deleted as object[];
    h.lists.m1 = {
      deleted: [{ ...entry, guid: SHOP, move }],
      arriving: [],
      error: null,
      lives: false,
    };
  };
  const atTerminal = async (isTTY: boolean, act: () => Promise<void>) => {
    const before = process.stdin.isTTY;
    process.stdin.isTTY = isTTY;
    try {
      await act();
    } finally {
      process.stdin.isTTY = before;
    }
  };
  const notBack = () => {
    expect(undeletes().filter((c) => c.params.although_moved)).toEqual([]);
    expect(h.archive).toHaveLength(1);
  };

  describe('the target is asked first', () => {
    beforeEach(() => void (h.undelete = [MOVED, example('undelete')]));

    it('it has the app: refused, with both places and what a person can do, and nothing is dropped', async () => {
      h.lists.box2 = LIVES;
      await atTerminal(true, async () => {
        await expect(run('shop')).rejects.toMatchObject({
          message: expect.stringMatching(/livesElsewhere.*"machine":"m1","there":"box2"/),
          next: {
            // This config has no entry for it there, so it has no command that could delete it there.
            summary: expect.stringContaining('wayBackOther'),
            options: [{ run: `rdc repo undelete ${SHOP}@m1` }],
          },
        });
      });
      expect(drops()).toEqual([]);
      expect(h.questions).toEqual([]);
      notBack();
    });

    it.each(['decided', 'written'])(
      'it has only the waiting copy (%s): that is dropped first, and then the app comes back without a question',
      async (step) => {
        noted(step);
        Object.assign(h, { drop: DROPPED, undelete: [NOT_FINISHED, example('undelete')] });
        h.lists.box2 = WAITING;
        await run('shop');
        const order = h.calls
          .filter((c) => c.functionName === 'repository_arriving_drop' || c.params.although_moved)
          .map((c) => `${c.functionName}@${c.machineName}`);
        expect(order).toEqual(['repository_arriving_drop@box2', 'repository_undelete@m1']);
        expect(h.questions).toEqual([]);
        expect(h.live['shop:latest']).toMatchObject({ placement: { machine: 'm1' } });
      }
    );

    it('it has the app, and the move only lacks the word of it: refused, and nothing is dropped', async () => {
      noted('released');
      h.undelete = [NOT_FINISHED, example('undelete')];
      h.lists.box2 = LIVES;
      await expect(run('shop')).rejects.toMatchObject({
        message: expect.stringContaining('livesElsewhere'),
      });
      expect(drops()).toEqual([]);
      notBack();
    });

    it('it has nothing: a person agrees to the older data', async () => {
      await run('shop');
      expect(h.questions).toEqual([expect.stringContaining('movedConfirm')]);
      expect(undeletes().map((c) => c.params.although_moved)).toEqual([undefined, true]);
    });

    it('a no changes nothing', async () => {
      h.answer = false;
      await run('shop');
      notBack();
    });

    it('the copy got its name between the two questions: the word of the drop counts', async () => {
      h.lists.box2 = WAITING;
      h.drop = { guid: SHOP, dropped: false, lives: true };
      await expect(run('shop')).rejects.toThrow('livesElsewhere');
      notBack();
    });

    const SILENT: [string, () => void][] = [
      ['does not answer', () => void (h.lists.box2 = new Error('no route to host'))],
      ['cannot say', () => void (h.lists.box2 = { ...GONE, lives: null })],
      ['has a list that is not complete', () => void (h.lists.box2 = { ...GONE, error: 'x' })],
      [
        'does not know how to drop',
        () => void (h.drop = new Error('unknown function: repository_arriving_drop')),
      ],
      ['is not in the config', () => void (h.doc.resources.machines = { m1: {} })],
    ];

    it.each(SILENT)(
      'it %s: refused for --yes, a script and an AI, without a question',
      async (_, silence) => {
        silence();
        await atTerminal(false, () => expect(run('shop', '--yes')).rejects.toThrow('movedUnknown'));
        Object.assign(h, { agent: true, undelete: [MOVED, example('undelete')] });
        await atTerminal(true, () => expect(run('shop', '--yes')).rejects.toThrow('movedUnknown'));
        expect(h.questions).toEqual([]);
        notBack();
      }
    );

    it.each(SILENT)(
      'it %s: a person at a terminal types the name, and no other word will do',
      async (_, silence) => {
        silence();
        for (const typed of ['yes', 'y', '', 'shop2']) {
          Object.assign(h, { typed, undelete: [MOVED, example('undelete')] });
          await atTerminal(true, () => run('shop', '--yes'));
          notBack();
        }
        expect(h.questions[0]).toContain('movedType');
        Object.assign(h, { typed: 'shop', undelete: [MOVED, example('undelete')] });
        await atTerminal(true, () => run('shop'));
        expect(undeletes().at(-1)?.params).toMatchObject({ although_moved: true });
      }
    );
  });

  it('says where the others of its family are', async () => {
    noted('decided', [
      { guid: 'f1', name: 'shop:a', place: 'there', command: null },
      { guid: 'f2', name: 'shop:b', place: 'between', command: 'rdc repo undelete shop:b' },
      { guid: 'f3', name: 'shop:c', place: 'here', command: null },
    ]);
    h.undelete = [MOVED, example('undelete')];
    await run('shop');
    expect(said()).toContain('otherThere:{"name":"shop:a","to":"box2"}');
    expect(said()).toContain('"command":"rdc repo undelete shop:b"');
    expect(said()).not.toContain('shop:c');
  });

  describe('while the config has it on the target', () => {
    beforeEach(() => {
      h.live = {
        'shop:latest': { repositoryGuid: SHOP, credential: 'key', placement: { machine: 'box2' } },
      };
    });

    it('is refused when it lives there, with the two steps back', async () => {
      h.lists.box2 = LIVES;
      await expect(run(`${SHOP}@m1`, '--as', 'old')).rejects.toMatchObject({
        next: {
          options: [{ run: 'rdc repo delete shop@box2' }, { run: `rdc repo undelete ${SHOP}@m1` }],
        },
      });
      expect(undeletes()).toEqual([]);
    });

    it('lives on the machine that was asked: said so, and no delete is a way on', async () => {
      h.live['shop:latest'] = { ...h.live['shop:latest'], placement: { machine: 'm1' } };
      h.lists.m1 = { ...example('deleted_list'), lives: true };
      const refused = await run(`${SHOP}@m1`).catch((error: unknown) => error);
      expect(refused).toMatchObject({
        message: expect.stringContaining('livesHere:{"name":"shop:latest","machine":"m1"}'),
        next: { options: [{ run: 'rdc repo deleted list' }] },
      });
      expect(undeletes()).toEqual([]);
    });

    describe('and no record names the old disk', () => {
      beforeEach(() => void (h.archive = []));

      it('goes the same way: the target is asked, an agent needs leave, and the config has it here again', async () => {
        const { assertAgentMayBringBack } = await import(
          '../../services/backup/strategy-cover-guard.js'
        );
        vi.mocked(assertAgentMayBringBack).mockClear();
        await run('shop@m1');
        expect(assertAgentMayBringBack).toHaveBeenCalledWith(SHOP, 'shop:latest');
        expect(drops().map((c) => c.machineName)).toEqual(['box2']);
        expect(undeletes()).toMatchObject([
          { machineName: 'm1', datastore: WK_DATASTORE_PATH, params: { although_moved: true } },
        ]);
        expect(h.live['shop:latest']).toMatchObject({ placement: { machine: 'm1' } });
      });

      it('is refused when it lives on the target', async () => {
        h.lists.box2 = LIVES;
        await expect(run('shop@m1')).rejects.toThrow('livesElsewhere');
        expect(undeletes()).toEqual([]);
      });

      it('the old machine is not asked with the datastore of the new home', async () => {
        h.live['shop:latest'] = { ...h.live['shop:latest'], placement: { datastore: 'fast' } };
        Object.assign(h.doc.state, { datastores: { fast: { attachedTo: 'box2' } } });
        await run('shop@m1');
        const [first] = h.calls.filter((c) => c.machineName === 'm1');
        expect(first).not.toHaveProperty('datastore');
        expect(undeletes()).toMatchObject([{ datastore: WK_DATASTORE_PATH }]);
      });
    });

    it('is refused when the target is silent, and no call that changes something is made', async () => {
      h.lists.box2 = new Error('no route to host');
      await expect(run(`${SHOP}@m1`)).rejects.toThrow('movedUnknown');
      expect([undeletes(), drops()]).toEqual([[], []]);
    });

    it('comes back when the target has nothing, and the config has it here again', async () => {
      await run(`${SHOP}@m1`);
      expect(undeletes()).toMatchObject([{ params: { although_moved: true } }]);
      expect(h.live['shop:latest']).toMatchObject({ placement: { machine: 'm1' } });
      expect(h.archive).toEqual([]);
    });
  });

  it('says when the other machine made a newer backup', async () => {
    const line = (machineName: string, id: string) => ({
      repositoryGuid: SHOP,
      machineName,
      machine: machineName,
      anchors: { home: id },
    });
    h.lines = [line('m1', '20261224T000000Z-a'), line('box2', '20261225T000000Z-b')];
    await run('shop');
    expect(said()).toContain('newerBackup');
    Object.assign(h, { live: {}, archive: [structuredClone(RECORD)], said: [] });
    h.lines = [line('m1', '20261226T000000Z-c'), line('box2', '20261225T000000Z-b')];
    await run('shop');
    expect(said()).not.toContain('newerBackup');
  });
});
