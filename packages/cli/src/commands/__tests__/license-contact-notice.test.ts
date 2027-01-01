/** The first machine setup says what the machine will send for its licenses, and asks (N32). */
import {
  WK_ACCOUNT_DEFAULT_ORIGIN,
  WK_BENCH_ORIGIN,
} from '@rediacc/shared/config/well-known.generated';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const h = vi.hoisted(() => ({
  config: { state: {} } as { state: Record<string, unknown> },
  origin: '' as string | undefined,
  agent: false,
  confirm: vi.fn(),
  info: vi.fn(),
}));
vi.mock('../../adapters/config-file-storage.js', () => ({
  configFileStorage: {
    updateState: (_name: string, change: (c: typeof h.config) => typeof h.config) => {
      h.config = change(h.config);
      return Promise.resolve();
    },
  },
}));
vi.mock('../../services/config/config-resources.js', () => ({
  configService: {
    getCurrent: () => Promise.resolve(h.config),
    getEffectiveConfigName: () => 'dev',
  },
}));
vi.mock('../../services/backup/backup-store-universe.js', () => ({
  expectedAccountServerOrigin: () => h.origin,
}));
vi.mock('../../services/core/output.js', () => ({ outputService: { info: h.info } }));
vi.mock('../../utils/agent-guard.js', () => ({ isAgentEnvironment: () => h.agent }));
vi.mock('../../utils/prompt.js', () => ({ askConfirm: h.confirm }));

import { confirmLicenseContact } from '../../services/account/license-contact.js';
import { setConsentLanguage } from '../../services/core/context-language.js';

const tty = { in: process.stdin.isTTY, out: process.stdout.isTTY };
function terminal(on: boolean): void {
  process.stdin.isTTY = on;
  process.stdout.isTTY = on;
}

describe('the license contact, before the first machine setup', () => {
  beforeEach(() => {
    h.config = { state: { reconciledAt: 'x' } };
    h.origin = WK_ACCOUNT_DEFAULT_ORIGIN;
    h.agent = false;
    h.confirm.mockReset().mockResolvedValue(true);
    h.info.mockReset();
    vi.stubEnv('REDIACC_YES', '');
    setConsentLanguage('en');
    terminal(true);
  });
  afterEach(() => {
    vi.unstubAllEnvs();
    process.stdin.isTTY = tty.in;
    process.stdout.isTTY = tty.out;
  });

  it('says where, what and how often, asks once, and keeps the answer', async () => {
    await confirmLicenseContact();
    await confirmLicenseContact();
    expect(h.confirm).toHaveBeenCalledTimes(1);
    const [asked] = h.confirm.mock.calls[0];
    expect(asked).toContain(WK_ACCOUNT_DEFAULT_ORIGIN);
    expect(asked).toMatch(/machine code.*CPUs.*app IDs.*30 days.*about every 4 days.*Continue\?$/);
    expect(h.config.state).toMatchObject({
      reconciledAt: 'x',
      licenseContact: { server: WK_ACCOUNT_DEFAULT_ORIGIN },
    });
  });

  it('asks and answers in the consent language', async () => {
    setConsentLanguage('de');
    h.confirm.mockResolvedValue(false);
    await expect(confirmLicenseContact()).rejects.toThrow('An der Maschine wurde nichts geändert.');
    const [asked] = h.confirm.mock.calls[0];
    expect(asked).toMatch(
      /^Diese Maschine nimmt Kontakt zu .*30 Tage.*etwa alle 4 Tage.* Fortfahren\?$/
    );
    expect(asked).toContain(WK_ACCOUNT_DEFAULT_ORIGIN);
  });

  it('asks again when the machines would contact another server', async () => {
    await confirmLicenseContact();
    h.origin = WK_BENCH_ORIGIN;
    await confirmLicenseContact();
    expect(h.confirm).toHaveBeenCalledTimes(2);
  });

  it('a no ends the setup and stores nothing', async () => {
    h.confirm.mockResolvedValue(false);
    await expect(confirmLicenseContact()).rejects.toThrow('Nothing was changed on the machine.');
    expect(h.config.state).toEqual({ reconciledAt: 'x' });
  });

  it.each(['without a terminal', 'for an AI agent'])(
    '%s it is refused, naming --yes',
    async (who) => {
      if (who === 'for an AI agent') h.agent = true;
      else terminal(false);
      await expect(confirmLicenseContact()).rejects.toThrow(/about every 4 days for copies.*--yes/);
      expect(h.confirm).not.toHaveBeenCalled();
      expect(h.config.state).toEqual({ reconciledAt: 'x' });
    }
  );

  it('--yes shows the notice and goes on, and is not kept as an answer', async () => {
    terminal(false);
    vi.stubEnv('REDIACC_YES', '1');
    await confirmLicenseContact();
    expect(h.info).toHaveBeenCalledWith(expect.stringContaining(WK_ACCOUNT_DEFAULT_ORIGIN));
    expect(h.config.state).toEqual({ reconciledAt: 'x' });
  });
});
