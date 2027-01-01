/** Only the consent texts follow the language of the person; every other text of rdc is English. */
import { CLI_CONSENT_TEXT_NAMES, CLI_CONSENT_TEXTS } from '@rediacc/shared/legal';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  resetConsentLanguageForTests,
  setConsentLanguage,
} from '../../services/core/context-language.js';
import { consentText } from '../consent.js';

beforeEach(() => {
  vi.stubEnv('RDC_CONSENT_LANG', undefined);
  resetConsentLanguageForTests();
});
afterEach(() => {
  vi.unstubAllEnvs();
  resetConsentLanguageForTests();
});

describe('consentText', () => {
  it('speaks the consent language and fills the tokens', () => {
    const values = { version: '2027-01-01', effective: '2027-02-01', url: 'https://x.test/$&' };
    setConsentLanguage('de');
    const text = consentText('cliTermsUpcoming', values);
    expect(text).toMatch(/^Die neuen Nutzungsbedingungen 2027-01-01 gelten ab dem 2027-02-01\./);
    expect(text).toContain('https://x.test/$&');
    setConsentLanguage('en');
    expect(consentText('cliTermsUpcoming', values)).toMatch(/^New Terms of Service 2027-01-01/);
  });

  it('refuses to show a text with an unfilled token', () => {
    setConsentLanguage('en');
    expect(() => consentText('cliContactNotice', { server: 's' })).toThrow(/cliContactNotice.*url/);
  });

  it('leaves no token in any text once its values are given', () => {
    const values = { version: 'v', effective: 'e', url: 'u', server: 's' };
    for (const language of Object.keys(CLI_CONSENT_TEXTS) as (keyof typeof CLI_CONSENT_TEXTS)[]) {
      setConsentLanguage(language);
      for (const name of CLI_CONSENT_TEXT_NAMES) {
        expect(consentText(name, values), `${language} ${name}`).not.toMatch(/\{\{|\}\}/);
      }
    }
  });
});

describe('t()', () => {
  it('is English whatever REDIACC_LANG or --lang says when the module loads', async () => {
    vi.stubEnv('REDIACC_LANG', 'de');
    const argv = process.argv;
    process.argv = [...argv, '--lang', 'tr'];
    try {
      vi.resetModules();
      const { t } = await import('../index.js');
      expect(t('errors.terms.required', { url: 'u' })).toMatch(/^The Terms of Service have not/);
    } finally {
      process.argv = argv;
    }
  });
});
