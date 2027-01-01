import { WK_DATASTORE_PATH } from '@rediacc/shared/config/well-known.generated';
import { Command } from 'commander';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const LOST = '0b1e2c3d-4e5f-4a6b-8c7d-9e0f1a2b3c4d';
const FORK = '260f0a05-1111-4222-8333-444455556666';

const h = vi.hoisted(() => ({
  live: {} as Record<string, Record<string, unknown>>,
  archive: [] as Record<string, unknown>[],
  onMachine: [] as object[],
  deleted: [] as object[],
  /** The configs of this computer that know the disk. */
  knownIn: [] as string[],
  asked: 0,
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
      return 'rediacc';
    }
    getCurrent() {
      return Promise.resolve({ version: 1, resources: { machines: { m1: {} } } });
    }
    getResourceState() {
      return Promise.resolve({
        getRepositories: () => h.live,
        getDeletedRepositories: () => h.archive,
        setRepositories: (next: typeof h.live) => Promise.resolve(void (h.live = next)),
        setRepositoriesAndArchive: (live: typeof h.live, archive: typeof h.archive) =>
          Promise.resolve(void Object.assign(h, { live, archive })),
      });
    }
  },
}));
vi.mock('../../services/repo/prune.js', () => ({
  configsThatKnow: () => Promise.resolve(h.knownIn),
}));
vi.mock('../../services/executor/executor-factory.js', () => ({
  getExecutor: () => ({
    execute: ({ functionName }: { functionName: string }) => {
      h.asked += 1;
      return Promise.resolve({
        success: true,
        exitCode: 0,
        stdout: JSON.stringify(
          functionName === 'repository_list' ? h.onMachine : { deleted: h.deleted, error: null }
        ),
      });
    },
  }),
}));
vi.mock('../_validate.js', () => ({ assertMachineExists: vi.fn().mockResolvedValue(undefined) }));
vi.mock('../../utils/agent-guard.js', () => ({ isAgentEnvironment: () => h.agent }));
vi.mock('../../utils/prompt.js', () => ({
  askInPerson: (question: string) => {
    h.questions.push(question);
    return Promise.resolve(h.answer);
  },
}));
vi.mock('../../utils/errors.js', async (orig) => ({
  ...(await orig<object>()),
  getOutputFormat: () => 'table',
  handleError: (error: unknown) => {
    throw error;
  },
}));
vi.mock('../../services/core/output.js', () => {
  const say = (text: string) => void h.said.push(text);
  return { outputService: { info: say, success: say, warn: say, print: vi.fn() } };
});

const { registerRepoOrphanAdopt } = await import('../repo-orphan-adopt.js');
const { createOutputState, runInRequestContext } = await import(
  '../../services/core/request-context.js'
);
const adopt = async (...argv: string[]) => {
  const orphan = new Command('orphan').exitOverride();
  registerRepoOrphanAdopt(orphan);
  await orphan.parseAsync(['adopt', ...argv], { from: 'user' });
};
const REF = `${LOST}@m1`;

beforeEach(() => {
  Object.assign(h, {
    live: {
      'shop:test': {
        repositoryGuid: FORK,
        grandGuid: LOST,
        tag: 'test',
        credential: 'key',
        placement: { machine: 'm1' },
      },
    },
    archive: [],
    knownIn: [],
    asked: 0,
    onMachine: [{ name: LOST, repo_name: 'shop', network_id: 11712 }],
    deleted: [],
    agent: false,
    answer: true,
    questions: [],
    said: [],
  });
});

