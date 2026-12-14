import type { SectionType } from '../solution-pages';
import type { SolutionTemplateOverride } from './types';

/**
 * Template overrides for the "multicloud-encryption" page group (phase 5 rollout of the solution-page template). Each entry switches
 * one solution page to SolutionTemplate.astro: its `template` and the `sections` it keeps. Pages not listed keep
 * the long form. `encryption` moved to the template with a single-turn chat that reads who holds billing-api's key.
 */
// The pilot's sections (see 'environment-cloning' in config/solution-pages.ts), with and without the proof band.
// No 'techDiff' (fact check, images): the template's mechanism popover always draws mechanism-cow.svg with the
// btrfs copy-on-write note (SolutionTemplate.astro), and no page of this group forks a repository. The page's
// techDiff copy stays in en.json for the long form; it returns here when the template takes a per-page note.
const SECTIONS = [
  'hero',
  'video',
  'howItWorks',
  'problem',
  'competitorComparison',
  'exploreSolutions',
  'bottomCta',
] as const satisfies readonly SectionType[];

// Proof only where the page's en.json carries a sourced item (the Kubernetes fork and move, measured in the KVM
// test lab and published in the blog post fork-a-running-kubernetes-cluster).
const SECTIONS_WITH_PROOF = [
  'hero',
  'video',
  'proof',
  'howItWorks',
  'problem',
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
        recent: { key: 'restoreElsewhere', en: 'Bring shop up in Paris' },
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
