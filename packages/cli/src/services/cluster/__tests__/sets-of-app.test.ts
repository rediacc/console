/**
 * A replica set belongs to the app whose id it has, whatever the app is called when it is typed. The orchestrators run for real here; the
 * machine jobs are answered and recorded.
 */

import type { ReplicaSet } from '@rediacc/shared/config-schema';
import { Command } from 'commander';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const APP = 'aaaaaaaa-1111-4111-8111-111111111111';
const OTHER = '22222222-2222-4222-8222-222222222222';
const w = vi.hoisted(() => ({
  ids: {} as Record<string, string>,
  /** The tag that the bare name means. */
  grand: 'live',
  sets: {} as Record<string, unknown>,
  canaries: {} as Record<string, unknown>,
  jobs: [] as { fn: string; params: Record<string, unknown> }[],
  asked: [] as string[],
  said: [] as string[],
  printed: [] as unknown[],
  /** The set whose first job goes on in the background. */
  pending: '',
}));

vi.mock('../../config/config-resources.js', () => {
  const keyOf = (ref: string) => (ref.includes(':') ? ref : `${ref}:${w.grand}`);
  const get = (ref: string) => {
    const id = w.ids[keyOf(ref)];
    return Promise.resolve(id ? { repositoryGuid: id } : undefined);
  };
  return {
    configService: {
      getCurrent: () => Promise.resolve({ state: { replicaSets: w.sets, canaries: w.canaries } }),
      setStateBucket: (bucket: string, value: Record<string, unknown>) => {
        w[bucket === 'canaries' ? 'canaries' : 'sets'] = value;
        return Promise.resolve();
      },
      getRepositoryKey: (ref: string) => Promise.resolve(w.ids[keyOf(ref)] && keyOf(ref)),
      getRepository: get,
      listRepositories: () =>
        Promise.resolve(
          Object.entries(w.ids).map(([name, repositoryGuid]) => ({
            name,
            config: { repositoryGuid },
          }))
        ),
    },
  };
});
vi.mock('../../../utils/repo-target.js', () => ({
  resolveRepoRef: (ref: string) =>
    Promise.resolve({ repoKey: ref, kubeCluster: 'prod', datastore: 'ds-data' }),
}));
vi.mock('../cluster-target.js', () => ({
  resolveExecutionTarget: () => Promise.resolve({ machineName: 'cp1', cluster: 'prod' }),
}));
vi.mock('../repo-replicate-phase.js', async (original) => ({
  ...(await original<typeof import('../repo-replicate-phase.js')>()),
  resolveReplicaNodes: () => Promise.resolve([{ machine: 'w-1', ip: '192.0.2.1' }]),
  nodeIp: () => Promise.resolve('192.0.2.1'),
  phase: async (
    _verb: string,
    fn: string,
    _machine: string,
    params: Record<string, unknown>,
    options: { steps?: { name: string; params: Record<string, string> }[] }
  ) => {
    w.jobs.push({ fn, params });
    const result = { success: true, stdout: '[]' };
    if (
      params.replica_set === `${w.pending.replace(/-replicas$/, '')}-label-replicas` ||
      params.snapshot === `replicate-${w.pending}-1`
    ) {
      return { pending: true, unfinished: [], result };
    }
    for (const step of options.steps ?? []) {
      const { resolveStepHandler } = await import('../../jobs/steps.js');
      // The step under its plain name: whether it is still meant is asked elsewhere.
      const handler = await resolveStepHandler(step.name.replace(/-guarded$/, ''));
      if (step.name.startsWith('removeTail')) {
        await handler({ jobId: 'j', machine: 'cp1', params: step.params, state: 'succeeded' });
      }
    }
    return { pending: false, unfinished: [], result };
  },
}));
vi.mock('../../../utils/prompt.js', () => ({
  askConfirm: (question: string) => {
    w.asked.push(question);
    return Promise.resolve(true);
  },
}));
vi.mock('../../core/output.js', () => {
  const say = (line: string) => void w.said.push(line);
  return {
    outputService: {
      ...{ info: say, warn: say, success: say },
      print: (data: unknown) => void w.printed.push(data),
    },
  };
});
vi.mock('../../../utils/errors.js', async (original) => ({
  ...(await original<object>()),
  handleError: (error: unknown) => {
    throw error;
  },
}));

