/**
 * The commands that delete backups by hand, or keep them for a shorter time, when the account server asks for the passkey
 * (PLAN-own-storage-cleanup CU4): the step it names is raised, the link is printed, and the same request goes out once more
 * with the receipt. rdc asks no question of its own for these commands, and the push of a backup run waits for nobody.
 */
import type { RaiseActionRequest } from '@rediacc/shared/approval';
import { backupDeleteStep } from '@rediacc/shared/approval';
import { getCommand } from '@rediacc/shared/cli-contract';
import { approvalChallenge, newApprovalNonce, toBase64Url } from '@rediacc/shared/config-crypto';
import { Command } from 'commander';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

interface Options {
  method?: string;
  body?: unknown;
  headers?: Record<string, string>;
}
const LINEAGE = '11111111-1111-4111-8111-111111111111';
const state = vi.hoisted(() => ({
  calls: [] as { path: string; options: Options }[],
  raised: [] as unknown[],
  answers: [] as ((raised: unknown) => Promise<unknown>)[],
  retryRefusal: null as { code: string; reason?: string } | null,
  answer: {} as unknown,
  agent: false,
  person: true,
  marks: [] as string[],
  backups: 3,
  ended: [] as unknown[],
  endRefusal: null as object | null,
  /** The server-info of the account server; null when it cannot be read. */
  info: { asksPasskeyForBackupDeletes: true } as object | null,
  infoOf: [] as string[],
  archived: [] as object[],
}));
const fetchMock = vi.hoisted(() => vi.fn());
vi.mock('../../services/account/account-client.js', () => ({
  accountServerFetch: fetchMock,
  fetchServerInfo: (url: string) => {
    state.infoOf.push(url);
    return state.info ? Promise.resolve(state.info) : Promise.reject(new Error('unreachable'));
  },
}));
vi.mock('../../services/account/subscription-auth.js', async (original) => ({
  ...(await original<object>()),
  getSubscriptionTokenState: () => ({
    kind: 'ready',
    token: { token: 't' },
    serverUrl: 'https://a',
  }),
}));
vi.mock('../../services/policy/lineage-owner.js', () => ({ assertAgentMayTakeBackups: vi.fn() }));
vi.mock('../../utils/agent-guard.js', async (original) => ({
  ...(await original<object>()),
  isAgentEnvironment: () => state.agent,
}));
vi.mock('../../utils/person-here.js', () => ({ personIsHere: () => state.person }));
vi.mock('../../services/backup/open-mark-cancels.js', () => ({ dropOpenCancel: vi.fn() }));
vi.mock('../../utils/errors.js', async (original) => ({
  ...(await original<object>()),
  getOutputFormat: () => 'table',
  handleError: (error: unknown) => {
    throw error;
  },
}));
const out = vi.hoisted(() => ({ info: vi.fn(), success: vi.fn(), warn: vi.fn(), print: vi.fn() }));
vi.mock('../../services/core/output.js', () => ({ outputService: { ...out, format: vi.fn() } }));
vi.mock('../backup-storage-browse.js', () => ({
  resolveLineage: () => Promise.resolve(LINEAGE),
  lineageOf: () => LINEAGE,
}));
vi.mock('../backup-named.js', async (original) => ({
  ...(await original<object>()),
  assertNamesTheApp: () => Promise.resolve(),
}));
vi.mock('../../services/backup/backup-lines.js', async (original) => ({
  ...(await original<object>()),
  ownerOfSnapshot: () => Promise.resolve('own'),
}));
vi.mock('../one-original.js', () => ({ assertOneOriginal: () => Promise.resolve() }));
vi.mock('../../utils/repo-ref-local.js', () => ({
  resolveRepoRefLocal: () => Promise.resolve({ repoKey: 'shop:latest' }),
}));
const strategy = vi.hoisted(() => ({ schedule: '0 3 * * *', retention: { keepLast: 2 } }));
vi.mock('../../services/config/config-resources.js', () => ({
  configService: {
    getRepository: () => Promise.resolve({ repositoryGuid: LINEAGE }),
    getRepositoryGuidMap: () => Promise.resolve({}),
    listRepositories: () => Promise.resolve([]),
    listArchivedRepositories: () => Promise.resolve(state.archived),
    getBackupStrategy: () => Promise.resolve(strategy),
    getCurrent: () =>
      Promise.resolve({
        resources: {
          machines: { m1: {} },
          repositories: {
            shop: {
              grand: 'latest',
              placement: { machine: 'm1' },
              tags: { latest: { repositoryGuid: LINEAGE } },
            },
          },
          backupStrategies: { s: strategy },
        },
      }),
  },
}));

