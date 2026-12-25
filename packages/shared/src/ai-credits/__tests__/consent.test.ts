import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { AI_CONSENT_VERSION } from '../consent.js';

/**
 * The list of the versions, which rediacc_ci.deploy.proxy_configs reads too. A changed text is a new version, or
 * organizations that accepted the old one would be taken to have accepted the new one: add an entry, never edit one.
 * private/account/tests/unit/ai-consent-texts.test.ts holds the texts against the hashes.
 */
const VERSIONS = (
  JSON.parse(
    readFileSync(new URL('../../../../../.ci/config/rediacc-ai.json', import.meta.url), 'utf8')
  ) as { consent_texts: Record<string, { sha256: string; final: string }> }
).consent_texts;

describe('the version of the consent text of Rediacc AI', () => {
  it('is the newest of the list, which has a hash for each', () => {
    expect(Math.max(...Object.keys(VERSIONS).map(Number))).toBe(AI_CONSENT_VERSION);
    for (const { sha256 } of Object.values(VERSIONS)) expect(sha256).toMatch(/^[0-9a-f]{64}$/);
  });

  it('is not final until somebody is named who said so', () => {
    const { final } = VERSIONS[AI_CONSENT_VERSION];
    expect(final === '' || /^\d{4}-\d{2}-\d{2} [^:]{2,}: \S/.test(final)).toBe(true);
  });
});
