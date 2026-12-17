import type { SectionType, SolutionPageConfig } from '../solution-pages';
import type { SolutionTemplateOverride } from './types';

/**
 * A group entry may also set the comparison's columns (`competitors`): each column names a product whose every
 * cell is backed by one of the page's references, so a page keeps only the competitors its sources cover.
 */
type GroupOverride = SolutionTemplateOverride & Pick<SolutionPageConfig, 'competitors'>;

/**
 * Template overrides for the "backups-ransomware" page group (phase 5 rollout of the solution-page template). Each entry switches
 * one solution page to SolutionTemplate.astro: its `template` and the `sections` it keeps. Pages not listed keep
 * the long form.
 */
// The pilot's sections (see 'environment-cloning' in config/solution-pages.ts). No proof band: the backup figures
// in the repo's plans have no published method page for SPProof to link, so it stays out until one exists.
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

export const overrides: Record<string, GroupOverride> = {
  'immutable-backups': {
    // Zerto left: no reference on the page covers how it locks backups against deletion.
    competitors: ['Veeam', 'Rubrik', 'Commvault', 'Druva'],
    template: {
      hero: {
        kind: 'chat',
        chat: 'immutable-backups',
        recent: { key: 'immutableBackups', en: 'Check how backups are protected' },
      },
    },
    sections: SECTIONS,
  },
  'rapid-recovery': {
    template: {
      hero: {
        kind: 'chat',
        chat: 'rapid-recovery',
        recent: { key: 'rapidRecovery', en: 'Restore shop from before the attack' },
      },
    },
    sections: SECTIONS,
  },
  'safe-os-testing': {
    template: {
      hero: {
        kind: 'chat',
        chat: 'safe-os-testing',
        recent: { key: 'safeUpdate', en: 'Test an update on a copy of website' },
      },
    },
    sections: SECTIONS,
  },
  'instant-recovery': {
    template: {
      hero: {
        kind: 'chat',
        chat: 'instant-recovery',
        recent: { key: 'restoreApp', en: 'Restore accounting from backup' },
      },
    },
    sections: SECTIONS,
  },
  'retention-compliance': {
    template: {
      hero: {
        kind: 'chat',
        chat: 'retention-compliance',
        recent: { key: 'retentionPreview', en: 'Preview the next backup clean-up' },
      },
    },
    sections: SECTIONS,
  },
  'backup-verification': {
    template: {
      hero: {
        kind: 'chat',
        chat: 'backup-verification',
        recent: { key: 'verifyBackup', en: "Prove last night's backup restores" },
      },
    },
    sections: SECTIONS,
  },
};
