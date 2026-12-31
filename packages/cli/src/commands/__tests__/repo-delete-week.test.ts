import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { WK_DATASTORE_PATH } from '@rediacc/shared/config/well-known.generated';
import type { RdcConfig } from '@rediacc/shared/config-schema';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * `repo delete` against a renet that answers with the examples of the contract. The settlement is the real one: only the
 * config, the account server and the machine are stand-ins, so "nothing was settled" means that none of them was called.
 */
const GUID = '0b1e2c3d-4e5f-4a6b-8c7d-9e0f1a2b3c4d';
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

const h = vi.hoisted(() => ({
  calls: [] as { functionName: string; params: Record<string, unknown> }[],
  /** Each question for the deleted ones, with its machine and datastore. */
  lists: [] as object[],
  /** The mount where the config has the repository. */
  mount: undefined as string | undefined,
  /** The archived records of the config. */
  records: [] as object[],
  answers: {} as Record<string, unknown>,
  resolved: {} as Record<string, unknown>,
  record: {} as Record<string, unknown>,
  archived: [] as string[],
  /** The base copies that were cleared, and how much was in the archive by then. */
  cleared: [] as string[],
  /** What the archived record says of the kept disk. */
  aside: undefined as object | undefined,
  saveFails: false,
  fetched: [] as string[],
  /** Body of each mark of the backups; undefined for one that counts from now. */
  marks: [] as unknown[],
  /** What the account server does with a mark, when it does not take it. */
  markFails: undefined as { status?: number } | undefined,
  others: [] as object[],
  config: undefined as object | undefined,
  /** When the next marks take effect; a server that ignores `keptUntil` says today. */
  marksAt: [] as string[],
  backups: 2,
  noCancel: false,
  reconciled: 0,
  said: [] as string[],
  printed: [] as Record<string, unknown>[],
  asked: [] as string[],
  confirm: true,
  agent: false,
  person: true,
  /** What `partLeft` was told, with what was settled by then. */
  left: [] as object[],
  served: undefined as { agent?: boolean; proof?: object; config?: object } | undefined,
  json: true,
}));

vi.mock('../../i18n/index.js', () => ({
  t: (key: string, params?: Record<string, unknown>) =>
    params ? `${key}:${JSON.stringify(params)}` : key,
}));
vi.mock('../../utils/repo-target.js', () => ({
  resolveRepoRef: () => Promise.resolve(h.resolved),
}));
const machine = vi.hoisted(() => ({
  execute: (call: {
    functionName: string;
    machineName: string;
    datastore?: string;
    params: Record<string, unknown>;
  }) => {
    const { functionName, machineName, datastore, params } = call;
    h.calls.push({ functionName, params });
    if (functionName === 'repository_deleted_list') {
      h.lists.push({ machineName, datastore, repository: params.repository });
    }
    const answer = h.answers[`${functionName}@${machineName}`] ?? h.answers[functionName];
    if (answer instanceof Error) return Promise.reject(answer);
    return Promise.resolve(answer ?? { success: true, exitCode: 0, stdout: '', stderr: '' });
  },
}));
vi.mock('../../services/executor/executor-factory.js', () => ({ getExecutor: () => machine }));
vi.mock('../../services/config/config-resources.js', () => ({
  configService: {
    applyDefaults: () => Promise.resolve({ team: 't' }),
    resolveDestructiveTarget: (key: string) => Promise.resolve({ key, config: h.record }),
    getRepository: () => Promise.resolve(h.record),
    getLiveGrand: () => Promise.resolve(h.record),
    getCurrent: () => Promise.resolve(h.config),
    archiveRepository: (name: string, aside?: object) => {
      h.archived.push(name);
      h.aside = aside;
      return h.saveFails ? Promise.reject(new Error('no store')) : Promise.resolve();
    },
    listArchivedRepositories: () => Promise.resolve(h.records),
    listRepositories: () => Promise.resolve(h.others),
    getRepositoryGuidMap: () => Promise.resolve({}),
  },
}));
vi.mock('../../services/repo/push-bases.js', () => ({
  clearPushBases: ({ name }: { name: string }) => {
    h.cleared.push(`${name}, archived: ${h.archived.length}`);
    return Promise.resolve();
  },
}));
vi.mock('../../services/config/network-id-discovery.js', () => ({
  ensureRepositoryNetworkId: vi.fn(),
}));
vi.mock('../../utils/repo-executor.js', () => ({ recordedDatastoreMount: () => h.mount }));
vi.mock('../../remote/vscode/index.js', () => ({
  generateConnectionName: () => 'c',
  removePersistedKeys: vi.fn(),
  removeSSHConfigEntry: vi.fn(),
}));
vi.mock('../../services/backup/repo-change-hook.js', () => ({
  reconcileBackupSchedules: () => Promise.resolve(void (h.reconciled += 1)),
}));
// The mark and the purge take the passkey of a person, so one is here unless a test says otherwise.
vi.mock('../../utils/person-here.js', async (original) => ({
  ...(await original<object>()),
  personIsHere: () => h.person,
}));
vi.mock('../../services/account/account-client.js', () => ({
  accountServerFetch: (path: string, init?: { body?: unknown }) => {
    h.fetched.push(path);
    if (path.endsWith('/cancel') && h.noCancel) return Promise.reject(new Error('HTTP 404'));
    if (path.includes('/manifests')) return Promise.resolve({ manifests: [], total: h.backups });
    if (!path.endsWith('/orphan')) return Promise.resolve({});
    h.marks.push(init?.body);
    if (h.markFails) {
      return Promise.reject(Object.assign(new Error('no answer of the server'), h.markFails));
    }
    const orphanedAt = h.marksAt.shift() ?? '2027-01-10T09:15:00Z';
    return Promise.resolve({ orphanedAt, orphanExpiresAt: '2027-04-10T09:15:00Z', delayed: true });
  },
}));
vi.mock('../../services/account/subscription-auth.js', () => ({
  getSubscriptionTokenState: () => ({ kind: 'ready' }),
}));
vi.mock('../backup-purge-others.js', () => ({ guestsOf: () => [], warnOfGuests: vi.fn() }));
vi.mock('../repo-delete-backups-left.js', async (orig) => ({
  ...(await orig<object>()),
  sayWhatStays: vi.fn(),
  sayWhoStays: vi.fn(),
}));
vi.mock('../../utils/prompt.js', () => ({
  askConfirm: (question: string) => {
    h.asked.push(question);
    return Promise.resolve(h.confirm);
  },
}));
vi.mock('../../utils/agent-guard.js', async (orig) => ({
  ...(await orig<object>()),
  isAgentEnvironment: () => h.agent,
}));
vi.mock('../../services/core/request-context.js', async (orig) => ({
  ...(await orig<object>()),
  currentRequestContext: () => h.served,
  currentRequestConfig: () => h.served?.config,
  writeStdout: (text: string) => void h.printed.push(JSON.parse(text)),
}));
vi.mock('../../services/core/output.js', () => ({
  outputService: {
    info: (text: string) => void h.said.push(text),
    success: (text: string) => void h.said.push(text),
    warn: (text: string) => void h.said.push(text),
    error: (text: string) => void h.said.push(text),
    partLeft: (message: string, next: object) =>
      void h.left.push({ message, next, archived: [...h.archived], fetched: [...h.fetched] }),
    print: (value: Record<string, unknown>) => void h.printed.push(value),
    setTimelineRendered: vi.fn(),
    getCommandName: () => 'repo delete',
    getWarnings: () => [],
    getDurationMs: () => 1,
  },
}));
vi.mock('../../utils/errors.js', async (orig) => ({
  ...(await orig<object>()),
  getOutputFormat: () => (h.json ? 'json' : 'table'),
  handleError: (error: unknown) => {
    throw error;
  },
}));