describe('repo admin orphan adopt', () => {
  it('gives a lost app an entry with the key of its fork, after a question', async () => {
    await adopt(REF, '--key-of', 'shop:test');
    expect(h.questions[0]).toMatch(/"shop".*"m1".*"shop:test"/);
    expect(h.live.shop).toMatchObject({
      repositoryGuid: LOST,
      credential: 'key',
      networkId: 11712,
      placement: { machine: 'm1' },
      sshPublicKey: expect.stringContaining('ssh-ed25519'),
    });
    expect(h.live.shop).not.toHaveProperty('grandGuid');
    expect(h.live['shop:test']).toMatchObject({ credential: 'key' });
    expect(h.said.join()).toContain('rdc repo up shop');
    expect(h.said.join()).not.toContain('key"');
  });

  it('a deleted one that is kept gets a record in the archive, for undelete', async () => {
    h.onMachine = [];
    h.deleted = [
      {
        guid: LOST,
        name: 'shop',
        datastore: WK_DATASTORE_PATH,
        until: '2027-01-01T20:15:00Z',
        earliestEnd: null,
      },
    ];
    await adopt(REF, '--key-of', 'shop:test');
    expect(h.live).not.toHaveProperty('shop');
    expect(h.archive).toMatchObject([
      {
        repositoryGuid: LOST,
        name: 'shop',
        credential: 'key',
        asideOn: 'm1',
        asideIn: WK_DATASTORE_PATH,
      },
    ]);
    expect(h.said.join()).toContain(`rdc repo undelete ${LOST}@m1`);
  });

  it('a fork needs a tag, and keeps its original', async () => {
    h.onMachine = [{ name: LOST, repo_name: 'shop', is_fork: true, grand_guid: 'grand' }];
    await expect(adopt(REF, '--key-of', 'shop:test')).rejects.toThrow('--as shop:<tag>');
    await adopt(REF, '--key-of', 'shop:test', '--as', 'shop:old');
    expect(h.live['shop:old']).toMatchObject({ repositoryGuid: LOST, grandGuid: 'grand' });
  });

  it.each([
    [
      'one that the config has',
      { live: { a: { repositoryGuid: LOST, credential: 'own' } } },
      /entry for/,
    ],
    [
      'one in the archive, which has its own key',
      { archive: [{ repositoryGuid: LOST, name: 'a', credential: 'own' }] },
      /archive of this config/,
    ],
    ['one that is not on the machine', { onMachine: [] }, /has no repository/],
    ['a key that nobody has', { live: { 'shop:test': { repositoryGuid: FORK } } }, /no disk key/],
    [
      'a name that is taken',
      {
        live: {
          'shop:latest': { repositoryGuid: 'x', tag: 'latest', credential: 'x' },
          'shop:test': { repositoryGuid: FORK, tag: 'test', credential: 'key' },
        },
      },
      /belongs to another/,
    ],
  ])('is refused for %s, and nothing is written', async (_what, state, words) => {
    Object.assign(h, state);
    const before = structuredClone([h.live, h.archive]);
    await expect(adopt(REF, '--key-of', 'shop:test')).rejects.toThrow(words);
    expect([h.live, h.archive]).toEqual(before);
    expect(h.questions).toEqual([]);
  });

  it('is refused when another config of this computer knows the disk, and no machine is asked', async () => {
    h.knownIn = ['work', 'old'];
    const refusal = await adopt(REF, '--key-of', 'shop:test').catch(
      (error: Error) => error.message
    );
    expect(refusal).toMatch(/another config of this computer.*: work, old/);
    expect(h.asked).toBe(0);
    expect(h.live).not.toHaveProperty('shop');
  });

  it.each([
    [{ machine: 'm2' }, 'on "m2"'],
    [{ datastore: 'pool' }, 'in the datastore "pool"'],
    [undefined, 'at no known place'],
  ])(
    'is refused when its forks live elsewhere (%j): a family has one place',
    async (placement, where) => {
      h.live['shop:test'] = { ...h.live['shop:test'], ...(placement && { placement }) };
      if (!placement) delete h.live['shop:test'].placement;
      await expect(adopt(REF, '--key-of', 'shop:test')).rejects.toThrow(where);
      expect(h.questions).toEqual([]);
      expect(h.live).not.toHaveProperty('shop');
      // Under a name of its own it is another family.
      await adopt(REF, '--key-of', 'shop:test', '--as', 'shop-found');
      expect(h.live['shop-found']).toMatchObject({ placement: { machine: 'm1' } });
    }
  );

  it('a no writes nothing', async () => {
    h.answer = false;
    await adopt(REF, '--key-of', 'shop:test');
    expect(h.live).not.toHaveProperty('shop');
  });

  it('is for a person at a terminal: neither an agent nor a served request', async () => {
    h.agent = true;
    await expect(adopt(REF, '--key-of', 'shop:test')).rejects.toMatchObject({
      code: 'PERMISSION_DENIED',
    });
    h.agent = false;
    const context = { output: createOutputState(), stdout: [], stderr: [] };
    await expect(
      runInRequestContext(context, () => adopt(REF, '--key-of', 'shop:test'))
    ).rejects.toMatchObject({ code: 'PERMISSION_DENIED' });
    expect(h.live).not.toHaveProperty('shop');
  });
});
