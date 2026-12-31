/**
 * `recordRepoCommit` registers the commit object as its own family, so it must record where the
 * object is: the placement of the fork it was committed from. Without it `repo checkout` of a fresh
 * commit is refused with STATE_MISMATCH until `rdc config reconcile` (VM drill 2026-12-22).
 */
import { describe, expect, it, vi } from 'vitest';

const added = vi.hoisted(() => new Map<string, Record<string, unknown>>());
const repos = vi.hoisted(() => new Map<string, Record<string, unknown>>());
vi.mock('../../config/config-resources.js', () => ({
  configService: {
    getRepository: (ref: string) => Promise.resolve(repos.get(ref)),
    getRepositoryKey: (ref: string) => Promise.resolve(ref),
    addRepository: (key: string, row: Record<string, unknown>) => {
      added.set(key, row);
      return Promise.resolve();
    },
  },
}));

const { REPO_CONVERSION_STEPS } = await import('../steps-conversions-repo.js');

async function recordCommit(placement?: { machine?: string; datastore?: string }): Promise<void> {
  repos.set('app:work', {
    repositoryGuid: 'work-guid',
    networkId: 100,
    credential: 'luks',
    placement,
  });
  const step = REPO_CONVERSION_STEPS.find((s) => s.name === 'recordRepoCommit');
  if (!step) throw new Error('recordRepoCommit is not registered');
  const handler = await step.load();
  await handler({
    params: { repo: 'app:work', commit: 'commit-guid', message: 'm' },
  } as unknown as Parameters<typeof handler>[0]);
}

describe('recordRepoCommit', () => {
  it.each([{ machine: 'm1' }, { datastore: 'ds1' }])(
    'records the placement of the committed fork on the commit object (%o)',
    async (placement) => {
      await recordCommit(placement);

      expect(added.get('commit-guid')).toMatchObject({ immutable: true, placement });
    }
  );

  it('gives the commit object an SSH key of its own', async () => {
    await recordCommit();

    expect(added.get('commit-guid')).toMatchObject({
      sshPrivateKey: expect.stringContaining('PRIVATE KEY'),
      sshPublicKey: expect.stringMatching(/^ssh-ed25519 /),
    });
  });

  it('records no placement key for a fork that has none', async () => {
    await recordCommit(undefined);

    expect(added.get('commit-guid')).toMatchObject({ immutable: true });
    expect(added.get('commit-guid')).not.toHaveProperty('placement');
  });
});
