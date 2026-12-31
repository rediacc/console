/**
 * Every step in the registry, and what happens when it runs up to a week late, with somebody else at the keyboard
 * (step-guards.ts). A new step belongs here with its answer: does it delete, move, start or overwrite something that the
 * person may have changed since? Then it needs a guard.
 */
import { describe, expect, it } from 'vitest';
import { guardedSteps } from '../step-guards.js';
import { listStepNames } from '../steps.js';

/** Runs only when what it acts on is still what was meant. */
const GUARDED: Record<string, string> = {
  settleRepoDelete: 'archives a config entry, purges cloud backups',
  deleteDatastoreTail: 'deletes a datastore',
  migrateComplete: 'of an older rdc: always refused',
  replicateTail: 'starts read replicas',
  refreshTail: 'replaces read replicas',
  reconcileConfigState: 'overwrites where repositories live',
  reconcileConfigStateFailed: 'overwrites where repositories live',
  renderPermissionShow: 'overwrites grants',
  migratePlacement: 'of an older rdc: always refused',
  setDatastoreState: 'overwrites where a datastore is attached',
  removeTail: 'deletes the read replicas of a set',
  relocateDatastore: 'moves a datastore away from a machine',
  rollbackRestoreRegistration: 'removes a config entry',
  evictClusterTail: 'uninstalls kubernetes from a machine',
  settlePromote: 'moves config entries',
  promoteStart: 'starts a repository',
  forkUp: 'starts a repository',
  forkArrived: 'removes the temporary fork by its GUID and starts a repository',
  pullDeploy: 'starts a repository',
  restoreDeploy: 'starts a repository',
  markRestoredCopy:
    'calls a repository a copy, which limits its network and holds back its mailers',
  attachForkedDatastore: 'attaches a datastore',
  postRepoUpTasks: 'points DNS at the machine the repository was on',
  recordDatastore: 'overwrites a datastore record',
  setDatastoreSize: 'overwrites a size',
  forgetDatastore: 'removes a datastore record',
  advanceHeadCommit: 'overwrites the tip of a fork',
  recordRepoCommit: 'registers a commit and overwrites the tip of a fork',
  recordPushBase: 'overwrites the base of the next push',
  recordReplicaSet: 'overwrites a set record',
  recordCanary: 'applies and records a weight',
  forgetCanary: 'removes a canary record',
  mirrorGpuGrants: 'overwrites grants',
  mirrorLifecycleGrants: 'overwrites grants',
  setMachineInfra: 'overwrites the infra of a machine',
  updateMachineCluster: 'overwrites a membership',
  updateClusterRecord: 'no command plans it any more',
  materializeClusterMachines: 'no command plans it any more',
  removeClusterMembers: 'no command plans it any more',
  forgetReplicaSet: 'no command plans it any more',
};

/** Safe at any time, with the reason. */
const HARMLESS: Record<string, string> = {
  // Prints what the job said.
  ...Object.fromEntries(
    [
      ...[
        'reportPushStats',
        'reportRestoreStats',
        'reportRestoreDamage',
        'reportVerifyVerdict',
        'reportMigrateResult',
        'reportTransfer',
      ],
      ...[
        'reportRestorePath',
        'reportRestorePathFailure',
        'reportRepoFsck',
        'reportRepoGc',
        'reportClusterSnapshot',
      ],
      ...[
        'renderGpuList',
        'renderMachineHealth',
        'renderPruneOutcome',
        'renderRestartServices',
        'renderMachineStatus',
      ],
      ...[
        'renderDatastoreStatus',
        'renderSubscriptionStatus',
        'renderAutostartList',
        'warnWhatStaysDown',
        'renderExactBrowse',
        'renderRepoDiff',
        'renderFreezeResult',
      ],
      ...['renderThawResult', 'renderRouteResult', 'renderRepoList', 'renderRepoLog'],
      ...[
        'renderPolicyResult',
        'renderLimitsResult',
        'renderRepoPrune',
        'renderRepoTrim',
        'renderBackupBrowse',
      ],
      ...[
        'renderBackupList',
        'renderBackupStatus',
        'printCapturedJson',
        'printRepoCat',
        'printVscodeExpose',
      ],
      ...[
        'printRepoHealth',
        'printRepoStatus',
        'settleConverge',
        'settleConvergeFailed',
        'warnIfConfigStorageUnenrolled',
      ],
    ].map((name) => [name, 'prints only'])
  ),
  moveArrived: 'asks the machine that the app has left, and compares the GUID',
  moveComplete: 'asks the machine that the app has left, and compares the GUID',
  reconcileBackupSchedules: 'renders the units from the config as it is now',
  rollbackCreate: 'archives a registration by its GUID',
  settleInstall:
    'removes a registration by its GUID, and only when the machine says that nothing of the app is there',
  rollbackFork: 'removes a registration by its GUID; its key is that of its parent',
  recordClusterAudit: 'appends to the audit log',
  recordMachineListing: 'writes a scratch record of its own group',
  ownRestoredLicence: 'renews the license of whatever has the name now',
  sayFirstBackup: 'prints only',
  sayRulesLeftBehind: 'prints only',
  reportBackupExpectations: 'prints only',
  identityRefresh: 'renews a license for what the machine has now',
  renewOutdatedLicence: 'renews a license for what the machine has now',
  renderSubscriptionRefresh: 'renews licenses for what the machine has now',
  syncCommitMeta: 'writes the text of a commit, which never changes, under its GUID',
  purgeExpiredArchives: 'judges by the age of each record as it is now',
  ensureMachineDns: 'writes the DNS records from the config as it is now',
  pushProvisionedInfra: 'pushes the infra config as it is now',
  postSetupMachineTasks: 'deploys keys, access and infra from the config as it is now',
  convergeAfterSetup: 'makes the machine follow the config as it is now',
  settleSetupFailed: 'refreshes the router',
  recordBackupRun: 'a run recorded since stays (recordBackupRun)',
  recordSnapshotRun: 'a run recorded since stays (recordBackupRun)',
  recordBackupRunFailed: 'a run recorded since stays (recordBackupRun)',
  recordVerifyVerdict: 'a run recorded since stays (recordBackupRun)',
  recordVerifyVerdictFailed: 'a run recorded since stays (recordBackupRun)',
  seedStrategyRetention:
    'adds missing retention rules from the config as it is now, and overwrites none',
  groupMemberSucceeded: 'runs the steps of its group through their own guards',
  groupMemberFailed: 'runs the steps of its group through their own guards',
};

const sorted = (names: string[]) => [...names].sort((a, b) => a.localeCompare(b));

describe('what each step does when it runs late', () => {
  const lists = [GUARDED, HARMLESS].map((list) => Object.keys(list));

  it('every step of the registry is on exactly one list', () => {
    const listed = lists.flat();
    expect(listed.filter((name, i) => listed.indexOf(name) !== i)).toEqual([]);
    expect(sorted(listed)).toEqual(sorted(listStepNames()));
  });

  it('the guarded ones are those with a guard', () => {
    expect(sorted(Object.keys(GUARDED))).toEqual(sorted(guardedSteps()));
  });
});
