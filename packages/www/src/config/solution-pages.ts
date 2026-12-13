/**
 * Configuration for the new templateized solution pages.
 * Separate from the existing solutions.ts — both systems coexist.
 */

import { ACCOUNT_PATH } from './constants';
import { TEMPLATE_OVERRIDES } from './solution-templates';

export type SectionType =
  | 'hero'
  | 'problem'
  | 'video'
  | 'costCalculator'
  | 'howItWorks'
  | 'techDiff'
  | 'benefits'
  | 'proof'
  | 'competitorComparison'
  | 'bottomCta'
  | 'downloadShort'
  | 'exploreSolutions';

export type SolutionCategory =
  | 'dev-env'
  | 'ransomware'
  | 'multi-cloud'
  | 'backups'
  | 'encryption'
  | 'defense';

/**
 * What the page IS, mechanically: one of the three verbs the hero sentence
 * applies to a copy of the running system (Copy -> Test -> Recover), or a
 * `property` of the platform itself (encryption, audit trail, sovereignty,
 * lock-in freedom, integrations). This is the axis the solution constellation
 * lays out on. `category` remains the market-segment axis and keeps driving
 * the secondary contact link (CATEGORY_CONTACT_MAP) and node colors; the two are orthogonal.
 */
export type SolutionRole = 'copy' | 'test' | 'recover' | 'property';

export interface SolutionPageConfig {
  /** Translation content key: pages.solutionPages.<contentKey> */
  contentKey: string;
  /** Mechanism taxonomy: which verb of "Clone Production. Break Nothing." this page is */
  role: SolutionRole;
  /** Category for explore grid color coding */
  category: SolutionCategory;
  /** Which sections to render (in canonical order) */
  sections: readonly SectionType[];
  /** Calculator compute preset name (required if costCalculator in sections) */
  calculatorPreset?: string;
  /** Competitor column headers for comparison table */
  competitors?: string[];
  /**
   * The solution page template (SolutionTemplate.astro, phase 4 of the www redesign): set, the page leads with a
   * product stage and folds its details into disclosures; unset, it renders the long-form sections as before.
   * `sections` still decides which parts appear.
   */
  template?: SolutionTemplate;
}

/**
 * The hero's picture, in the operator's order of preference: the live product (a sample chat whose run the site
 * draws large), else a chat told as a story, else a textless diagram. Both chat kinds are `chat`: the player picks
 * the engine from the chat (live/player-chats.ts).
 */
export type SolutionHeroVisual =
  | {
      kind: 'chat';
      /** A file under src/data/sample-chats/solutions/ (a full chat, or a ref with the page's intent). */
      chat: string;
      /** The sidebar recent naming the chat: its key under `visual.shell.recents` and its English fallback. */
      recent: { key: string; en: string };
    }
  | {
      kind: 'diagram';
      /** A file under src/assets/images/diagrams/. */
      slug: string;
      /** The diagram's key under `visual.diagrams` (its alt text is `visual.diagrams.<key>.alt`), e.g. `approvals`. */
      diagramKey: string;
    };

export interface SolutionTemplate {
  hero: SolutionHeroVisual;
}

/**
 * The bottom CTA's primary: the free Community sign-up, the same ACCOUNT_PATH target the home
 * and /ai "Create free account" buttons use. It names no plan and opens no paid checkout.
 */
export const SOLUTION_SIGNUP_HREF = ACCOUNT_PATH;

/** True when a bottom-CTA primary opens the account sign-up, so it is tracked as an account link. */
export function opensAccountSignup(href: string): boolean {
  return href.startsWith(ACCOUNT_PATH);
}

/** Contact destinations by category for the secondary "Talk to us" link. Paths are prefixed with /{lang} at render time. */
export const CATEGORY_CONTACT_MAP: Record<SolutionCategory, string> = {
  'dev-env': '/contact?interest=dev-environments',
  ransomware: '/contact?interest=threat-response',
  'multi-cloud': '/contact?interest=disaster-recovery',
  backups: '/contact?interest=disaster-recovery',
  encryption: '/contact?interest=data-security',
  defense: '/contact?interest=data-security',
};

