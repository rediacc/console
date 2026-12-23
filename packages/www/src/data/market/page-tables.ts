import type { PageTable } from './types';

const BACKUP = ['veeam', 'rubrik', 'commvault', 'druva'] as const;

/**
 * The comparison of each solution, role and sector page, by its content key: the columns, and one capability per row in
 * the order of `comparison.features` in the page's catalog, which keeps only the row's heading and the words of
 * Rediacc's own cell; `ours` says where that cell is a tick or a cross instead.
 * `says` ties the page's sentence about these products (`comparison.description`) to the answers it repeats: change
 * such an answer and check:ci-market-facts names the sentence to rewrite.
 */
export const PAGE_TABLES = {
  environmentCloning: {
    tools: ['github-codespaces', 'coder', 'vercel', 'delphix', 'neon'],
    rows: ['copies-app', 'copies-data', { words: 'ready-time' }, 'copies-data'],
    ours: ['yes', 'yes', 'words', 'yes'],
    says: [
      { capability: 'copies-app', value: 'yes', tools: ['github-codespaces', 'coder', 'vercel'] },
      { capability: 'copies-data', value: 'yes', tools: ['delphix', 'neon'] },
    ],
  },
  infrastructureCosts: {
    tools: ['github-codespaces', 'coder', 'railway'],
    rows: ['idle-cleanup', { words: 'idle-cost' }],
    ours: ['words', 'words'],
  },
  productionParity: {
    tools: ['github-codespaces', 'coder', 'vercel', 'railway'],
    rows: [{ words: 'environment-origin' }, 'own-servers', { words: 'ready-time' }],
    ours: ['words', 'yes', 'words'],
  },
  integrations: {
    tools: ['vercel', 'railway'],
    rows: ['environment-per-pr', { words: 'environment-host' }],
    ours: ['words', 'words'],
  },
  immutableBackups: {
    tools: BACKUP,
    rows: ['locked-backups', 'test-restore', { words: 'restore-time' }, 'own-servers'],
    ours: ['words', 'yes', 'words', 'yes'],
    says: [{ capability: 'locked-backups', value: 'yes', tools: BACKUP }],
  },
  migrationSafety: {
    tools: ['veeam', 'rubrik', 'commvault'],
    rows: ['restore-elsewhere', 'converts-vms'],
    ours: ['words', 'no'],
    says: [
      { capability: 'restore-elsewhere', value: 'yes', tools: ['veeam', 'rubrik', 'commvault'] },
    ],
    cites: ['s3Waiver'],
  },
  instantRecovery: {
    tools: BACKUP,
    rows: [{ words: 'restore-time' }, 'restore-any-point', 'own-servers'],
    ours: ['words', 'yes', 'yes'],
  },
  safeOsTesting: {
    tools: ['veeam', 'rubrik', 'commvault', 'zerto'],
    rows: ['start-from-backup', 'covers-os', 'own-servers'],
    ours: ['yes', 'words', 'yes'],
    says: [
      { capability: 'covers-os', value: 'yes', tools: ['veeam', 'rubrik', 'commvault', 'zerto'] },
    ],
  },
  retentionCompliance: {
    tools: BACKUP,
    rows: ['tiered-retention', 'compliance-reports', 'own-servers'],
    ours: ['words', 'words', 'yes'],
    says: [{ capability: 'tiered-retention', value: 'yes', tools: BACKUP }],
  },
  cloudOutageProtection: {
    tools: ['veeam', 'zerto', 'druva'],
    rows: ['copies-across-clouds', 'changes-only', 'continuous-replication', 'own-servers'],
    ours: ['yes', 'yes', 'words', 'yes'],
    says: [
      { capability: 'copies-across-clouds', value: 'yes', tools: ['veeam', 'zerto', 'druva'] },
      { capability: 'changes-only', value: 'yes', tools: ['veeam', 'zerto', 'druva'] },
      { capability: 'continuous-replication', value: 'yes', tools: ['veeam', 'zerto'] },
    ],
  },
  failoverTesting: {
    tools: ['veeam', 'zerto'],
    rows: [
      'start-from-backup',
      'scheduled-restore-tests',
      'recovery-reports',
      'tests-across-clouds',
      'own-servers',
    ],
    ours: ['words', 'words', 'words', 'yes', 'yes'],
    says: [
      { capability: 'start-from-backup', value: 'yes', tools: ['veeam', 'zerto'] },
      { capability: 'recovery-reports', value: 'yes', tools: ['veeam', 'zerto'] },
      { capability: 'scheduled-restore-tests', value: 'yes', tools: ['veeam'] },
      { capability: 'scheduled-restore-tests', value: 'worded', tools: ['zerto'] },
    ],
  },
  backupVerification: {
    tools: BACKUP,
    rows: [
      { words: 'scheduled-restore-tests' },
      'integrity-check',
      'failure-alerts',
      'own-servers',
    ],
    ours: ['words', 'yes', 'yes', 'yes'],
    says: [
      { capability: 'integrity-check', value: 'yes', tools: BACKUP },
      { capability: 'failure-alerts', value: 'yes', tools: BACKUP },
      { capability: 'scheduled-restore-tests', value: 'yes', tools: BACKUP },
    ],
  },
  aiPentesting: {
    tools: ['pentera', 'nodezero'],
    rows: ['runs-attack', { words: 'attack-target' }, 'unattended-runs'],
    ours: ['words', 'words', 'words'],
    says: [{ capability: 'runs-attack', value: 'yes', tools: ['pentera', 'nodezero'] }],
  },
  encryption: {
    tools: BACKUP,
    rows: [
      { words: 'customer-keys' },
      'key-rotation',
      'encrypts-at-rest',
      'encrypts-in-transit',
      'own-servers',
    ],
    ours: ['words', 'words', 'yes', 'yes', 'yes'],
    says: [
      { capability: 'encrypts-at-rest', value: 'yes', tools: BACKUP },
      { capability: 'encrypts-in-transit', value: 'yes', tools: BACKUP },
    ],
  },
  auditTrail: {
    tools: BACKUP,
    rows: ['logs-actions', 'logs-who', 'audit-reports', 'own-servers'],
    ours: ['words', 'words', 'words', 'yes'],
    says: [
      { capability: 'logs-actions', value: 'yes', tools: BACKUP },
      { capability: 'logs-who', value: 'yes', tools: BACKUP },
      { capability: 'audit-reports', value: 'yes', tools: BACKUP },
    ],
  },
  rapidRecovery: {
    tools: [...BACKUP, 'zerto'],
    rows: [{ words: 'restore-time' }, { words: 'newest-point' }, 'own-servers'],
    ours: ['words', 'words', 'yes'],
  },
  dataSovereignty: {
    tools: ['aws-sovereign-cloud', 'keepit'],
    rows: ['no-us-parent', { words: 'data-location' }, 'backs-up-saas'],
    // No US parent: the operator's statement of 2026-12-23 (no public page says it).
    ours: ['yes', 'words', 'no'],
    says: [
      { capability: 'no-us-parent', value: 'yes', tools: ['keepit'] },
      { capability: 'no-us-parent', value: 'no', tools: ['aws-sovereign-cloud'] },
    ],
  },
  kubernetesClusterMobility: {
    tools: ['velero', 'kasten', 'cluster-api', 'rbd-mirroring'],
    rows: ['any-cluster', 'moves-cluster'],
    ours: ['words', 'words'],
    says: [
      { capability: 'moves-cluster', value: 'worded', tools: ['velero', 'kasten', 'cluster-api'] },
    ],
  },
  vendorLockIn: {
    tools: ['veeam', 'zerto'],
    rows: [
      'restore-elsewhere',
      'changes-only',
      'moves-full-stack',
      { words: 'continuous-replication' },
    ],
    ours: ['yes', 'yes', 'yes', 'words'],
    says: [
      { capability: 'restore-elsewhere', value: 'yes', tools: ['veeam', 'zerto'] },
      { capability: 'continuous-replication', value: 'yes', tools: ['zerto'] },
    ],
    cites: ['s3Waiver'],
  },
  forDevops: {
    tools: ['github-codespaces', 'coder', 'vercel', 'delphix', 'neon'],
    rows: ['copies-app', 'copies-data', 'app-and-data-together', 'any-database'],
    ours: ['words', 'yes', 'yes', 'words'],
    says: [
      { capability: 'copies-app', value: 'yes', tools: ['github-codespaces', 'coder', 'vercel'] },
      { capability: 'copies-data', value: 'yes', tools: ['delphix', 'neon'] },
    ],
  },
  forCtos: {
    tools: [...BACKUP, 'zerto'],
    rows: ['own-servers', 'start-from-backup', 'scheduled-restore-tests'],
    ours: ['yes', 'yes', 'words'],
    says: [
      { capability: 'own-servers', value: 'yes', tools: ['veeam', 'rubrik', 'commvault', 'zerto'] },
      { capability: 'start-from-backup', value: 'yes', tools: [...BACKUP, 'zerto'] },
      { capability: 'scheduled-restore-tests', value: 'yes', tools: BACKUP },
    ],
  },
  forCeos: {
    tools: BACKUP,
    rows: ['own-servers', 'locked-backups', 'start-from-backup'],
    ours: ['yes', 'words', 'yes'],
    says: [
      { capability: 'own-servers', value: 'yes', tools: ['veeam', 'rubrik', 'commvault'] },
      { capability: 'locked-backups', value: 'yes', tools: BACKUP },
    ],
  },
  publicSector: {
    tools: ['aws-sovereign-cloud', 'proxmox-ve'],
    rows: [
      { words: 'institution-location' },
      { words: 'offline-install' },
      'operated-for-customer',
      'runs-windows',
      { words: 'certifications' },
    ],
    ours: ['words', 'words', 'words', 'words', 'words'],
    says: [
      {
        capability: 'institution-location',
        value: 'worded',
        tools: ['aws-sovereign-cloud', 'proxmox-ve'],
      },
      { capability: 'runs-windows', value: 'yes', tools: ['proxmox-ve'] },
    ],
  },
  healthcare: {
    tools: ['veeam'],
    rows: ['protects', 'locked-backups', 'start-from-backup'],
    ours: ['no', 'no', 'words'],
    says: [{ capability: 'protects', value: 'yes', tools: ['veeam'] }],
  },
} as const satisfies Record<string, PageTable>;

/** The left cell of a page's `techDiff.rows`, by position, where it states a vendor fact: drawn from the list. */
export const VENDOR_ROWS = {
  environmentCloning: { 1: ['amazon-ec2', 'first-reads'] },
} as const;
