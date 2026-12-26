/** The lineage a restored app came from: said by the config, else by the account server, never guessed. */

import { beforeEach, describe, expect, it, vi } from 'vitest';

const m = vi.hoisted(() => ({ fetch: vi.fn(), repos: [] as object[] }));
vi.mock('../../i18n/index.js', () => ({ t: (key: string) => key }));
vi.mock('../../services/account/account-client.js', () => ({ accountServerFetch: m.fetch }));
vi.mock('../../services/config/config-resources.js', () => ({
  configService: { listRepositories: async () => m.repos },
}));
vi.mock('../../services/core/output.js', () => ({
  outputService: { info: vi.fn(), warn: vi.fn() },
}));

const { sourceLineageParam } = await import('../backup-purge-others.js');

const stream = (repositoryGuid: string, lineageGuid: string) => ({ repositoryGuid, lineageGuid });
const of = (repo: object, readFrom = 'app') =>
  sourceLineageParam({ repositoryGuid: 'app', ...repo } as never, readFrom);
const restored = { from: 'source', at: '2026-12-25T00:00:00Z' };

beforeEach(() => {
  m.repos = [];
  m.fetch.mockReset().mockResolvedValue({ streams: [] });
});

describe('the lineage a restored app came from', () => {
  it('is the one the config names, and the lineage of that app where it is a fork', async () => {
    expect(await of({ restored })).toEqual({ source_lineage: 'source' });
    m.repos = [{ name: 'x', config: { repositoryGuid: 'source', grandGuid: 'grand' } }];
    expect(await of({ restored })).toEqual({ source_lineage: 'grand' });
    expect(m.fetch).not.toHaveBeenCalled();
  });

  it('is the one the account knows, where the config says nothing', async () => {
    m.fetch.mockResolvedValue({
      streams: [stream('other', 'x'), stream('app', 'app'), stream('app', 'source')],
    });
    expect(await of({})).toEqual({ source_lineage: 'source' });
  });

  it('is the one that the restore read, where the config keeps it', async () => {
    // The app it came from was restored itself, and the backup is from before its licence was its own.
    m.repos = [{ name: 'x', config: { repositoryGuid: 'source' } }];
    expect(await of({ restored: { ...restored, lineage: 'first' } })).toEqual({
      source_lineage: 'first',
    });
  });

  it('for an early backup, which lies with those of the source, it is its own', async () => {
    // The schedule gives the machine the key of the app itself, whatever its licence still names.
    expect(await of({ restored }, 'source')).toEqual({ source_lineage: 'app' });
    expect(await of({}, 'source')).toEqual({ source_lineage: 'app' });
    expect(m.fetch).not.toHaveBeenCalled();
    // One restored by an older rdc has the lineage of its source in the config: one key opens all.
    expect(await of({ grandGuid: 'grand' }, 'grand')).toEqual({});
  });

  it('for a fork it is the one of its app, which can have been restored', async () => {
    const fork = { repositoryGuid: 'fork', grandGuid: 'app' };
    m.repos = [
      {
        name: 'app',
        config: { repositoryGuid: 'app', restored: { ...restored, lineage: 'first' } },
      },
    ];
    expect(await of(fork)).toEqual({ source_lineage: 'first' });
    // The app is not in this config any more: the account knows where its first backups lie.
    m.repos = [];
    m.fetch.mockResolvedValue({ streams: [stream('app', 'source'), stream('fork', 'app')] });
    expect(await of(fork)).toEqual({ source_lineage: 'source' });
  });

  it('is none for an app that was not restored, for a fork, and when nobody answers', async () => {
    m.fetch.mockResolvedValue({ streams: [stream('app', 'app'), stream('other', 'source')] });
    expect(await of({})).toEqual({});
    expect(await of({ grandGuid: 'grand' }, 'grand')).toEqual({});
    m.fetch.mockRejectedValue(new Error('down'));
    expect(await of({})).toEqual({});
  });
});
