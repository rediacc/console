/**
 * The daemon's environment scope: a client whose principal, server or
 * agent-mode switches differ from a daemon's reaches a daemon of its own.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { setConfigNameOverride } from '../../config/config-name.js';
import { resetConsentLanguageForTests, setConsentLanguage } from '../../core/context-language.js';
import { daemonSocketPath, daemonSpawnArgv, environmentIdentity } from '../daemon/lifecycle.js';

const base = {
  REDIACC_TOKEN: 'token-a',
  REDIACC_ACCOUNT_SERVER: 'http://localhost:4999',
  HOME: '/home/x',
};

describe('daemon environment identity', () => {
  it('differs when the token differs (the vm:check re-seed, 2026-10-15)', () => {
    expect(environmentIdentity({ ...base, REDIACC_TOKEN: 'token-b' })).not.toBe(
      environmentIdentity(base)
    );
  });

  it('differs when the account server or an agent-mode switch differs', () => {
    const id = environmentIdentity(base);
    expect(
      environmentIdentity({ ...base, REDIACC_ACCOUNT_SERVER: 'https://other.example' })
    ).not.toBe(id);
    expect(environmentIdentity({ ...base, REDIACC_AGENT: '1' })).not.toBe(id);
    expect(environmentIdentity({ ...base, REDIACC_ALLOW_GRAND_REPO: '1' })).not.toBe(id);
  });

  it('differs when RDC_ACCEPT_TERMS differs: the daemon runs the Free License pre-flight with its own env (bug #1a0062f1)', () => {
    const id = environmentIdentity(base);
    expect(environmentIdentity({ ...base, RDC_ACCEPT_TERMS: '1' })).not.toBe(id);
    expect(environmentIdentity({ ...base, RDC_ALLOW_STORED_KEY: '1' })).not.toBe(id);
  });

  it('differs when the consent language differs, and not with LANG: the client chooses and hands it over', () => {
    const id = environmentIdentity({ ...base, RDC_CONSENT_LANG: 'en' });
    expect(environmentIdentity({ ...base, RDC_CONSENT_LANG: 'de' })).not.toBe(id);
    expect(environmentIdentity({ ...base, RDC_CONSENT_LANG: 'en', LANG: 'de_DE.UTF-8' })).toBe(id);
  });

  it("ignores the daemon's own plumbing and every variable that is neither REDIACC_* nor RDC_*", () => {
    const id = environmentIdentity(base);
    // The daemon sets REDIACC_SSH_LINGER_MS on itself before taking its identity, so counting it would make every hello stale.
    expect(environmentIdentity({ ...base, REDIACC_SSH_LINGER_MS: '300000' })).toBe(id);
    expect(environmentIdentity({ ...base, REDIACC_VIA_DAEMON: '1' })).toBe(id);
    expect(environmentIdentity({ ...base, REDIACC_NO_DAEMON: '0' })).toBe(id);
    expect(environmentIdentity({ ...base, HOME: '/elsewhere', PATH: '/bin' })).toBe(id);
  });

  it('carries no value, only a fixed-length digest', () => {
    const id = environmentIdentity(base);
    expect(id).toMatch(/^[0-9a-f]{16}$/);
    expect(id).not.toContain('token-a');
  });
});

describe('daemon socket scope', () => {
  const saved = process.env.REDIACC_TOKEN;
  afterEach(() => {
    if (saved === undefined) delete process.env.REDIACC_TOKEN;
    else process.env.REDIACC_TOKEN = saved;
  });

  it('gives a client with another consent language another daemon, and the same language the same one', () => {
    vi.stubEnv('RDC_CONSENT_LANG', undefined);
    try {
      setConsentLanguage('de');
      const german = daemonSocketPath();
      setConsentLanguage('fr');
      expect(daemonSocketPath()).not.toBe(german);
      setConsentLanguage('de');
      expect(daemonSocketPath()).toBe(german);
    } finally {
      vi.unstubAllEnvs();
      resetConsentLanguageForTests();
    }
  });

  it('gives a client with another REDIACC environment another socket, so neither evicts the other (review b3e07699.1)', () => {
    process.env.REDIACC_TOKEN = 'token-a';
    const a = daemonSocketPath();
    process.env.REDIACC_TOKEN = 'token-b';
    const b = daemonSocketPath();
    expect(b).not.toBe(a);
    process.env.REDIACC_TOKEN = 'token-a';
    expect(daemonSocketPath()).toBe(a);
  });
});

describe('daemon spawn argv', () => {
  afterEach(() => setConfigNameOverride(null));

  it("hands the client's --config to the daemon, so both derive the same socket (#078b38dc)", () => {
    setConfigNameOverride('eu-bench');
    const { args } = daemonSpawnArgv();
    expect(args.slice(-4)).toEqual(['--config', 'eu-bench', 'executor-daemon', 'run']);
    const benchSocket = daemonSocketPath();
    setConfigNameOverride(null);
    // Without the flag the daemon would have listened on the default config's socket.
    expect(daemonSocketPath()).not.toBe(benchSocket);
  });
});