const ALL_SECTIONS = [
  'hero',
  'problem',
  'video',
  'costCalculator',
  'howItWorks',
  'techDiff',
  'benefits',
  'competitorComparison',
  'bottomCta',
  'downloadShort',
  'exploreSolutions',
] as const satisfies readonly SectionType[];

// A page opts in to the measured-proof section only when a published, method-backed figure exists for it.
const WITH_PROOF = ALL_SECTIONS.flatMap((s) => (s === 'benefits' ? [s, 'proof' as const] : [s]));

const SECTIONS_NO_COMPARISON = ALL_SECTIONS.filter((s) => s !== 'competitorComparison');

/** The bottom CTA's two destinations for a page, relative to the locale root for the secondary. */
export function solutionBottomCtaHrefs(config: Pick<SolutionPageConfig, 'category'>): {
  primary: string;
  secondary: string;
} {
  return { primary: SOLUTION_SIGNUP_HREF, secondary: CATEGORY_CONTACT_MAP[config.category] };
}

const BASE_PAGES: Record<string, SolutionPageConfig> = {
  'environment-cloning': {
    contentKey: 'environmentCloning',
    role: 'copy',
    category: 'dev-env',
    // The template pilot: the stage, the film, the measured fork, the steps with the timeline, the mechanism and
    // the comparison folded under them, the related solutions and the free account. The cost calculator, the
    // benefit cards and the PDF brief left with the long form.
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
    competitors: ['Codespaces', 'Coder', 'Vercel', 'Delphix', 'Neon'],
    template: {
      hero: {
        kind: 'chat',
        chat: 'environment-cloning',
        recent: { key: 'fork', en: 'Copy billing-api for an upgrade test' },
      },
    },
  },
  'infrastructure-costs': {
    contentKey: 'infrastructureCosts',
    role: 'copy',
    category: 'dev-env',
    sections: ALL_SECTIONS.filter((s) => s !== 'benefits'),
    calculatorPreset: 'infrastructure-costs',
    competitors: ['Codespaces', 'Coder', 'Vercel', 'Railway'],
  },
  'production-parity': {
    contentKey: 'productionParity',
    role: 'copy',
    category: 'dev-env',
    sections: ALL_SECTIONS,
    calculatorPreset: 'production-parity',
    competitors: ['Codespaces', 'Coder', 'Vercel', 'Railway'],
  },
  integrations: {
    contentKey: 'integrations',
    role: 'property',
    category: 'dev-env',
    sections: ALL_SECTIONS.filter((s) => s !== 'benefits'),
    calculatorPreset: 'integrations',
    competitors: ['Codespaces', 'Coder', 'Vercel', 'Railway'],
  },
  'immutable-backups': {
    contentKey: 'immutableBackups',
    role: 'recover',
    category: 'ransomware',
    sections: ALL_SECTIONS.filter((s) => s !== 'benefits'),
    calculatorPreset: 'immutable-backups',
    competitors: ['Veeam', 'Rubrik', 'Commvault', 'Druva', 'Zerto'],
  },
  'migration-safety': {
    contentKey: 'migrationSafety',
    role: 'test',
    category: 'encryption',
    sections: WITH_PROOF,
    calculatorPreset: 'migration-safety',
    competitors: ['Veeam', 'Rubrik', 'Commvault', 'Druva'],
  },
  'instant-recovery': {
    contentKey: 'instantRecovery',
    role: 'recover',
    category: 'backups',
    sections: ALL_SECTIONS,
    calculatorPreset: 'instant-recovery',
    competitors: ['Veeam', 'Rubrik', 'Commvault', 'Druva'],
  },
  'safe-os-testing': {
    contentKey: 'safeOsTesting',
    role: 'test',
    category: 'ransomware',
    sections: ALL_SECTIONS,
    calculatorPreset: 'safe-os-testing',
    competitors: ['Veeam', 'Rubrik', 'Commvault', 'Zerto'],
  },
  'retention-compliance': {
    contentKey: 'retentionCompliance',
    role: 'recover',
    category: 'backups',
    sections: ALL_SECTIONS.filter((s) => s !== 'benefits'),
    calculatorPreset: 'retention-compliance',
    competitors: ['Veeam', 'Rubrik', 'Commvault', 'Druva'],
  },
  'cloud-outage-protection': {
    contentKey: 'cloudOutageProtection',
    role: 'recover',
    category: 'multi-cloud',
    sections: ALL_SECTIONS,
    calculatorPreset: 'cloud-outage-protection',
    competitors: ['AWS Backup', 'Veeam', 'Zerto', 'Druva'],
  },
  'failover-testing': {
    contentKey: 'failoverTesting',
    role: 'test',
    category: 'multi-cloud',
    sections: WITH_PROOF,
    calculatorPreset: 'failover-testing',
    competitors: ['AWS Backup', 'Veeam', 'Zerto', 'Druva'],
  },
  'backup-verification': {
    contentKey: 'backupVerification',
    role: 'test',
    category: 'backups',
    sections: ALL_SECTIONS.filter((s) => s !== 'benefits'),
    calculatorPreset: 'backup-verification',
    competitors: ['Veeam', 'Rubrik', 'Commvault', 'Druva'],
  },
  'vulnerability-management': {
    contentKey: 'vulnerabilityManagement',
    role: 'test',
    category: 'defense',
    sections: SECTIONS_NO_COMPARISON,
    calculatorPreset: 'vulnerability-management',
  },
  'ai-pentesting': {
    contentKey: 'aiPentesting',
    role: 'test',
    category: 'defense',
    sections: SECTIONS_NO_COMPARISON,
    calculatorPreset: 'ai-pentesting',
  },
  encryption: {
    contentKey: 'encryption',
    role: 'property',
    category: 'encryption',
    sections: ALL_SECTIONS.filter((s) => s !== 'benefits'),
    calculatorPreset: 'encryption',
    competitors: ['Veeam', 'Rubrik', 'Commvault', 'Druva'],
  },
  'continuous-security-testing': {
    contentKey: 'continuousSecurityTesting',
    role: 'test',
    category: 'defense',
    sections: SECTIONS_NO_COMPARISON,
    calculatorPreset: 'continuous-security-testing',
  },
  'audit-trail': {
    contentKey: 'auditTrail',
    role: 'property',
    category: 'encryption',
    sections: ALL_SECTIONS,
    calculatorPreset: 'audit-trail',
    competitors: ['Veeam', 'Rubrik', 'Commvault', 'Druva'],
  },
  'rapid-recovery': {
    contentKey: 'rapidRecovery',
    role: 'recover',
    category: 'ransomware',
    sections: ALL_SECTIONS.filter((s) => s !== 'benefits'),
    calculatorPreset: 'rapid-recovery',
    competitors: ['Veeam', 'Rubrik', 'Commvault', 'Druva', 'Zerto'],
  },
  'data-sovereignty': {
    contentKey: 'dataSovereignty',
    role: 'property',
    category: 'encryption',
    sections: ALL_SECTIONS,
    calculatorPreset: 'data-sovereignty',
    competitors: ['Veeam', 'Rubrik', 'AWS Sovereign', 'Microsoft Bleu', 'Keepit'],
  },
  'kubernetes-cluster-mobility': {
    contentKey: 'kubernetesClusterMobility',
    role: 'copy',
    category: 'multi-cloud',
    sections: [
      'hero',
      'problem',
      'video',
      'howItWorks',
      'techDiff',
      'benefits',
      'competitorComparison',
      'bottomCta',
      'downloadShort',
      'exploreSolutions',
    ],
    competitors: ['Velero', 'Kasten K10', 'Cluster API', 'RBD Mirroring'],
  },
  'vendor-lock-in': {
    contentKey: 'vendorLockIn',
    role: 'property',
    category: 'multi-cloud',
    sections: ALL_SECTIONS,
    calculatorPreset: 'vendor-lock-in',
    competitors: ['AWS Backup', 'Veeam', 'Zerto', 'Druva'],
  },
};

/**
 * The solution pages with the template rollout applied: a page listed in a group file under
 * config/solution-templates/ takes that file's `template` and `sections`; every other page is as above.
 */
export const SOLUTION_PAGES: Record<string, SolutionPageConfig> = Object.fromEntries(
  Object.entries(BASE_PAGES).map(([slug, config]) => [
    slug,
    { ...config, ...TEMPLATE_OVERRIDES[slug] },
  ])
);
