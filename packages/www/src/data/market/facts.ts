import type { Fact } from './types';

/** One record per tool and capability. Two records for one pair are refused by the gate. */
export const FACTS: readonly Fact[] = [
  // What one copy holds
  {
    tool: 'rediacc',
    capability: 'copy-holds',
    value: 'worded',
    textKey: 'market.values.oneApp',
    limitKey: 'market.values.oneAppLimit',
    source: 'rediacc-repositories',
    alsoSources: ['rediacc-cold-snapshots', 'rediacc-platform-limits'],
  },
  {
    tool: 'hetzner-cloud',
    capability: 'copy-holds',
    value: 'worded',
    textKey: 'market.values.serverDisk',
    source: 'hetzner-snapshots',
  },
  {
    tool: 'digitalocean',
    capability: 'copy-holds',
    value: 'worded',
    textKey: 'market.values.serverDiskVolumesApart',
    source: 'digitalocean-snapshot-limits',
  },
  {
    tool: 'amazon-ec2',
    capability: 'copy-holds',
    value: 'worded',
    textKey: 'market.values.serverVolumes',
    source: 'aws-ebs-snapshots',
  },

  // Where a copy runs
  {
    tool: 'rediacc',
    capability: 'run-a-copy',
    value: 'worded',
    textKey: 'market.values.sameServer',
    limitKey: 'market.values.sameServerLimit',
    source: 'rediacc-repositories',
    alsoSources: ['rediacc-repository-limits'],
  },
  {
    tool: 'hetzner-cloud',
    capability: 'run-a-copy',
    value: 'worded',
    textKey: 'market.values.newServer',
    source: 'hetzner-snapshots',
  },
  {
    tool: 'digitalocean',
    capability: 'run-a-copy',
    value: 'worded',
    textKey: 'market.values.newServer',
    source: 'digitalocean-snapshot-restore',
  },
  {
    tool: 'amazon-ec2',
    capability: 'run-a-copy',
    value: 'worded',
    textKey: 'market.values.newServerOrDisk',
    source: 'aws-machine-images',
    alsoSources: ['aws-volumes'],
  },

  // Moving to another provider
  {
    tool: 'rediacc',
    capability: 'move-provider',
    value: 'yes',
    textKey: 'market.values.supportedServer',
    source: 'rediacc-migrate',
    alsoSources: ['rediacc-requirements'],
  },
  {
    tool: 'hetzner-cloud',
    capability: 'move-provider',
    value: 'not-stated',
    source: 'hetzner-snapshots',
  },
  {
    tool: 'digitalocean',
    capability: 'move-provider',
    value: 'worded',
    textKey: 'market.values.rsyncFiles',
    source: 'digitalocean-snapshot-download',
  },
  {
    tool: 'amazon-ec2',
    capability: 'move-provider',
    value: 'yes',
    textKey: 'market.values.exportImage',
    source: 'aws-image-export',
  },

  // Copying the whole machine
  {
    tool: 'rediacc',
    capability: 'whole-machine',
    value: 'no',
    textKey: 'market.values.containersOnly',
    limitKey: 'market.values.containersOnlyLimit',
    source: 'rediacc-migration',
  },
  {
    tool: 'hetzner-cloud',
    capability: 'whole-machine',
    value: 'yes',
    source: 'hetzner-snapshots',
  },
  {
    tool: 'digitalocean',
    capability: 'whole-machine',
    value: 'yes',
    source: 'digitalocean-snapshot-restore',
  },
  {
    tool: 'amazon-ec2',
    capability: 'whole-machine',
    value: 'yes',
    source: 'aws-machine-images',
  },

  // A backup started as a running copy
  {
    tool: 'rediacc',
    capability: 'start-from-backup',
    value: 'worded',
    textKey: 'market.values.startAnyBackup',
    limitKey: 'market.values.startAnyBackupLimit',
    source: 'rediacc-restore',
    alsoSources: ['rediacc-cold-snapshots'],
  },
  {
    tool: 'veeam',
    capability: 'start-from-backup',
    value: 'worded',
    textKey: 'market.values.isolatedLab',
    source: 'veeam-sandbox',
    alsoSources: ['veeam-instant-recovery'],
  },
  {
    tool: 'aws-backup',
    capability: 'start-from-backup',
    value: 'worded',
    textKey: 'market.values.ec2AndTests',
    source: 'aws-backup-ec2',
    alsoSources: ['aws-backup-testing'],
  },
  {
    tool: 'comet',
    capability: 'start-from-backup',
    value: 'worded',
    textKey: 'market.values.cometMachines',
    source: 'comet-proxmox',
  },

  // Restoring somewhere else
  {
    tool: 'rediacc',
    capability: 'restore-elsewhere',
    value: 'worded',
    textKey: 'market.values.anyLinuxServer',
    source: 'rediacc-restore',
    alsoSources: ['rediacc-requirements'],
  },
  {
    tool: 'veeam',
    capability: 'restore-elsewhere',
    value: 'worded',
    textKey: 'market.values.veeamClouds',
    source: 'veeam-community',
  },
  {
    tool: 'aws-backup',
    capability: 'restore-elsewhere',
    value: 'worded',
    textKey: 'market.values.awsBackupRegions',
    source: 'aws-backup-overview',
    alsoSources: ['aws-backup-vm'],
  },
  {
    tool: 'comet',
    capability: 'restore-elsewhere',
    value: 'worded',
    textKey: 'market.values.cometOtherDevice',
    source: 'comet-usage',
    alsoSources: ['comet-proxmox'],
  },

  // Whole machines and Windows
  {
    tool: 'rediacc',
    capability: 'protects',
    value: 'no',
    textKey: 'market.values.linuxContainers',
    limitKey: 'market.values.linuxContainersLimit',
    source: 'rediacc-migration',
    alsoSources: ['rediacc-requirements'],
  },
  {
    tool: 'veeam',
    capability: 'protects',
    value: 'yes',
    textKey: 'market.values.veeamProtects',
    source: 'veeam-community',
  },
  {
    tool: 'aws-backup',
    capability: 'protects',
    value: 'yes',
    textKey: 'market.values.awsProtects',
    source: 'aws-backup-overview',
  },
  {
    tool: 'comet',
    capability: 'protects',
    value: 'yes',
    textKey: 'market.values.cometProtects',
    source: 'comet-features',
  },

  // Backups locked against deletion
  {
    tool: 'rediacc',
    capability: 'locked-backups',
    value: 'no',
    textKey: 'market.values.delayedDeletion',
    limitKey: 'market.values.delayedDeletionLimit',
    params: { days: 7, min: 0, max: 30 },
    source: 'rediacc-retention',
  },
  {
    tool: 'veeam',
    capability: 'locked-backups',
    value: 'yes',
    textKey: 'market.values.hardenedRepository',
    source: 'veeam-hardened',
  },
  {
    tool: 'aws-backup',
    capability: 'locked-backups',
    value: 'yes',
    textKey: 'market.values.vaultLock',
    source: 'aws-backup-overview',
  },
  {
    tool: 'comet',
    capability: 'locked-backups',
    value: 'yes',
    textKey: 'market.values.objectLock',
    source: 'comet-features',
  },

  // A test copy with the real data
  {
    tool: 'rediacc',
    capability: 'copy-with-data',
    value: 'yes',
    textKey: 'market.values.copiedTogether',
    limitKey: 'market.values.copiedTogetherLimit',
    source: 'rediacc-repositories',
    alsoSources: ['rediacc-cold-snapshots'],
  },
  {
    tool: 'coolify',
    capability: 'copy-with-data',
    value: 'worded',
    textKey: 'market.values.cloneWithData',
    source: 'coolify-clone',
    alsoSources: ['coolify-previews'],
  },
  {
    tool: 'laravel-forge',
    capability: 'copy-with-data',
    value: 'not-stated',
    source: 'forge-introduction',
  },
  {
    tool: 'ploi',
    capability: 'copy-with-data',
    value: 'worded',
    textKey: 'market.values.ploiStaging',
    source: 'ploi-staging',
  },

  // What a backup holds
  {
    tool: 'rediacc',
    capability: 'backup-holds',
    value: 'worded',
    textKey: 'market.values.wholeAppSnapshot',
    limitKey: 'market.values.wholeAppSnapshotLimit',
    source: 'rediacc-restore',
    alsoSources: ['rediacc-cold-snapshots'],
  },
  {
    tool: 'coolify',
    capability: 'backup-holds',
    value: 'worded',
    textKey: 'market.values.dumpsAndArchives',
    source: 'coolify-storage-backups',
    alsoSources: ['coolify-database-backups'],
  },
  {
    tool: 'laravel-forge',
    capability: 'backup-holds',
    value: 'worded',
    textKey: 'market.values.forgeDatabaseBackups',
    source: 'forge-database-backups',
  },
  {
    tool: 'ploi',
    capability: 'backup-holds',
    value: 'worded',
    textKey: 'market.values.ploiBackups',
    source: 'ploi-features',
    alsoSources: ['ploi-pricing'],
  },

  // Moving an app to another server
  {
    tool: 'rediacc',
    capability: 'move-server',
    value: 'worded',
    textKey: 'market.values.oneCommandMove',
    limitKey: 'market.values.oneCommandMoveLimit',
    source: 'rediacc-migrate',
  },
  {
    tool: 'coolify',
    capability: 'move-server',
    value: 'worded',
    textKey: 'market.values.coolifyClone',
    source: 'coolify-clone',
  },
  {
    tool: 'laravel-forge',
    capability: 'move-server',
    value: 'not-stated',
    source: 'forge-introduction',
  },
  {
    tool: 'ploi',
    capability: 'move-server',
    value: 'worded',
    textKey: 'market.values.ploiClone',
    source: 'ploi-pricing',
  },

  // Deploying on a push to Git
  {
    tool: 'rediacc',
    capability: 'deploy-on-push',
    value: 'no',
    textKey: 'market.values.deployByCommand',
    source: 'rediacc-migration',
  },
  {
    tool: 'coolify',
    capability: 'deploy-on-push',
    value: 'yes',
    source: 'coolify-auto-deploy',
  },
  {
    tool: 'laravel-forge',
    capability: 'deploy-on-push',
    value: 'yes',
    source: 'forge-deployments',
  },
  {
    tool: 'ploi',
    capability: 'deploy-on-push',
    value: 'yes',
    source: 'ploi-features',
  },
];
