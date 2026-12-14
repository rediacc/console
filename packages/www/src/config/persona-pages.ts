/**
 * Configuration for persona-targeted landing pages.
 * Parallel to solution-pages.ts. A persona page renders through the same solution page template
 * (SolutionTemplate.astro, via PersonaPage.astro) with its own subtree of the catalog,
 * pages.personaPages.<contentKey>, as `content`.
 */

import { ACCOUNT_PATH, EXTERNAL_LINKS } from './constants';
import type { SectionType, SolutionRole, SolutionTemplate } from './solution-pages';

export type PersonaType = 'devops' | 'cto' | 'ceo' | 'ai-agent';

export interface PersonaPageConfig {
  /** Translation content key: pages.personaPages.<contentKey> */
  contentKey: string;
  /** Which persona this page targets */
  personaType: PersonaType;
  /** The solution role the related-solutions constellation focuses on. */
  role: SolutionRole;
  /** Which sections to render (in the template's order) */
  sections: readonly SectionType[];
  /**
   * The comparison disclosure's competitor columns, in the order of `comparison.features[].values` in the page's
   * catalog subtree (the last value is Rediacc's). Every persona page carries the same three disclosures as a
   * solution page, so this is required.
   */
  competitors: readonly string[];
  /** The hero's picture: the live product playing one sample chat. */
  template: SolutionTemplate;
  /**
   * The persona's own worry, the talk cloud before the hero chat's question (live/intent.ts), in place of the
   * solution chat's: the same chat, told from this reader's side. `key` is its catalog key, `en` the English
   * (at most WORRY_MAX characters, first person, no statistics: src/data/sample-chats/index.ts).
   */
  worry: { key: string; en: string };
  /** The bottom band's second link, after the free Community account. Internal hrefs are relative to /{lang}. */
  secondary: { href: string; external?: boolean; labelKey: string; labelEn: string };
}

/** The bottom CTA's primary on every persona page: the free Community account. */
export const PERSONA_PRIMARY_HREF = ACCOUNT_PATH;

const SECTIONS = [
  'hero',
  'video',
  'proof',
  'howItWorks',
  'problem',
  'techDiff',
  'competitorComparison',
  'exploreSolutions',
  'bottomCta',
] as const satisfies readonly SectionType[];

const without = (...gone: SectionType[]) => SECTIONS.filter((s) => !gone.includes(s));

export const PERSONA_PAGES: Record<string, PersonaPageConfig> = {
  'for-devops': {
    contentKey: 'forDevops',
    personaType: 'devops',
    role: 'copy',
    // The same recorded fork as the environment-cloning page, so the proof band is the same sourced numbers.
    sections: SECTIONS,
    competitors: ['Codespaces', 'Coder', 'Vercel', 'Delphix', 'Neon'],
    template: {
      hero: {
        kind: 'chat',
        chat: 'environment-cloning',
        recent: { key: 'fork', en: 'Copy billing-api for an upgrade test' },
      },
    },
    worry: {
      key: 'pages.personaPages.forDevops.worry',
      en: 'I need a copy of production today, not after a ticket.',
    },
    secondary: {
      href: '/docs/tutorial-forking',
      labelKey: 'pages.personaPages.forDevops.bottomCta.secondary',
      labelEn: 'Read the forking tutorial',
    },
  },
  'for-ctos': {
    contentKey: 'forCtos',
    personaType: 'cto',
    role: 'property',
    sections: without('proof'),
    competitors: ['Veeam', 'Rubrik', 'Commvault', 'Druva', 'Zerto'],
    template: {
      hero: {
        kind: 'chat',
        chat: 'vendor-lock-in',
        recent: { key: 'move', en: 'Move mail to another city' },
      },
    },
    // Fits the move chat it plays today; with the failover-testing card chat (fact-check, personas) it becomes
    // "Can we prove a restore works before anyone asks?".
    worry: {
      key: 'pages.personaPages.forCtos.worry',
      en: 'I need a way off this cloud without a long outage.',
    },
    secondary: {
      href: EXTERNAL_LINKS.SCHEDULE_CONSULTATION,
      external: true,
      labelKey: 'pages.personaPages.forCtos.bottomCta.secondary',
      labelEn: 'Schedule an architecture review',
    },
  },
  'for-ceos': {
    contentKey: 'forCeos',
    personaType: 'ceo',
    role: 'recover',
    sections: without('proof'),
    competitors: ['Veeam', 'Rubrik', 'Commvault', 'Druva'],
    template: {
      hero: {
        kind: 'chat',
        chat: 'rapid-recovery',
        recent: { key: 'restoreShop', en: 'Restore shop from before the attack' },
      },
    },
    worry: {
      key: 'pages.personaPages.forCeos.worry',
      en: 'If we are hit tonight, how soon do we sell again?',
    },
    secondary: {
      href: '/pricing',
      labelKey: 'pages.personaPages.forCeos.bottomCta.secondary',
      labelEn: 'See pricing',
    },
  },
  'for-ai-agents': {
    contentKey: 'forAiAgents',
    personaType: 'ai-agent',
    role: 'test',
    sections: without('proof'),
    // Two kinds of tool, not named vendors: the repo holds no vendor sources for agent tooling.
    competitors: ['Web dashboard', 'Cloud CLI'],
    template: {
      hero: {
        kind: 'chat',
        chat: 'vulnerability-management',
        recent: { key: 'cve', en: 'Known exploited vulnerabilities on Frankfurt' },
      },
    },
    worry: {
      key: 'pages.personaPages.forAiAgents.worry',
      en: 'Can an agent fix this but leave production to me?',
    },
    secondary: {
      href: '/docs/ai-agents-overview',
      labelKey: 'pages.personaPages.forAiAgents.bottomCta.secondary',
      labelEn: 'Read the agent docs',
    },
  },
};
