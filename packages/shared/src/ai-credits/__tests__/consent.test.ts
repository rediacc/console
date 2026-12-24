import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import {
  AI_CONSENT_PLACEHOLDER,
  AI_CONSENT_TEXTS,
  AI_CONSENT_VERSION,
  aiConsentNotice,
  aiConsentText,
} from '../consent.js';

/**
 * The hash of every text of each version, in the order of the languages. A changed text is a new version, or
 * organizations that accepted the old one would be taken to have accepted the new one: add a line, never edit one.
 */
const VERSIONS: Record<number, string> = {
  1: '7dc18525cbadaccfc21a1416529d78030ecf4503de615d0744da2522aae25dfc',
};

const hashOfAll = () => {
  const texts = Object.entries(AI_CONSENT_TEXTS).sort(([a], [b]) => a.localeCompare(b));
  const canonical = texts.map(([language, text]) => [language, aiConsentNotice(text)]);
  return createHash('sha256').update(JSON.stringify(canonical)).digest('hex');
};

describe('the consent text of Rediacc AI', () => {
  it('is the one its version names', () => {
    expect(VERSIONS[AI_CONSENT_VERSION]).toBe(hashOfAll());
    expect(Math.max(...Object.keys(VERSIONS).map(Number))).toBe(AI_CONSENT_VERSION);
  });

  it('answers a language it lacks with the English text, and says that it is English', () => {
    expect(aiConsentText('xx')).toEqual({ language: 'en', text: AI_CONSENT_TEXTS.en });
    expect(aiConsentText('constructor').language).toBe('en');
    expect(aiConsentText('en').language).toBe('en');
  });

  it('marks a placeholder in its heading, where nobody overlooks it, and does not translate it', () => {
    const marked = Object.values(AI_CONSENT_TEXTS).filter((text) =>
      aiConsentNotice(text).includes(AI_CONSENT_PLACEHOLDER)
    );
    for (const text of marked) expect(text.title).toContain(AI_CONSENT_PLACEHOLDER);
    if (marked.length > 0) expect(Object.keys(AI_CONSENT_TEXTS)).toEqual(['en']);
  });
});
