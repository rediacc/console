/**
 * `repo admin archive purge`: the name used to be taken and ignored, so a purge of one archived repository deleted
 * every archived record with its disk key. These pin that a name deletes exactly its record, that nothing is deleted
 * without a name or `--all`, what the question says is lost, and that an agent is refused.
 */
import { WK_ACCOUNT_DEV_PORT } from '@rediacc/shared/config/well-known.generated';
import { Command } from 'commander';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const SHOP = '260f0a05-1111-4222-8333-444455556666';
const SHOP_OLD = 'b9521afd-0cbd-4481-92ed-f798268a69dd';
const BLOG = 'e9304ffc-0c96-47f2-a2fb-6076c1df6f52';

interface Row {
  repositoryGuid: string;
  name: string;
  tag: string;
  credential: string;
  deletedAt: string;
}

const mocks = vi.hoisted(() => ({
  archive: [] as Row[],
  live: {} as Record<string, unknown>,
  state: {} as Record<string, unknown>,
  agent: false,
  answer: true,
  typed: '3',
  stored: { is: 'none' } as object,
  config: {} as { account?: object; machines?: object },
  questions: [] as string[],
  said: [] as string[],
  quiet: false,
  /** What was said when the question came, and what another device archives at that moment. */
  saidBefore: [] as string[],
  meanwhile: [] as object[],
}));

vi.mock('../../adapters/config-file-storage.js', () => ({ configFileStorage: {} }));
vi.mock('../../services/config/config-base.js', () => ({
  ConfigServiceBase: class {
    requireSelfHosted() {}
    getEffectiveConfigName() {
      return 'test';
    }
    getCurrent() {
      // A machine that keeps no deleted disk and has nothing living, so nothing holds a key back.
      const { account, machines = { m1: {} } } = mocks.config;
      const resources = { machines };
      return Promise.resolve({ version: 1, state: mocks.state, resources, account });
    }
    getResourceState() {
      return Promise.resolve({
        getRepositories: () => mocks.live,
        getDeletedRepositories: () => mocks.archive,
        setDeletedRepositories: (next: Row[]) => {
          mocks.archive = next;
          return Promise.resolve();
        },
      });
    }
  },
}));
vi.mock('../../services/repo/deleted-week.js', async (orig) => ({
  ...(await orig<object>()),
  listDeleted: () => Promise.resolve({ deleted: [], error: null }),
}));
vi.mock('../../services/repo/repo-mount-check.js', () => ({
  listRepoGuids: () => Promise.resolve(new Set()),
}));
// What the storage says: repo-archive-backups.test.ts.
vi.mock('../repo-archive-backups.js', () => ({
  storedBackupsOf: () => Promise.resolve(mocks.stored),
}));
vi.mock('../../utils/agent-guard.js', () => ({ isAgentEnvironment: () => mocks.agent }));
vi.mock('../../utils/prompt.js', () => ({
  askConfirm: (question: string) => {
    mocks.questions.push(question);
    return Promise.resolve(mocks.answer);
  },
  askTyped: (question: string) => {
    mocks.questions.push(question);
    mocks.saidBefore = [...mocks.said];
    mocks.archive = [...mocks.archive, ...(mocks.meanwhile as Row[])];
    return Promise.resolve(mocks.typed);
  },
}));
vi.mock('../../utils/errors.js', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../utils/errors.js')>()),
  handleError: (error: unknown) => {
    throw error;
  },
}));
vi.mock('../../services/core/output.js', () => {
  // As the real one: `--quiet` hides everything but a report.
  const say = (text: string) => void (mocks.quiet || mocks.said.push(text));
  return {
    outputService: {
      ...{ info: say, success: say, warn: say },
      report: (text: string) => void mocks.said.push(text),
      print: () => undefined,
    },
  };
});

const { createRepoAdminCommand } = await import('../repo-admin.js');

