import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  AI_CONSENT_PLACEHOLDER,
  AI_CONSENT_TEXTS,
  AI_CONSENT_VERSION,
  aiConsentNotice,
  aiConsentText,
} from '../consent.js';

/**
 * Each version with the hash of all its texts, in the order of the languages, and whether it is the final text
 * (`final` names who said so). A changed text is a new version, or organizations that accepted the old one would be
 * taken to have accepted the new one: add an entry, never edit one. rediacc_ci.deploy.proxy_configs reads the same list.
 */
const VERSIONS = (
  JSON.parse(
    readFileSync(new URL('../../../../../.ci/config/rediacc-ai.json', import.meta.url), 'utf8')
  ) as { consent_texts: Record<string, { sha256: string; final: string }> }
).consent_texts;

const hashOfAll = () => {
  const texts = Object.entries(AI_CONSENT_TEXTS).sort(([a], [b]) => a.localeCompare(b));
  const canonical = texts.map(([language, text]) => [language, aiConsentNotice(text)]);
  return createHash('sha256').update(JSON.stringify(canonical)).digest('hex');
};

describe('the consent text of Rediacc AI', () => {
  it('is the one its version names', () => {
    expect(VERSIONS[AI_CONSENT_VERSION]?.sha256).toBe(hashOfAll());
    expect(Math.max(...Object.keys(VERSIONS).map(Number))).toBe(AI_CONSENT_VERSION);
  });

  it('answers a language it lacks with the English text, and says that it is English', () => {
    expect(aiConsentText('xx')).toEqual({ language: 'en', text: AI_CONSENT_TEXTS.en });
    expect(aiConsentText('constructor').language).toBe('en');
    expect(aiConsentText('en').language).toBe('en');
  });

  it('is either called final, and carries no marker, or marked in its heading and not translated', () => {
    const texts = Object.values(AI_CONSENT_TEXTS);
    const isFinal = VERSIONS[AI_CONSENT_VERSION]?.final !== '';
    for (const text of texts) {
      expect(text.title.includes(AI_CONSENT_PLACEHOLDER)).toBe(!isFinal);
      expect(aiConsentNotice(text).includes(AI_CONSENT_PLACEHOLDER)).toBe(!isFinal);
    }
    if (!isFinal) expect(Object.keys(AI_CONSENT_TEXTS)).toEqual(['en']);
  });
});
