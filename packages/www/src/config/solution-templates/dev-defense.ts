import type { SectionType } from '../solution-pages';
import type { SolutionTemplateOverride } from './types';

/**
 * Template overrides for the "dev-defense" page group (phase 5 rollout of the solution-page template). Each entry switches
 * one solution page to SolutionTemplate.astro: its `template` and the `sections` it keeps. Pages not listed keep
 * the long form.
 */

/**
 * The pilot's sections: the stage, the film, the steps with the three disclosures (timeline, mechanism,
 * comparison), the related solutions, the free account.
 */
const BASE: readonly SectionType[] = [
  'hero',
  'video',
  'howItWorks',
  'problem',
  'techDiff',
  'competitorComparison',
  'exploreSolutions',
  'bottomCta',
] as const;

export const overrides: Record<string, SolutionTemplateOverride> = {
  'production-parity': {
    // The measured proof band: the recorded fork isolation tutorial (a fork of a live database app: the same size
    // and the same running containers as the original), not environment-cloning's forking-tutorial timings.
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
        recent: { key: 'debugCopy', en: 'Debug a bug on a copy of app' },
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
        recent: { key: 'deleteLoadtest', en: 'Delete the orders load-test copy' },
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
        recent: { key: 'attackCopy', en: 'A copy of orders to attack' },
      },
    },
  },
  'continuous-security-testing': {
    sections: BASE,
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
        recent: { key: 'pipelineCopy', en: 'Give every pull request its own copy of app' },
      },
    },
  },
};