const row = (guid: string, name: string, tag = 'latest', credential = `key-${guid}`): Row => ({
  repositoryGuid: guid,
  name,
  tag,
  credential,
  deletedAt: '2026-12-01T10:00:00.000Z',
});

async function purge(...args: string[]): Promise<void> {
  const program = new Command().exitOverride();
  createRepoAdminCommand(program.command('repo'), program);
  await program.parseAsync(['node', 'rdc', 'repo', 'admin', 'archive', 'purge', ...args]);
}

const left = () => mocks.archive.map((r) => r.repositoryGuid);

beforeEach(() => {
  mocks.archive = [row(SHOP, 'shop'), row(BLOG, 'blog'), row(SHOP_OLD, 'wiki', 'test')];
  mocks.live = {};
  mocks.state = {};
  mocks.agent = false;
  mocks.answer = true;
  mocks.typed = '3';
  mocks.stored = { is: 'none' };
  mocks.config = {};
  Object.assign(mocks, { questions: [], said: [], saidBefore: [], quiet: false, meanwhile: [] });
});

describe('repo admin archive purge <name>', () => {
  it.each([
    ['its name', 'shop', [BLOG, SHOP_OLD]],
    ['name:tag', 'wiki:test', [SHOP, BLOG]],
    ['its GUID', BLOG, [SHOP, SHOP_OLD]],
    ['its GUID in upper case', BLOG.toUpperCase(), [SHOP, SHOP_OLD]],
  ])('deletes exactly the record named by %s', async (_how, ref, rest) => {
    await purge(ref, '--yes');
    expect(left()).toEqual(rest);
  });

  it('of two records, the other one keeps its disk key', async () => {
    mocks.archive = [row(SHOP, 'shop'), row(BLOG, 'blog')];
    await purge('shop', '--yes');
    expect(mocks.archive).toEqual([row(BLOG, 'blog')]);
    expect(mocks.archive[0]?.credential).toBe(`key-${BLOG}`);
  });

  it('a fork archived twice under one name:tag is refused, and the GUID then names one', async () => {
    mocks.archive = [row(SHOP, 'shop', 'dev'), row(SHOP_OLD, 'shop', 'dev')];
    await expect(purge('shop:dev', '--yes')).rejects.toMatchObject({ code: 'AMBIGUOUS' });
    expect(left()).toEqual([SHOP, SHOP_OLD]);
    await purge(SHOP_OLD, '--yes');
    expect(left()).toEqual([SHOP]);
  });

  it('a tag that does not match names nothing', async () => {
    await expect(purge('shop:test', '--yes')).rejects.toThrow(/shop:test/);
    expect(left()).toHaveLength(3);
  });

  it('an unknown name is an error and deletes nothing', async () => {
    await expect(purge('shpo', '--yes')).rejects.toMatchObject({ code: 'NOT_FOUND' });
    expect(left()).toHaveLength(3);
  });

  it('several matches are refused and listed with GUID and deletion date', async () => {
    mocks.archive = [row(SHOP, 'shop'), row(SHOP_OLD, 'shop'), row(BLOG, 'blog')];
    const refusal = await purge('shop', '--yes').then(
      () => '',
      (error: Error) => error.message
    );
    expect(refusal).toContain(SHOP);
    expect(refusal).toContain(SHOP_OLD);
    expect(refusal).toContain('2026-12-01');
    expect(refusal).not.toContain(BLOG);
    expect(left()).toHaveLength(3);
  });
});

