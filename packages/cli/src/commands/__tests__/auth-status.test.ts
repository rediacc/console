/**
 * `auth status`: the identity, server and token source read locally. The token itself never
 * leaves in full: only its first and last four characters, and the file or variable it came from.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../../i18n/index.js', () => ({
  t: (key: string, params?: Record<string, unknown>) =>
    params ? `${key}:${JSON.stringify(params)}` : key,
}));

const printed = vi.hoisted(() => [] as unknown[]);
const reports = vi.hoisted(() => [] as string[]);
vi.mock('../../services/core/output.js', () => ({
  outputService: {
    report: (m: string) => reports.push(m),
    print: (value: unknown) => printed.push(value),
    info: vi.fn(),
    warn: vi.fn(),
  },
}));

const state = vi.hoisted(() => ({
  value: { kind: 'ready' } as Record<string, unknown>,
  fromEnv: false,
}));
vi.mock('../../services/account/subscription-auth.js', () => ({
  getSubscriptionTokenState: () => state.value,
  getSubscriptionTokenFile: () => '/home/u/.config/rediacc/api-token-work.json',
  loadEnvSubscriptionToken: () => (state.fromEnv ? { token: 'x' } : null),
}));
vi.mock('../../services/config/config-name.js', () => ({ getEffectiveConfigName: () => 'work' }));
vi.mock('../subscription-token-guard.js', () => ({
  assertSubscriptionScopeMatchesConfig: vi.fn().mockResolvedValue(undefined),
  unreadyTokenDiagnostic: () => 'not signed in',
}));

import { setOutputFormat, ValidationError } from '../../utils/errors.js';
import { executeAuthStatus, readAuthStatus, tokenPreview } from '../auth-status.js';

const SECRET = 'rdt_abcdefghijklmnopqrstuvwxyz0123456789';

beforeEach(() => {
  printed.length = 0;
  reports.length = 0;
  state.fromEnv = false;
  state.value = {
    kind: 'ready',
    serverUrl: 'https://account.example',
    token: { token: SECRET, orgName: 'Acme', teamName: 'Ops', subscriptionId: 'sub-1' },
  };
  setOutputFormat('table');
});

describe('tokenPreview', () => {
  it('shows the first and last four characters of a long token and masks a short one whole', () => {
    expect(tokenPreview(SECRET)).toBe('rdt_...6789');
    expect(tokenPreview('short-token')).toBe('***********');
  });
});

describe('readAuthStatus', () => {
  it('reads the identity, server and the token file, never the whole token', async () => {
    const view = await readAuthStatus();
    expect(view).toEqual({
      config: 'work',
      server: 'https://account.example',
      organization: 'Acme',
      team: 'Ops',
      subscriptionId: 'sub-1',
      token: {
        source: 'file',
        location: '/home/u/.config/rediacc/api-token-work.json',
        preview: 'rdt_...6789',
      },
    });
    expect(JSON.stringify(view)).not.toContain(SECRET);
  });

  it('names REDIACC_TOKEN as the source when the environment carries the token', async () => {
    state.fromEnv = true;
    expect((await readAuthStatus()).token).toMatchObject({
      source: 'environment',
      location: 'REDIACC_TOKEN',
    });
  });

  it('answers none for the organization and team a token does not name', async () => {
    state.value = {
      kind: 'ready',
      serverUrl: 'https://account.example',
      token: { token: SECRET },
    };
    expect(await readAuthStatus()).toMatchObject({
      organization: null,
      team: null,
      subscriptionId: null,
    });
  });

  it('throws the not-signed-in diagnostic when no token is ready', async () => {
    state.value = { kind: 'missing' };
    await expect(readAuthStatus()).rejects.toBeInstanceOf(ValidationError);
    await expect(readAuthStatus()).rejects.toThrow('not signed in');
  });
});

describe('executeAuthStatus', () => {
  it('prints one report line each for config, server, organization, team, subscription and token', async () => {
    await executeAuthStatus();
    expect(reports).toHaveLength(6);
    expect(reports[0]).toContain('commands.auth.status.config');
    expect(reports[5]).toContain('commands.auth.status.tokenFromFile');
    expect(reports.join('\n')).not.toContain(SECRET);
  });

  it('prints the view itself for a machine format', async () => {
    setOutputFormat('json');
    await executeAuthStatus();
    expect(reports).toEqual([]);
    expect(printed).toHaveLength(1);
    expect(printed[0]).toMatchObject({ config: 'work', organization: 'Acme' });
  });
});