import { Command } from 'commander';
import { setCommandJobDeps } from '../../services/jobs/command-job.js';
import { TicketStore } from '../../services/jobs/ticket-store.js';
import { readKeepAnswer } from '../../services/repo/deleted-week.js';
import { SliceIntentRecorder } from '../../services/serve/sliced-config.js';
import { registerRepoCreateDeleteCommands } from '../repo-create-delete.js';
import { settleDelete } from '../repo-create-delete-teardown.js';

const ok = (answer?: object, fn = 'repository_delete_keep') => ({
  success: true,
  exitCode: 0,
  stdout: answer === undefined ? '' : `[${fn}] ${JSON.stringify(answer)}\n`,
  stderr: '',
});
const failed = (error: string, stderr = '') => ({
  success: false,
  exitCode: 1,
  error,
  stdout: '',
  stderr,
});
/** What an older renet says of any function of the week. */
const unknown = (fn: string) => failed(`unknown function: ${fn} (no command builder registered)`);
const list = (answer: object) => ok(answer, 'repository_deleted_list');
const NOTHING_ASIDE = { deleted: [], error: null, lives: false };

let dir: string;
beforeEach(() => {
  Object.assign(h, {
    calls: [],
    lists: [],
    mount: undefined,
    records: [],
    answers: {
      repository_delete_keep: ok(example('delete_keep')),
      repository_list: ok([], 'repository_list'),
    },
    resolved: { name: 'shop', repoKey: 'shop:latest', machineName: 'm1' },
    record: { repositoryGuid: GUID },
    archived: [],
    cleared: [],
    aside: undefined,
    saveFails: false,
    fetched: [],
    marks: [],
    markFails: undefined,
    marksAt: [],
    backups: 2,
    noCancel: false,
    config: undefined,
    others: [{ name: 'app:latest', config: { repositoryGuid: 'g1' } }],
    reconciled: 0,
    said: [],
    printed: [],
    asked: [],
    confirm: true,
    agent: false,
    person: true,
    left: [],
    served: undefined,
    json: true,
  });
  dir = mkdtempSync(join(tmpdir(), 'repo-delete-week-'));
  const store = new TicketStore('test', dir);
  setCommandJobDeps({
    executor: () => machine as never,
    store: () => store,
    stepDeps: () =>
      Promise.resolve({
        observer: { configName: 'test' },
        warn: (text: string) => void h.said.push(text),
        claim: ({ steps }) =>
          Promise.resolve(steps.map((name) => ({ name, result: 'claimed' as const }))),
      }),
  });
});
afterEach(() => {
  setCommandJobDeps();
  rmSync(dir, { recursive: true, force: true });
  process.exitCode = 0;
});

const run = async (...args: string[]) => {
  const repo = new Command().exitOverride();
  registerRepoCreateDeleteCommands(repo);
  await repo.parseAsync(['node', 'x', 'delete', 'shop', ...args]);
};
const called = () => h.calls.map((c) => c.functionName);
/** What the config takes the repository for, as it goes along with a delete. */
const expects = (more: object) => JSON.stringify({ name: 'shop:latest', ...more });
const AS_ORIGINAL = expects({ lineage: 'original' });
const said = () => h.said.join('\n');
const orphaned = () => h.fetched.filter((path) => path.endsWith('/orphan'));
const retired = () => h.fetched.filter((path) => path.endsWith('/retire'));
const expectNothingSettled = () => {
  expect(h.archived).toEqual([]);
  expect(h.fetched).toEqual([]);
  expect(h.reconciled).toBe(0);
};