describe('repo admin archive purge without a name', () => {
  it('is refused, naming the list command and --all', async () => {
    const refusal = await purge('--yes').catch((error: Error) => error.message);
    expect(refusal).toContain('rdc repo admin archive list');
    expect(refusal).toContain('--all');
    expect(left()).toHaveLength(3);
  });

  it('--all deletes every record after a question with their number', async () => {
    await purge('--all');
    expect(mocks.questions).toHaveLength(1);
    expect(mocks.questions[0]).toContain('3');
    expect(mocks.questions[0]).toMatch(/can then no longer be opened/);
    expect(left()).toEqual([]);
  });

  it('--all lists each record, marks the last holder of a key, and takes nothing but the number', async () => {
    mocks.live = { 'shop:latest': { repositoryGuid: 'live', credential: `key-${BLOG}` } };
    mocks.typed = 'yes';
    await purge('--all');
    const line = (guid: string) => mocks.said.find((text) => text.includes(guid));
    expect(line(SHOP)).toMatch(/^shop .*ONLY COPY/);
    expect(line(SHOP_OLD)).toMatch(/^wiki:test .*ONLY COPY/);
    expect(line(BLOG)).toMatch(/^blog .*2026-12-01$/);
    expect(left()).toHaveLength(3);
  });

  it('the list stands before the question also with --quiet, and so does why --yes is no answer', async () => {
    mocks.quiet = true;
    await purge('--all', '--yes');
    for (const guid of [SHOP, BLOG, SHOP_OLD]) {
      expect(mocks.saidBefore.some((text) => text.includes(guid))).toBe(true);
    }
    expect(mocks.saidBefore.join()).toContain('--yes does not answer');
  });

  it('what is archived while the question stands stays, also when it is a listed app again', async () => {
    const again = { ...row(SHOP, 'shop'), deletedAt: '2026-12-26T10:00:00.000Z' };
    mocks.meanwhile = [again, row('new', 'new')];
    await purge('--all');
    expect(mocks.archive).toEqual(mocks.meanwhile);
  });

  it('two records with one key that nothing else holds are both the last', async () => {
    mocks.archive = [row(SHOP, 'shop', 'a', 'same'), row(BLOG, 'shop', 'b', 'same')];
    mocks.typed = '2';
    await purge('--all', '--yes');
    expect(mocks.said.filter((text) => text.includes('ONLY COPY'))).toHaveLength(2);
    expect(mocks.questions).toHaveLength(1);
    expect(left()).toEqual([]);
  });

  it('--yes answers only when no last key is among them', async () => {
    mocks.typed = '';
    await purge('--all', '--yes');
    expect(mocks.said.join()).toContain('--yes does not answer');
    expect(left()).toHaveLength(3);
    mocks.questions = [];
    mocks.live = Object.fromEntries(
      mocks.archive.map((r, n) => [
        `live${n}:latest`,
        { repositoryGuid: `${n}`, credential: r.credential },
      ])
    );
    await purge('--all', '--yes');
    expect(mocks.questions).toEqual([]);
    expect(left()).toEqual([]);
  });

  it('a name and --all together are refused', async () => {
    await expect(purge('shop', '--all', '--yes')).rejects.toThrow(/--all/);
    expect(left()).toHaveLength(3);
  });

  it('--all on an empty archive says so and asks nothing', async () => {
    mocks.archive = [];
    await purge('--all');
    expect(mocks.questions).toEqual([]);
    expect(mocks.said).toHaveLength(1);
  });
});

