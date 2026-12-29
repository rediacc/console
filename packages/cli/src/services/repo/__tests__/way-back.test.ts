/**
 * A name that the config has in its archive only. The refusal names the command that brings the app back, for a person and for an
 * agent that sees the whole config, and says nothing of it to a connection with limits.
 */
import { createEmptyRdcConfig } from '@rediacc/shared/config-schema';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ArchivedRepository, RdcConfig } from '../../../types/index.js';
import type { CliExitError } from '../../../utils/cli-exit-error.js';
import { refusalFor } from '../../../utils/command-policy-refusal.js';
import { resolveRepoRef } from '../../../utils/repo-target.js';
import { configService } from '../../config/config-resources.js';
import * as context from '../../core/request-context.js';

const SHOP = '0b1e2c3d-4e5f-4a6b-8c7d-9e0f1a2b3c4d';
const UNDELETE = 'rdc repo undelete';

const inDays = (days: number): string => new Date(Date.now() + days * 86_400_000).toISOString();

let archive: Partial<ArchivedRepository>[];

function config(): RdcConfig {
  const one = createEmptyRdcConfig();
  one.resources = {
    machines: { m1: { ip: '192.0.2.7', user: 'root' } },
    repositories: {
      blog: {
        placement: { machine: 'm1' },
        grand: 'latest',
        tags: { latest: { repositoryGuid: '33333333-3333-4333-8333-333333333333' } },
      },
    },
  } as unknown as RdcConfig['resources'];
  return one;
}

const kept = (more: Partial<ArchivedRepository> = {}): Partial<ArchivedRepository> => ({
  name: 'shop',
  tag: 'latest',
  repositoryGuid: SHOP,
  deletedAt: '2026-12-28T00:00:00Z',
  asideOn: 'm1',
  asideUntil: inDays(5),
  ...more,
});

beforeEach(() => {
  archive = [kept()];
  vi.spyOn(configService, 'getCurrent').mockImplementation(() => Promise.resolve(config()));
  vi.spyOn(configService, 'listArchivedRepositories').mockImplementation(() =>
    Promise.resolve(archive as ArchivedRepository[])
  );
});
afterEach(() => vi.restoreAllMocks());

/** What an agent hears whose rule refuses what is not known. */
const refused = (name: string, pathKey: string): Promise<CliExitError> =>
  refusalFor(
    { verdict: 'deny', code: 'AGENT_OPT_IN_MISSING', reason: 'r' },
    {
      pathKey,
      destructive: true,
      grandGuard: true,
      createsGrand: false,
      forkBlocked: false,
      agentBlocked: false,
    },
    { repo: { name, state: 'unresolved' }, isOpsVm: false }
  );

/** What `repo up` answers to a name: to a person, and to an agent. */
const asked = {
  person: (ref: string): Promise<CliExitError> =>
    resolveRepoRef(ref).then(
      () => expect.unreachable('it was found'),
      (error: unknown) => error as CliExitError
    ),
  agent: (name: string): Promise<CliExitError> => refused(name, 'repo up'),
};

describe.each(['person', 'agent'] as const)('a name that is not in the config, for a %s', (who) => {
  it('is one of an app that a machine keeps', async () => {
    const error = await asked[who]('shop');
    expect(error.message).toContain('shop');
    expect(error.next?.options?.map((one) => one.run)).toEqual([`${UNDELETE} shop`]);
  });

  it('is that of a deleted copy, by its tag', async () => {
    archive = [kept({ tag: 'test', grandGuid: '33333333-3333-4333-8333-333333333333' })];
    const { next } = await asked[who]('shop:test');
    expect(next?.options?.at(0)?.run).toBe(`${UNDELETE} shop:test`);
  });

  it('is one that the machine does not have to keep any longer: the look is named, and no way back', async () => {
    archive = [kept({ asideUntil: inDays(-1) })];
    const { next } = await asked[who]('shop');
    expect(next?.options?.map((one) => one.run)).toEqual(['rdc repo deleted list -m m1']);
    expect(next?.summary).toContain('can be gone');
  });

  it.each([undefined, 'some day'])('is one whose time nobody can read: %s', async (asideUntil) => {
    archive = [kept({ asideUntil })];
    const { next } = await asked[who]('shop');
    expect(next?.options?.at(0)?.run).toBe(`${UNDELETE} shop`);
  });

  it.each([
    ['nobody knows', () => []],
    ['only the disk key is left of', () => [kept({ asideOn: undefined, asideUntil: undefined })]],
  ])('%s: no way back is named', async (_, records) => {
    archive = records();
    expect((await asked[who]('shop')).next).toBeUndefined();
  });

  it('gets the same refusal when the archive cannot be read', async () => {
    archive = [];
    const plain = await asked[who]('shop');
    vi.mocked(configService.listArchivedRepositories).mockRejectedValue(new Error('no archive'));
    const error = await asked[who]('shop');
    expect([error.message, error.exitCode, error.details, error.next]).toEqual([
      plain.message,
      plain.exitCode,
      plain.details,
      undefined,
    ]);
  });

  it('says nothing of the archive to a connection with limits', async () => {
    vi.spyOn(context, 'areNamesHidden').mockReturnValue(true);
    const error = await asked[who]('shop');
    expect(JSON.stringify([error.message, error.details, error.next])).not.toContain('undelete');
    expect(configService.listArchivedRepositories).not.toHaveBeenCalled();
  });
});

it('names the way back for a command that needs the app, and for none that wants it gone', async () => {
  expect((await refused('shop', 'repo up')).next?.options?.at(0)?.run).toBe(`${UNDELETE} shop`);
  expect((await refused('shop', 'repo delete')).next).toBeUndefined();
});

it('leaves an app that is in the config, and a delete that is done already, as they are', async () => {
  archive = [kept({ name: 'blog' })];
  const again = await resolveRepoRef('shop', { absentOk: true }).catch((e: unknown) => e);
  expect((again as CliExitError).next).toBeUndefined();
  await expect(resolveRepoRef('blog', { readOnly: true })).resolves.toMatchObject({ name: 'blog' });
  expect(configService.listArchivedRepositories).not.toHaveBeenCalled();
});
