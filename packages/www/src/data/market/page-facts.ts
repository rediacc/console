import { STATEMENTS } from './statements';
import type { CapabilityId, Fact, StatementId, ToolId } from './types';

type Answer = Omit<Fact, 'tool' | 'capability' | 'source'> & { cite: StatementId };
/** What goes with an answer: further sentences, figures, and for a yes the words a row of words draws. */
type More = Pick<Answer, 'textKey' | 'params' | 'alsoCite' | 'qualified'>;

const yes = (cite: StatementId, more?: More): Answer => ({ value: 'yes', cite, ...more });
const no = (cite: StatementId, more?: More): Answer => ({ value: 'no', cite, ...more });
const worded = (textKey: NonNullable<Fact['textKey']>, cite: StatementId, more?: More): Answer => ({
  value: 'worded',
  textKey,
  cite,
  ...more,
});

/** One answer per tool and capability, for the tables of the solution, role and sector pages (page-tables.ts). */
const ANSWERS: Partial<Record<ToolId, Partial<Record<CapabilityId, Answer>>>> = {
  'github-codespaces': {
    'copies-app': yes('codespacesHosted'),
    'copies-data': no('codespacesHosted'),
    'app-and-data-together': no('codespacesHosted'),
    'any-database': no('codespacesHosted'),
    'ready-time': worded('market.values.fasterWithPrebuilds', 'codespacesPrebuilds'),
    'idle-cleanup': yes('codespacesDeletion'),
    'idle-cost': worded('market.values.githubStorage', 'codespacesBilling'),
    'environment-origin': worded('market.values.fromDevContainer', 'codespacesDevContainer'),
    'own-servers': no('codespacesHosted'),
  },
  coder: {
    'copies-app': yes('coderTemplates'),
    'copies-data': no('coderTemplates'),
    'app-and-data-together': no('coderTemplates'),
    'any-database': no('coderTemplates'),
    'ready-time': worded('market.values.coderReadyTime', 'coderQuickstart', {
      params: { from: 10, to: 15 },
      alsoCite: ['coderPrebuilds'],
    }),
    'idle-cleanup': yes('coderAutostop'),
    'idle-cost': worded('market.values.yourServers', 'coderSelfHosted'),
    'environment-origin': worded('market.values.fromTemplate', 'coderTemplates'),
    'own-servers': yes('coderSelfHosted'),
  },
  vercel: {
    'copies-app': yes('vercelPreviews'),
    'copies-data': worded('market.values.vercelCopiesData', 'vercelNeon'),
    'app-and-data-together': worded('market.values.vercelCopiesData', 'vercelNeon'),
    'any-database': no('vercelNeon'),
    'ready-time': worded('market.values.oneCustomersBuilds', 'vercelBuildTime', {
      params: { seconds: 30 },
    }),
    'environment-origin': worded('market.values.fromCode', 'vercelBuilt'),
    'own-servers': worded('market.values.vercelOwnServers', 'vercelNetwork', {
      alsoCite: ['vercelByoc'],
    }),
    'environment-per-pr': yes('vercelPreviews'),
    'environment-host': worded('market.values.vercelEnvironmentHost', 'vercelNetwork', {
      alsoCite: ['vercelByoc'],
    }),
  },
  railway: {
    'idle-cleanup': yes('railwayServerless', { alsoCite: ['railwayPrEnvironments'] }),
    'idle-cost': worded('market.values.railwayHosted', 'railwayPrCosts'),
    'environment-origin': worded('market.values.fromCode', 'railwayBuilds'),
    'own-servers': no('railwayInfrastructure', { alsoCite: ['railwayByoc'] }),
    'ready-time': worded('market.values.railwayReadyTime', 'railwayDurations', {
      params: { buildFrom: 1, buildTo: 10, deployFrom: 30, deployTo: 2 },
    }),
    'environment-per-pr': yes('railwayPrEnvironments'),
    'environment-host': worded('market.values.railwayPlatform', 'railwayInfrastructure', {
      alsoCite: ['railwayByoc'],
    }),
  },
  delphix: {
    'copies-app': worded('market.values.delphixCopiesApp', 'delphixFiles'),
    'copies-data': yes('delphixCopies'),
    'app-and-data-together': worded('market.values.delphixAppAndDataTogether', 'delphixEbs'),
    'any-database': worded('market.values.delphixAnyDatabase', 'delphixEngines', {
      alsoCite: ['delphixPlugins'],
    }),
    'ready-time': worded('market.values.minutes', 'delphixMinutes'),
  },
  neon: {
    'copies-app': worded('market.values.onNeonOnly', 'neonServices'),
    'copies-data': yes('neonBranches'),
    'app-and-data-together': worded('market.values.onNeonOnly', 'neonServices'),
    'any-database': no('neonBranches'),
    'ready-time': worded('market.values.aboutSeconds', 'neonOneSecond', { params: { seconds: 1 } }),
  },
  veeam: {
    'restore-time': worded('market.values.minutes', 'veeamMinutes'),
    'own-servers': yes('veeamSelfHosted'),
    'covers-os': yes('veeamWholeVm'),
    'restore-any-point': yes('veeamRestorePoints'),
    'newest-point': worded('market.values.veeamNewestPoint', 'veeamCdp', {
      alsoCite: ['veeamUniversalCdp', 'veeamEditions'],
    }),
    'continuous-replication': yes('veeamCdp', {
      textKey: 'market.values.veeamContinuousReplication',
      alsoCite: ['veeamUniversalCdp', 'veeamEditions'],
      qualified: true,
    }),
    'changes-only': yes('veeamChangedBlocks'),
    'moves-full-stack': yes('veeamFullStack'),
    'copies-across-clouds': yes('veeamBackupCopy'),
    'converts-vms': yes('veeamConversion'),
    'tiered-retention': yes('veeamGfs'),
    'audit-reports': yes('veeamEnterpriseManager', {
      textKey: 'market.values.veeamAuditReports',
      alsoCite: ['veeamAudit', 'veeamOneEditions'],
      qualified: true,
    }),
    'logs-actions': yes('veeamEvents'),
    'logs-who': yes('veeamEventUser'),
    'recovery-reports': yes('veeamVerificationReport'),
    'scheduled-restore-tests': yes('veeamScheduled', {
      textKey: 'market.values.scheduledSureBackup',
      alsoCite: ['veeamEditions'],
    }),
    'tests-across-clouds': yes('veeamCloudToVmware'),
    'integrity-check': yes('veeamIntegrity'),
    'failure-alerts': yes('veeamJobEmail'),
    'customer-keys': worded('market.values.veeamCustomerKeys', 'veeamPasswordKeys', {
      alsoCite: ['veeamKmsEditions'],
    }),
    'key-rotation': yes('veeamNewPasswords', {
      textKey: 'market.values.veeamKeyRotation',
      alsoCite: ['veeamKms', 'veeamKmsEditions'],
      qualified: true,
    }),
    'encrypts-at-rest': yes('veeamAtRest'),
    'encrypts-in-transit': yes('veeamInTransit', {
      textKey: 'market.values.veeamEncryptsInTransit',
      qualified: true,
    }),
    'compliance-reports': yes('veeamOneCompliance', {
      textKey: 'market.values.veeamComplianceReports',
      alsoCite: ['veeamOneEditions'],
      qualified: true,
    }),
    'test-restore': yes('veeamSureBackup', { alsoCite: ['veeamEditions'] }),
  },
  rubrik: {
    'own-servers': yes('rubrikClusters'),
    'locked-backups': yes('rubrikImmutable'),
    'start-from-backup': yes('rubrikLiveMount'),
    'covers-os': yes('rubrikLiveMount'),
    'restore-time': worded('market.values.rubrikRestoreTime', 'rubrikTwoMinutes', {
      params: { minutes: 2, terabytes: 8 },
    }),
    'restore-any-point': yes('rubrikAnyPoint'),
    'newest-point': worded('market.values.rubrikNewestPoint', 'rubrikSla', {
      alsoCite: ['rubrikCdp'],
    }),
    'tiered-retention': yes('rubrikSla'),
    'restore-elsewhere': yes('rubrikCloudOn'),
    'converts-vms': worded('market.values.rubrikConvertsVms', 'rubrikCloudOn'),
    'audit-reports': yes('rubrikReports'),
    'logs-actions': yes('rubrikActivity'),
    'logs-who': yes('rubrikUserAudit'),
    'integrity-check': yes('rubrikChecksums'),
    'failure-alerts': yes('rubrikWebhooks'),
    'scheduled-restore-tests': yes('rubrikScheduled', {
      textKey: 'market.values.scheduledRecoveryPlans',
    }),
    'customer-keys': worded('market.values.externalKeys', 'rubrikKeys'),
    'key-rotation': yes('rubrikKeys'),
    'encrypts-at-rest': yes('rubrikEncryption'),
    'encrypts-in-transit': yes('rubrikEncryption'),
    'compliance-reports': yes('rubrikReports'),
    'test-restore': yes('rubrikLiveMount'),
  },
  commvault: {
    'own-servers': yes('commvaultServers'),
    'locked-backups': yes('commvaultWorm'),
    'start-from-backup': yes('commvaultLiveMount'),
    'covers-os': yes('commvaultCleanroom'),
    'restore-time': worded('market.values.commvaultRestoreTime', 'commvaultHotSite', {
      alsoCite: ['commvaultLiveMount', 'commvaultPackages'],
    }),
    'restore-any-point': yes('commvaultRestoreDate'),
    'newest-point': worded('market.values.commvaultNewestPoint', 'commvaultPlans', {
      alsoCite: ['commvaultZerto'],
    }),
    'tiered-retention': yes('commvaultRetention'),
    'restore-elsewhere': yes('commvaultConversion'),
    'converts-vms': yes('commvaultConversion'),
    'audit-reports': yes('commvaultAudit'),
    'logs-actions': yes('commvaultAudit'),
    'logs-who': yes('commvaultAuditTrail'),
    'integrity-check': yes('commvaultVerification'),
    'failure-alerts': yes('commvaultAlerts'),
    'scheduled-restore-tests': yes('commvaultScheduled', {
      textKey: 'market.values.commvaultScheduledRestoreTests',
      alsoCite: ['commvaultPackages'],
      qualified: true,
    }),
    'customer-keys': worded('market.values.externalKeys', 'commvaultKeys'),
    'key-rotation': yes('commvaultRotation'),
    'encrypts-at-rest': yes('commvaultAtRest'),
    'encrypts-in-transit': yes('commvaultInTransit'),
    'compliance-reports': yes('commvaultCompliance'),
    'test-restore': yes('commvaultLiveMount'),
  },
  druva: {
    'own-servers': no('druvaSaas'),
    'locked-backups': yes('druvaImmutable', {
      textKey: 'market.values.druvaLockedBackups',
      qualified: true,
    }),
    'start-from-backup': yes('druvaInstantRestore', {
      textKey: 'market.values.druvaStartFromBackup',
      alsoCite: ['druvaTurboTier'],
      qualified: true,
    }),
    'restore-time': worded('market.values.druvaRestoreTime', 'druvaInstantRestore', {
      params: { minutes: 5 },
      alsoCite: ['druvaTurboTier'],
    }),
    'restore-any-point': yes('druvaRecoveryPoints'),
    'newest-point': worded('market.values.perSchedule', 'druvaPolicy'),
    'tiered-retention': yes('druvaPolicy'),
    'continuous-replication': no('druvaPolicy'),
    'audit-reports': yes('druvaAudit'),
    'logs-actions': yes('druvaAudit'),
    'logs-who': yes('druvaAudit'),
    'copies-across-clouds': yes('druvaClouds', {
      textKey: 'market.values.druvaCopiesAcrossClouds',
      alsoCite: ['druvaPlans'],
      qualified: true,
    }),
    'changes-only': yes('druvaIncremental'),
    'integrity-check': yes('druvaScans'),
    'failure-alerts': yes('druvaAlerts'),
    'scheduled-restore-tests': yes('druvaScheduled', {
      textKey: 'market.values.druvaScheduledRestoreTests',
      alsoCite: ['druvaPremiumSecurity', 'druvaAwsRecovery', 'druvaPlans'],
      qualified: true,
    }),
    'customer-keys': worded('market.values.druvaCustomerKeys', 'druvaKeys', {
      alsoCite: ['druvaAzureKeys'],
    }),
    'key-rotation': yes('druvaRotation', {
      textKey: 'market.values.druvaKeyRotation',
      alsoCite: ['druvaKeyMonths', 'druvaEndpointKeys'],
      qualified: true,
    }),
    'encrypts-at-rest': yes('druvaAtRest'),
    'encrypts-in-transit': yes('druvaInTransit'),
    'compliance-reports': yes('druvaNonCompliant', {
      textKey: 'market.values.druvaComplianceReports',
      alsoCite: ['druvaPlans'],
      qualified: true,
    }),
    'test-restore': yes('druvaTestFailover'),
  },
  zerto: {
    'own-servers': yes('zertoSelfHosted'),
    'start-from-backup': yes('zertoSandbox'),
    'covers-os': yes('zertoSandbox'),
    'restore-time': worded('market.values.minutes', 'zertoMinutes'),
    'newest-point': worded('market.values.secondsJournal', 'zertoJournal'),
    'continuous-replication': yes('zertoEveryWrite', { textKey: 'market.values.continuous' }),
    'changes-only': yes('zertoEveryWrite'),
    'copies-across-clouds': yes('zertoAws'),
    'restore-elsewhere': yes('zertoAws'),
    'moves-full-stack': yes('zertoGroups'),
    'tests-across-clouds': yes('zertoAwsTest'),
    'recovery-reports': yes('zertoReports'),
    'scheduled-restore-tests': worded('market.values.scriptedApi', 'zertoApi'),
  },
  pentera: {
    'runs-attack': yes('penteraAttacks'),
    'attack-target': worded('market.values.liveProduction', 'penteraProduction'),
    'unattended-runs': yes('penteraContinuous'),
  },
  nodezero: {
    'runs-attack': yes('nodezeroExploits'),
    'attack-target': worded('market.values.yourNetwork', 'nodezeroSafe'),
    'unattended-runs': yes('nodezeroDaily'),
  },
  'aws-sovereign-cloud': {
    'no-us-parent': no('awsSovereignOperator', { alsoCite: ['awsSovereignOwner'] }),
    'data-location': worded('market.values.awsEuDatacenters', 'awsSovereignEu'),
    'backs-up-saas': no('awsBackupResources'),
    'institution-location': worded(
      'market.values.awsSovereignCloudInstitutionLocation',
      'awsSovereignRegion',
      { alsoCite: ['awsSovereignOutposts'] }
    ),
    'offline-install': worded('market.values.cloudServiceOnly', 'awsSovereignRegion'),
    'operated-for-customer': worded(
      'market.values.awsSovereignCloudOperatedForCustomer',
      'awsSovereignShared'
    ),
    'runs-windows': yes('awsSovereignWindows'),
    certifications: worded(
      'market.values.awsSovereignCloudCertifications',
      'awsSovereignCertifications'
    ),
  },
  keepit: {
    'no-us-parent': yes('keepitParent', {
      textKey: 'market.values.keepitNoUsParent',
      qualified: true,
    }),
    'data-location': worded('market.values.keepitRegions', 'keepitRegions'),
    'backs-up-saas': yes('keepitServices'),
  },
  velero: {
    'any-cluster': yes('veleroBackups'),
    'moves-cluster': worded('market.values.veleroMovesCluster', 'veleroMigration'),
  },
  kasten: {
    'any-cluster': yes('kastenBackups'),
    'moves-cluster': worded('market.values.kastenMovesCluster', 'kastenMigration', {
      alsoCite: ['kastenClusterScoped'],
    }),
  },
  'cluster-api': {
    'any-cluster': worded('market.values.managedClusters', 'clusterApiManages'),
    'moves-cluster': worded('market.values.clusterApiMovesCluster', 'clusterApiMove'),
  },
  'rbd-mirroring': {
    'any-cluster': worded('market.values.cephVolumesOnly', 'rbdMirroring'),
    'moves-cluster': no('rbdMirroring', { alsoCite: ['rookBackup'] }),
  },
  'proxmox-ve': {
    'institution-location': worded('market.values.institutionMachines', 'proxmoxOfflineKeys'),
    'offline-install': worded('market.values.proxmoxVeOfflineInstall', 'proxmoxOfflineKeys'),
    'operated-for-customer': worded('market.values.institutionWithSupport', 'proxmoxVe'),
    'runs-windows': yes('proxmoxVe'),
    certifications: worded('market.values.noneOnProductPage', 'proxmoxVe'),
  },
  'amazon-ec2': {
    'first-reads': worded('market.values.ebsFirstReads', 'ebsFirstReads'),
  },
};

export const PAGE_FACTS: readonly Fact[] = (Object.keys(ANSWERS) as ToolId[]).flatMap((tool) =>
  Object.entries(ANSWERS[tool] ?? {}).map(([capability, answer]) => ({
    tool,
    capability: capability as CapabilityId,
    ...answer,
    source: STATEMENTS[answer.cite],
  }))
);