const { registerRepoReplicateCommands } = await import('../../../commands/repo-replicate.js');
const { setsOfApp, namesOfApp } = await import('../sets-of-app.js');
const { __setReplicateClock } = await import('../repo-replicate-phase.js');
const { canariesOf } = await import('../repo-release.js');

const setOf = (repo: string, more: Partial<ReplicaSet> = {}): ReplicaSet =>
  ({
    ...{ repo, datastore: 'ds-data', cluster: 'prod', createdAt: 'T', phase: 'ready' },
    replicas: [{ index: 1, fork: `ds-data:${repo.replaceAll(':', '-')}-r1`, node: 'w-1' }],
    ...more,
    ...(more.repoGuid && { label: `${repo.replaceAll(':', '-')}-label-replicas` }),
  }) as ReplicaSet;
const replicate = async (...words: string[]) => {
  const program = new Command().exitOverride();
  registerRepoReplicateCommands(program.command('repo'));
  await program.parseAsync(['repo', 'replicate', ...words], { from: 'user' });
};
const create = (ref: string, replicas = '1') =>
  replicate(ref, '--replicas', replicas, '--image', 'i', '--port', '1');
const left = () => Object.keys(w.sets);

beforeEach(() => {
  __setReplicateClock(() => 1);
  Object.assign(w, {
    ...{ ids: { 'desk:live': APP, 'desk:latest': OTHER }, grand: 'live', pending: '' },
    ...{ sets: {}, canaries: {}, jobs: [], asked: [], said: [], printed: [] },
  });
});

describe('the names of an app', () => {
  it.each([
    ['desk', ['desk', 'desk:live']],
    ['desk:live', ['desk:live', 'desk']],
    ['desk:latest', ['desk:latest']],
  ])('of %s', async (typed, names) => {
    expect(await namesOfApp(typed)).toEqual(names);
  });
});

describe('a set with an id', () => {
  beforeEach(() => {
    w.sets = { 'desk-replicas': setOf('desk', { repoGuid: APP.toUpperCase() }) };
  });

  it.each(['desk', 'desk:live'])('is found by %s', async (typed) => {
    await replicate('status', typed);
    expect(w.printed).toEqual([w.sets]);
  });

  it('stays with its app when the bare name comes to mean another one', async () => {
    w.grand = 'latest';
    await replicate('remove', 'desk', '-y');
    expect(left()).toEqual(['desk-replicas']);
    expect(w.jobs).toEqual([]);
    expect(w.said.join()).toContain('has no replica set');
    await expect(replicate('status', 'desk')).rejects.toThrow('no replica set');
    await replicate('remove', 'desk:live', '-y');
    expect(left()).toEqual([]);
  });

  it('is not written over by a new one of another app', async () => {
    w.grand = 'latest';
    await expect(create('desk')).rejects.toThrow('belongs to another repository');
    expect(w.sets).toMatchObject({ 'desk-replicas': { repoGuid: APP.toUpperCase() } });
    expect(w.jobs).toEqual([]);
  });

  it('is the one that a second create meets under the other name', async () => {
    await expect(create('desk:live')).rejects.toThrow('already has a replica set');
    expect(w.jobs).toEqual([]);
  });

  it('that is still being placed goes on under its own name', async () => {
    w.sets = { 'desk-replicas': setOf('desk', { repoGuid: APP, phase: 'placing' }) };
    await create('desk:live');
    expect(w.sets).toEqual({ 'desk-replicas': expect.objectContaining({ repo: 'desk' }) });
    expect(w.jobs[0].params.tags).toBe('desk-r1');
  });
});

