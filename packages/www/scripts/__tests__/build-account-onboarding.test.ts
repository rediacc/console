/** The steps on the start page of the portal: every open language has its own words, and none falls back to English. */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { SITE_LOCALES } from '@rediacc/locales';
import { describe, expect, it } from 'vitest';
import { buildStep, type ManifestStep } from '../build-account-onboarding';

const { steps } = JSON.parse(
  readFileSync(
    fileURLToPath(new URL('../../src/data/account-onboarding.json', import.meta.url)),
    'utf8'
  )
) as { steps: ManifestStep[] };
const narrated = steps.find((step) => step.tutorial) as ManifestStep;
const manual = steps.find((step) => step.source === 'manual') as ManifestStep;

describe('the steps of the start page', () => {
  it('have words of their own in every open language', () => {
    expect(steps.length).toBeGreaterThan(5);
    for (const step of steps) {
      const { prose } = buildStep(step);
      expect(Object.keys(prose)).toEqual([...SITE_LOCALES]);
      for (const [lang, text] of Object.entries(prose)) {
        if (lang !== 'en') expect(text, `${step.id} ${lang}`).not.toBe(prose.en);
      }
    }
  });

  it('refuse a language without narration that has no words in the manifest', () => {
    for (const step of [narrated, manual]) {
      const prose = { ...step.prose, pl: '' };
      expect(() => buildStep({ ...step, prose })).toThrow(
        /pl prose for step .*\n.*account-onboarding/
      );
    }
  });
});
