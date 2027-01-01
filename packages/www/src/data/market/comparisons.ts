import type { Comparison } from './types';

/**
 * The tables drawn from the list. A page adds an entry here and calls comparisonTable() (table.ts); it brings only its
 * own heading. Each table says at least once that Rediacc does not do something, and the gate checks that.
 */
export const COMPARISONS = {
  'pricing-provider': {
    tools: ['hetzner-cloud', 'digitalocean', 'amazon-ec2'],
    rows: ['copy-holds', 'run-a-copy', 'move-provider', 'whole-machine'],
  },
  'pricing-backup': {
    tools: ['veeam', 'aws-backup', 'comet'],
    rows: ['start-from-backup', 'restore-elsewhere', 'protects', 'locked-backups'],
  },
  'pricing-panel': {
    tools: ['coolify', 'laravel-forge', 'ploi'],
    rows: ['copy-with-data', 'backup-holds', 'move-server', 'deploy-on-push'],
  },
} as const satisfies Record<string, Comparison>;

export type ComparisonId = keyof typeof COMPARISONS;
