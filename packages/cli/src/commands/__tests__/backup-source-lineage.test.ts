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
const of = (repo: object) => sourceLineageParam({ repositoryGuid: 'app', ...repo } as never);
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

  it('is none for an app that was not restored, for a fork, and when nobody answers', async () => {
    m.fetch.mockResolvedValue({ streams: [stream('app', 'app'), stream('other', 'source')] });
    expect(await of({})).toEqual({});
    expect(await of({ grandGuid: 'grand' })).toEqual({});
    m.fetch.mockRejectedValue(new Error('down'));
    expect(await of({})).toEqual({});
  });
});
