import type { SectionType } from '../solution-pages';
import type { SolutionTemplateOverride } from './types';

/**
 * Template overrides for the "dev-defense" page group (phase 5 rollout of the solution-page template). Each entry switches
 * one solution page to SolutionTemplate.astro: its `template` and the `sections` it keeps. Pages not listed keep
 * the long form.
 */

/** The pilot's sections: the stage, the film, the steps with the disclosures, the related solutions, the free account. */
const BASE: readonly SectionType[] = [
  'hero',
  'video',
  'howItWorks',
  'problem',
  'techDiff',
  'exploreSolutions',
  'bottomCta',
];

export const overrides: Record<string, SolutionTemplateOverride> = {
  'production-parity': {
    // The measured proof band: the recorded forking tutorial, the same fork `repo fork --up` runs.
    sections: [
      'hero',
      'video',
      'proof',
      'howItWorks',
      'problem',
      'techDiff',
      'competitorComparison',
      'exploreSolutions',
      'bottomCta',
    ],
    template: {
      hero: {
        kind: 'chat',
        chat: 'production-parity',
        recent: { key: 'debugCopy', en: 'Debug a bug on a copy of billing-api' },
      },
    },
  },
  'infrastructure-costs': {
    sections: [
      'hero',
      'video',
      'howItWorks',
      'problem',
      'techDiff',
      'competitorComparison',
      'exploreSolutions',
      'bottomCta',
    ],
    template: {
      hero: {
        kind: 'chat',
        chat: 'infrastructure-costs',
        recent: { key: 'deleteLoadtest', en: 'Delete the shop load-test copy' },
      },
    },
  },
  'vulnerability-management': {
    sections: BASE,
    template: {
      hero: {
        kind: 'chat',
        chat: 'vulnerability-management',
        recent: { key: 'cve', en: 'Known exploited vulnerabilities on Frankfurt' },
      },
    },
  },
  'ai-pentesting': {
    sections: BASE,
    template: {
      hero: {
        kind: 'chat',
        chat: 'ai-pentesting',
        recent: { key: 'attackCopy', en: 'A copy of shop to attack' },
      },
    },
  },
  'continuous-security-testing': {
    // No techDiff: its mechanism popover shows the copy-on-write drawing, and the main path forks nothing.
    sections: BASE.filter((s) => s !== 'techDiff'),
    template: {
      hero: {
        kind: 'chat',
        chat: 'continuous-security-testing',
        recent: { key: 'advisoryAll', en: 'Check every app against the new advisory' },
      },
    },
  },
  integrations: {
    // CI from the CLI: fork, health, delete. No cost calculator, benefit cards or PDF brief (unbacked webhook claims).
    sections: [
      'hero',
      'video',
      'howItWorks',
      'problem',
      'techDiff',
      'competitorComparison',
      'exploreSolutions',
      'bottomCta',
    ],
    template: {
      hero: {
        kind: 'chat',
        chat: 'integrations',
        recent: { key: 'pipelineCopy', en: 'Give every pull request its own copy of shop' },
      },
    },
  },
};