describe('an original is set aside for the week', () => {
  it('asks renet to keep it, retires its licence and says to the server until when it is kept', async () => {
    await run('-y');
    expect(h.calls).toEqual([
      {
        functionName: 'repository_delete_keep',
        params: { repository: 'shop:latest', expect: AS_ORIGINAL },
      },
    ]);
    expect(retired()).toHaveLength(1);
    expect(h.marks).toEqual([{ keptUntil: '2027-01-01T20:15:00Z' }]);
    expect(h.cleared).toEqual(['shop:latest, archived: 0']);
    expect(h.archived).toEqual(['shop:latest']);
    expect(h.aside).toEqual({
      asideUntil: '2027-01-01T20:15:00Z',
      asideOn: 'm1',
      asideIn: WK_DATASTORE_PATH,
    });
    expect(h.reconciled).toBe(1);
    expect(process.exitCode ?? 0).toBe(0);
  });

  it('names the repeat when the config cannot be saved; all the rest is done', async () => {
    h.saveFails = true;
    await run('-y');
    expect(said()).toContain('keptSaveFailed');
    expect(said()).toContain('"command":"rdc repo delete shop:latest -y"');
    expect(retired()).toHaveLength(1);
    expect(h.marks).toHaveLength(1);
    expect(process.exitCode).toBe(1);
  });

  it('a served run that cannot save leaves the entry where it is, and that is no error', async () => {
    h.served = { config: { config: {} } };
    await run('-y');
    expect(h.archived).toEqual([]);
    expect(said()).toContain('keptRecordStays');
    expect(process.exitCode ?? 0).toBe(0);
    h.served = { config: { config: {}, writeback: {} } };
    await run('-y');
    expect(h.archived).toEqual(['shop:latest']);
  });

  it('answers with the fields of renet under the same names', async () => {
    await run('-y');
    expect(h.printed).toEqual([
      expect.objectContaining({ ...example('delete_keep'), action: 'delete', machine: 'm1' }),
    ]);
  });

  it('a mark that the server does not take is named, and the delete stays a success', async () => {
    h.markFails = {};
    await run('-y');
    expect(said()).toContain('backupsOrphanFailed');
    expect(said()).toContain('no answer of the server');
    expect(retired()).toHaveLength(1);
    expect(h.printed).toHaveLength(1);
    expect(process.exitCode ?? 0).toBe(0);
  });

  describe('an account server from before the day of the mark', () => {
    const cancels = () => h.fetched.filter((path) => path.endsWith('/orphan/cancel'));
    const NOW = '2026-12-25T20:15:00Z';

    it('that marks at once: the mark is taken back, and it is said that there is none', async () => {
      h.marksAt = [NOW, NOW];
      await run('-y');
      expect(cancels()).toHaveLength(2);
      expect(said()).toContain('backupsNotMarked');
      expect(said()).not.toContain('backupsOrphanedLater');
      expect(process.exitCode ?? 0).toBe(0);
    });

    it('that cannot take it back: said plainly, with what does', async () => {
      h.marksAt = [NOW];
      h.noCancel = true;
      await run('-y');
      expect(h.marks).toHaveLength(1);
      expect(said()).toContain('backupsMarkedTooEarly');
      expect(retired()).toHaveLength(1);
      expect(process.exitCode ?? 0).toBe(0);
    });

    it('control: an earlier mark of a new server is set anew, without a word', async () => {
      h.marksAt = [NOW];
      await run('-y');
      expect(cancels()).toHaveLength(1);
      expect(h.marks).toHaveLength(2);
      expect(said()).toContain('backupsOrphanedLater');
      expect(said()).not.toContain('older');
    });

    it('control: a delete at once is marked at once, and nothing is taken back', async () => {
      h.marksAt = [NOW];
      h.answers.repository_deleted_list = list(NOTHING_ASIDE);
      await run('--now', '-y');
      expect(cancels()).toEqual([]);
      expect(said()).toContain('backupsOrphaned:');
    });
  });

  it('an app without cloud backups is no error, and nothing is said of them', async () => {
    h.markFails = { status: 404 };
    await run('-y');
    expect(said()).not.toContain('backups');
    expect(process.exitCode ?? 0).toBe(0);
  });

  it('says when it is really over at the earliest, what stays, and at least how much', async () => {
    await run('-y');
    expect(said()).toContain('delete.kept:');
    expect(said()).toContain('"when":"2027-01-01T20:15:00Z"');
    expect(said()).toContain('keptRoomSize:{"size":"12.0 GB"}');
    expect(said()).toContain('"from":"2027-01-10","expires":"2027-04-10"');
    // Its entry is in the archive by now, so its name would not be found.
    expect(said()).toContain(`"command":"rdc backup purge --lineage ${GUID}"`);
    expect(said()).toContain('keptRoomNow:{"command":"rdc repo delete shop:latest@m1 --now"}');
    expect(said()).not.toContain('delete.completed');
    expect(said()).not.toContain('configRetained');
  });

  it.each([
    ['a person', false],
    ['an AI', true],
  ])(
    'names the way back to %s, with the tag and the machine, in words and as data',
    async (_who, agent) => {
      h.agent = agent;
      await run('-y');
      const command = 'rdc repo undelete shop:latest@m1';
      expect(said()).toMatch(/delete\.bringBack:.*rdc repo undelete shop:latest@m1/);
      expect(h.printed).toEqual([
        expect.objectContaining({
          next: expect.objectContaining({ options: [expect.objectContaining({ run: command })] }),
        }),
      ]);
    }
  );

  it('a second delete is a success with the first date and no size that nobody knows', async () => {
    h.answers.repository_delete_keep = ok(example('delete_keep-already-aside'));
    await run('-y');
    expect(said()).toContain('delete.keptAlready:');
    // The later of the two times: a machine that was off has not counted its hours yet.
    expect(said()).toContain('"when":"2027-01-03T09:15:00Z"');
    expect(said()).toContain('delete.keptRoom');
    expect(said()).not.toContain('keptRoomSize');
    expect(h.marks).toEqual([{ keptUntil: '2027-01-03T09:15:00Z' }]);
    expect(process.exitCode ?? 0).toBe(0);
  });

  it('asks a person about the week, and a no changes nothing', async () => {
    h.confirm = false;
    await run();
    expect(h.asked[0]).toContain('confirmWeek');
    expect(h.calls).toEqual([]);
    expectNothingSettled();
  });

  it('refuses --purge-backups, also as a dry run, before the machine is asked', async () => {
    await expect(run('--purge-backups', '-y')).rejects.toThrow('purgeNeedsNow');
    await expect(run('--purge-backups', '--dry-run')).rejects.toThrow('purgeNeedsNow');
    // The one that works after the delete, which moves the entry to the archive.
    await expect(run('--purge-backups', '-y')).rejects.toThrow(
      `rdc backup purge --lineage ${GUID}`
    );
    expect(h.calls).toEqual([]);
  });
});

describe('without an end of the week nothing is settled', () => {
  it.each([
    ['says nothing', ok()],
    ['has no until', ok({ ...example('delete_keep'), until: null })],
    ['has an until that is no time', ok({ ...example('delete_keep'), until: 'soon' })],
    ['is about another one', ok({ ...example('delete_keep'), guid: GUID.replace('0b', '1c') })],
  ])('when the answer %s', async (_what, answer) => {
    h.answers.repository_delete_keep = answer;
    h.answers.repository_deleted_list = list(NOTHING_ASIDE);
    await run('-y');
    expectNothingSettled();
    expect(said()).toContain('noEndOfWeek');
    expect(said()).toContain('foundNothing');
    expect(process.exitCode).toBe(1);
    expect(h.printed).toEqual([]);
  });

  it.each([
    ['that it is aside', list(example('deleted_list')), 'foundAside:'],
    ['that it cannot say', list(example('deleted_list-incomplete')), 'permission denied'],
    ['nothing at all', failed('ssh: no route to host'), 'no route to host'],
    ['that it lives', list({ ...NOTHING_ASIDE, lives: true }), 'foundLives'],
    ['not whether it lives', list({ ...NOTHING_ASIDE, lives: null }), 'services.move.noWord'],
  ])('and says what the list of the machine says: %s', async (_what, answer, found) => {
    h.answers.repository_delete_keep = ok();
    h.answers.repository_deleted_list = answer;
    await run('-y');
    expect(said()).toContain(found);
    expectNothingSettled();
  });
});

it('without an end, the machine is asked about this one, in its own datastore', async () => {
  h.mount = '/mnt/rediacc-ds/fast';
  h.answers.repository_delete_keep = ok();
  h.answers.repository_deleted_list = list(NOTHING_ASIDE);
  await run('-y');
  expect(h.lists).toEqual([{ machineName: 'm1', datastore: h.mount, repository: GUID }]);
});

