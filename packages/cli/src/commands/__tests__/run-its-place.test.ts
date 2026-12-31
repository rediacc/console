/** `rdc run -m <machine>`: what the config has of a repository goes along to the place that it has for it, and to no other. */

import { Command } from 'commander';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const GUID = '11111111-1111-4111-8111-111111111111';

const h = vi.hoisted(() => ({ execute: vi.fn() }));

const SHOP = { repositoryGuid: GUID, networkId: 2816, placement: { datastore: 'fast' } };
vi.mock('../../services/config/config-resources.js', () => ({
  configService: {
    getLocalMachine: () => Promise.resolve({}),
    getCurrent: () =>
      Promise.resolve({
        resources: { repositories: { shop: { placement: SHOP.placement } } },
        state: { datastores: { fast: { attachedTo: 'home' } } },
      }),
    getLiveGrand: (name: string) => Promise.resolve(name === 'shop' ? SHOP : undefined),
    getRepository: () => Promise.resolve(undefined),
    listRepositories: () => Promise.resolve([{ name: 'shop:latest', config: SHOP }]),
  },
}));
vi.mock('../../services/core/output.js', () => ({
  outputService: { info: vi.fn(), success: vi.fn(), error: vi.fn() },
}));
vi.mock('../../services/executor/executor-factory.js', async (original) => ({
  ...(await original<object>()),
  getExecutor: () => ({ execute: h.execute }),
}));

const { registerShortcuts } = await import('../shortcuts.js');

async function run(machine: string, ...params: string[]) {
  const program = new Command();
  program.exitOverride();
  registerShortcuts(program);
  const args = params.flatMap((one) => ['--param', one]);
  const argv = ['run', '-f', 'repository_status', '-m', machine, ...args];
  await program.parseAsync(argv, { from: 'user' });
  return h.execute.mock.calls[0][0] as Record<string, unknown>;
}

beforeEach(() => {
  h.execute.mockReset().mockResolvedValue({ success: true, exitCode: 0, durationMs: 1 });
});

describe('rdc run with a repository', () => {
  it('goes by the config at its own place', async () => {
    const call = await run('home', 'repository=shop');
    expect(call.datastore).toBe('/mnt/rediacc-ds/fast');
    expect(call.elsewhere).toBeUndefined();
  });

  it.each(['shop', GUID])('%s: on another machine it sends nothing of that place', async (ref) => {
    const call = await run('away', `repository=${ref}`);
    expect(call.datastore).toBeUndefined();
    expect(call.elsewhere).toBe(true);
  });

  it('on another machine it sends the datastore that the caller states', async () => {
    const call = await run('away', 'repository=shop', 'datastore=/mnt/other');
    expect(call).toMatchObject({ datastore: '/mnt/other', elsewhere: true });
  });

  it('a repository that the config does not have, and none, go as they are', async () => {
    expect((await run('away', 'repository=stranger')).elsewhere).toBeUndefined();
    h.execute.mockClear();
    expect((await run('away')).elsewhere).toBeUndefined();
  });
});