describe('the question of a purge', () => {
  it('names the record, its GUID and the disk key, and a no deletes nothing', async () => {
    mocks.answer = false;
    await purge('shop');
    expect(mocks.questions[0]).toContain('shop');
    expect(mocks.questions[0]).toContain(SHOP);
    expect(mocks.questions[0]).toContain('disk key');
    expect(left()).toHaveLength(3);
  });

  it('with a backup in the storage only the typed name goes on, and --yes does not', async () => {
    mocks.stored = { is: 'stored', newest: '2026-11-30' };
    mocks.typed = 'yes';
    await purge('shop', '--yes');
    expect(mocks.questions[0]).toContain('2026-11-30');
    expect(mocks.questions[0]).toContain('Type shop');
    expect(mocks.saidBefore.join()).toContain('--yes does not answer');
    expect(left()).toHaveLength(3);
    mocks.typed = 'shop';
    await purge('shop');
    expect(left()).toEqual([BLOG, SHOP_OLD]);
  });

  it('a storage that cannot be asked is no "no": the name has to be typed', async () => {
    mocks.stored = { is: 'unknown', reason: 'HTTP 502' };
    await purge('shop', '--yes');
    expect(mocks.questions[0]).toContain('HTTP 502');
    expect(left()).toHaveLength(3);
    mocks.typed = 'shop';
    await purge('shop', '--yes');
    expect(left()).toEqual([BLOG, SHOP_OLD]);
  });

  it('an AI that may clean up after a test types no name', async () => {
    const machines = { m1: { ip: '192.168.111.11' } };
    mocks.config = {
      account: { accountServer: `http://localhost:${WK_ACCOUNT_DEV_PORT}` },
      machines,
    };
    mocks.agent = true;
    mocks.archive = [{ ...row(SHOP, 'shop'), placement: { machine: 'm1' } } as Row];
    mocks.stored = { is: 'unknown', reason: 'HTTP 502' };
    await expect(purge('shop', '--yes')).rejects.toThrow('rdc repo admin archive purge shop');
    expect(left()).toEqual([SHOP]);
    mocks.stored = { is: 'stored', newest: '2026-11-30' };
    await purge('shop', '--yes');
    expect(left()).toEqual([]);
  });

  it('what this config recorded of its own runs decides nothing', async () => {
    const run = { kind: 'snapshot', status: 'stored', lastRunAt: '2026-11-30T03:00:00.000Z' };
    mocks.state = { backupRuns: { shop: run } };
    mocks.answer = false;
    await purge('shop');
    expect(mocks.questions[0]).toContain('has no backup of it');
    expect(mocks.questions[0]).not.toContain('2026-11-30');
  });

  it('a record without a disk key loses none, and nobody is asked about backups', async () => {
    mocks.archive = [{ ...row(SHOP, 'shop'), credential: undefined } as unknown as Row];
    mocks.stored = { is: 'unknown', reason: 'HTTP 502' };
    await purge('shop', '--yes');
    expect(mocks.questions).toEqual([]);
    expect(left()).toEqual([]);
  });

  it('--all says of each last key what the storage has', async () => {
    mocks.stored = { is: 'unknown', reason: 'HTTP 502' };
    mocks.typed = '';
    await purge('--all');
    expect(mocks.saidBefore.filter((text) => text.includes('HTTP 502'))).toHaveLength(3);
    expect(left()).toHaveLength(3);
  });

  it('does not claim a lost key when another repository holds the same one', async () => {
    mocks.live = { 'shop:latest': { repositoryGuid: BLOG, tag: 'latest', credential: 'shared' } };
    mocks.archive = [row(SHOP, 'shop', 'dev', 'shared')];
    await purge('shop:dev');
    expect(mocks.questions[0]).toContain('shop:latest');
    expect(mocks.questions[0]).not.toMatch(/no longer be opened/);
  });

  it('--yes skips it for a person', async () => {
    await purge('shop', '--yes');
    expect(mocks.questions).toEqual([]);
  });
});

describe('an agent', () => {
  it.each([[['shop', '--yes']], [['shop']]])(
    'is refused %j with the command for a person, and nothing is deleted',
    async (args) => {
      mocks.agent = true;
      const refusal = await purge(...args).then(
        () => '',
        (error: Error) => error.message
      );
      expect(refusal).toContain('rdc repo admin archive purge');
      expect(mocks.questions).toEqual([]);
      expect(left()).toHaveLength(3);
    }
  );

  it('hears of no way to delete the whole archive', async () => {
    mocks.agent = true;
    const refusal = await purge('--all', '--yes').catch((error: Error) => error.message);
    expect(refusal).toContain('Only a person');
    expect(refusal).not.toContain('rdc ');
    expect(left()).toHaveLength(3);
  });
});
