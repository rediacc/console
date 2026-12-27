/** `backup retention set` and `clear` in a family of two originals. The purge is in backup-purge.test.ts. */
import { Command } from 'commander';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({ fetch: vi.fn(), agent: vi.fn(), repos: vi.fn() }));
vi.mock('../../i18n/index.js', () => ({ t: (key: string) => key }));
vi.mock('../../services/policy/lineage-owner.js', () => ({
  assertAgentMayTakeBackups: mocks.agent,
}));
vi.mock('../../services/account/account-client.js', () => ({ accountServerFetch: mocks.fetch }));
vi.mock('../../services/core/output.js', () => ({
  outputService: { info: vi.fn(), success: vi.fn(), warn: vi.fn(), error: vi.fn(), print: vi.fn() },
}));
vi.mock('../backup-storage-browse.js', () => ({
  resolveLineage: (ref: string) => Promise.resolve(ref === 'desk:latest' ? OTHER : APP),
}));
vi.mock('../../services/config/config-resources.js', () => ({
  configService: { listRepositories: mocks.repos, getCurrent: () => Promise.resolve(null) },
}));
vi.mock('../../utils/errors.js', async (original) => ({
  ...(await original<object>()),
  handleError: (error: unknown) => {
    throw error;
  },
}));

import { registerBackupRetention } from '../backup-retention-commands.js';

const APP = 'guid-app';
const OTHER = 'guid-other';
const entry = (name: string, config: object) => ({ name, config });
const LIVE = entry('desk:live', { repositoryGuid: APP, tag: 'live' });
const SECOND = entry('desk:latest', { repositoryGuid: OTHER, tag: 'latest' });
const FORK = entry('desk:latest', { repositoryGuid: OTHER, grandGuid: APP, parentGuid: APP });
const MAIL = entry('mail:latest', { repositoryGuid: 'guid-mail', tag: 'latest' });

async function retention(...argv: string[]): Promise<unknown> {
  const backup = new Command('backup').exitOverride();
  registerBackupRetention(backup);
  return await backup
    .parseAsync(['retention', ...argv], { from: 'user' })
    .then(() => undefined)
    .catch((error: unknown) => error);
}

beforeEach(() => {
  mocks.fetch.mockReset().mockResolvedValue({ policies: [] });
  mocks.agent.mockReset().mockResolvedValue(undefined);
  mocks.repos.mockReset().mockResolvedValue([LIVE, SECOND, MAIL]);
});

const SET = ['--keep-last', '3', '--keep-within', '24h', '--stream', 'a b'] as const;
describe.each([
  ['set', SET, " --keep-last 3 --keep-within 24h --stream 'a b'"],
  ['clear', [], ''],
  ['clear', ['--stream', 'guid-app:m1'], ' --stream guid-app:m1'],
])('backup retention %s %s', (verb, options, typed) => {
  it.each(['desk', 'desk@m1'])('%s is refused, with the command for each', async (ref) => {
    expect(await retention(verb, ref, ...options)).toMatchObject({
      next: {
        options: [
          { run: `rdc backup retention ${verb} desk:live${typed}` },
          { run: `rdc backup retention ${verb} desk:latest${typed}` },
        ],
      },
    });
    expect(mocks.fetch).not.toHaveBeenCalled();
  });

  it.each([
    ['desk:live', APP],
    ['desk:latest', OTHER],
  ])('%s is changed', async (ref, lineage) => {
    expect(await retention(verb, ref, ...options)).toBeUndefined();
    expect(JSON.stringify(mocks.fetch.mock.calls)).toContain(lineage);
  });

  it('the bare name is taken while the other one is a fork', async () => {
    mocks.repos.mockResolvedValue([LIVE, FORK, MAIL]);
    expect(await retention(verb, 'desk', ...options)).toBeUndefined();
    expect(mocks.fetch).toHaveBeenCalledTimes(1);
  });

  it('an agent that may not do it hears that first', async () => {
    mocks.agent.mockRejectedValue(new Error('refused by the policy'));
    expect(await retention(verb, 'desk', ...options)).toEqual(new Error('refused by the policy'));
  });
});
