import type { SectionType, SolutionPageConfig } from '../solution-pages';
import type { SolutionTemplateOverride } from './types';

/**
 * A group entry may also set the comparison's columns (`competitors`): each column names a product whose every
 * cell is backed by one of the page's references, so a page keeps only the competitors its sources cover.
 */
type GroupOverride = SolutionTemplateOverride & Pick<SolutionPageConfig, 'competitors'>;

/**
 * Template overrides for the "multicloud-encryption" page group (phase 5 rollout of the solution-page template). Each entry switches
 * one solution page to SolutionTemplate.astro: its `template` and the `sections` it keeps. Pages not listed keep
 * the long form. `encryption` moved to the template with a single-turn chat that reads who holds billing-api's key.
 */
// The pilot's sections (see 'environment-cloning' in config/solution-pages.ts), with and without the proof band.
// Every page keeps "See the mechanism" ('techDiff'): its note and picture are the page's own
// (components/solution-pages/mechanism.ts), so all solution pages carry the same objects.
const SECTIONS = [
  'hero',
  'video',
  'howItWorks',
  'problem',
  'techDiff',
  'competitorComparison',
  'exploreSolutions',
  'bottomCta',
] as const satisfies readonly SectionType[];

// Proof only where the page's en.json carries its own sourced item: the Kubernetes fork and move (measured in the KVM
// test lab, blog post fork-a-running-kubernetes-cluster) and the repository move (20.5 s of downtime for 2 GB,
// recorded in the live migration tutorial, public/assets/tutorials/tutorial-live-migration.cast).
const SECTIONS_WITH_PROOF = [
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

export const overrides: Record<string, GroupOverride> = {
  'cloud-outage-protection': {
    // AWS Backup left: no reference on the page covers its cross-cloud copies or change-only transfers.
    competitors: ['Veeam', 'Zerto', 'Druva'],
    template: {
      hero: {
        kind: 'chat',
        chat: 'cloud-outage-protection',
        recent: { key: 'restoreElsewhere', en: 'Bring shop up in Paris' },
      },
    },
    sections: SECTIONS,
  },
  'failover-testing': {
    // AWS Backup and Druva left: the page's references do not cover their failover tests.
    competitors: ['Veeam', 'Zerto'],
    template: {
      hero: {
        kind: 'chat',
        chat: 'failover-testing',
        recent: { key: 'failoverDrill', en: 'Run a restore drill on a standby' },
      },
    },
    // No proof band (F5 review, item 6): the measured number is a Kubernetes cluster fork, not this page's
    // restore drill, and no restore-drill number has a source yet.
    sections: SECTIONS,
  },
  'kubernetes-cluster-mobility': {
    template: {
      hero: {
        kind: 'chat',
        chat: 'kubernetes-cluster-mobility',
        recent: { key: 'moveCluster', en: 'Move the prod cluster to Amsterdam' },
      },
    },
    sections: SECTIONS_WITH_PROOF,
  },
  encryption: {
    template: {
      hero: {
        kind: 'chat',
        chat: 'encryption',
        recent: { key: 'keyHolders', en: 'Who can open billing-api?' },
      },
    },
    sections: SECTIONS,
  },
  'vendor-lock-in': {
    // AWS Backup and Druva left: no reference on the page covers moving a stack between providers with them.
    competitors: ['Veeam', 'Zerto'],
    template: {
      hero: {
        kind: 'chat',
        chat: 'vendor-lock-in',
        recent: { key: 'move', en: 'Move mail to {targetCity}' },
      },
    },
    sections: SECTIONS,
  },
  'migration-safety': {
    // Druva left: no reference on the page covers restoring it to another platform.
    competitors: ['Veeam', 'Rubrik', 'Commvault'],
    template: {
      hero: {
        kind: 'chat',
        chat: 'migration-safety',
        recent: { key: 'migrateEncrypted', en: 'Move billing-api to Helsinki' },
      },
    },
    sections: SECTIONS_WITH_PROOF,
  },
  'audit-trail': {
    template: {
      hero: {
        kind: 'chat',
        chat: 'audit-trail',
        recent: { key: 'auditVerify', en: 'Prove the audit log was not edited' },
      },
    },
    sections: SECTIONS,
  },
  'data-sovereignty': {
    // Veeam, Rubrik and Microsoft Bleu left: the page's references do not cover their owners or key custody.
    competitors: ['AWS Sovereign', 'Keepit'],
    template: {
      hero: {
        kind: 'chat',
        chat: 'data-sovereignty',
        recent: { key: 'configWhere', en: 'Where is our config kept?' },
      },
    },
    sections: SECTIONS,
  },
};
