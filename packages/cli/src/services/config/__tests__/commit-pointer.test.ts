/**
 * The bare GUID of a commit means the commit, also after a checkout.
 *
 * `repo commit` registers the commit as a family of its own: named by its GUID, with the frozen
 * object under `latest`. `repo checkout` adds a writable fork to that family. Both records carry a
 * foreign grandGuid, so no tag looks like a grand, and the grand pointer used to fall on the
 * alphabetically first tag: after a checkout with the tag `c1`, `repo merge --from <guid>` took the
 * fork's data and `repo log <guid>` read the fork.
 *
 * Real files under the test's config home, read back by the real configService.
 */

import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { RdcConfig, RepoFamily } from '@rediacc/shared/config-schema';
import { getConfigDir } from '@rediacc/shared/paths';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { configFileStorage } from '../../../adapters/config-file-storage.js';
import type { RepositoryConfig } from '../../../types/index.js';
import { AmbiguousRepoTargetError, configService } from '../config-resources.js';
import { grandTagsOf, resolveRepoKey } from '../config-resources-resolve.js';

const NAME = 'commit-pointer';
const GRAND = '11111111-1111-4111-8111-111111111111';
const COMMIT = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';
const FORK = 'ffffffff-ffff-4fff-8fff-ffffffffffff';
const OTHER = 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee';

const commitRecord = {
  repositoryGuid: COMMIT,
  grandGuid: GRAND,
  parentGuid: GRAND,
  immutable: true,
};
const forkRecord = { repositoryGuid: FORK, grandGuid: GRAND, parentGuid: COMMIT };

const configPath = (): string => join(getConfigDir(), `${NAME}.json`);
const family = (name: string): RepoFamily | undefined =>
  (JSON.parse(readFileSync(configPath(), 'utf8')) as RdcConfig).resources?.repositories?.[name];

function store(repositories: Record<string, unknown>): void {
  mkdirSync(getConfigDir(), { recursive: true });
  writeFileSync(
    configPath(),
    JSON.stringify({
      schemaVersion: 3,
      id: '0b7e4f2a-1c3d-4e5f-8a9b-0c1d2e3f4a5c',
      version: 1,
      encryption: { mode: 'plaintext' },
      resources: { machines: { m1: { ip: '192.0.2.1', user: 'root' } }, repositories },
    })
  );
  reopen();
}

/** A new process: neither the file cache nor the resource view survives. */
function reopen(): void {
  configFileStorage.clearCache();
  configService.setRuntimeConfig(NAME);
}

const guidOf = async (ref: string): Promise<string | undefined> =>
  (await configService.getRepository(ref))?.repositoryGuid;

let stderr: string[];
const repairLines = (): string[] => stderr.filter((line) => line.includes(COMMIT));

beforeEach(() => {
  stderr = [];
  vi.spyOn(console, 'error').mockImplementation((...args: unknown[]) => {
    stderr.push(args.map(String).join(' '));
  });
});

afterEach(() => {
  configService.setRuntimeConfig(null);
  vi.restoreAllMocks();
});

describe('a checkout whose tag sorts before latest', () => {
  beforeEach(async () => {
    store({
      [COMMIT]: { grand: 'latest', placement: { machine: 'm1' }, tags: { latest: commitRecord } },
    });
    await configService.addRepository(`${COMMIT}:c1`, forkRecord as RepositoryConfig);
  });

  it('leaves the stored pointer on the commit', () => {
    expect(Object.keys(family(COMMIT)?.tags ?? {})).toContain('c1');
    expect(family(COMMIT)?.grand).toBe('latest');
  });

  it('leaves the bare GUID on the commit, in this process and the next', async () => {
    expect(await guidOf(COMMIT)).toBe(COMMIT);
    reopen();
    expect(await guidOf(COMMIT)).toBe(COMMIT);
    expect(await configService.getRepositoryKey(COMMIT)).toBe(`${COMMIT}:latest`);
    expect(await guidOf(`${COMMIT}:c1`)).toBe(FORK);
  });

  it('never lets a destructive verb take the fork: the bare GUID is refused as ambiguous', async () => {
    await expect(configService.resolveDestructiveTarget(COMMIT)).rejects.toBeInstanceOf(
      AmbiguousRepoTargetError
    );
    expect(
      (await configService.resolveDestructiveTarget(`${COMMIT}:latest`)).config.repositoryGuid
    ).toBe(COMMIT);
  });

  it('shows no repair, since nothing was wrong', () => {
    expect(repairLines()).toEqual([]);
  });
});

