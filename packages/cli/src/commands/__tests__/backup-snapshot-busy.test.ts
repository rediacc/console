/** A snapshot that meets a running job ends as busy, also when the refusal has come through the background process of rdc. */
import { Command } from 'commander';
import { afterEach, describe, expect, it, vi } from 'vitest';

const h = vi.hoisted(() => ({ execute: vi.fn() }));
vi.mock('../backup-named.js', () => ({ assertNamesTheApp: () => Promise.resolve() }));
vi.mock('../../services/executor/executor-factory.js', () => ({
  getExecutor: () => ({ execute: h.execute }),
}));
vi.mock('../../services/config/config-resources.js', () => ({
  configService: {
    getCurrent: () => Promise.resolve(null),
    getRepository: () => Promise.resolve({ repositoryGuid: 'g', credential: 'c', networkId: 2816 }),
  },
}));
vi.mock('../../services/config/network-id-discovery.js', async (actual) => ({
  ...(await actual<object>()),
  ensureRepositoryNetworkId: () => Promise.resolve(),
}));
vi.mock('../../utils/repo-target.js', () => ({
  resolveRepoRef: () => Promise.resolve({ repoKey: 'shop', machineName: 'm1' }),
}));
vi.mock('../../services/jobs/command-job.js', () => ({
  runCommandJob: (_verb: string, call: object) => h.execute(call),
}));

const { errorFromWire, errorToWire } = await import('../../services/executor/daemon/wire-error.js');
const { JobOverlapRefusedError } = await import('../../services/executor/job-refusals.js');
const { setOutputFormat } = await import('../../utils/errors.js');
const { registerBackupStorageCommands } = await import('../backup-storage.js');

class Exited extends Error {}
afterEach(() => vi.restoreAllMocks());

const refused = new JobOverlapRefusedError(
  [
    {
      action: 'refuse',
      jobId: 'j1',
      function: 'repository_migrate',
      lockClass: 'repo-exclusive',
      attach: 'renet job attach j1',
    },
  ],
  { machineName: 'm1', params: { repository: 'shop' } }
);

describe('backup snapshot while another job has the app', () => {
  it.each([
    ['as it was thrown', refused],
    ['from the background process', errorFromWire(errorToWire(refused))],
  ])('ends with the busy code and can be given again (%s)', async (_what, error) => {
    h.execute.mockReset().mockRejectedValue(error);
    let out = '';
    vi.spyOn(process.stdout, 'write').mockImplementation((chunk) => {
      out += String(chunk);
      return true;
    });
    const exit = vi.spyOn(process, 'exit').mockImplementation(() => {
      throw new Exited();
    });
    setOutputFormat('json');
    const backup = new Command('backup').exitOverride();
    registerBackupStorageCommands(backup);
    await expect(backup.parseAsync(['snapshot', 'shop'], { from: 'user' })).rejects.toBeInstanceOf(
      Exited
    );
    expect(exit).toHaveBeenCalledWith(15);
    const [said] = JSON.parse(out).errors;
    expect(said).toMatchObject({ code: 'BUSY', retryable: true });
    expect(said.next.options.map(({ run }: { run: string }) => run)).toEqual([
      'rdc job logs j1 -m m1 --follow',
      'rdc job wait j1 -m m1',
    ]);
  });
});