describe('--purge-backups while another machine keeps an old disk of the app', () => {
  const OLD = { repositoryGuid: GUID, asideOn: 'old', asideUntil: '2099-01-01T00:00:00Z' };

  it('is refused before the machine is called, also with the machine in the name', async () => {
    h.records = [OLD];
    const purge = async (ref: string, ...more: string[]) => {
      const repo = new Command().exitOverride();
      registerRepoCreateDeleteCommands(repo);
      await repo.parseAsync(['node', 'x', 'delete', ref, '--now', '--purge-backups', ...more]);
    };
    for (const more of [['-y'], ['--dry-run']]) {
      await expect(purge('shop@m1', ...more)).rejects.toMatchObject({
        message: expect.stringMatching(/purgeKeptElsewhere.*"machine":"m1","places":"old"/),
        next: { options: [{ run: 'rdc repo deleted list' }] },
      });
    }
    expect(h.calls).toEqual([]);
    expectNothingSettled();
    // Control: its own record of this machine is no other place.
    h.records = [{ ...OLD, asideOn: 'm1' }];
    h.answers.repository_deleted_list = list(NOTHING_ASIDE);
    await purge('shop@m1', '-y');
    expect(called().at(-1)).toBe('repository_delete');
  });

  it('the mark waits for the last of the disks, and is not sent while one has no end', async () => {
    h.records = [OLD];
    h.marksAt = [OLD.asideUntil];
    await run('-y');
    expect(h.marks).toEqual([{ keptUntil: '2099-01-01T00:00:00Z' }]);
    Object.assign(h, { marks: [], records: [{ ...OLD, asideLeft: 'disk is broken' }] });
    await run('-y');
    expect(h.marks).toEqual([]);
    expect(said()).toContain('backupsBelongElsewhere:{"repository":"shop:latest","places":"old"}');
    // Control: an end before this one changes nothing.
    h.records = [{ ...OLD, asideUntil: '2026-01-01T00:00:00Z' }];
    await run('-y');
    expect(h.marks).toEqual([{ keptUntil: '2027-01-01T20:15:00Z' }]);
  });
});

describe('a delete by a script, with nobody there to approve', () => {
  const ENDED = '/account/api/v1/backups/expectations';
  const purge = `rdc backup purge --lineage ${GUID}`;
  beforeEach(() => {
    h.person = false;
    h.answers.repository_deleted_list = list(NOTHING_ASIDE);
  });

  it('keeps the backups, ends only the expectation, and ends well', async () => {
    await run('-y');
    expect(h.fetched.filter((path) => path === ENDED)).toHaveLength(1);
    expect(orphaned()).toEqual([]);
    expect(said()).toContain('backupsNeedPerson');
    expect(h.left).toEqual([]);
  });

  it.each([
    ['of a disk that is gone', true],
    ['of a disk that the machine deletes', false],
  ])(
    '%s with --purge-backups settles all of it first, and ends with what is left',
    async (_n, imageAbsent) => {
      h.resolved = { ...h.resolved, imageAbsent };
      await run('--now', '--purge-backups', '--archive-config', '-y');
      expect(h.left).toHaveLength(1);
      expect(h.left[0]).toMatchObject({
        message: expect.stringContaining(purge),
        next: { options: [{ run: purge }] },
        archived: ['shop:latest'],
        fetched: expect.arrayContaining([ENDED, expect.stringMatching(/\/retire$/)]),
      });
      expect(said()).toContain('backupsPurgeLeft');
      expect(h.fetched.filter((path) => path.endsWith('/purge'))).toEqual([]);
    }
  );

  it('with --purge-backups and no backups there is nothing left', async () => {
    Object.assign(h, { backups: 0, resolved: { ...h.resolved, imageAbsent: true } });
    await run('--purge-backups', '-y');
    expect(h.left).toEqual([]);
  });

  it.each([
    ['a fork ends its own expectation', undefined, 1],
    ['a fork that lives on another machine keeps it', 'm2', 0],
  ])('%s', async (_n, elsewhere, times) => {
    const { settleBackupsOf } = await import('../repo-delete-places.js');
    const record = { repositoryGuid: GUID, grandGuid: 'g1' };
    if (elsewhere) {
      h.others = [{ name: 'shop:t1', config: { ...record, placement: { machine: elsewhere } } }];
    }
    const about = { repository: 'shop:t1', record, machine: 'm1', purgeBackups: false };
    await settleBackupsOf({ ...about, isInUse: false });
    expect(h.fetched.filter((path) => path === ENDED)).toHaveLength(times);
  });
});

describe('--purge-backups of an app whose disk is gone', () => {
  const purge = () => run('--purge-backups', '-y');
  const isPurged = () => h.fetched.some((path) => path.endsWith(`/lineages/${GUID}`));
  beforeEach(() => {
    h.resolved.imageAbsent = true;
    h.answers.repository_deleted_list = list(NOTHING_ASIDE);
  });

  it.each([
    ['at the terminal', { agent: true }],
    ['in a served request', { served: { agent: true } }],
    ['with an approval', { served: { agent: true, proof: { sealed: true, approved: true } } }],
  ])('is refused for an AI %s, before the machine is asked', async (_where, who) => {
    Object.assign(h, who);
    await expect(purge()).rejects.toThrow('purgeAgentRefused');
    expect(h.calls).toEqual([]);
    expectNothingSettled();
  });

  it('deletes the backups for a person', async () => {
    await purge();
    expect(isPurged()).toBe(true);
  });

  it.each([
    [['/repositories/shop'], false],
    [['/repositories/shop', '/deletedRepositories'], true],
  ])('of a run with %s: %s', async (pointers, isDeleted) => {
    const target = { storeId: 's', configId: 'c', teamId: null };
    const config = {} as RdcConfig;
    const { config: sliced } = new SliceIntentRecorder(
      config,
      target,
      1,
      {} as never,
      new Set(pointers)
    );
    h.served = { agent: false, config: { config: sliced } };
    if (isDeleted) await purge();
    else await expect(purge()).rejects.toThrow('purgeNotKnown');
    expect(isPurged()).toBe(isDeleted);
  });
});

describe('a renet that does not know the week', () => {
  it.each([
    ['a failed job', unknown('repository_delete_keep')],
    ['a refused start', new Error(`Failed: ${unknown('repository_delete_keep').error}`)],
    ['its log', failed('job failed', unknown('repository_delete_keep').error)],
  ])('makes rdc refuse, and never deletes at once: said by %s', async (_what, answer) => {
    h.answers.repository_delete_keep = answer;
    await expect(run('-y')).rejects.toMatchObject({
      message: expect.stringContaining('weekUnknown'),
      exitCode: 12,
      next: { options: [{ run: 'rdc machine setup m1' }] },
    });
    expect(called()).toEqual(['repository_delete_keep']);
    expectNothingSettled();
  });

  it('refuses --now as well, since nobody can say what lies aside there', async () => {
    h.answers.repository_deleted_list = unknown('repository_deleted_list');
    await expect(run('--now', '-y')).rejects.toThrow('weekUnknown');
    expect(called()).toEqual(['repository_deleted_list']);
    expectNothingSettled();
  });
});

