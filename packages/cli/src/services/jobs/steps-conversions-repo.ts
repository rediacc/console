/** Client-side steps of the conversion boxes J16 and J17: repo and backup verbs (see steps.ts). */

import { guidOf } from './step-guard-kit.js';
import {
  type ConfigServiceType,
  jsonParam,
  optStr,
  privateStep,
  type ReplicaSetRecord,
  type StepDefinition,
  str,
} from './steps-support.js';

type RepoRecord = NonNullable<Awaited<ReturnType<ConfigServiceType['getRepository']>>>;

export const REPO_CONVERSION_STEPS: StepDefinition[] = [
  // J16: repo verbs.
  {
    // The working fork's tip after `repo merge` (the source commit) or `repo checkout` (the checked-out commit).
    name: 'advanceHeadCommit',
    on: 'success',
    params: ['repo', 'commit'],
    load: async () => {
      const { configService } = await import('../config/config-resources.js');
      return async (ctx) => {
        const repo = str(ctx.params, 'repo');
        const cfg = await configService.getRepository(repo);
        if (!cfg) throw new Error(`Repository "${repo}" is not in the config`);
        const key = (await configService.getRepositoryKey(repo)) ?? repo;
        await configService.addRepository(key, { ...cfg, headCommit: str(ctx.params, 'commit') });
      };
    },
  },
  {
    // `repo commit`: register the immutable commit object, then advance the working fork's tip to it.
    name: 'recordRepoCommit',
    on: 'success',
    params: ['repo', 'commit', 'message', 'author', 'parent'],
    load: async () => {
      const [{ configService }, { newRepoKey }] = await Promise.all([
        import('../config/config-resources.js'),
        import('../repo/repo-key.js'),
      ]);
      return async (ctx) => {
        const repo = str(ctx.params, 'repo');
        const commit = str(ctx.params, 'commit');
        const cfg: RepoRecord | undefined = await configService.getRepository(repo);
        if (!cfg) throw new Error(`Repository "${repo}" is not in the config`);
        await configService.addRepository(commit, {
          repositoryGuid: commit,
          ...newRepoKey(),
          networkId: cfg.networkId,
          credential: cfg.credential,
          grandGuid: cfg.grandGuid ?? cfg.repositoryGuid,
          parentGuid: cfg.repositoryGuid,
          immutable: true,
          commitMessage: optStr(ctx.params, 'message'),
          commitAuthor: optStr(ctx.params, 'author'),
          commitParent: optStr(ctx.params, 'parent'),
          // The commit object is a family of its own, on the datastore of the fork it froze: without a placement `repo checkout` refuses it until a reconcile.
          ...(cfg.placement ? { placement: cfg.placement } : {}),
        });
        // The commit is recorded in any case. The fork's tip moves only from the commit's own parent: another commit, merge or checkout since is the newer one.
        if ((cfg.headCommit ?? '') !== (optStr(ctx.params, 'parent') ?? '')) return;
        const key = (await configService.getRepositoryKey(repo)) ?? repo;
        await configService.addRepository(key, { ...cfg, headCommit: commit });
      };
    },
  },
  {
    // `repo delete`: SSH-config cleanup, config-entry settlement, schedule reconcile, cloud backups and license (handleDeleteSuccess).
    name: 'settleRepoDelete',
    on: 'success',
    // The answer of an original names the end of its week; without it nothing is settled.
    needsOutput: true,
    needsLog: true,
    params: ['repo', 'machine', 'originalRef', 'archiveConfig', 'purgeBackups', 'keeps', 'now'],
    load: async () => {
      const [{ settleDelete }, { configService }] = await Promise.all([
        import('../../commands/repo-create-delete.js'),
        import('../config/config-resources.js'),
      ]);
      return async (ctx) => {
        const repo = str(ctx.params, 'repo');
        const cfg = await configService.getRepository(repo);
        if (!cfg) throw new Error(`Repository "${repo}" is not in the config`);
        // The one the guard has checked, not whoever has the name by now.
        const meant = optStr(ctx.params, 'meant');
        if (meant !== undefined && guidOf(meant) !== cfg.repositoryGuid) {
          throw new Error(`"${repo}" in the config is another repository now`);
        }
        await settleDelete({
          name: repo,
          machineName: optStr(ctx.params, 'machine') ?? ctx.machine,
          repoConfig: cfg,
          archiveConfig: ctx.params.archiveConfig === true,
          originalRef: optStr(ctx.params, 'originalRef'),
          purgeBackups: ctx.params.purgeBackups === true,
          keeps: ctx.params.keeps === true,
          now: ctx.params.now === true,
          output: ctx.output,
        });
      };
    },
  },
  {
    name: 'recordReplicaSet',
    on: 'success',
    params: ['set', 'replicaSet'],
    load: async () => {
      const { recordReplicaSet } = await import('../cluster/repo-replicate.js');
      return (ctx) =>
        recordReplicaSet(
          str(ctx.params, 'set'),
          jsonParam<ReplicaSetRecord>(ctx.params, 'replicaSet')
        );
    },
  },
  {
    name: 'forgetReplicaSet',
    on: 'success',
    params: ['set'],
    load: async () => {
      const { forgetReplicaSet } = await import('../cluster/repo-replicate.js');
      return (ctx) => forgetReplicaSet(str(ctx.params, 'set'));
    },
  },
  // The tails of `repo replicate`, `refresh` and `remove` (services/cluster/repo-replicate-ops.ts, repo-replicate-refresh.ts).
  privateStep(
    'replicateTail',
    'success',
    ['plan'],
    () => import('../cluster/repo-replicate-ops.js'),
    true
  ),
  privateStep(
    'refreshTail',
    'success',
    ['plan'],
    () => import('../cluster/repo-replicate-refresh.js')
  ),
  privateStep(
    'removeTail',
    'success',
    ['plan'],
    () => import('../cluster/repo-replicate-ops.js'),
    true
  ),
  privateStep(
    'renderAutostartList',
    'success',
    ['machine'],
    () => import('../../commands/repo-autostart-list.js'),
    true
  ),
  privateStep(
    'warnWhatStaysDown',
    'success',
    ['machine', 'guid', 'datastore'],
    () => import('../../commands/repo-autostart-stays-down.js')
  ),
  privateStep(
    'renderExactBrowse',
    'success',
    ['action', 'target'],
    () => import('../../commands/repo-exact-browse.js'),
    true
  ),
  privateStep(
    'reportRepoFsck',
    'success',
    ['machine', 'datastores'],
    () => import('../../commands/repo-maintenance.js'),
    true
  ),
  privateStep(
    'reportRepoGc',
    'success',
    ['machine'],
    () => import('../../commands/repo-maintenance.js'),
    true
  ),
  privateStep(
    'recordCanary',
    'success',
    ['set', 'canary'],
    () => import('../../commands/repo-canary.js')
  ),
  privateStep(
    'forgetCanary',
    'success',
    ['set'],
    () => import('../../commands/repo-canary.js'),
    true
  ),
  privateStep('printRepoCat', 'success', [], () => import('../../commands/repo-cat.js'), true),
  privateStep(
    'printVscodeExpose',
    'success',
    ['host'],
    () => import('../../commands/vscode-expose.js'),
    true
  ),
  privateStep(
    'printRepoHealth',
    'success',
    ['name'],
    () => import('../../commands/repo-health.js'),
    true
  ),
  privateStep(
    'renderRepoDiff',
    'success',
    ['mode', 'format', 'path'],
    () => import('../../commands/repo-diff.js'),
    true
  ),
  // PLAN-ai-security-fixes-mobile RV3, RV4: the freeze record, the thaw report and the route switch report are each the job's step.
  privateStep(
    'renderFreezeResult',
    'success',
    [],
    () => import('../../commands/repo-freeze.js'),
    true
  ),
  privateStep(
    'renderThawResult',
    'success',
    [],
    () => import('../../commands/repo-freeze.js'),
    true
  ),
  privateStep(
    'renderRouteResult',
    'success',
    [],
    () => import('../../commands/repo-freeze.js'),
    true
  ),
  privateStep(
    'mirrorGpuGrants',
    'success',
    ['repo', 'verb', 'device'],
    () => import('../../commands/repo-gpu.js'),
    true
  ),
  privateStep(
    'mirrorLifecycleGrants',
    'success',
    ['repo'],
    () => import('../../commands/repo-permission.js'),
    true
  ),
  privateStep(
    'renderPermissionShow',
    'success',
    ['repo'],
    () => import('../../commands/repo-permission.js'),
    true
  ),
  privateStep(
    'renderRepoList',
    'success',
    ['machine'],
    () => import('../../commands/repo-batch-utils.js'),
    true
  ),
  privateStep(
    'renderRepoLog',
    'success',
    [],
    () => import('../../commands/repo-branching.js'),
    true
  ),
  privateStep(
    'renderPolicyResult',
    'success',
    ['merge', 'lineage', 'name', 'repo'],
    () => import('../../commands/repo-policy.js'),
    true
  ),
  privateStep(
    'renderLimitsResult',
    'success',
    ['merge'],
    () => import('../../commands/repo-policy.js'),
    true
  ),
  privateStep(
    'renderRepoPrune',
    'success',
    ['label'],
    () => import('../../commands/repo-prune.js'),
    true
  ),
  privateStep('printRepoStatus', 'success', ['name'], () => import('../../commands/repo.js'), true),
  privateStep(
    'settlePromote',
    'success',
    ['fork', 'forkGuid', 'grand', 'grandGuid', 'machine', 'backup', 'operation', 'datastore'],
    () => import('../../commands/repo-promote.js'),
    true
  ),
  // After a merge, a promote, a pull or a push: `guid` is the app of an answer about one app, `target` the machine of a push.
  privateStep(
    'renewOutdatedLicence',
    'success',
    ['guid', 'target'],
    () => import('../../commands/repo-licence-outdated.js'),
    true
  ),
  privateStep(
    'promoteStart',
    'success',
    ['repo', 'fork', 'forkGuid', 'operation', 'datastore', 'debug', 'skipRouterRestart'],
    () => import('../../commands/repo-promote-start.js'),
    true
  ),
  privateStep(
    'renderRepoTrim',
    'success',
    ['reportOnly'],
    () => import('../../commands/repo-trim.js'),
    true
  ),

  // J17: backup verbs.
  {
    name: 'reportBackupExpectations',
    on: 'success',
    params: [],
    load: async () => {
      const { reportExpectations } = await import('../backup/backup-schedule-expectation.js');
      return ({ machine }) => reportExpectations(machine);
    },
  },
  {
    name: 'warnIfConfigStorageUnenrolled',
    on: 'success',
    params: [],
    load: async () => {
      const { warnIfConfigStorageUnenrolled } = await import('../backup/dr-nudge.js');
      return () => warnIfConfigStorageUnenrolled();
    },
  },
  privateStep(
    'renderBackupBrowse',
    'success',
    ['repo', 'snapshot', 'limit'],
    () => import('../../commands/backup-storage.js'),
    true
  ),
  privateStep(
    'renderBackupList',
    'success',
    ['machine', 'ref'],
    () => import('../../commands/repo-backup-list.js'),
    true
  ),
  privateStep(
    'seedStrategyRetention',
    'success',
    ['strategies', 'machine'],
    () => import('../../commands/backup-ops.js')
  ),
  privateStep(
    'renderBackupStatus',
    'success',
    // `targets` carries the per-store columns (newest snapshot, verify, copy lag); planStep drops an undeclared key, which left them `-` on every row (hostinger 2026-11-27).
    ['machine', 'expected', 'targets'],
    () => import('../../commands/backup-ops.js'),
    true
  ),
];