describe('a set without an id', () => {
  it.each(['desk', 'desk:live'])('is found under both names by %s', async (typed) => {
    w.sets = { 'desk-replicas': setOf('desk'), 'desk-live-replicas': setOf('desk:live') };
    await replicate('status', typed);
    expect(w.printed).toEqual([w.sets]);
    await replicate('status', 'desk:latest').catch((error: Error) => w.said.push(error.message));
    expect(w.said.join()).toContain('"desk:latest" has no replica set');
  });
});

describe('two sets of one app', () => {
  beforeEach(() => {
    w.sets = {
      'desk-live-replicas': setOf('desk:live', { repoGuid: APP }),
      'desk-replicas': setOf('desk', { repoGuid: APP }),
      'shop-replicas': setOf('shop', { repoGuid: 'g' }),
    };
  });

  it('are both named in the one question, and both go', async () => {
    await replicate('remove', 'desk');
    expect(w.asked).toHaveLength(1);
    expect(w.asked[0]).toContain('desk-replicas (1), desk-live-replicas (1)');
    expect(w.asked[0]).toContain('2 read replicas');
    expect(left()).toEqual(['shop-replicas']);
    const deletes = w.jobs.filter(({ fn }) => fn === 'kube_delete').map(({ params }) => params);
    expect(deletes).toMatchObject([
      { namespace: APP, replica_set: 'desk-label-replicas' },
      { namespace: APP, replica_set: 'desk-live-label-replicas' },
    ]);
  });

  it('go one after the other: with one in the background the rest is named', async () => {
    w.pending = 'desk-replicas';
    await replicate('remove', 'desk', '-y');
    expect(left()).toHaveLength(3);
    expect(w.said.join()).toContain(
      'Not removed yet: desk-live-replicas. Next: rdc repo replicate remove desk,'
    );
  });

  it('are both refreshed, and with one in the background the rest is named', async () => {
    await replicate('refresh', 'desk:live');
    const taken = () => w.jobs.map(({ params }) => params.snapshot);
    expect(taken()).toEqual(['replicate-desk-live-replicas-1', 'replicate-desk-replicas-1']);
    w.jobs = [];
    w.pending = 'desk-live-replicas';
    w.sets = {
      'desk-replicas': setOf('desk', { repoGuid: APP }),
      'desk-live-replicas': setOf('desk:live', { repoGuid: APP }),
    };
    await replicate('refresh', 'desk:live');
    expect(taken()).toHaveLength(1);
    expect(w.said.join()).toContain('Not refreshed yet: desk-replicas.');
  });

  it('a ready one says no to a create, also beside one that is being placed', async () => {
    w.sets = {
      'desk-replicas': setOf('desk', { repoGuid: APP, phase: 'placing' }),
      'desk-live-replicas': setOf('desk:live', { repoGuid: APP }),
    };
    await expect(create('desk')).rejects.toThrow('already has a replica set');
    expect(w.jobs).toEqual([]);
  });
});

it('a canary with an id is found by it alone', async () => {
  w.canaries = { 'desk-canary': { weight: 1, repoGuid: OTHER } };
  expect(await canariesOf('desk')).toEqual([]);
  expect(await canariesOf('desk:latest')).toHaveLength(1);
});

it('a canary of an earlier rdc, which has no id, is found under both names, the typed one first', async () => {
  w.canaries = { 'desk-live-canary': { weight: 1 }, 'desk-canary': { weight: 2 } };
  expect((await canariesOf('desk')).map(([name]) => name)).toEqual([
    'desk-canary',
    'desk-live-canary',
  ]);
  expect(await canariesOf('desk:latest')).toEqual([]);
});

it('an app that the config has no id of gets no set with an id', async () => {
  const sets = { 'gone-replicas': { repoGuid: 'x' }, 'gone-live-replicas': {} };
  const found = await setsOfApp(sets, 'gone', (key) => `${key.replaceAll(':', '-')}-replicas`);
  expect(found).toEqual([]);
});