describe('--now', () => {
  it('deletes at once: the backups are marked, and renet is told so by name', async () => {
    h.answers.repository_deleted_list = list(NOTHING_ASIDE);
    h.answers.repository_delete = ok(
      { name: 'shop', deleted: true, now: true },
      'repository_delete'
    );
    await run('--now');
    expect(h.asked[0]).toContain('delete.confirm:');
    expect(h.calls.at(-1)).toEqual({
      functionName: 'repository_delete',
      params: { repository: 'shop:latest', now: true, expect: AS_ORIGINAL },
    });
    expect(h.marks).toEqual([undefined]);
    expect(retired()).toHaveLength(1);
    const command = `rdc repo delete shop:latest --archive-config --yes && rdc repo admin archive purge ${GUID}`;
    expect(h.printed).toEqual([
      expect.objectContaining({
        deleted: true,
        now: true,
        next: {
          summary: expect.stringContaining('eraseKey'),
          options: [expect.objectContaining({ run: command })],
        },
      }),
    ]);
    expect(said()).toContain(command);
  });

  it('ends the running week of one that lies aside already', async () => {
    h.resolved.imageAbsent = true;
    h.answers.repository_deleted_list = list(example('deleted_list'));
    h.answers.repository_delete_end = ok(example('delete_end-now'), 'repository_delete_end');
    await run('--now', '-y');
    expect(h.calls.at(-1)).toEqual({
      functionName: 'repository_delete_end',
      params: { repository: 'shop:latest', now: true },
    });
    expect(h.marks).toEqual([undefined]);
    expect(h.printed).toEqual([expect.objectContaining(example('delete_end-now'))]);
  });

  it('ends nothing of one in its place while the machine does not say which of two disks it is', async () => {
    const { deleted } = example('deleted_list') as { deleted: object[] };
    h.answers.repository_deleted_list = list({ deleted, error: null, lives: null });
    await expect(run('--now', '-y')).rejects.toThrow('services.move.noWord');
    expect(called()).toEqual(['repository_deleted_list']);
    expectNothingSettled();
  });

  it('a late settlement without an answer settles nothing while the app is in use beside an older disk', async () => {
    h.answers.repository_deleted_list = list(example('deleted_list-lives-and-aside'));
    const s = { name: 'shop:latest', machineName: 'm1', repoConfig: { repositoryGuid: GUID } };
    const how = { archiveConfig: false, purgeBackups: false, keeps: false, now: false };
    await expect(settleDelete({ ...s, ...how } as never)).rejects.toThrow('foundLives');
    expectNothingSettled();
  });

  it('the end of the week is read from its own line, the last one that has it', () => {
    const kept = example('delete_keep') as { guid: string; until: string };
    const lines = [{ ...kept, until: '2030-01-01T00:00:00Z' }, kept, { until: 'soon' }];
    const output = lines.map((line) => JSON.stringify(line)).join('\n');
    expect(readKeepAnswer(output, kept.guid)?.until).toBe(kept.until);
  });

  it('sets no mark when the machine did not do it', async () => {
    h.answers.repository_deleted_list = list(NOTHING_ASIDE);
    h.answers.repository_delete = failed('x', JSON.stringify(example('refusal')));
    await run('--now', '-y');
    expect(h.printed[0]).toMatchObject({ errors: [{ code: 'still_open' }] });
    expectNothingSettled();
  });

  it('is refused for an AI, whatever else it passes, before the machine is asked', async () => {
    h.agent = true;
    await expect(run('--now', '-y')).rejects.toThrow('nowAgentRefused');
    await expect(run('--now', '--dry-run')).rejects.toThrow('nowAgentRefused');
    expect(h.calls).toEqual([]);
  });

  it.each([
    ['a test VM', '192.168.111.12', true],
    ['a machine of a customer', '203.0.113.9', false],
    ['an address that only begins like one', '192.168.111.12.example.com', false],
  ])('of an agent at the terminal on %s (%s): allowed %s', async (_what, ip, isAllowed) => {
    h.config = { resources: { machines: { m1: { ip } } } };
    h.agent = true;
    h.answers.repository_deleted_list = list(NOTHING_ASIDE);
    const result = run('--now', '-y');
    if (isAllowed) {
      await result;
      expect(called().at(-1)).toBe('repository_delete');
      // It is allowed there, and still not offered.
      expect(said()).not.toContain('--now');
    } else {
      await expect(result).rejects.toThrow('nowAgentRefused');
      expect(h.calls).toEqual([]);
    }
    // Served, over MCP for one, it never is.
    h.calls = [];
    h.served = { agent: true };
    await expect(run('--now', '-y')).rejects.toThrow('nowAgentRefused');
    expect(h.calls).toEqual([]);
  });

  it('is let through in a served request that a person approved, and in no other', async () => {
    const proof = { sealed: true, approved: true };
    const refused = [
      { agent: true, proof },
      { proof },
      { agent: false },
      { agent: false, proof: { sealed: true, approved: false } },
      { agent: false, proof: { sealed: false, approved: true } },
    ];
    h.answers.repository_deleted_list = list(NOTHING_ASIDE);
    for (const served of refused) {
      h.served = served;
      await expect(run('--now', '-y')).rejects.toThrow('Refused');
    }
    h.served = { agent: false, proof: { sealed: true, approved: false } };
    await expect(run('--now', '-y')).rejects.toMatchObject({ code: 'PASSKEY_REQUIRED' });
    expect(h.calls).toEqual([]);
    h.served = { agent: false, proof };
    await run('--now', '-y');
    expect(called().at(-1)).toBe('repository_delete');
  });

  it('is refused in a served request, for an AI and for anybody else; its preview is not', async () => {
    h.served = { agent: true };
    await expect(run('--now', '-y')).rejects.toThrow('nowAgentRefused');
    h.served = {};
    await expect(run('--now', '-y')).rejects.toThrow('nowServedRefused');
    expect(h.calls).toEqual([]);
    await run('--now', '--dry-run');
    expect(h.printed).toEqual([expect.objectContaining({ dryRun: true, now: true })]);
  });

  it('control: an AI may delete with the week', async () => {
    h.agent = true;
    await run('-y');
    expect(called()).toEqual(['repository_delete_keep']);
    // And it is not offered the other way.
    expect(said()).not.toContain('--now');
  });

  it('settles as kept when the machine kept it all the same', async () => {
    h.answers.repository_deleted_list = list(NOTHING_ASIDE);
    h.answers.repository_delete = ok(example('delete_keep'), 'repository_delete');
    await run('--now', '-y');
    expect(said()).toContain('delete.kept:');
    expect(h.marks).toEqual([{ keptUntil: '2027-01-01T20:15:00Z' }]);
  });
});

