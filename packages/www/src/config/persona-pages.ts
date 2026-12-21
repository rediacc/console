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
   * solution page, so this is required; a page that draws its own comparison (`body`) passes none.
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
  /**
   * The page's own sections between the film and the related solutions (PersonaPage.astro): `agent-guardrails` is
   * the for-ai-agents page's problem, six limits, comparison, how it connects, limits and FAQ
   * (AgentGuardrails.astro), with its rows drawn there instead of as the template's.
   */
  body?: 'agent-guardrails';
  /** The bottom band's second link, after the free account. Internal hrefs are relative to /{lang}. */
  secondary: { href: string; external?: boolean; labelKey: string; labelEn: string };
}

/** The bottom CTA's primary on every persona page: the free account. */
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
    // The same recorded fork as the environment-cloning page, so the proof band is the same sourced numbers; the
    // chat forks the team's own Nextcloud (src/data/sample-chats/personas/for-devops.json).
    sections: SECTIONS,
    competitors: ['Codespaces', 'Coder', 'Vercel', 'Delphix', 'Neon'],
    template: {
      hero: {
        kind: 'chat',
        chat: 'for-devops',
        recent: { key: 'forkNextcloud', en: 'Copy nextcloud for an upgrade test' },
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
    // The restore drill (shop from fra-1 onto the standby hel-1), to match the headline's promise of a
    // recovery that can be rehearsed; the page's step commands use the same names.
    template: {
      hero: {
        kind: 'chat',
        chat: 'failover-testing',
        recent: { key: 'failoverDrill', en: 'Run a restore drill on a standby' },
      },
    },
    worry: {
      key: 'pages.personaPages.forCtos.worry',
      en: 'Can we prove a restore works before anyone asks?',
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
      // A persona page speaks to a buyer in a company: its pricing link presets a team's size on the "Size it" bar (#teams, PLAN-pricing-audience-tabs.md PT4).
      href: '/pricing#teams',
      labelKey: 'pages.personaPages.forCeos.bottomCta.secondary',
      labelEn: 'See pricing',
    },
  },
  'for-ai-agents': {
    contentKey: 'forAiAgents',
    personaType: 'ai-agent',
    role: 'test',
    // "AI agents, with guardrails" (operator-approved design 2026-12-17): the hero, the film, then the page's own
    // sections (body) in place of the template's steps and disclosures; its comparison is drawn there, visible.
    sections: ['hero', 'video', 'exploreSolutions', 'bottomCta'],
    competitors: [],
    body: 'agent-guardrails',
    // The agent's own run: it checks the advisory, tries the fix on a copy, and the production step waits for a
    // person's passkey (fix-a-cve). The recent names it from the agent's side.
    template: {
      hero: {
        kind: 'chat',
        chat: 'vulnerability-management',
        recent: { key: 'agentFix', en: 'Let an agent fix it, inside limits' },
      },
    },
    worry: {
      key: 'pages.personaPages.forAiAgents.worry',
      en: 'Can an agent fix this but leave production to me?',
    },
    secondary: {
      href: '/docs/ai-agents-safety',
      labelKey: 'pages.personaPages.forAiAgents.bottomCta.secondary',
      labelEn: 'Read the agent safety docs',
    },
  },
};
