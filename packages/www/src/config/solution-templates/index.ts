import { overrides as backupsRansomware } from './backups-ransomware';
import { overrides as devDefense } from './dev-defense';
import { overrides as multicloudEncryption } from './multicloud-encryption';
import type { SolutionTemplateOverride } from './types';

/**
 * Every page group's template overrides in one map, keyed by solution slug. A slug in two groups is a mistake;
 * the test in config/__tests__/solution-template.test.ts catches it.
 */
export const TEMPLATE_GROUPS: readonly Record<string, SolutionTemplateOverride>[] = [
  devDefense,
  backupsRansomware,
  multicloudEncryption,
];

export const TEMPLATE_OVERRIDES: Record<string, SolutionTemplateOverride> = Object.assign(
  {},
  ...TEMPLATE_GROUPS
);