const { registerBackupSnapshots, registerBackupRetention } = await import(
  '../backup-retention-commands.js'
);
const { registerBackupImmutability } = await import('../backup-immutability.js');
const { purgeLineageRounds } = await import('../backup-purge.js');
const { settleCloudBackups } = await import('../repo-delete-settle.js');
const { settleBackupsOf } = await import('../repo-delete-places.js');
const { applyRetentionNow } = await import('../backup-strategy-apply.js');
const { pushStrategyRetention } = await import('../../services/backup/backup-retention.js');
const { setDeleteApprovalSeam } = await import('../../services/account/delete-approval.js');
const policy = await import('../../utils/command-policy.js');

const refusal = (code: string, details: object) =>
  Object.assign(new Error('needs an approval with a passkey'), { status: 403, code, details });

const written: string[] = [];
let restore: () => void;

async function receiptFor(raised: RaiseActionRequest) {
  const digest = raised.stepDigest;
  const nonce = newApprovalNonce();
  const challenge = toBase64Url(await approvalChallenge(digest, nonce));
  const clientDataJSON = toBase64Url(new TextEncoder().encode(JSON.stringify({ challenge })));
  return {
    requestId: 'req-1',
    digest,
    userId: 'user-1',
    requesterId: raised.requesterId,
    nonce,
    assertion: { id: 'c', response: { clientDataJSON, authenticatorData: 'AA', signature: 'AA' } },
    expiresAt: Date.now() + 120_000,
  };
}

function raise(body: unknown) {
  state.raised.push(body);
  const expiresAt = new Date(Date.now() + 600_000).toISOString();
  const request = { id: 'req-1', matchCode: 'AB-12', expiresAt };
  return { request, approveUrl: 'https://portal.example/account/approve/req-1' };
}

/** What the account answers without a receipt: the reads, and the way back of a mark. */
function answerWithoutReceipt(path: string, options: Options): object | undefined {
  if (path.includes('/manifests')) return { manifests: [], total: state.backups };
  if (path.endsWith('/orphan/cancel')) return {};
  if (path.endsWith('/backups/expectations')) {
    state.ended.push(options.body);
    if (state.endRefusal) throw Object.assign(new Error('not now'), state.endRefusal);
    return { ended: 1 };
  }
  return options.method === undefined ? { policies: [], immutableDays: 7 } : undefined;
}

async function refuseWithoutReceipt({ headers }: Options): Promise<void> {
  if (headers?.['X-Console-Receipt'] === undefined) {
    const slots = { subscription: 'sub-1', lineage: LINEAGE };
    const asked = await backupDeleteStep('account backup purge', slots);
    throw refusal('BACKUP_DELETE_APPROVAL_REQUIRED', asked);
  }
  if (state.retryRefusal) throw refusal(state.retryRefusal.code, state.retryRefusal);
}

const nextMark = () => ({
  orphanedAt: state.marks.shift() ?? '2027-01-10T00:00:00Z',
  orphanExpiresAt: '2027-04-10T00:00:00Z',
});

