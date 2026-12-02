import { describe, expect, it, vi } from 'vitest';
import { consentNoticeFor } from '../index.js';

/**
 * consentNoticeFor over a fixture consent module, so both web variants are exercised whatever
 * the catalogs carry today (agent/plans/PLAN-terms-region-notice.md G1). legal.test.ts holds the
 * real generated module to the same contract.
 */
vi.mock('../consent.generated.js', () => {
  const per = <T>(v: T) =>
    Object.fromEntries(
      ['en', 'de', 'es', 'fr', 'ja', 'ar', 'ru', 'tr', 'zh', 'et', 'ko', 'pt', 'it'].map((l) => [
        l,
        v,
      ])
    );
  return {
    CONSENT_NOTICES: {
      ...per({
        'web-checkbox': '',
        'cli-prompt': '',
        'cli-flag-unattended': '',
        'stripe-checkout': '',
      }),
      en: {
        'web-checkbox': 'I agree to the Terms <T>.',
        'cli-prompt': 'Accept <T>?',
        'cli-flag-unattended': 'Pass --accept-terms.',
        'stripe-checkout': 'I accept <T>.',
      },
      de: {
        'web-checkbox': 'Ich stimme zu <T>.',
        'cli-prompt': 'Annehmen <T>?',
        'cli-flag-unattended': '--accept-terms.',
        'stripe-checkout': 'Ich akzeptiere <T>.',
      },
    },
    CONSENT_NOTICE_SHA256: {
      ...per({
        'web-checkbox': '',
        'cli-prompt': '',
        'cli-flag-unattended': '',
        'stripe-checkout': '',
      }),
      en: {
        'web-checkbox': 'sha-en-label',
        'cli-prompt': 'sha-en-cli',
        'cli-flag-unattended': 'sha-en-flag',
        'stripe-checkout': 'sha-en-stripe',
      },
      de: {
        'web-checkbox': 'sha-de-label',
        'cli-prompt': 'sha-de-cli',
        'cli-flag-unattended': 'sha-de-flag',
        'stripe-checkout': 'sha-de-stripe',
      },
    },
    CONSENT_WEB_US_NOTICE: { ...per(''), en: 'US users: see Section 26 <T#us-arbitration>.' },
    CONSENT_WEB_US_SHA256: { ...per(''), en: 'sha-en-us' },
    CONSENT_MARKUP: per({ webCheckbox: '', webUsNotice: '' }),
  };
});

describe('consentNoticeFor', () => {
  it('web-checkbox DEFAULT is the label alone, with the label hash', () => {
    expect(consentNoticeFor('web-checkbox', 'en', 'DEFAULT')).toEqual({
      text: 'I agree to the Terms <T>.',
      sha256: 'sha-en-label',
    });
  });

  it('web-checkbox US is the label, a newline and the US line, with the US hash', () => {
    expect(consentNoticeFor('web-checkbox', 'en', 'US')).toEqual({
      text: 'I agree to the Terms <T>.\nUS users: see Section 26 <T#us-arbitration>.',
      sha256: 'sha-en-us',
    });
  });

  it('web-checkbox US is empty, never the bare label, while a locale has no US line', () => {
    expect(consentNoticeFor('web-checkbox', 'de', 'US')).toEqual({ text: '', sha256: '' });
    expect(consentNoticeFor('web-checkbox', 'de', 'DEFAULT').text).toBe('Ich stimme zu <T>.');
  });

  it('a non-web method returns the same notice under both variants', () => {
    for (const method of ['cli-prompt', 'cli-flag-unattended', 'stripe-checkout'] as const) {
      const us = consentNoticeFor(method, 'en', 'US');
      expect(consentNoticeFor(method, 'en', 'DEFAULT')).toEqual(us);
      expect(us.text).not.toBe('');
    }
    expect(consentNoticeFor('cli-prompt', 'de', 'US')).toEqual({
      text: 'Annehmen <T>?',
      sha256: 'sha-de-cli',
    });
  });
});
