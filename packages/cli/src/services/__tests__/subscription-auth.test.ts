import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { PREVIEW_WORKERS_HOST } from '@rediacc/shared/config/preview-host';
import {
  WK_ACCOUNT_DEFAULT_ORIGIN,
  WK_ACCOUNT_DEV_PORT,
} from '@rediacc/shared/config/well-known.generated';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  getConfiguredServerUrl,
  getNamedTokenServerUrl,
  getSubscriptionScopeMismatch,
  getSubscriptionServerUrl,
  getSubscriptionTokenFile,
  getSubscriptionTokenState,
  loadEnvSubscriptionToken,
  normalizeServerUrl,
  saveStoredSubscriptionToken,
} from '../account/subscription-auth.js';
import { setConfigNameOverride } from '../config/config-name.js';

const DEFAULT_SERVER = WK_ACCOUNT_DEFAULT_ORIGIN;

/**
 * These tests drive the REAL account-pointer reader against a temp config dir
 * pointed at by XDG_CONFIG_HOME (getConfigDir() re-reads it on every call), so
 * the precedence and token-file resolution are exercised end-to-end, not mocked.
 */
describe('subscription-auth', () => {
  const envBackup = { ...process.env };
  let configHome: string;
  let configDir: string;

  beforeEach(() => {
    configHome = mkdtempSync(join(tmpdir(), 'sub-auth-'));
    configDir = join(configHome, 'rediacc');
    mkdirSync(configDir, { recursive: true });
    process.env.XDG_CONFIG_HOME = configHome;
    setConfigNameOverride(null);
  });

  afterEach(() => {
    process.env = { ...envBackup };
    setConfigNameOverride(null);
    rmSync(configHome, { recursive: true, force: true });
  });

  function writeConfig(name: string, account: Record<string, unknown>): void {
    writeFileSync(
      join(configDir, `${name}.json`),
      JSON.stringify({
        schemaVersion: 3,
        id: '00000000-0000-4000-8000-000000000000',
        version: 1,
        encryption: { mode: 'plaintext' },
        account,
      })
    );
  }

  describe('getSubscriptionServerUrl() precedence', () => {
    // | flag | REDIACC_ACCOUNT_SERVER | config account.accountServer | expect |
    it('flag wins over env and config', () => {
      process.env.REDIACC_ACCOUNT_SERVER = 'https://env.example.com';
      writeConfig('rediacc', { accountServer: 'https://config.example.com' });
      expect(getSubscriptionServerUrl('https://flag.example.com')).toBe('https://flag.example.com');
    });

    it('env wins over config when no flag', () => {
      delete process.env.REDIACC_ACCOUNT_SERVER;
      process.env.REDIACC_ACCOUNT_SERVER = 'https://env.example.com';
      writeConfig('rediacc', { accountServer: 'https://config.example.com' });
      expect(getSubscriptionServerUrl()).toBe('https://env.example.com');
    });

    it('config wins when no flag and no env', () => {
      delete process.env.REDIACC_ACCOUNT_SERVER;
      writeConfig('rediacc', { accountServer: 'https://config.example.com' });
      expect(getSubscriptionServerUrl()).toBe('https://config.example.com');
    });

    it('falls back to the SUBSCRIPTION_DEFAULTS default with no signal', () => {
      delete process.env.REDIACC_ACCOUNT_SERVER;
      // no config file written
      expect(getSubscriptionServerUrl()).toBe(DEFAULT_SERVER);
    });

    it('normalizes trailing slashes on the resolved value', () => {
      delete process.env.REDIACC_ACCOUNT_SERVER;
      writeConfig('rediacc', { accountServer: 'https://config.example.com///' });
      expect(getSubscriptionServerUrl()).toBe('https://config.example.com');
    });
  });

  describe('getConfiguredServerUrl()', () => {
    beforeEach(() => {
      delete process.env.REDIACC_ACCOUNT_SERVER;
      delete process.env.REDIACC_CONFIG;
    });

    it('names no server, never the production default, when nothing names one', () => {
      // no config file written: the moment `config init --server <dev>` starts
      expect(getConfiguredServerUrl()).toBeUndefined();
      writeConfig('rediacc', {});
      expect(getConfiguredServerUrl()).toBeUndefined();
    });

    it('reads env first, then the config, then the stored token, normalized', () => {
      saveStoredSubscriptionToken({ token: 'rdt_x', serverUrl: 'https://token.example.com' });
      expect(getConfiguredServerUrl()).toBe('https://token.example.com');
      writeConfig('rediacc', { accountServer: 'https://config.example.com/' });
      expect(getConfiguredServerUrl()).toBe('https://config.example.com');
      process.env.REDIACC_ACCOUNT_SERVER = 'https://env.example.com';
      expect(getConfiguredServerUrl()).toBe('https://env.example.com');
    });

    it('treats an empty or blank REDIACC_ACCOUNT_SERVER as unset, falling through to the config and the stored token', () => {
      process.env.REDIACC_ACCOUNT_SERVER = '';
      saveStoredSubscriptionToken({ token: 'rdt_x', serverUrl: 'https://token.example.com' });
      expect(getConfiguredServerUrl()).toBe('https://token.example.com');
      writeConfig('rediacc', { accountServer: 'https://config.example.com' });
      process.env.REDIACC_ACCOUNT_SERVER = '   ';
      expect(getConfiguredServerUrl()).toBe('https://config.example.com');
      expect(getSubscriptionServerUrl()).toBe('https://config.example.com');
    });
  });

  describe('getNamedTokenServerUrl()', () => {
    beforeEach(() => {
      delete process.env.REDIACC_ACCOUNT_SERVER;
      delete process.env.REDIACC_CONFIG;
      delete process.env.REDIACC_TOKEN;
    });

    it('names no server for an env token on a config that names none, never the production default', () => {
      process.env.REDIACC_TOKEN = 'rdt_env';
      expect(getSubscriptionTokenState()).toMatchObject({
        kind: 'ready',
        serverUrl: DEFAULT_SERVER,
      });
      expect(getNamedTokenServerUrl()).toBeUndefined();
    });

    it('names the configured server for an env token', () => {
      process.env.REDIACC_TOKEN = 'rdt_env';
      writeConfig('rediacc', { accountServer: 'https://config.example.com/' });
      expect(getNamedTokenServerUrl()).toBe('https://config.example.com');
    });

    it("never names the stored token's server for an env token: that server issued a different token", () => {
      process.env.REDIACC_TOKEN = 'rdt_env';
      saveStoredSubscriptionToken({ token: 'rdt_stored', serverUrl: DEFAULT_SERVER });
      expect(getNamedTokenServerUrl()).toBeUndefined();
      process.env.REDIACC_ACCOUNT_SERVER = 'https://env.example.com/';
      expect(getNamedTokenServerUrl()).toBe('https://env.example.com');
    });

    it('names the issuing server for a stored token, and nothing without a token', () => {
      expect(getNamedTokenServerUrl()).toBeUndefined();
      saveStoredSubscriptionToken({ token: 'rdt_x', serverUrl: 'https://token.example.com' });
      expect(getNamedTokenServerUrl()).toBe('https://token.example.com');
    });
  });

  describe('getSubscriptionTokenFile()', () => {
    it('returns api-token-rediacc.json for the default config', () => {
      delete process.env.REDIACC_CONFIG;
      expect(getSubscriptionTokenFile()).toBe(join(configDir, 'api-token-rediacc.json'));
    });

    it('returns api-token-<name>.json under REDIACC_CONFIG', () => {
      process.env.REDIACC_CONFIG = 'staging';
      expect(getSubscriptionTokenFile()).toBe(join(configDir, 'api-token-staging.json'));
    });

    it('honours an explicit configName argument', () => {
      expect(getSubscriptionTokenFile('bench')).toBe(join(configDir, 'api-token-bench.json'));
    });

    it('returns the preview token file while the config is on a preview, and the server the preview host', () => {
      const name = 'pv-amber-river-stone';
      writeFileSync(
        join(configDir, 'customer.json'),
        JSON.stringify({
          schemaVersion: 3,
          id: '00000000-0000-4000-8000-000000000000',
          version: 1,
          encryption: { mode: 'plaintext' },
          account: { accountServer: WK_ACCOUNT_DEFAULT_ORIGIN },
          preview: { name, host: `https://${name}.${PREVIEW_WORKERS_HOST}`, channel: name },
        })
      );
      process.env.REDIACC_CONFIG = 'customer';
      expect(getSubscriptionTokenFile()).toBe(
        join(configDir, `api-token-customer.preview-${name}.json`)
      );
      expect(getSubscriptionServerUrl()).toBe(`https://${name}.${PREVIEW_WORKERS_HOST}`);

      saveStoredSubscriptionToken({ token: 'rdt_preview', serverUrl: 'https://x.example.com' });
      const state = getSubscriptionTokenState();
      expect(state.kind === 'ready' && state.token.token).toBe('rdt_preview');
      expect(existsSync(join(configDir, 'api-token-customer.json'))).toBe(false);
    });
  });

  describe('token state', () => {
    it('is missing when neither env token nor file exists', () => {
      delete process.env.REDIACC_TOKEN;
      expect(getSubscriptionTokenState()).toEqual({ kind: 'missing' });
    });

    it('loads a ready token from REDIACC_TOKEN', () => {
      process.env.REDIACC_TOKEN = 'rdt_env';
      process.env.REDIACC_ACCOUNT_SERVER = `http://localhost:${WK_ACCOUNT_DEV_PORT}/account/`;

      expect(loadEnvSubscriptionToken()).toEqual({
        token: 'rdt_env',
        serverUrl: `http://localhost:${WK_ACCOUNT_DEV_PORT}/account`,
      });

      expect(getSubscriptionTokenState()).toEqual({
        kind: 'ready',
        serverUrl: `http://localhost:${WK_ACCOUNT_DEV_PORT}/account`,
        token: {
          token: 'rdt_env',
          serverUrl: `http://localhost:${WK_ACCOUNT_DEV_PORT}/account`,
        },
      });
    });

    it('prefers REDIACC_TOKEN over the stored token file', () => {
      process.env.REDIACC_TOKEN = 'rdt_env';
      process.env.REDIACC_ACCOUNT_SERVER = `http://localhost:${WK_ACCOUNT_DEV_PORT}/account/`;
      writeFileSync(
        join(configDir, 'api-token-rediacc.json'),
        JSON.stringify({ token: 'rdt_file', serverUrl: 'http://localhost:4830/account' })
      );

      expect(getSubscriptionTokenState()).toEqual({
        kind: 'ready',
        serverUrl: `http://localhost:${WK_ACCOUNT_DEV_PORT}/account`,
        token: {
          token: 'rdt_env',
          serverUrl: `http://localhost:${WK_ACCOUNT_DEV_PORT}/account`,
        },
      });
    });

    it('persists a normalized token and loads it as ready', () => {
      delete process.env.REDIACC_TOKEN;
      saveStoredSubscriptionToken({
        token: 'rdt_valid',
        serverUrl: `http://localhost:${WK_ACCOUNT_DEV_PORT}/`,
        subscriptionId: 'sub_123',
        orgId: 'org_123',
        orgName: 'Acme',
        teamId: 'team_123',
        teamName: 'Platform',
      });

      expect(getSubscriptionTokenState()).toEqual({
        kind: 'ready',
        serverUrl: `http://localhost:${WK_ACCOUNT_DEV_PORT}`,
        token: {
          token: 'rdt_valid',
          serverUrl: `http://localhost:${WK_ACCOUNT_DEV_PORT}`,
          subscriptionId: 'sub_123',
          orgId: 'org_123',
          orgName: 'Acme',
          teamId: 'team_123',
          teamName: 'Platform',
        },
      });
    });
  });

  it('normalizes trailing slashes consistently', () => {
    expect(normalizeServerUrl(`http://localhost:${WK_ACCOUNT_DEV_PORT}///`)).toBe(
      `http://localhost:${WK_ACCOUNT_DEV_PORT}`
    );
  });

  describe('getSubscriptionScopeMismatch()', () => {
    it('reports a hard mismatch when the config team differs from the token team', () => {
      expect(
        getSubscriptionScopeMismatch(
          // The signature narrowed to Pick<StoredSubscriptionToken, 'teamName'>: the scope check reads nothing else.
          { teamName: 'Platform' },
          'Infra'
        )
      ).toContain('Platform');
    });

    it('requires re-login when config team exists but token team metadata is missing', () => {
      expect(
        getSubscriptionScopeMismatch(
          // A token stored before team metadata existed: no teamName at all.
          {},
          'Platform'
        )
      ).toContain('Run "rdc auth login" again');
    });
  });
});