beforeEach(() => {
  Object.assign(state, {
    calls: [],
    raised: [],
    retryRefusal: null,
    answer: { deleted: ['s1'], policies: [], immutableDays: 3, pendingDays: null, done: true },
    agent: false,
    person: true,
    marks: [],
    backups: 3,
    ended: [],
    endRefusal: null,
    info: { asksPasskeyForBackupDeletes: true },
    infoOf: [],
    archived: [],
  });
  state.answers = [
    () => Promise.resolve({ status: 'pending' }),
    async (raised) => ({
      status: 'consumed',
      receipt: await receiptFor(raised as RaiseActionRequest),
    }),
  ];
  written.length = 0;
  vi.clearAllMocks();
  fetchMock.mockImplementation(async (path: string, options: Options = {}) => {
    state.calls.push({ path, options });
    if (path.endsWith('/poll')) return state.answers.shift()?.(state.raised[0]);
    if (path.endsWith('/action-requests')) return raise(options.body);
    const read = answerWithoutReceipt(path, options);
    if (read) return read;
    await refuseWithoutReceipt(options);
    return path.endsWith('/orphan') ? nextMark() : state.answer;
  });
  const previous = setDeleteApprovalSeam({
    write: (line) => written.push(line),
    qr: () => [],
    sleep: () => Promise.resolve(),
    now: () => Date.now(),
  });
  restore = () => setDeleteApprovalSeam(previous);
});
afterEach(() => restore());

function run(...args: string[]) {
  const backup = new Command('backup').exitOverride();
  registerBackupSnapshots(backup);
  registerBackupRetention(backup);
  registerBackupImmutability(backup);
  return backup.parseAsync(args, { from: 'user' });
}

/** The requests that change backups, not the raise, the polls, the reads and the end of an expectation. */
const changes = () =>
  state.calls.filter(
    ({ path, options }) =>
      options.method && !path.includes('/action-requests') && !path.endsWith('/expectations')
  );

const COMMANDS: [string, () => Promise<unknown>][] = [
  ['the snapshot delete', () => run('snapshots', 'delete', 'shop', 's1')],
  ['the retention set', () => run('retention', 'set', 'shop', '--keep-last', '1')],
  ['the retention clear', () => run('retention', 'clear', 'shop')],
  ['the shorter window', () => run('immutability', 'set', '3')],
  ['the purge', () => purgeLineageRounds('shop', LINEAGE, String)],
  ['the retention of a strategy', () => applyRetentionNow('s')],
];

describe('a delete of backups that the account asks a passkey for', () => {
  it.each(COMMANDS)('%s waits for the person and repeats the same request once', async (_n, go) => {
    await go();
    const [first, second, ...more] = changes();
    expect(more).toEqual([]);
    expect(second.path).toBe(first.path);
    expect(second.options.method).toBe(first.options.method);
    expect(second.options.body).toEqual(first.options.body);
    const header = second.options.headers?.['X-Console-Receipt'] ?? '';
    const sent = JSON.parse(Buffer.from(header, 'base64url').toString()) as object;
    expect(sent).toMatchObject({ requestId: 'req-1' });
    expect(state.raised).toHaveLength(1);
    // The link and the code are printed once, and the receipt never.
    const text = written.join('\n');
    expect(text.split('https://portal.example/account/approve/req-1')).toHaveLength(2);
    expect(text).toContain('AB-12');
    expect(text).not.toContain(header);
  });

  it.each(COMMANDS)('%s ends with an error when the person declines', async (_n, go) => {
    state.answers = [() => Promise.resolve({ status: 'declined' })];
    await expect(go()).rejects.toMatchObject({
      exitCode: expect.any(Number),
      message: 'The approver declined this command; it did not run.',
    });
    expect(changes()).toHaveLength(1);
  });

  it('ends with an error when nobody answers in time', async () => {
    state.answers = [() => Promise.resolve({ status: 'expired' })];
    const gone = run('snapshots', 'delete', 'shop', 's1');
    await expect(gone).rejects.toThrow('The approval request expired unanswered.');
    expect(changes()).toHaveLength(1);
  });

  it.each([
    ['BACKUP_DELETE_APPROVAL_REFUSED', 'consumed'],
    ['BACKUP_DELETE_APPROVAL_REQUIRED', 'missing'],
  ])(
    'ends with an error when the receipt is not taken (%s), and asks no second time',
    async (code, reason) => {
      state.retryRefusal = { code, reason };
      const gone = run('snapshots', 'delete', 'shop', 's1');
      await expect(gone).rejects.toThrow(`does not admit this command (${reason})`);
      expect(changes()).toHaveLength(2);
      expect(state.raised).toHaveLength(1);
    }
  );

  it('raises the step the server named and nothing beside it', async () => {
    await run('snapshots', 'delete', 'shop', 's1');
    const asked = await backupDeleteStep('account backup purge', {
      subscription: 'sub-1',
      lineage: LINEAGE,
    });
    expect(state.raised[0]).toMatchObject({
      ...asked,
      summary: { machine: null, repo: null, grand: false },
    });
  });

  it('raises no step that is no delete of backups', async () => {
    fetchMock.mockImplementation((path: string, options: Options = {}) => {
      state.calls.push({ path, options });
      const step = { pathKey: 'vault rotate-key', params: {}, positionals: {} };
      const details = { step, stepDigest: 'x' };
      return Promise.reject(refusal('BACKUP_DELETE_APPROVAL_REQUIRED', details));
    });
    await expect(run('snapshots', 'delete', 'shop', 's1')).rejects.toThrow('passkey');
    expect(state.calls).toHaveLength(1);
  });

  it('gives an agent the link and an answer, never the receipt', async () => {
    state.agent = true;
    await run('snapshots', 'delete', 'shop', 's1');
    const said = JSON.stringify([written, out.info.mock.calls, out.success.mock.calls]);
    expect(said).toContain('/account/approve/req-1');
    expect(said).not.toContain('challenge');
  });
});

