/**
 * PLAN-terms-acceptance C1: the CLI's Terms acceptance for the anonymous Free License.
 * An unattended run needs `--accept-terms` or `RDC_ACCEPT_TERMS=1` and refuses before any fetch,
 * `--yes` alone never accepts, a terminal asks y/N (default N), the acceptance is cached in
 * `state.terms` and asked again only when a newer version is declared, and a ready token never asks.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const m = vi.hoisted(() => ({
  fetch: vi.fn(),
  tokenState: vi.fn(),
  isAgent: vi.fn(),
  askChoice: vi.fn(),
  askConfirm: vi.fn(),
  getCurrent: vi.fn(),
  updateState: vi.fn(),
  exists: vi.fn(),
  latest: { version: '2026-11-11', sha256: 'a'.repeat(64) },
  unpublished: [] as string[],
  warn: vi.fn(),
  info: vi.fn(),
  stderr: vi.fn(),
}));

vi.mock('@rediacc/shared/subscription', () => ({
  PLAN_LIMITS: {
    COMMUNITY: {
      maxRepositorySizeGb: 10,
      maxRepoLicenseIssuancesPerMonth: 100,
      storageQuotaBytes: 1,
    },
  },
}));
vi.mock('@rediacc/shared/legal', () => ({
  CONSENT_NOTICES: { en: {}, de: {}, fr: {} },
  CLI_CONSENT_TEXTS: {
    en: { cliTermsDeclined: 'The Terms were not accepted.', cliPlaceStatement: 'Not there.' },
    de: {
      cliTermsDeclined: 'Die Bedingungen wurden nicht akzeptiert.',
      cliPlaceStatement: 'Nicht dort.',
    },
    fr: { cliTermsDeclined: 'Conditions non acceptées.', cliPlaceStatement: 'Pas là.' },
  },
  LEGAL_ENTITY: { legalName: 'Example Ltd' },
  PLACE_STATEMENT: { version: '2026-12-23' },
  LEGAL_URLS: {
    terms: 'https://example.test/en/terms',
    privacy: 'https://example.test/en/privacy',
  },
  termsAt: () => ({ latest: m.latest }),
  documentVersions: () => [],
  isPublished: (version: string) => !m.unpublished.includes(version),
  satisfies: (accepted: string, required: string) => accepted >= required,
  consentNotice: (method: string, locale: string) => {
    if (method === 'cli-flag-unattended') {
      return 'Unattended. Pass --accept-terms or set RDC_ACCEPT_TERMS=1. See {{termsUrl}}.';
    }
    return locale === 'de'
      ? 'Bedingungen akzeptieren?'
      : 'Terms of {{legalName}} at {{termsUrl}} and {{privacyUrl}}. Accept the Terms?';
  },
}));
vi.mock('../../../i18n/index.js', () => ({
  t: (key: string, vars?: Record<string, unknown>) =>
    vars ? `${key} ${JSON.stringify(vars)}` : key,
}));
vi.mock('../account-client.js', () => ({ accountServerFetch: m.fetch }));
vi.mock('../subscription-auth.js', () => ({
  getSubscriptionTokenState: m.tokenState,
  getSubscriptionServerUrl: (preferred?: string) => preferred ?? 'https://acct.example',
  getConfiguredServerUrl: () => 'https://acct.example',
}));
vi.mock('../../../utils/region-prompt.js', () => ({ promptRegionSelection: vi.fn() }));
vi.mock('../../config/synced-write.js', () => ({ updateConfigAtPointer: vi.fn() }));
vi.mock('../../config/config-name.js', () => ({ getEffectiveConfigName: () => 'cfg' }));
vi.mock('../../config/config-resources.js', () => ({
  configService: { getCurrent: m.getCurrent },
}));
vi.mock('../../../adapters/config-file-storage.js', () => ({
  configFileStorage: { exists: m.exists, updateState: m.updateState },
}));
vi.mock('../../core/request-context.js', async (original) => ({
  ...(await original<object>()),
  writeStderr: m.stderr,
}));
vi.mock('../../../utils/agent-guard.js', () => ({ isAgentEnvironment: m.isAgent }));
vi.mock('../../../utils/prompt.js', () => ({ askChoice: m.askChoice, askConfirm: m.askConfirm }));
vi.mock('../../core/output.js', () => ({ outputService: { warn: m.warn, info: m.info } }));
vi.mock('../license-machine.js', () => ({
  readRemoteMachineId: vi.fn().mockResolvedValue('a'.repeat(64)),
  writeRepoLicense: vi.fn(),
}));
vi.mock('../../machine/machine-connection.js', () => ({
  sftpConfigForMachine: () => ({}),
  withSharedOrPooledSftp: (sftp: unknown, _cfg: unknown, fn: (s: unknown) => unknown) => fn(sftp),
}));

import enCli from '../../../i18n/locales/en/cli.json' with { type: 'json' };
import { resetConsentLanguageForTests, setConsentLanguage } from '../../core/context-language.js';
import {
  issueFreeRepoLicense,
  resetFreeLicenseStateForTests,
  resolveLicenseAuthority,
} from '../free-license.js';
import { resetTermsStateForTests, setAcceptTermsFlag } from '../terms.js';

const MACHINE = { ip: '10.0.0.1', user: 'root' } as never;
const GUID = '11111111-2222-4333-8444-555555555555';

const stdinTty = Object.getOwnPropertyDescriptor(process.stdin, 'isTTY');
const stdoutTty = Object.getOwnPropertyDescriptor(process.stdout, 'isTTY');

function setTty(value: boolean): void {
  Object.defineProperty(process.stdin, 'isTTY', { value, configurable: true });
  Object.defineProperty(process.stdout, 'isTTY', { value, configurable: true });
}

function issue(): Promise<void> {
  return issueFreeRepoLicense('m', MACHINE, 'key', { repositoryGuid: GUID, kind: 'grand' });
}

beforeEach(() => {
  resetFreeLicenseStateForTests();
  resetTermsStateForTests();
  resetConsentLanguageForTests();
  setConsentLanguage('en');
  vi.clearAllMocks();
  m.latest = { version: '2026-11-11', sha256: 'a'.repeat(64) };
  m.unpublished = [];
  m.tokenState.mockReturnValue({ kind: 'missing' });
  m.isAgent.mockReturnValue(false);
  m.getCurrent.mockResolvedValue({ state: {} });
  m.exists.mockResolvedValue(true);
  m.updateState.mockResolvedValue(undefined);
  m.fetch.mockResolvedValue({ license: {} });
  delete process.env.REDIACC_YES;
  delete process.env.RDC_ACCEPT_TERMS;
  setTty(false);
});

afterEach(() => {
  delete process.env.REDIACC_YES;
  delete process.env.RDC_ACCEPT_TERMS;
  if (stdinTty) Object.defineProperty(process.stdin, 'isTTY', stdinTty);
  if (stdoutTty) Object.defineProperty(process.stdout, 'isTTY', stdoutTty);
});

describe('unattended runs', () => {
  it('an agent with no flag throws before any fetch, naming the flag, the env var and the URL', async () => {
    m.isAgent.mockReturnValue(true);
    const error = await resolveLicenseAuthority(vi.fn()).catch((e: Error) => e);
    expect(error).toBeInstanceOf(Error);
    expect((error as Error).message).toContain('--accept-terms');
    expect((error as Error).message).toContain('RDC_ACCEPT_TERMS=1');
    expect((error as Error).message).toContain('https://example.test/en/terms');
    expect(m.fetch).not.toHaveBeenCalled();
    expect(m.updateState).not.toHaveBeenCalled();
  });

  it('--yes alone refuses, on a terminal too', async () => {
    process.env.REDIACC_YES = '1';
    setTty(true);
    await expect(resolveLicenseAuthority(vi.fn())).rejects.toThrow('--accept-terms');
    expect(m.askConfirm).not.toHaveBeenCalled();
    expect(m.fetch).not.toHaveBeenCalled();
  });

  it('no terminal, no agent and no flag refuses a direct issue before any fetch', async () => {
    await expect(issue()).rejects.toThrow('RDC_ACCEPT_TERMS=1');
    expect(m.fetch).not.toHaveBeenCalled();
  });

  it('the --accept-terms flag sends cli-flag-unattended and caches the acceptance', async () => {
    m.isAgent.mockReturnValue(true);
    setAcceptTermsFlag(true);
    await expect(resolveLicenseAuthority(vi.fn())).resolves.toBe('free');
    await issue();
    expect(m.askConfirm).not.toHaveBeenCalled();
    expect(m.fetch.mock.calls[0][1].body.termsAcceptance).toEqual({
      version: '2026-11-11',
      sha256: 'a'.repeat(64),
      locale: 'en',
      method: 'cli-flag-unattended',
    });
    const saved = m.updateState.mock.calls[0][1]({ state: { networkIds: { next: 3 } } });
    expect(saved.state.networkIds).toEqual({ next: 3 });
    expect(saved.state.terms).toMatchObject({
      version: '2026-11-11',
      method: 'cli-flag-unattended',
    });
  });

  it('says once on stderr that the flag accepted, which version and where to read it; a prompt or a cached one says nothing', async () => {
    const said = () => m.stderr.mock.calls.map(([line]) => String(line)).join('');
    m.isAgent.mockReturnValue(true);
    setAcceptTermsFlag(true);
    await resolveLicenseAuthority(vi.fn());
    await issue();
    expect(m.stderr).toHaveBeenCalledTimes(1);
    // The version of the line is the one the request carries, so the server's proof and the log agree.
    expect(said()).toContain(m.fetch.mock.calls[0][1].body.termsAcceptance.version);
    for (const part of ['--accept-terms', 'RDC_ACCEPT_TERMS=1']) expect(said()).toContain(part);
    expect(enCli.errors.terms.acceptedByFlag).toContain('rdc legal');

    resetTermsStateForTests();
    m.stderr.mockClear();
    setAcceptTermsFlag(true);
    m.getCurrent.mockResolvedValue({
      state: {
        terms: { version: '2026-11-11', sha256: 'a'.repeat(64), method: 'cli-flag-unattended' },
      },
    });
    await issue();
    expect(m.stderr).not.toHaveBeenCalled();
  });

  it('the --accept-terms flag also travels in RDC_ACCEPT_TERMS, which a spawned executor daemon inherits (bug #1a0062f1)', () => {
    setAcceptTermsFlag(true);
    expect(process.env.RDC_ACCEPT_TERMS).toBe('1');
  });

  it('the reset seam and a cleared flag take RDC_ACCEPT_TERMS back out of the environment (review b6def726.2)', () => {
    setAcceptTermsFlag(true);
    resetTermsStateForTests();
    expect(process.env.RDC_ACCEPT_TERMS).toBeUndefined();
    setAcceptTermsFlag(true);
    setAcceptTermsFlag(false);
    expect(process.env.RDC_ACCEPT_TERMS).toBeUndefined();
  });

  it('RDC_ACCEPT_TERMS=1 accepts like the flag', async () => {
    m.isAgent.mockReturnValue(true);
    process.env.RDC_ACCEPT_TERMS = '1';
    await resolveLicenseAuthority(vi.fn());
    await issue();
    expect(m.fetch.mock.calls[0][1].body.termsAcceptance.method).toBe('cli-flag-unattended');
  });
});

describe('a terminal', () => {
  beforeEach(() => {
    setTty(true);
    m.askChoice.mockResolvedValue('free');
  });

  it('answering N fetches nothing and stores nothing', async () => {
    m.askConfirm.mockResolvedValue(false);
    await expect(resolveLicenseAuthority(vi.fn())).rejects.toThrow('The Terms were not accepted.');
    expect(m.askConfirm).toHaveBeenCalledWith(expect.stringContaining('Accept the Terms?'), false);
    expect(m.fetch).not.toHaveBeenCalled();
    expect(m.updateState).not.toHaveBeenCalled();
  });

  it('answering y sends cli-prompt, with the notice tokens filled', async () => {
    m.askConfirm.mockResolvedValue(true);
    await resolveLicenseAuthority(vi.fn());
    const shown = m.askConfirm.mock.calls[0][0] as string;
    expect(shown).toContain('Example Ltd');
    expect(shown).toContain('https://example.test/en/terms');
    expect(shown).not.toContain('{{');
    expect(shown).toMatch(/^Not there\.\n/);
    await issue();
    expect(m.fetch.mock.calls[0][1].body.placeStatement).toBe('2026-12-23');
    expect(m.fetch.mock.calls[0][1].body.termsAcceptance.method).toBe('cli-prompt');
  });

  it('a cached current acceptance skips the prompt, and a newer latest asks again', async () => {
    m.getCurrent.mockResolvedValue({
      state: {
        terms: {
          version: '2026-11-11',
          sha256: 'a'.repeat(64),
          acceptedAt: 'x',
          method: 'cli-prompt',
        },
      },
    });
    await resolveLicenseAuthority(vi.fn());
    expect(m.askConfirm).not.toHaveBeenCalled();
    await issue();
    expect(m.fetch.mock.calls[0][1].body.termsAcceptance.version).toBe('2026-11-11');

    resetFreeLicenseStateForTests();
    resetTermsStateForTests();
    m.latest = { version: '2027-01-01', sha256: 'c'.repeat(64) };
    m.askConfirm.mockResolvedValue(true);
    await resolveLicenseAuthority(vi.fn());
    expect(m.askConfirm).toHaveBeenCalledTimes(1);
  });
});

it('a cached acceptance of a version that is not published is not sent: the published one is asked', async () => {
  setTty(true);
  m.askChoice.mockResolvedValue('free');
  m.unpublished = ['2027-05-05'];
  const cached = { version: '2027-05-05', sha256: 'd'.repeat(64) };
  m.getCurrent.mockResolvedValue({
    state: { terms: { ...cached, acceptedAt: 'x', method: 'cli-prompt' } },
  });
  m.askConfirm.mockResolvedValue(true);
  await resolveLicenseAuthority(vi.fn());
  expect(m.askConfirm).toHaveBeenCalledTimes(1);
  await issue();
  expect(m.fetch.mock.calls[0][1].body.termsAcceptance.version).toBe('2026-11-11');
});

describe('the language of an acceptance', () => {
  beforeEach(() => {
    setTty(true);
    m.askChoice.mockResolvedValue('free');
  });

  /** What the config holds after the last write. */
  function savedTerms(): Record<string, unknown> {
    return m.updateState.mock.calls[0][1]({ state: {} }).state.terms;
  }

  it('the question, the refusal and the saved record are in the language the person reads', async () => {
    setConsentLanguage('de');
    m.askConfirm.mockResolvedValue(false);
    await expect(resolveLicenseAuthority(vi.fn())).rejects.toThrow(
      'Die Bedingungen wurden nicht akzeptiert.'
    );
    expect(m.askConfirm).toHaveBeenCalledWith('Nicht dort.\nBedingungen akzeptieren?', false);

    m.askConfirm.mockResolvedValue(true);
    await resolveLicenseAuthority(vi.fn());
    expect(savedTerms()).toMatchObject({ method: 'cli-prompt', language: 'de' });
  });

  it('a later request sends the language that was read, not the one of today', async () => {
    m.getCurrent.mockResolvedValue({
      state: {
        terms: {
          version: '2026-11-11',
          sha256: 'a'.repeat(64),
          acceptedAt: 'x',
          method: 'cli-prompt',
          language: 'de',
        },
      },
    });
    setConsentLanguage('fr');
    await issue();
    expect(m.askConfirm).not.toHaveBeenCalled();
    // Exactly the four fields every account server knows: the saved field travels as `locale`.
    expect(m.fetch.mock.calls[0][1].body.termsAcceptance).toEqual({
      version: '2026-11-11',
      sha256: 'a'.repeat(64),
      locale: 'de',
      method: 'cli-prompt',
    });
  });

  it.each([undefined, 'xx', 'constructor'])(
    'a record whose language is %j sends the language of today',
    async (language) => {
      m.getCurrent.mockResolvedValue({
        state: {
          terms: {
            version: '2026-11-11',
            sha256: 'a'.repeat(64),
            acceptedAt: 'x',
            method: 'cli-prompt',
            ...(language ? { language } : {}),
          },
        },
      });
      setConsentLanguage('fr');
      await issue();
      expect(m.fetch.mock.calls[0][1].body.termsAcceptance.locale).toBe('fr');
    }
  );
});

describe('a ready token', () => {
  it('never prompts and never refuses', async () => {
    m.tokenState.mockReturnValue({ kind: 'ready', token: {}, serverUrl: 'x' });
    m.isAgent.mockReturnValue(true);
    setTty(true);
    await expect(resolveLicenseAuthority(vi.fn())).resolves.toBe('token');
    expect(m.askConfirm).not.toHaveBeenCalled();
    expect(m.fetch).not.toHaveBeenCalled();
  });
});

it('the English statement is the one of the shared list', async () => {
  const legal =
    await vi.importActual<typeof import('@rediacc/shared/legal')>('@rediacc/shared/legal');
  expect(legal.CLI_CONSENT_TEXTS.en.cliPlaceStatement).toContain(legal.PLACE_STATEMENT.text);
});
