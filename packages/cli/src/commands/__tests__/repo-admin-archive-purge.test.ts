/**
 * `repo admin archive purge`: the name used to be taken and ignored, so a purge of one archived repository deleted
 * every archived record with its disk key. These pin that a name deletes exactly its record, that nothing is deleted
 * without a name or `--all`, what the question says is lost, and that an agent is refused.
 */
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
  questions: [] as string[],
  said: [] as string[],
}));

vi.mock('../../adapters/config-file-storage.js', () => ({ configFileStorage: {} }));
vi.mock('../../services/config/config-base.js', () => ({
  ConfigServiceBase: class {
    requireSelfHosted() {}
    getEffectiveConfigName() {
      return 'test';
    }
    getCurrent() {
      return Promise.resolve({ version: 1, state: mocks.state });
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
vi.mock('../../utils/agent-guard.js', () => ({ isAgentEnvironment: () => mocks.agent }));
vi.mock('../../utils/prompt.js', () => ({
  askConfirm: (question: string) => {
    mocks.questions.push(question);
    return Promise.resolve(mocks.answer);
  },
}));
vi.mock('../../utils/errors.js', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../utils/errors.js')>()),
  handleError: (error: unknown) => {
    throw error;
  },
}));
vi.mock('../../services/core/output.js', () => ({
  outputService: {
    info: (text: string) => mocks.said.push(text),
    success: (text: string) => mocks.said.push(text),
    warn: (text: string) => mocks.said.push(text),
    print: () => undefined,
  },
}));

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
  mocks.questions = [];
  mocks.said = [];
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

  it('says when this config recorded a backup of it', async () => {
    mocks.state = {
      backupRuns: {
        shop: { kind: 'snapshot', status: 'stored', lastRunAt: '2026-11-30T03:00:00.000Z' },
      },
    };
    await purge('shop');
    expect(mocks.questions[0]).toContain('2026-11-30');
  });

  it.each([
    ['nothing recorded', {}],
    [
      'a failed run',
      { shop: { kind: 'snapshot', status: 'failed', lastRunAt: '2026-11-30T03:00:00.000Z' } },
    ],
    [
      'a restore, which names a copy and no backup',
      { shop: { kind: 'restore', status: 'ok', lastRunAt: '2026-11-30T03:00:00.000Z' } },
    ],
    [
      'a run of a later repository of the same name',
      { shop: { kind: 'snapshot', status: 'stored', lastRunAt: '2026-12-05T03:00:00.000Z' } },
    ],
  ])('says that the config does not know of backups: %s', async (_why, backupRuns) => {
    mocks.state = { backupRuns };
    await purge('shop');
    expect(mocks.questions[0]).toContain('does not know');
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
  it.each([[['shop', '--yes']], [['--all', '--yes']], [['shop']]])(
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
});