describe('the backups of an app that is deleted', () => {
  const RECORD = { repositoryGuid: LINEAGE };
  const UNTIL = '2027-01-05T00:00:00Z';
  const settle = (purge: boolean, until?: string) =>
    settleCloudBackups('shop', RECORD, purge, until);
  const warned = () => out.warn.mock.calls.join('\n');

  it.each([
    ['the mark', false, undefined],
    ['the mark for later', false, UNTIL],
    ['the purge', true, undefined],
  ])('%s asks a person once', async (_n, purge, until) => {
    await settle(purge, until);
    expect(changes()).toHaveLength(2);
    expect(state.raised).toHaveLength(1);
  });

  it('asks once also where the mark is sent twice', async () => {
    state.marks = ['2026-12-28T00:00:00Z'];
    await settle(false, UNTIL);
    expect(state.raised).toHaveLength(1);
  });

  it.each([
    ['no mark', false, undefined],
    ['no mark for later', false, UNTIL],
    ['no purge', true, undefined],
  ])('without a person: %s, no wait, and the command is named', async (_n, purge, until) => {
    state.person = false;
    await settle(purge, until);
    expect(changes()).toEqual([]);
    expect(state.raised).toEqual([]);
    expect(warned()).toMatch(/cloud backups of "shop" stay/);
    expect(warned()).toContain('rdc backup purge');
    expect(state.ended).toEqual([{ deletedRepository: LINEAGE }]);
  });

  it('a purge without a person says that the app is deleted, and names the command by the id', async () => {
    state.person = false;
    await settle(true);
    expect(warned()).toContain('"shop" is deleted');
    expect(warned()).toContain(`rdc backup purge --lineage ${LINEAGE}`);
  });

  it('without a person and without backups nothing is said', async () => {
    Object.assign(state, { person: false, backups: 0 });
    state.endRefusal = { status: 404, code: 'BACKUP_EXPECTATION_UNKNOWN' };
    await settle(false);
    expect(warned()).toBe('');
  });

  it('a server that was not told is named, and the delete goes on', async () => {
    state.person = false;
    state.endRefusal = { status: 403, code: 'INSUFFICIENT_ORG_ROLE' };
    await settle(false);
    expect(warned()).toMatch(/not told that no new backups of "shop" are due \(not now\)/);
    expect(warned()).toContain('rdc backup purge');
  });

  it('a person who approves ends nothing beside the mark, which does it', async () => {
    await settle(false);
    expect(state.ended).toEqual([]);
  });

  it.each([false, true])('a decline does not fail the delete (purge %s)', async (purge) => {
    state.answers = [() => Promise.resolve({ status: 'declined' })];
    await settle(purge);
    expect(state.ended).toEqual([{ deletedRepository: LINEAGE }]);
    expect(warned()).toContain('declined');
    expect(warned()).toContain('rdc backup purge');
  });
});

