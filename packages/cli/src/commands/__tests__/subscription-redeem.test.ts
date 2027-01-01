/**
 * `plan redeem <code>` (PLAN-pricing-coupons CP3): a malformed code never reaches the network, the terms
 * are read first and a paused or ended campaign is refused before any redeem call, the redeem call carries
 * the terms version that was shown, `--yes` skips the confirmation, a login without the campaign:redeem
 * scope is told to log in again, and no token refuses before any call.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';

const confirm = vi.hoisted(() => vi.fn().mockResolvedValue(false));
vi.mock('../../utils/prompt.js', () => ({ askConfirm: confirm }));
vi.mock('../../i18n/index.js', () => ({
  t: (key: string, params?: Record<string, unknown>) =>
    params ? `${key}:${JSON.stringify(params)}` : key,
}));

const infos = vi.hoisted(() => [] as string[]);
const successes = vi.hoisted(() => [] as string[]);
vi.mock('../../services/core/output.js', () => ({
  outputService: {
    info: (m: string) => infos.push(m),
    warn: vi.fn(),
    success: (m: string) => successes.push(m),
    print: vi.fn(),
  },
}));

const tokenKind = vi.hoisted(() => ({ value: 'ready' }));
vi.mock('../../services/account/subscription-auth.js', async (importActual) => {
  const actual = await importActual<typeof import('../../services/account/subscription-auth.js')>();
  return {
    normalizeServerUrl: actual.normalizeServerUrl,
    getSubscriptionTokenState: () => ({
      kind: tokenKind.value,
      token: {},
      serverUrl: 'https://portal.example/',
    }),
    getSubscriptionScopeMismatch: () => null,
    getSubscriptionServerUrl: () => 'http://localhost',
  };
});
vi.mock('../../services/config/config-resources.js', () => ({
  configService: { getTeam: vi.fn().mockResolvedValue(undefined) },
}));
const mockFetch = vi.hoisted(() => vi.fn());
vi.mock('../../services/account/account-client.js', () => ({ accountServerFetch: mockFetch }));
vi.mock('../../services/account/license.js', () => ({}));

import { errorOrigin } from '../../types/error-origins.js';
import { setOutputFormat } from '../../utils/errors.js';
import { executeSubscriptionRedeem } from '../subscription-redeem.js';

const GIB = 1024 ** 3;
const PREVIEW = {
  code: 'SPRING-26',
  name: 'Spring launch',
  status: 'active',
  startsAt: '2026-12-01T00:00:00.000Z',
  endsAt: '2027-01-01T00:00:00.000Z',
  termsText: 'Applies for as long as the account stays active.',
  termsVersion: 4,
  effects: [
    { dimension: 'storageQuotaBytes', op: 'add', amount: 50 * GIB, duration: 'days', days: 30 },
    { dimension: 'maxRepositories', op: 'add', amount: 10, duration: 'permanent' },
  ],
};

function serve(preview: unknown = PREVIEW) {
  mockFetch.mockImplementation((path: string) =>
    path.startsWith('/account/api/v1/redeem/preview')
      ? Promise.resolve(preview)
      : Promise.resolve({ redemption: { id: 'r1', code: 'SPRING-26', name: 'Spring launch' } })
  );
}

const redeemCalls = () =>
  mockFetch.mock.calls.filter((c) => c[0] === '/account/api/v1/redeem/token');

beforeEach(() => {
  mockFetch.mockReset();
  infos.length = 0;
  successes.length = 0;
  tokenKind.value = 'ready';
  setOutputFormat('table');
});

describe('plan redeem', () => {
  it('refuses a malformed code before any call', async () => {
    await expect(executeSubscriptionRedeem('x y', { yes: true })).rejects.toThrow(
      'commands.plan.redeem.badCode'
    );
    expect(mockFetch).not.toHaveBeenCalled();
  });

  it('refuses without a ready token before any call', async () => {
    tokenKind.value = 'missing';
    await expect(executeSubscriptionRedeem('SPRING-26', { yes: true })).rejects.toThrow();
    expect(mockFetch).not.toHaveBeenCalled();
  });

  it('shows the terms, then redeems with the terms version that was shown', async () => {
    serve();
    await executeSubscriptionRedeem('spring-26', { yes: true });
    expect(mockFetch.mock.calls[0][0]).toBe('/account/api/v1/redeem/preview?code=spring-26');
    expect(mockFetch.mock.calls[0][1]).toEqual({ noAuth: true });
    expect(redeemCalls()).toHaveLength(1);
    expect(redeemCalls()[0][1]).toEqual({
      method: 'POST',
      body: { code: 'SPRING-26', termsVersion: 4 },
    });
    expect(infos.join('\n')).toContain('"value":"+50 GiB"');
    expect(infos.join('\n')).toContain('commands.plan.redeem.durationDays:{\\"days\\":30}');
    expect(infos.join('\n')).toContain('Applies for as long as the account stays active.');
    expect(successes).toHaveLength(1);
  });

  it('refuses a paused campaign after showing its terms and redeems nothing', async () => {
    serve({ ...PREVIEW, status: 'paused' });
    await expect(executeSubscriptionRedeem('SPRING-26', { yes: true })).rejects.toThrow(
      'commands.plan.redeem.statusPaused'
    );
    expect(redeemCalls()).toHaveLength(0);
  });

  it('without --yes and without a terminal refuses and redeems nothing', async () => {
    serve();
    const tty = process.stdin.isTTY;
    Object.defineProperty(process.stdin, 'isTTY', { value: false, configurable: true });
    try {
      await expect(executeSubscriptionRedeem('SPRING-26', {})).rejects.toThrow(
        'commands.plan.redeem.needsYes'
      );
    } finally {
      Object.defineProperty(process.stdin, 'isTTY', { value: tty, configurable: true });
    }
    expect(redeemCalls()).toHaveLength(0);
  });

  it('shows the terms before asking for the confirmation under a non-table format', async () => {
    serve();
    setOutputFormat('json');
    const tty = process.stdin.isTTY;
    Object.defineProperty(process.stdin, 'isTTY', { value: true, configurable: true });
    try {
      await executeSubscriptionRedeem('SPRING-26', {});
    } finally {
      Object.defineProperty(process.stdin, 'isTTY', { value: tty, configurable: true });
    }
    expect(infos.join('\n')).toContain('Applies for as long as the account stays active.');
    expect(confirm).toHaveBeenCalledTimes(1);
    expect(redeemCalls()).toHaveLength(0);
  });

  it('tells a login without the scope to log in again', async () => {
    mockFetch.mockImplementation((path: string) =>
      path.startsWith('/account/api/v1/redeem/preview')
        ? Promise.resolve(PREVIEW)
        : Promise.reject(
            Object.assign(new Error('Missing required scope: campaign:redeem'), { status: 403 })
          )
    );
    await expect(executeSubscriptionRedeem('SPRING-26', { yes: true })).rejects.toThrow(
      'commands.plan.redeem.needsRelogin'
    );
  });

  it('answers the per-IP refusal with its own code and the rate-limited exit', async () => {
    mockFetch.mockImplementation((path: string) =>
      path.startsWith('/account/api/v1/redeem/preview')
        ? Promise.resolve(PREVIEW)
        : Promise.reject(
            Object.assign(new Error('This campaign has been redeemed from this network already'), {
              status: 429,
              code: 'CAMPAIGN_IP_LIMIT',
            })
          )
    );
    await expect(executeSubscriptionRedeem('SPRING-26', { yes: true })).rejects.toMatchObject({
      code: 'CAMPAIGN_IP_LIMIT',
      exitCode: 9,
    });
  });

  it.each([
    [404, 'CAMPAIGN_NOT_FOUND', 'refusal.notFound', 5],
    [403, 'CAMPAIGN_EMAIL_UNVERIFIED', 'refusal.emailUnverified', 4],
    [409, 'CAMPAIGN_NOT_STARTED', 'refusal.notStarted', 7],
    [410, 'CAMPAIGN_WINDOW_CLOSED', 'refusal.windowClosed', 7],
    [409, 'CAMPAIGN_PAUSED', 'statusPaused', 7],
    [410, 'CAMPAIGN_ENDED', 'statusEnded', 7],
    [409, 'CAMPAIGN_EXHAUSTED', 'refusal.exhausted', 7],
    [409, 'CAMPAIGN_ORG_REDEEMED', 'refusal.orgRedeemed', 7],
    [409, 'CAMPAIGN_EMAIL_REDEEMED', 'refusal.emailRedeemed', 7],
    [400, 'CAMPAIGN_IP_UNKNOWN', 'refusal.ipUnknown', 2],
    [409, 'CAMPAIGN_TERMS_CHANGED', 'refusal.termsChanged', 7],
  ])(
    'maps the %i refusal %s to its own message, code and user origin',
    async (status, code, key, exitCode) => {
      mockFetch.mockImplementation((path: string) =>
        path.startsWith('/account/api/v1/redeem/preview')
          ? Promise.resolve(PREVIEW)
          : Promise.reject(Object.assign(new Error('server text'), { status, code }))
      );
      const failure = await executeSubscriptionRedeem('SPRING-26', { yes: true }).catch(
        (e: unknown) => e as { code: string; message: string; exitCode: number }
      );
      expect(failure).toMatchObject({
        code,
        message: `commands.plan.redeem.${key}`,
        exitCode,
      });
      expect(errorOrigin(code)).toBe('user');
    }
  );

  it('reads the refusal code from the error details too', async () => {
    mockFetch.mockImplementation((path: string) =>
      path.startsWith('/account/api/v1/redeem/preview')
        ? Promise.resolve(PREVIEW)
        : Promise.reject(
            Object.assign(new Error('server text'), {
              status: 409,
              details: { code: 'CAMPAIGN_ORG_REDEEMED' },
            })
          )
    );
    await expect(executeSubscriptionRedeem('SPRING-26', { yes: true })).rejects.toMatchObject({
      code: 'CAMPAIGN_ORG_REDEEMED',
    });
  });

  it('passes an unknown failure of the server through unchanged', async () => {
    mockFetch.mockImplementation((path: string) =>
      path.startsWith('/account/api/v1/redeem/preview')
        ? Promise.resolve(PREVIEW)
        : Promise.reject(Object.assign(new Error('boom'), { status: 500 }))
    );
    await expect(executeSubscriptionRedeem('SPRING-26', { yes: true })).rejects.toThrow('boom');
  });
});
