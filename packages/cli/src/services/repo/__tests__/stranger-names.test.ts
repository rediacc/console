/** What is called an app and what a fork, where something lives on a machine that the config does not have it on. */
import { expect, it, vi } from 'vitest';

const APP = '11111111-1111-4111-8111-111111111111';
const COPY = '22222222-2222-4222-8222-222222222222';
const NAMES = { 'desk:live': APP, 'desk:latest': COPY };
vi.mock('../../config/config-resources.js', () => ({
  configService: {
    getLocalConfig: () => Promise.resolve({ machines: { m1: { ip: '192.0.2.1' } } }),
    listArchivedRepositories: () => Promise.resolve([]),
    listRepositories: () =>
      Promise.resolve(
        Object.entries(NAMES).map(([name, repositoryGuid]) => ({
          name,
          config: { repositoryGuid },
        }))
      ),
  },
}));
vi.mock('../family-apart.js', () => ({
  strangersAmong: () => Promise.resolve(Object.keys(NAMES).map((name) => ({ name, home: 'm2' }))),
}));
vi.mock('../../executor/executor-factory.js', () => ({
  getExecutor: () => ({
    execute: ({ functionName }: { functionName?: string }) => {
      const repositories = Object.values(NAMES).map((guid) => ({ guid, kubernetes: false }));
      const answers: Record<string, unknown> = {
        datastore_list: [{ mountPath: '/mnt/usb', mounted: true }],
        repository_put_aside_list: { put_aside: [], push_refused: [] },
      };
      const all = { repositories: [], all_repositories: { repositories } };
      const stdout = JSON.stringify(answers[functionName ?? ''] ?? all);
      return Promise.resolve({ success: true, exitCode: 0, stdout });
    },
  }),
}));
vi.mock('../../machine/machine-status.js', async (original) => ({
  ...(await original<object>()),
  fetchMachineStatus: () => Promise.resolve({ repositories: [], system: {} }),
}));
const { rememberFamilies } = await import('../../config/short-name.js');
const { assertImagesNamed } = await import('../orphan-repos.js');

it('is by the lineage, not by the tag', async () => {
  const app = { repositoryGuid: APP };
  const copy = { repositoryGuid: COPY, grandGuid: APP, parentGuid: APP };
  rememberFamilies({ desk: { grand: 'live', tags: { live: app, latest: copy } } });
  const said = (error: string) => `unlisted ${error}`;
  const refusal = new Proxy({}, { get: () => said }) as Parameters<typeof assertImagesNamed>[1];
  const error = await assertImagesNamed('m1', refusal, { mount: '/mnt/usb' }).catch(
    (e: unknown) => e as Error
  );
  expect(error).toMatchObject({
    details: [
      '"desk:live", which the config has on "m2"',
      '"desk:latest", a fork of "desk", which the config has on "m2"',
    ],
  });
});