describe('a disk that is not in its place', () => {
  beforeEach(() => {
    h.resolved.imageAbsent = true;
  });

  it('is asked for by the week again when it lies aside', async () => {
    h.answers.repository_deleted_list = list(example('deleted_list'));
    h.answers.repository_delete_keep = ok(example('delete_keep-already-aside'));
    await run('-y');
    expect(called()).toEqual(['repository_deleted_list', 'repository_delete_keep']);
    expect(h.marks).toEqual([{ keptUntil: '2027-01-03T09:15:00Z' }]);
    expect(said()).toContain('keptAlready');
  });

  it('refuses --purge-backups while it lies aside', async () => {
    h.answers.repository_deleted_list = list(example('deleted_list'));
    await expect(run('--purge-backups', '-y')).rejects.toThrow('purgeNeedsNow');
    expect(called()).toEqual(['repository_deleted_list']);
  });

  it('is gone when a complete list does not have it, and then all is settled', async () => {
    h.answers.repository_deleted_list = list(NOTHING_ASIDE);
    await run('-y');
    expect(called()).toEqual(['repository_deleted_list']);
    expect(orphaned()).toHaveLength(1);
    expect(retired()).toHaveLength(1);
  });

  it('is asked about by its GUID, in the datastore where the config has it', async () => {
    h.mount = '/mnt/rediacc-ds/fast';
    h.answers.repository_deleted_list = list(NOTHING_ASIDE);
    await run('-y');
    expect(h.lists).toEqual([{ machineName: 'm1', datastore: h.mount, repository: GUID }]);
  });

  it.each([
    ['an original', { repositoryGuid: GUID }],
    ['a copy', { repositoryGuid: GUID, grandGuid: 'g1' }],
  ])('%s that the machine has all the same is not gone', async (_what, record) => {
    h.record = record;
    h.answers.repository_deleted_list = list({ ...NOTHING_ASIDE, lives: true });
    await expect(run('-y')).rejects.toThrow('stillThere');
    h.answers.repository_deleted_list = list({ ...NOTHING_ASIDE, lives: null });
    await expect(run('-y')).rejects.toThrow(/asideUnlisted.*noWord/);
    expect(called()).toEqual(['repository_deleted_list', 'repository_deleted_list']);
    expectNothingSettled();
  });

  describe('of a copy', () => {
    const ON = 'repository_deleted_list@old';
    const [ENTRY] = example('deleted_list').deleted as object[];
    /** The note of a move of the family on the machine that it left. */
    const note = (step: string, place: string) => {
      const family = [{ guid: GUID, name: 'shop:test', place, command: null }];
      const move = { to: 'm1', step, keepSource: false, family, needs: [] };
      return list({ ...NOTHING_ASIDE, deleted: [{ ...ENTRY, guid: 'g1', move }] });
    };
    beforeEach(() => {
      h.record = { repositoryGuid: GUID, grandGuid: 'g1' };
      h.resolved.repoKey = 'app:test';
      const tags = { latest: { repositoryGuid: 'g1' }, test: { repositoryGuid: GUID } };
      h.config = {
        resources: { machines: { m1: {}, old: {} }, repositories: { app: { tags } } },
      };
      h.answers.repository_deleted_list = list(NOTHING_ASIDE);
    });

    it('is gone when no machine knows of a move that is not finished', async () => {
      await run('-y');
      expect(h.archived).toEqual(['app:test']);
      h.archived = [];
      h.answers[ON] = note('started', 'there');
      await run('-y');
      expect(h.archived).toEqual(['app:test']);
    });

    it('is not gone while the move of its family is not finished: it can lie on the old machine', async () => {
      h.answers[ON] = note('started', 'here');
      await expect(run('-y')).rejects.toMatchObject({
        message: expect.stringMatching(/copyOnItsWay.*"machine":"m1","from":"old"/),
        next: { options: [{ run: 'rdc repo migrate app --to m1' }] },
      });
      expectNothingSettled();
    });

    it.each([
      ['does not answer', failed('ssh: no route to host')],
      ['has a list that is not complete', list({ ...NOTHING_ASIDE, error: 'permission denied' })],
    ])('is not gone while another machine %s', async (_what, answer) => {
      h.answers[ON] = answer;
      await expect(run('-y')).rejects.toThrow(/copyUnknown.*"machines":"old"/);
      expectNothingSettled();
    });

    it.each([
      ['a copy', { repositoryGuid: GUID, grandGuid: 'g1' }],
      ['an original', { repositoryGuid: GUID }],
    ])(
      '%s that lives on another machine is not gone, and that one is named',
      async (_what, one) => {
        h.record = one;
        h.answers['repository_list@old'] = ok([{ name: GUID }], 'repository_list');
        await expect(run('-y')).rejects.toMatchObject({
          message: expect.stringMatching(/livesThere.*"there":"old"/),
          next: { options: [{ run: 'rdc repo delete app:test@old' }] },
        });
        expectNothingSettled();
      }
    );

    it('is not gone while another machine does not say what lives there', async () => {
      h.answers['repository_list@old'] = failed('ssh: no route to host');
      await expect(run('-y')).rejects.toThrow(/copyUnknown.*"machines":"old"/);
      expectNothingSettled();
    });

    it('that lies aside itself is not settled either', async () => {
      h.answers['repository_deleted_list@m1'] = list(example('deleted_list'));
      await expect(run('-y')).rejects.toThrow('copyAside');
      expectNothingSettled();
    });

    it('control: an original is settled although another machine is silent', async () => {
      h.record = { repositoryGuid: GUID };
      h.answers[ON] = failed('ssh: no route to host');
      h.answers['repository_list@old'] = failed('ssh: no route to host');
      await run('-y');
      expect(h.lists).toHaveLength(1);
      expect(orphaned()).toHaveLength(1);
    });
  });

  it.each([
    ['is not complete', list(example('deleted_list-incomplete')), 'permission denied'],
    ['is no list', list({ error: null }), 'badAnswer'],
    ['does not come', failed('ssh: no route to host'), 'no route to host'],
  ])('proves nothing when the list %s', async (_what, answer, reason) => {
    h.answers.repository_deleted_list = answer;
    await expect(run('-y')).rejects.toMatchObject({
      exitCode: 12,
      message: expect.stringMatching(new RegExp(`asideUnlisted.*${reason}`)),
    });
    expectNothingSettled();
  });
});

