import type { SectionType } from '../solution-pages';
import type { SolutionTemplateOverride } from './types';

/**
 * Template overrides for the "multicloud-encryption" page group (phase 5 rollout of the solution-page template). Each entry switches
 * one solution page to SolutionTemplate.astro: its `template` and the `sections` it keeps. Pages not listed keep
 * the long form. `encryption` moved to the template with a single-turn chat that reads who holds the key to files.
 */
// The pilot's sections (see 'environment-cloning' in config/solution-pages.ts), with and without the proof band. Every
// page keeps "See the mechanism" ('techDiff'): its note and picture are the page's own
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

// Proof only where the page's en.json carries its own sourced item: the Kubernetes fork and move (measured in the KVM test lab, blog post fork-a-running-kubernetes-cluster) and the repository move (20.5 s of downtime for 2 GB, recorded in the live migration tutorial, public/assets/tutorials/tutorial-live-migration.cast).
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

export const overrides: Record<string, SolutionTemplateOverride> = {
  'cloud-outage-protection': {
    template: {
      hero: {
        kind: 'chat',
        chat: 'cloud-outage-protection',
        recent: { key: 'restoreElsewhere', en: 'Bring orders up in Paris' },
      },
    },
    sections: SECTIONS,
  },
  'failover-testing': {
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
        recent: { key: 'moveCluster', en: 'Move the prod cluster to server-2' },
      },
    },
    sections: SECTIONS_WITH_PROOF,
  },
  encryption: {
    template: {
      hero: {
        kind: 'chat',
        chat: 'encryption',
        recent: { key: 'keyHolders', en: 'Who can open files?' },
      },
    },
    sections: SECTIONS,
  },
  'vendor-lock-in': {
    template: {
      hero: {
        kind: 'chat',
        chat: 'vendor-lock-in',
        recent: { key: 'move', en: 'Move files to {targetCity}' },
      },
    },
    sections: SECTIONS,
  },
  'migration-safety': {
    template: {
      hero: {
        kind: 'chat',
        chat: 'migration-safety',
        recent: { key: 'migrateEncrypted', en: 'Move accounting to Helsinki' },
      },
    },
    sections: SECTIONS_WITH_PROOF,
  },
  'audit-trail': {
    template: {
      hero: {
        kind: 'chat',
        chat: 'audit-trail',
        recent: { key: 'auditVerify', en: 'Check the audit log for edited lines' },
      },
    },
    sections: SECTIONS,
  },
  'data-sovereignty': {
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