describe('an app whose backups are stored under another app', () => {
  const GUEST = '22222222-2222-4222-8222-222222222222';
  const about = {
    repository: 'shop2',
    record: { repositoryGuid: GUEST, grandGuid: LINEAGE },
    machine: 'm1',
    purgeBackups: false,
    isInUse: false,
  };

  it('a person who deletes it ends what is expected of it, and nothing else', async () => {
    await settleBackupsOf(about);
    expect(state.ended).toEqual([{ deletedRepository: GUEST }]);
    expect(changes()).toEqual([]);
    expect(state.raised).toEqual([]);
  });

  it('nothing ends while a machine still has a disk of it', async () => {
    state.archived = [{ repositoryGuid: GUEST, asideOn: 'm2' }];
    await settleBackupsOf(about);
    expect(state.ended).toEqual([]);
  });
});

describe('a rule for several apps', () => {
  it('says before the first link that each one is asked for', async () => {
    const { sendRule } = await import('../../services/backup/backup-retention.js');
    state.answers.push(...state.answers);
    await sendRule({ keepLast: 1 }, [LINEAGE, LINEAGE], {} as never, true);
    expect(state.raised).toHaveLength(2);
    const said = written.join('\n');
    expect(said.split('once for each of the 2 apps')).toHaveLength(2);
    expect(said.indexOf('once for each')).toBeLessThan(said.indexOf('/approve/'));
  });
});

describe('the push of a backup run', () => {
  it('raises nothing, waits for nobody and hands the refusal back', async () => {
    const push = pushStrategyRetention(strategy, { name: 's', overwrite: false, isRun: true });
    await expect(push).rejects.toThrow('needs an approval with a passkey');
    expect(state.raised).toEqual([]);
    expect(changes()).toHaveLength(1);
  });
});

describe('the question of rdc itself', () => {
  const judged = { principal: { kind: 'human' }, policy: null, tap: { requesterId: 'device-1' } };
  const enforce = (pathKey: string) =>
    policy.enforceTap(judged as never, getCommand(pathKey), { params: {}, positionals: {} });
  let restoreTerminal: () => boolean;
  beforeEach(() => {
    restoreTerminal = policy.setPersonAtTerminal(() => false);
  });
  afterEach(() => {
    policy.setPersonAtTerminal(restoreTerminal);
  });

  const DELETES = [
    'backup purge',
    'backup snapshots delete',
    'backup retention set',
    'backup retention clear',
    'backup immutability set',
  ] as const;
  it.each(DELETES)(
    'is left out for %s, also in a script, since the account asks',
    async (pathKey) => {
      await expect(enforce(pathKey)).resolves.toBeNull();
      expect(state.infoOf).toEqual(['https://a']);
    }
  );

  describe.each([
    ['says nothing of it, as an older one', { apiVersion: 1 }],
    ['says that it does not ask', { asksPasskeyForBackupDeletes: false }],
    ['cannot be read', null],
  ])('where the server %s', (_n, info) => {
    beforeEach(() => {
      state.info = info;
    });
    it.each(DELETES)('stays for %s', async (pathKey) => {
      await expect(enforce(pathKey)).rejects.toThrow('asks for a passkey');
    });
    it('stays also where the session cannot be opened', async () => {
      const unjudged = { unjudged: true, error: new Error('no session'), adapter: null };
      const run = { params: {}, positionals: {} };
      const refused = policy.enforceTap(unjudged as never, getCommand('backup purge'), run);
      await expect(refused).rejects.toMatchObject({ details: ['APPROVAL_TAP_UNAVAILABLE'] });
    });
  });

  it('stays for a delete that the account does not ask about, whatever the server says', async () => {
    await expect(enforce('repo delete')).rejects.toThrow('asks for a passkey');
    expect(state.infoOf).toEqual([]);
  });
});
