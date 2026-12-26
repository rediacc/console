import { BAKED_IN_REGIONS } from '@rediacc/shared/regions';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const m = vi.hoisted(() => ({ agent: true, config: {} as object, exists: true }));
vi.mock('../../../i18n/index.js', () => ({ t: (key: string) => key }));
vi.mock('../../../utils/agent-guard.js', () => ({ isAgentEnvironment: () => m.agent }));
vi.mock('../../../adapters/config-file-storage.js', () => ({
  configFileStorage: { exists: async () => m.exists, load: async () => m.config },
}));

const { assertAgentKeepsServer, logoutKeepsServer } = await import('../server-change-guard.js');

const HERE = 'https://here.example';
const THERE = 'https://there.example';
const linked = { remote: { apiUrl: HERE } };
const governed = { policy: { version: 1 }, account: { accountServer: HERE } };

beforeEach(() => {
  Object.assign(m, { agent: true, config: {}, exists: true });
});

describe('another account server, for an agent', () => {
  it.each([
    ['a store link', linked],
    ['a policy of its own', governed],
  ])('is refused on a config with %s', async (_what, config) => {
    m.config = config;
    await expect(assertAgentKeepsServer('c', THERE)).rejects.toThrow('serverChange');
    await assertAgentKeepsServer('c', `${HERE}/`);
  });

  it('stays open on a config with neither, and on one that is not there yet', async () => {
    m.config = { account: { accountServer: HERE } };
    await assertAgentKeepsServer('c', THERE);
    Object.assign(m, { config: linked, exists: false });
    await assertAgentKeepsServer('c', THERE);
  });

  it('the server of the store stays open when the login names another one', async () => {
    m.config = { ...linked, account: { accountServer: THERE } };
    await assertAgentKeepsServer('c', HERE);
  });

  it('a person is not asked', async () => {
    Object.assign(m, { agent: false, config: linked });
    await assertAgentKeepsServer('c', THERE);
  });

  it('with a policy and no server yet, only the regions of Rediacc are open', async () => {
    m.config = { policy: { version: 1 } };
    await assertAgentKeepsServer('c', `https://${BAKED_IN_REGIONS[0].domain}`);
    await expect(assertAgentKeepsServer('c', THERE)).rejects.toThrow('serverChange');
  });
});

describe('the address after a logout', () => {
  it.each([
    ['an agent, a policy', true, governed, true],
    ['an agent, no policy', true, { account: { accountServer: HERE } }, false],
    ['a person, a policy', false, governed, false],
  ])('%s', async (_who, agent, config, kept) => {
    Object.assign(m, { agent, config });
    expect(await logoutKeepsServer('c')).toBe(kept);
  });
});
