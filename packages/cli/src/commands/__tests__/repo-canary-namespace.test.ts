/**
 * The namespace of a canary is what its record says, from its first apply to its removal: the name of its app can mean another app by then, or none.
 */
import type { CanarySet } from '@rediacc/shared/config-schema';
import { Command } from 'commander';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const h = vi.hoisted(() => ({
  guid: undefined as string | undefined,
  canaries: {} as Record<string, unknown>,
  calls: [] as { fn: string; params: Record<string, unknown> }[],
  said: [] as string[],
  output: '',
  code: 0,
}));
vi.mock('../../services/config/config-resources.js', () => ({
  configService: {
    getCurrent: () => Promise.resolve({ state: { canaries: h.canaries } }),
    setStateBucket: (_bucket: string, value: Record<string, unknown>) => {
      h.canaries = value;
      return Promise.resolve();
    },
    getRepositoryKey: (ref: string) => Promise.resolve(h.guid && ref),
    getRepository: () => Promise.resolve(h.guid ? { repositoryGuid: h.guid } : undefined),
  },
}));
vi.mock('../../services/config/config-cluster-ops.js', () => ({
  resolveControlNode: () => Promise.resolve('cp1'),
}));
vi.mock('../../utils/repo-target.js', () => ({
  resolveRepoRef: (repoKey: string) => Promise.resolve({ repoKey, kubeCluster: 'prod' }),
}));
vi.mock('../../services/executor/executor-factory.js', () => ({
  getExecutor: () => ({
    execute: ({ functionName, params }: { functionName: string; params: never }) => {
      h.calls.push({ fn: functionName, params });
      return Promise.resolve({ success: true });
    },
  }),
}));
type Job = { functionName: string; params: Record<string, unknown> };
type Step = { name: string; params: Record<string, string> };
vi.mock('../../services/jobs/command-job.js', () => ({
  runCommandJob: async (_verb: string, job: Job, steps: Step[]) => {
    h.calls.push({ fn: job.functionName, params: job.params });
    const { resolveStepHandler } = await import('../../services/jobs/steps.js');
    for (const { name, params } of steps) {
      const handler = await resolveStepHandler(name.replace(/-guarded$/, ''));
      const ctx = { jobId: 'j', machine: 'cp1', params, output: h.output };
      await handler({ ...ctx, state: 'succeeded' });
    }
    return { kind: 'finished', result: { success: true } };
  },
}));
vi.mock('../../services/core/output.js', () => {
  const say = (line: string) => void h.said.push(line);
  return { outputService: { info: say, warn: say, success: say } };
});
vi.mock('../../services/core/request-context.js', async (original) => ({
  ...(await original<object>()),
  setExitCode: (code: number) => {
    h.code = code;
  },
}));
vi.mock('../../utils/errors.js', async (original) => ({
  ...(await original<object>()),
  handleError: (error: unknown) => {
    throw error;
  },
}));

const { registerRepoCanaryCommands } = await import('../repo-canary.js');
const canary = async (...words: string[]) => {
  const program = new Command().exitOverride();
  registerRepoCanaryCommands(program.command('repo'));
  await program.parseAsync(['repo', 'canary', ...words], { from: 'user' });
};
const namespaces = () =>
  h.calls.filter(({ fn }) => fn.startsWith('kube_')).map(({ params }) => params.namespace);
const old = {
  ...{ repo: 'shop', cluster: 'prod', service: 'shop', image: 'i', port: 80 },
  ...{ replicas: 1, weight: 5, createdAt: 'T' },
} satisfies CanarySet;

beforeEach(() => {
  Object.assign(h, { guid: 'guid-shop', canaries: {}, calls: [], said: [], output: '', code: 0 });
});

describe('the namespace of a canary', () => {
  it('is noted when it is made, and stays when the name means another app', async () => {
    await canary('create', 'shop', '--image', 'i', '--port', '80', '--weight', '5');
    expect(h.canaries).toMatchObject({ 'shop-canary': { repoGuid: 'guid-shop' } });
    expect(namespaces()).toEqual(['guid-shop']);
    await canary('weight', 'shop', '--weight', '50');
    h.output = 'deployment.apps "shop-canary" deleted\n';
    await canary('remove', 'shop');
    expect(namespaces()).toEqual(['guid-shop', 'guid-shop', 'guid-shop']);
    expect(h.canaries).toEqual({});
  });

  it('of another app that had the name before is not written over', async () => {
    const before = { 'shop-canary': { ...old, repoGuid: 'guid-of-before' } };
    h.canaries = before;
    await expect(
      canary('create', 'shop', '--image', 'i', '--port', '80', '--weight', '5')
    ).rejects.toThrow(/belongs to an app that had the name/);
    expect(h.canaries).toEqual(before);
    expect(h.calls).toEqual([]);
  });

  it('is never the name of an app that the config does not know', async () => {
    h.guid = undefined;
    await expect(
      canary('create', 'shop', '--image', 'i', '--port', '80', '--weight', '5')
    ).rejects.toThrow(/nothing was done/);
    expect(h.calls).toEqual([]);
  });

  it('is gone with the canary: a second removal of one that is noted ends well', async () => {
    h.canaries = { 'shop-canary': { ...old, repoGuid: 'guid-shop' } };
    await canary('remove', 'shop');
    expect(h.canaries).toEqual({});
    expect(h.code).toBe(0);
  });
});

describe('a canary of an earlier rdc', () => {
  beforeEach(() => {
    h.canaries = { 'shop-canary': old };
  });

  it('is looked for under the name of its app', async () => {
    h.output = 'service "shop-canary" deleted from shop namespace\n';
    await canary('remove', 'shop');
    expect(namespaces()).toEqual(['shop']);
    expect(h.canaries).toEqual({});
  });

  it('keeps its record when nothing was found there, and says so', async () => {
    await canary('remove', 'shop');
    expect(h.canaries).toEqual({ 'shop-canary': old });
    expect(h.said.join()).toMatch(/nothing of it was found in the namespace "shop"/);
    expect(h.code).toBe(1);
  });
});
