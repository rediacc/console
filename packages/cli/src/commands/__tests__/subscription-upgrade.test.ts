/**
 * `plan upgrade`: the link to the portal Subscription page under the account server the config names, opened in a
 * browser unless `--no-open`, and printed as data for a non-table format.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../../i18n/index.js', () => ({
  t: (key: string, params?: Record<string, unknown>) =>
    params ? `${key}:${JSON.stringify(params)}` : key,
}));

const infos = vi.hoisted(() => [] as string[]);
const printed = vi.hoisted(() => [] as unknown[]);
vi.mock('../../services/core/output.js', () => ({
  outputService: {
    info: (message: string) => infos.push(message),
    print: (value: unknown) => printed.push(value),
  },
}));

const format = vi.hoisted(() => ({ value: 'table' }));
vi.mock('../../utils/errors.js', () => ({ getOutputFormat: () => format.value }));

const opened = vi.hoisted(() => vi.fn(() => true));
vi.mock('../../utils/open-browser.js', () => ({ openBrowser: opened }));

vi.mock('../../services/account/subscription-auth.js', async (importActual) => {
  const actual = await importActual<typeof import('../../services/account/subscription-auth.js')>();
  return {
    normalizeServerUrl: actual.normalizeServerUrl,
    getSubscriptionServerUrl: (preferred?: string) => preferred ?? 'https://eu.example/',
  };
});

import { executeSubscriptionUpgrade, upgradeUrl } from '../subscription-upgrade.js';

beforeEach(() => {
  infos.length = 0;
  printed.length = 0;
  opened.mockClear();
  format.value = 'table';
});

describe('plan upgrade', () => {
  it('builds the portal link without a doubled slash', () => {
    expect(upgradeUrl('https://eu.example/')).toBe('https://eu.example/account/subscription');
    expect(upgradeUrl('https://eu.example')).toBe('https://eu.example/account/subscription');
  });

  it('opens the page and names the link', () => {
    executeSubscriptionUpgrade({});
    expect(opened).toHaveBeenCalledWith('https://eu.example/account/subscription');
    expect(infos[0]).toContain('https://eu.example/account/subscription');
  });

  it('prints the link and opens nothing with --no-open', () => {
    executeSubscriptionUpgrade({ open: false });
    expect(opened).not.toHaveBeenCalled();
    expect(infos).toHaveLength(1);
  });

  it('prints data for a non-table format', () => {
    format.value = 'json';
    executeSubscriptionUpgrade({ open: false });
    expect(printed).toEqual([{ url: 'https://eu.example/account/subscription', opened: false }]);
    expect(infos).toEqual([]);
  });
});