describe('a refusal of renet', () => {
  it('keeps its code and its facts, in a sentence of rdc, and says how a stopped app starts again', async () => {
    const refusal = example('refusal');
    h.answers.repository_delete_keep = failed(
      'job failed',
      `level=info\n${JSON.stringify(refusal)}\n`
    );
    await run('-y');
    expect(h.printed).toEqual([
      expect.objectContaining({
        success: false,
        data: refusal,
        errors: [
          expect.objectContaining({
            code: 'still_open',
            message: expect.stringContaining('refusal.stillOpen:{"repository":"shop:latest"'),
          }),
        ],
      }),
    ]);
    expect(said()).toContain('rdc repo up shop:latest');
    expect(process.exitCode).toBe(1);
    expectNothingSettled();
  });

  it('names a delete at once only when the disk is too full for the week, and never to an AI', async () => {
    const full = { ...example('refusal'), code: 'no_room_for_note', appStopped: false };
    h.answers.repository_delete_keep = failed('x', JSON.stringify(full));
    await run('-y');
    expect(said()).toContain('noRoomForNote:{"command":"rdc repo delete shop:latest@m1 --now"}');
    h.said = [];
    h.agent = true;
    const exit = vi.spyOn(process, 'exit').mockImplementation(() => undefined as never);
    await run('-y').catch(() => {});
    exit.mockRestore();
    expect(said()).not.toContain('--now');
  });

  it('gives an AI the code and a sentence of rdc, and none of the words of renet', async () => {
    h.served = { agent: true };
    const refusal = { ...example('refusal'), message: 'Full. Take rdc repo delete shop --now' };
    h.answers.repository_delete_keep = failed('job failed', JSON.stringify(refusal));
    await run('-y').catch(() => {});
    const { message, ...facts } = refusal;
    expect(h.printed[0]).toMatchObject({
      data: { ...facts, message: null },
      errors: [{ code: 'still_open', message: expect.stringContaining('refusal.stillOpen') }],
    });
    expect(JSON.stringify(h.printed) + said()).not.toContain('Full.');
    expect(JSON.stringify(h.printed) + said()).not.toContain('--now');
  });

  it('has a sentence for each code of this renet, with the end and the machine it went to', async () => {
    h.answers.repository_delete_keep = failed(
      'x',
      JSON.stringify(example('refusal-already-aside'))
    );
    await run('-y');
    expect(h.printed[0]).toMatchObject({
      errors: [
        {
          message: expect.stringMatching(/alreadyAside.*"when":"2027-01-01T20:15:00Z","to":"box2"/),
        },
      ],
    });
  });

  it('shows the words of the machine for a code that it does not know, and to an AI only the code', async () => {
    const later = { ...example('refusal'), code: 'of_a_later_renet', message: 'words of renet' };
    h.answers.repository_delete_keep = failed('x', JSON.stringify(later));
    await run('-y');
    expect(h.printed[0]).toMatchObject({ errors: [{ message: 'words of renet' }] });
    Object.assign(h, { served: { agent: true }, printed: [], said: [] });
    await run('-y').catch(() => {});
    expect(JSON.stringify(h.printed) + said()).toContain('refusedForAi');
    expect(JSON.stringify(h.printed) + said()).not.toContain('words of renet');
  });

  it('says which ports stay reserved, to a person and to an AI, and gives them as data', async () => {
    const ports = {
      reservedPorts: [{ port: 25, protocol: 'tcp' }],
      reservedPortsText: 'Port 25 (tcp) stays reserved for shop.',
    };
    h.answers.repository_delete_keep = ok({ ...example('delete_keep'), ...ports });
    for (const agent of [false, true]) {
      Object.assign(h, { agent, said: [], printed: [] });
      await run('-y');
      expect(said()).toContain(ports.reservedPortsText);
      expect(h.printed).toEqual([expect.objectContaining(ports)]);
    }
    // Control: a machine without any, or one that does not say, adds no line.
    h.said = [];
    h.answers.repository_delete_keep = ok({ ...example('delete_keep'), reservedPortsText: null });
    await run('-y');
    expect(said()).not.toMatch(/reserved|null|undefined/);
  });

  it('is loud when the machine does not count the week, in its words to a person only', async () => {
    h.answers.repository_delete_keep = ok(example('delete_keep-not-counted'));
    await run('-y');
    expect(said()).toContain(String(example('delete_keep-not-counted').problemText));
    h.said = [];
    h.agent = true;
    await run('-y');
    expect(said()).toContain('delete.keptProblem');
    expect(said() + JSON.stringify(h.printed.at(-1))).not.toContain('--now');
    expect(h.printed.at(-1)).toMatchObject({ problem: 'not_counted', problemText: null });
  });

  it('says nothing of a stop that did not happen', async () => {
    h.answers.repository_delete_keep = failed('x', JSON.stringify(example('refusal-not-over')));
    await run('-y');
    expect(h.printed[0]).toMatchObject({ errors: [{ code: 'not_over' }] });
    expect(said()).not.toContain('appStopped');
    expect(said()).not.toContain('--now');
  });

  it('control: a failure of another kind is shown as before', async () => {
    h.answers.repository_delete_keep = failed('disk is broken');
    await run('-y');
    expect(h.printed[0]).toMatchObject({
      data: null,
      errors: [{ code: 'LOCAL_EXECUTION_FAILED', message: 'disk is broken' }],
    });
  });
});

describe('a config that takes the repository for something else than the machine', () => {
  const tty = process.stdin.isTTY;
  afterEach(() => {
    process.stdin.isTTY = tty;
  });
  const OTHER_NAME = {
    ...{ code: 'kept_as_another_name', message: 'words of renet', guid: GUID },
    ...{ name: 'shop:latest', app: 'g1', kept_as: 'app:pre-promote-1', at: '2026-12-20T10:00:00Z' },
  };
  const FORK = { repositoryGuid: GUID, grandGuid: 'g1', parentGuid: 'g1' };
  const NOT_AS_EXPECTED = { ...example('refusal-not-as-expected'), guid: GUID };
  const expectOf = () => h.calls.map((c) => JSON.parse(String(c.params.expect)));

  it('says of a fork what it is a fork of', async () => {
    h.record = FORK;
    await run('-y');
    expect(called()).toEqual(['repository_delete']);
    expect(expectOf()).toEqual([{ name: 'shop:latest', lineage: 'fork', grand: 'g1' }]);
    expect(h.archived).toEqual(['shop:latest']);
  });

  it('is refused, settles nothing, and a person hears how to correct the config', async () => {
    h.answers.repository_delete_keep = failed('x', JSON.stringify(NOT_AS_EXPECTED));
    await run('-y');
    expect(h.printed[0]).toMatchObject({
      errors: [
        { code: 'not_as_expected', message: expect.stringContaining('refusal.notAsExpected') },
      ],
    });
    expect(said()).toContain('delete.configIsOld:');
    expect(said()).toContain('rdc repo policy set shop:latest --lineage');
    expect(process.exitCode).toBe(1);
    expectNothingSettled();
  });

  it('a delete at once says it in words alone, and the question for it brings the code', async () => {
    h.record = FORK;
    h.answers.repository_delete = failed(`${GUID} is a fork here, but an app of its own there`);
    h.answers.repository_delete_check = failed('x', JSON.stringify(NOT_AS_EXPECTED));
    await run('-y');
    expect(called()).toEqual(['repository_delete', 'repository_delete_check']);
    expect(h.printed[0]).toMatchObject({ errors: [{ code: 'not_as_expected' }] });
    expectNothingSettled();
  });

  it('control: another failure of it keeps its own words, whatever the question says', async () => {
    h.record = FORK;
    h.answers.repository_delete_check = failed('x', JSON.stringify(example('refusal')));
    h.answers.repository_delete = failed(`${GUID}: disk is broken`);
    await run('-y');
    h.answers.repository_delete = failed('no route to host');
    await run('-y');
    expect(called().filter((one) => one === 'repository_delete_check')).toHaveLength(1);
    expect(h.printed).toMatchObject([
      { errors: [{ message: `${GUID}: disk is broken` }] },
      { errors: [{ message: 'no route to host' }] },
    ]);
    expectNothingSettled();
  });

  it('an AI is sent to a person, and hears no command, no GUID to delete and no word of renet', async () => {
    h.served = { agent: true };
    for (const refusal of [NOT_AS_EXPECTED, OTHER_NAME]) {
      Object.assign(h, { said: [], printed: [] });
      h.answers.repository_delete_keep = failed('x', JSON.stringify(refusal));
      await run('-y').catch(() => {});
      expect(said()).toContain('delete.configIsOldForAi');
      const texts = said() + JSON.stringify(h.printed[0].errors);
      expect(texts).not.toMatch(/rdc |--now|words of renet/);
      expect(texts).not.toContain(GUID);
    }
    expect(h.asked).toEqual([]);
    expectNothingSettled();
  });

  it('data under another name go only after a second yes at a terminal, which goes along', async () => {
    process.stdin.isTTY = true;
    vi.spyOn(machine, 'execute').mockImplementationOnce(({ functionName, params }) => {
      h.calls.push({ functionName, params });
      return Promise.resolve(failed('x', JSON.stringify(OTHER_NAME)));
    });
    await run();
    expect(h.asked).toEqual([
      expect.stringContaining('delete.confirmWeek'),
      expect.stringMatching(/expected\.otherName.*"app":"app:latest","keptAs":"app:pre-promote-1"/),
    ]);
    expect(expectOf()).toEqual([
      { name: 'shop:latest', lineage: 'original' },
      { name: 'shop:latest', lineage: 'original', by: 'person' },
    ]);
    expect(h.archived).toEqual(['shop:latest']);
  });

  it('without a terminal, or with -y, nobody is asked and nothing is settled', async () => {
    h.answers.repository_delete_keep = failed('x', JSON.stringify(OTHER_NAME));
    process.stdin.isTTY = false;
    await run();
    expect(h.asked).toHaveLength(1);
    await run('-y');
    expect(called()).toEqual(['repository_delete_keep', 'repository_delete_keep']);
    expect(h.printed[0]).toMatchObject({ errors: [{ code: 'kept_as_another_name' }] });
    expectNothingSettled();
  });

  it('the end of a running week says nothing of it: only the deleted one lies there', async () => {
    h.resolved.imageAbsent = true;
    h.answers.repository_deleted_list = list(example('deleted_list'));
    h.answers.repository_delete_end = ok(example('delete_end-now'), 'repository_delete_end');
    await run('--now', '-y');
    expect(h.calls.at(-1)?.params).not.toHaveProperty('expect');
  });
});

