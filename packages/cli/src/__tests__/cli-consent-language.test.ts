/** The root hook of rdc sets the consent language of a run, and nothing else changes its language. */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { createCli } from '../cli.js';
import { t } from '../i18n/index.js';
import { configService } from '../services/config/config-resources.js';
import {
  consentLanguage,
  resetConsentLanguageForTests,
} from '../services/core/context-language.js';
import {
  type CommandRequestContext,
  createOutputState,
  runInRequestContext,
} from '../services/core/request-context.js';

const saved: { language?: string } = {};
const LANGUAGE_ENV = ['REDIACC_LANG', 'RDC_CONSENT_LANG', 'LC_ALL', 'LC_MESSAGES', 'LANG'] as const;

async function languageOf(args: string[], path = ['language-probe']): Promise<string> {
  const cli = createCli();
  let seen = '';
  let parent = cli;
  for (const [i, name] of path.entries()) {
    const known = parent.commands.find((c) => c.name() === name);
    parent = known ?? parent.command(name);
    if (i === path.length - 1) {
      parent.action(() => {
        seen = consentLanguage();
      });
    }
  }
  await cli.parseAsync(['node', 'rdc', ...path, ...args]);
  return seen;
}

beforeEach(() => {
  for (const name of LANGUAGE_ENV) vi.stubEnv(name, undefined);
  resetConsentLanguageForTests();
  saved.language = undefined;
  vi.spyOn(configService, 'getLanguage').mockImplementation(() => Promise.resolve(saved.language));
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
  resetConsentLanguageForTests();
});

describe('the consent language of a run', () => {
  it('--lang wins over REDIACC_LANG when both are set', async () => {
    vi.stubEnv('REDIACC_LANG', 'fr');
    expect(await languageOf(['--lang', 'de'])).toBe('de');
    expect(await languageOf([])).toBe('fr');
  });

  it('REDIACC_LANG wins over the saved setting, and that over the system language', async () => {
    saved.language = 'tr';
    vi.stubEnv('LC_ALL', 'es_ES.UTF-8');
    expect(await languageOf([])).toBe('tr');
    vi.stubEnv('REDIACC_LANG', 'fr');
    expect(await languageOf([])).toBe('fr');
    vi.stubEnv('REDIACC_LANG', undefined);
    saved.language = undefined;
    expect(await languageOf([])).toBe('es');
  });

  it.each(['tr', 'zz', 'no such language', ''])(
    '--lang %j is accepted without an error',
    async (value) => {
      expect(await languageOf(['--lang', value])).toBe(value === 'tr' ? 'tr' : 'en');
    }
  );

  it('changes no other text: t() stays English', async () => {
    await languageOf(['--lang', 'de']);
    expect(t('errors.terms.required', { url: 'u' })).toMatch(/^The Terms of Service have not/);
  });
});

describe('the background helper', () => {
  it('uses the language its client handed over, not its own system language', async () => {
    vi.stubEnv('LANG', 'en_US.UTF-8');
    vi.stubEnv('RDC_CONSENT_LANG', 'de');
    expect(await languageOf([], ['executor-daemon', 'run'])).toBe('de');
    expect(process.env.RDC_CONSENT_LANG).toBe('de');
  });

  it('control: any other command ignores an inherited hand-over and chooses anew', async () => {
    vi.stubEnv('LANG', 'fr_FR.UTF-8');
    vi.stubEnv('RDC_CONSENT_LANG', 'de');
    expect(await languageOf([])).toBe('fr');
    expect(process.env.RDC_CONSENT_LANG).toBe('fr');
  });
});

it('a command dispatched for one executor request leaves the process language alone', async () => {
  await languageOf(['--lang', 'fr']);
  const context: CommandRequestContext = {
    output: createOutputState(),
    stdout: [],
    stderr: [],
    // The language comes from the dispatch: the words of a call within a context set no global option.
    rootOptions: { lang: 'de' },
  };
  expect(await runInRequestContext(context, () => languageOf(['--lang', 'de']))).toBe('de');
  expect(consentLanguage()).toBe('fr');
  expect(process.env.RDC_CONSENT_LANG).toBe('fr');
});

it('a request that names no language speaks the one its serving rdc was started with', async () => {
  vi.stubEnv('LANG', 'es_ES.UTF-8');
  await languageOf(['--lang', 'de']);
  const context: CommandRequestContext = { output: createOutputState(), stdout: [], stderr: [] };
  expect(await runInRequestContext(context, () => languageOf([]))).toBe('de');
});
