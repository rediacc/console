/** The one choice of the consent language: --lang, REDIACC_LANG, the saved setting, the system language, English. */
import { CLI_CONSENT_TEXTS } from '@rediacc/shared/legal';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  chooseConsentLanguage,
  consentLanguage,
  handedOverConsentLanguage,
  resetConsentLanguageForTests,
  setConsentLanguage,
} from '../context-language.js';
import {
  type CommandRequestContext,
  createOutputState,
  runInRequestContext,
} from '../request-context.js';

const ALL = {
  REDIACC_LANG: 'fr',
  LC_ALL: 'es_ES.UTF-8',
  LC_MESSAGES: 'it_IT.UTF-8',
  LANG: 'pt_PT.UTF-8',
};

/** The choice under exactly these variables; a variable that is not named is unset. */
function choose(
  given: { flag?: string; saved?: string },
  env: Partial<Record<keyof typeof ALL, string>>
): string {
  for (const name of Object.keys(ALL) as (keyof typeof ALL)[]) vi.stubEnv(name, env[name]);
  return chooseConsentLanguage(given);
}

function request(): CommandRequestContext {
  return { output: createOutputState(), stdout: [], stderr: [] };
}

beforeEach(() => {
  resetConsentLanguageForTests();
  for (const name of [...Object.keys(ALL), 'RDC_CONSENT_LANG']) vi.stubEnv(name, undefined);
});
afterEach(() => {
  vi.unstubAllEnvs();
  resetConsentLanguageForTests();
});

describe('chooseConsentLanguage', () => {
  it('takes --lang, then REDIACC_LANG, then the saved setting, then the system language', () => {
    expect(choose({ flag: 'de', saved: 'tr' }, ALL)).toBe('de');
    expect(choose({ saved: 'tr' }, ALL)).toBe('fr');
    expect(choose({ saved: 'tr' }, { ...ALL, REDIACC_LANG: undefined })).toBe('tr');
    expect(choose({}, { ...ALL, REDIACC_LANG: undefined })).toBe('es');
  });

  it('reads LC_ALL before LC_MESSAGES before LANG, and an empty variable as unset', () => {
    expect(choose({}, { LC_MESSAGES: 'it_IT', LANG: 'pt_PT' })).toBe('it');
    expect(choose({}, { LC_ALL: '', LC_MESSAGES: '', LANG: 'pt_PT' })).toBe('pt');
    expect(choose({}, { LC_ALL: 'C.UTF-8', LANG: 'de_DE.UTF-8' })).toBe('en');
    expect(choose({}, {})).toBe('en');
  });

  it('takes the language out of a region, a character set and a modifier', () => {
    for (const value of ['de', 'DE', 'de-AT', 'de_DE.UTF-8', 'de.UTF-8', 'de@euro']) {
      expect(choose({ flag: value }, {}), value).toBe('de');
    }
  });

  it('answers English to a value that names no language of the texts, whatever it is', () => {
    for (const value of ['xx', 'klingon', '../etc', 'constructor', '__proto__', '-']) {
      expect(choose({ flag: value }, ALL), value).toBe('en');
      expect(choose({ saved: value }, {}), value).toBe('en');
    }
  });

  it('knows every language the consent texts are written in', () => {
    const languages = Object.keys(CLI_CONSENT_TEXTS);
    expect(languages).toContain('ko');
    expect(languages.map((flag) => choose({ flag }, {}))).toEqual(languages);
  });
});

describe('the language in force', () => {
  it('is handed to a spawned process in RDC_CONSENT_LANG', () => {
    expect(handedOverConsentLanguage()).toBeUndefined();
    setConsentLanguage('de');
    expect(consentLanguage()).toBe('de');
    expect(process.env.RDC_CONSENT_LANG).toBe('de');
    expect(handedOverConsentLanguage()).toBe('de');
  });

  it('is chosen from the environment while nothing was set', () => {
    vi.stubEnv('REDIACC_LANG', 'tr');
    expect(consentLanguage()).toBe('tr');
  });

  it('a hand-over that names no language is no hand-over', () => {
    expect(handedOverConsentLanguage({ RDC_CONSENT_LANG: 'xx' })).toBeUndefined();
  });

  it('of one executor request never reaches another request or the process', async () => {
    setConsentLanguage('fr');
    const seen = await Promise.all(
      (['de', 'tr'] as const).map((lang) =>
        runInRequestContext(request(), async () => {
          setConsentLanguage(lang);
          await new Promise((resolve) => setTimeout(resolve, 5));
          return consentLanguage();
        })
      )
    );
    expect(seen).toEqual(['de', 'tr']);
    expect(consentLanguage()).toBe('fr');
    expect(process.env.RDC_CONSENT_LANG).toBe('fr');
    await expect(
      runInRequestContext(request(), () => Promise.resolve(consentLanguage()))
    ).resolves.toBe('fr');
  });
});