describe('a copy goes at once, as ever', () => {
  beforeEach(() => {
    h.record = { repositoryGuid: GUID, grandGuid: 'g1' };
  });

  it('with the old call, no question for the list, and --now changes nothing', async () => {
    for (const flags of [['-y'], ['--now', '-y']]) {
      h.calls = [];
      await run(...flags);
      expect(h.calls).toEqual([
        {
          functionName: 'repository_delete',
          params: { repository: 'shop:latest', expect: expects({}) },
        },
      ]);
    }
    expect(h.archived).toEqual(['shop:latest', 'shop:latest']);
    expect(orphaned()).toEqual([]);
  });

  it('is settled by a success in words alone: a delete at once gives no JSON unless it is asked for it', async () => {
    const said = 'Repository deleted successfully';
    h.answers.repository_delete = { ...ok(undefined, 'repository_delete'), stdout: said };
    await run('-y');
    expect(called()).toEqual(['repository_delete']);
    expect(h.archived).toEqual(['shop:latest']);
  });

  it('an AI may do so', async () => {
    h.agent = true;
    await run('--now', '-y');
    expect(called()).toEqual(['repository_delete']);
  });

  it('that renet sees as an original is kept, and its record says so', async () => {
    h.answers.repository_delete = ok(example('delete_keep'), 'repository_delete');
    await run('-y');
    expect(h.aside).toMatchObject({ asideOn: 'm1' });
    expect(said()).toContain('delete.kept:');
  });
});

/** An app that an older rdc restored names the app it came from, like a copy, and is an original. */
describe('a record whose app is not in this config', () => {
  const copy = { ...example('refusal'), code: 'is_a_copy', appStopped: false };
  beforeEach(() => {
    h.record = { repositoryGuid: GUID, grandGuid: 'gone' };
    h.answers.repository_deleted_list = list(NOTHING_ASIDE);
  });

  it('gets the week, since renet has no proof of a copy', async () => {
    await run('-y');
    expect(called()).toEqual(['repository_delete_keep']);
    expect(said()).toContain('delete.kept:');
    // Its backups lie with those of the other app, which a mark would hit.
    expect(orphaned()).toEqual([]);
  });

  it('is not deleted by a renet that does not know the week', async () => {
    h.answers.repository_delete_keep = unknown('repository_delete_keep');
    await expect(run('-y')).rejects.toThrow('weekUnknown');
    expect(called()).toEqual(['repository_delete_keep']);
    expectNothingSettled();
  });

  it('goes at once when renet has the proof that it is a copy, and says so by itself', async () => {
    h.answers.repository_delete_keep = failed('x', JSON.stringify(copy));
    await run('-y');
    expect(h.calls.map((c) => [c.functionName, c.params.now])).toEqual([
      ['repository_delete_keep', undefined],
      ['repository_delete', undefined],
    ]);
    expect(h.archived).toEqual(['shop:latest']);
    expect(process.exitCode ?? 0).toBe(0);
  });

  it('control: any other refusal is none of these, and an original is no copy whatever renet says', async () => {
    h.answers.repository_delete_keep = failed('x', JSON.stringify({ ...copy, code: 'busy' }));
    await run('-y');
    h.record = { repositoryGuid: GUID };
    h.answers.repository_delete_keep = failed('x', JSON.stringify(copy));
    await run('-y');
    expect(called()).toEqual(['repository_delete_keep', 'repository_delete_keep']);
    expectNothingSettled();
  });

  it.each([
    ['a person', false],
    ['an AI', true],
  ])(
    'an app by the config and a copy by the machine: %s hears that the two disagree',
    async (_who, agent) => {
      h.record = { repositoryGuid: GUID };
      h.agent = agent;
      h.answers.repository_delete_keep = failed('x', JSON.stringify(copy));
      await run('-y').catch(() => {});
      const heard = said() + JSON.stringify(h.printed);
      expect(heard).toContain('delete.copyOrApp');
      // Whether it is an app is for a person to say, and it opens its network.
      expect(heard.includes('rdc repo policy set shop:latest --lineage original')).toBe(!agent);
      expect(called()).toEqual(['repository_delete_keep']);
      expectNothingSettled();
    }
  );

  it('a dry run says that nobody knows, and --now stays a word of a person', async () => {
    await run('--dry-run');
    expect(h.printed).toEqual([expect.objectContaining({ dryRun: true, now: null })]);
    h.agent = true;
    await expect(run('--now', '-y')).rejects.toThrow('nowAgentRefused');
  });
});
