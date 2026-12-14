import type { SectionType } from '../solution-pages';
import type { SolutionTemplateOverride } from './types';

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

// Pages where no fork happens (everything but safe-os-testing) drop 'techDiff': its popover shows the shared
// copy-on-write drawing and note (SPTechDiff.astro), which is off-topic for a restore, a delete delay, a retention
// rule or a verification. safe-os-testing forks a copy, so its figure stays.
const SECTIONS_NO_FORK = SECTIONS.filter((s) => s !== 'techDiff');

export const overrides: Record<string, SolutionTemplateOverride> = {
  'immutable-backups': {
    template: {
      hero: {
        kind: 'chat',
        chat: 'immutable-backups',
        recent: { key: 'immutableBackups', en: 'Check how backups are protected' },
      },
    },
    sections: SECTIONS_NO_FORK,
  },
  'rapid-recovery': {
    template: {
      hero: {
        kind: 'chat',
        chat: 'rapid-recovery',
        recent: { key: 'rapidRecovery', en: 'Restore production from before the attack' },
      },
    },
    sections: SECTIONS_NO_FORK,
  },
  'safe-os-testing': {
    template: {
      hero: {
        kind: 'chat',
        chat: 'safe-os-testing',
        recent: { key: 'safeUpdate', en: 'Test an update on a copy of mail' },
      },
    },
    sections: SECTIONS,
  },
  'instant-recovery': {
    template: {
      hero: {
        kind: 'chat',
        chat: 'instant-recovery',
        recent: { key: 'restoreApp', en: 'Restore my-app from backup' },
      },
    },
    sections: SECTIONS_NO_FORK,
  },
  'retention-compliance': {
    template: {
      hero: {
        kind: 'chat',
        chat: 'retention-compliance',
        recent: { key: 'retentionPreview', en: 'Preview the next backup clean-up' },
      },
    },
    sections: SECTIONS_NO_FORK,
  },
  'backup-verification': {
    template: {
      hero: {
        kind: 'chat',
        chat: 'backup-verification',
        recent: { key: 'verifyBackup', en: "Prove last night's backup restores" },
      },
    },
    sections: SECTIONS_NO_FORK,
  },
};