describe('a config that already holds the wrong pointer', () => {
  beforeEach(() => {
    store({
      [COMMIT]: {
        grand: 'c1',
        placement: { machine: 'm1' },
        tags: { c1: forkRecord, latest: commitRecord },
      },
    });
  });

  it('reads the bare GUID as the commit before anything is written', async () => {
    expect(await guidOf(COMMIT)).toBe(COMMIT);
    expect(await configService.getRepositoryKey(COMMIT)).toBe(`${COMMIT}:latest`);
  });

  it('is repaired by the next write, which says so once', async () => {
    await configService.addRepository('shop', { repositoryGuid: OTHER } as RepositoryConfig);
    expect(family(COMMIT)?.grand).toBe('latest');
    expect(repairLines()).toHaveLength(1);
    // The warning wraps at the terminal width, so the tag may stand on the next line.
    expect(stderr.join(' ')).toContain('checkout "c1"');

    reopen();
    await configService.addRepository('mail', { repositoryGuid: GRAND } as RepositoryConfig);
    expect(repairLines()).toHaveLength(1);
  });
});

describe("a person's own repository keeps what its name means", () => {
  const restored = { repositoryGuid: OTHER, grandGuid: GRAND };

  it('a restored repository is not displaced by a fork whose tag sorts first', async () => {
    store({ shop: { grand: 'latest', tags: { latest: restored } } });
    await configService.addRepository('shop:c1', forkRecord as RepositoryConfig);
    expect(family('shop')?.grand).toBe('latest');
    reopen();
    expect(await guidOf('shop')).toBe(OTHER);
  });

  it('a stored pointer on a fork is neither moved nor reported', async () => {
    store({ shop: { grand: 'c1', tags: { c1: forkRecord, latest: restored } } });
    await configService.addRepository('mail', { repositoryGuid: GRAND } as RepositoryConfig);
    expect(family('shop')?.grand).toBe('c1');
    reopen();
    expect(await guidOf('shop')).toBe(FORK);
    expect(stderr.join('\n')).not.toContain('shop');
  });

  it('a grand that comes back takes its name back from a fork (control)', async () => {
    store({ shop: { grand: 'c1', tags: { c1: forkRecord } } });
    await configService.addRepository('shop:latest', { repositoryGuid: GRAND } as RepositoryConfig);
    expect(family('shop')?.grand).toBe('latest');
  });

  it('a pointer whose tag was removed falls to a tag that exists', async () => {
    store({
      shop: { grand: 'a', tags: { a: forkRecord, b: { ...forkRecord, repositoryGuid: OTHER } } },
    });
    await configService.removeRepository('shop:a');
    expect(family('shop')?.grand).toBe('b');
  });
});

describe('a family with no stored pointer follows the same rule', () => {
  it('derives latest for a commit and its checkout', () => {
    const repos = {
      [`${COMMIT}:c1`]: forkRecord,
      [`${COMMIT}:latest`]: commitRecord,
    } as Record<string, RepositoryConfig>;
    expect(resolveRepoKey(repos, COMMIT)).toBe(`${COMMIT}:latest`);
  });

  it('reads a wrong stored pointer of a commit as latest, and leaves other pointers alone', () => {
    expect(
      grandTagsOf({
        [COMMIT]: { grand: 'c1', tags: { c1: forkRecord, latest: commitRecord } },
        shop: { grand: 'c1', tags: { c1: forkRecord } },
      })
    ).toEqual({ [COMMIT]: 'latest', shop: 'c1' });
  });
});
