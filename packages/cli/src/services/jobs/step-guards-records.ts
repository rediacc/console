/**
 * Guards of the steps that move or tear down less than a whole repository, start something, or write down what a job did.
 *
 * A record is the mildest case: a step that runs late must not write an older result over a newer one. It writes only when the
 * record is still what it was when the step was planned.
 */

import {
  datastoreHint,
  datastoreRow,
  repeatOf,
  repoIdentity,
  repoRecord,
  type StepGuard,
  stable,
} from './step-guard-kit.js';
import { jsonParam, optStr, type Scalar, str } from './steps-support.js';

type Params = Record<string, Scalar>;

async function currentConfig() {
  const { configService } = await import('../config/config-resources.js');
  return configService.getCurrent();
}

async function machineRecord(name: string) {
  const machines = (await currentConfig())?.resources?.machines ?? {};
  return name in machines ? machines[name] : undefined;
}

async function datastoreRecord(ref: string): Promise<string> {
  const { listDatastores } = await import('../config/config-datastores.js');
  return stable((await listDatastores())[ref] ?? null);
}

/** Write what the job did, unless somebody has written something newer. */
function record(
  what: (p: Params) => string,
  read: (p: Params, machine: string) => Promise<string>,
  look: (p: Params) => string
): StepGuard {
  return {
    what,
    look,
    identity: read,
    async check(ctx, meant) {
      if (ctx.own || (await read(ctx.params, ctx.machine)) === meant) return undefined;
      return { why: 'it has changed since, and the newer one stays' };
    },
  };
}

/** One part of a repository's record, with the GUID, so that another repository of the same name never gets it. */
const partOfRepo =
  (part: (repo: NonNullable<Awaited<ReturnType<typeof repoRecord>>>, p: Params) => unknown) =>
  async (p: Params): Promise<string> => {
    const repo = await repoRecord(str(p, 'repo'));
    return stable({
      guid: repo?.repositoryGuid ?? null,
      part: (repo && part(repo, p)) ?? null,
    });
  };

const showRepo = (p: Params) => `rdc repo status ${str(p, 'repo')}`;

/**
 * Start something as the second half of a command. Whoever sees the first half end may do that, once: a start that was tried
 * and failed has been reported, and the person may have stopped it or gone another way since.
 */
function start(
  command: (p: Params, machine: string) => string,
  identity: (p: Params) => Promise<string> = (p) => repoIdentity(str(p, 'repo'))
): StepGuard {
  return {
    what: (p) => `the start of repository "${str(p, 'repo')}"`,
    identity,
    repeat: command,
    repeatIsSafe: true,
    async check(ctx, meant) {
      if (ctx.own) return undefined;
      const repeat = command(ctx.params, ctx.machine);
      if (ctx.retried) return { why: 'it was tried before and did not finish', repeat };
      return (await identity(ctx.params)) === meant
        ? undefined
        : {
            why: 'the name belongs to another repository now, or it has moved or changed since',
            repeat,
          };
    },
  };
}

const upCommand = (p: Params) => `rdc repo up ${str(p, 'repo')}`;
const up = start(upCommand);

/** What the config calls a repository. A person may have said since that it is the app itself, and that word stays. */
const lineageOfRepo = partOfRepo((repo) => repo.lineage);

/** No command plans these any more, so there is nobody who could have meant them. */
const retired = (what: string, look: string): StepGuard => ({
  what: () => what,
  look: () => look,
  identity: () => Promise.resolve('own'),
  check: (ctx) =>
    Promise.resolve(ctx.own ? undefined : { why: 'the command that planned it is over' }),
});

interface RemovePlan {
  setName: string;
  repoKey: string;
}

async function replicaSet(name: string): Promise<string> {
  return stable((await currentConfig())?.state?.replicaSets?.[name] ?? null);
}

/** Where a repository answers: its machine, or the one its datastore is attached to. */
async function whereRepoIs(ref: string): Promise<string> {
  const placement = (await repoRecord(ref))?.placement;
  const hint =
    placement && 'datastore' in placement ? await datastoreHint(placement.datastore) : null;
  return stable({ identity: await repoIdentity(ref), hint });
}

/** `config reconcile --accept-observed` writes placements from listings that may be a week old by now. */
const reconcileGuard: StepGuard = {
  what: () => 'the placements that config reconcile has observed',
  look: () => 'rdc config reconcile --dry-run',
  identity: async (p) =>
    p.acceptObserved === true && p.dryRun !== true
      ? stable(
          Object.entries((await currentConfig())?.resources?.repositories ?? {}).map(
            ([name, { placement }]) => [name, placement ?? null]
          )
        )
      : 'adds only what is missing',
  async check(ctx, meant) {
    return ctx.own || (await this.identity(ctx.params, ctx.machine)) === meant
      ? undefined
      : { why: 'repositories have moved since the machines were asked' };
  },
};

export const LATER_GUARDS: Record<string, StepGuard> = {
  removeTail: {
    what: (p) => `the removal of replica set "${jsonParam<RemovePlan>(p, 'plan').setName}"`,
    identity: (p) => replicaSet(jsonParam<RemovePlan>(p, 'plan').setName),
    repeat: (p) => `rdc repo replicate remove ${jsonParam<RemovePlan>(p, 'plan').repoKey}`,
    async check(ctx, meant) {
      const { setName } = jsonParam<RemovePlan>(ctx.params, 'plan');
      const repeat = repeatOf(this, ctx);
      if ((await replicaSet(setName)) !== meant) {
        return { why: 'the set was created anew, refreshed or removed since' };
      }
      if (ctx.own) return undefined;
      const { replicas = [], createdAt } = JSON.parse(meant) as {
        replicas?: { fork: string }[];
        createdAt?: string;
      };
      const question =
        `Replica set "${setName}"${createdAt ? ` of ${createdAt}` : ''} is half removed. ` +
        `DELETE ITS ${replicas.length} READ REPLICA(S) FOR GOOD (${replicas.map((r) => r.fork).join(', ')})?`;
      return { ask: question, ...(repeat ? { repeat } : {}) };
    },
  },

  replicateTail: {
    what: (p) => `the start of replica set "${jsonParam<RemovePlan>(p, 'plan').setName}"`,
    identity: (p) => replicaSet(jsonParam<RemovePlan>(p, 'plan').setName),
    look: () => 'rdc repo replicate status',
    async check(ctx, meant) {
      const now = await replicaSet(jsonParam<RemovePlan>(ctx.params, 'plan').setName);
      return ctx.own || now === meant
        ? undefined
        : { why: 'the set was created anew, refreshed or removed since' };
    },
  },

  refreshTail: {
    what: (p) => `the refresh of replica set "${jsonParam<RemovePlan>(p, 'plan').setName}"`,
    identity: (p) => replicaSet(jsonParam<RemovePlan>(p, 'plan').setName),
    look: () => 'rdc repo replicate status',
    async check(ctx, meant) {
      if (ctx.own) return undefined;
      const { setName } = jsonParam<RemovePlan>(ctx.params, 'plan');
      if ((await replicaSet(setName)) !== meant) {
        return { why: 'the set was created anew, refreshed or removed since' };
      }
      return {
        ask: `The refresh of replica set "${setName}" did not end. REPLACE EACH READ REPLICA by one of the newer snapshot now?`,
      };
    },
  },

  reconcileConfigState: reconcileGuard,
  reconcileConfigStateFailed: reconcileGuard,

  relocateDatastore: {
    what: (p) => `the move of datastore "${str(p, 'datastore')}" to "${str(p, 'to')}"`,
    identity: async (p) =>
      stable([
        await datastoreRecord(str(p, 'datastore')),
        await datastoreHint(str(p, 'datastore')),
      ]),
    repeat: (p) =>
      [
        `rdc datastore attach ${str(p, 'datastore')} --to ${str(p, 'to')}`,
        optStr(p, 'writes') && `--writes ${optStr(p, 'writes')}`,
        p.force === true && '--force',
      ]
        .filter(Boolean)
        .join(' '),
    async check(ctx, meant) {
      if (ctx.own) return undefined;
      const repeat = repeatOf(this, ctx);
      if ((await this.identity(ctx.params, ctx.machine)) !== meant) {
        return { why: 'the datastore has been attached, detached or changed since' };
      }
      const [ref, to] = [str(ctx.params, 'datastore'), str(ctx.params, 'to')];
      const question =
        `Datastore "${ref}" was to move from "${ctx.machine}" to "${to}". MOVE IT NOW? ` +
        `"${ctx.machine}" loses it${ctx.params.force === true ? ', by force if it does not answer' : ''}.`;
      return { ask: question, ...(repeat ? { repeat } : {}) };
    },
  },

  rollbackRestoreRegistration: {
    what: (p) => `the config entry of the failed restore "${str(p, 'repo')}"`,
    identity: (p) => repoIdentity(str(p, 'repo')),
    look: showRepo,
    async check(ctx, meant) {
      return (await repoIdentity(str(ctx.params, 'repo'))) === meant
        ? undefined
        : { why: 'the name belongs to another repository now, or it has moved or is gone' };
    },
  },

  evictClusterTail: {
    what: (p) => `the clean-up of machine "${str(p, 'member')}" after its eviction`,
    async identity(p) {
      const machine = await machineRecord(str(p, 'member'));
      return stable({ ip: machine?.ip ?? null, cluster: machine?.cluster ?? null });
    },
    repeat: (p) => `rdc cluster evict ${str(p, 'member')}`,
    async check(ctx, meant) {
      if (ctx.own) return undefined;
      const repeat = repeatOf(this, ctx);
      if ((await this.identity(ctx.params, ctx.machine)) !== meant) {
        return { why: 'the machine has left the cluster or joined another since' };
      }
      const [member, cluster] = [str(ctx.params, 'member'), str(ctx.params, 'cluster')];
      const question = `Machine "${member}" was evicted from cluster "${cluster}". REMOVE KUBERNETES AND ITS FILES from "${member}"?`;
      return { ask: question, ...(repeat ? { repeat } : {}) };
    },
  },

  settlePromote: {
    what: (p) => `the new names after the promotion of "${str(p, 'fork')}"`,
    async identity(p) {
      return stable((await repoRecord(str(p, 'fork')))?.repositoryGuid ?? null);
    },
    look: () => 'rdc repo list',
    async check(ctx, meant) {
      const guid = async (key: string) =>
        stable((await repoRecord(str(ctx.params, key)))?.repositoryGuid ?? null);
      const [fork, backup] = [await guid('fork'), await guid('backup')];
      if (fork === 'null' && backup !== meant) {
        // The planned name was taken when the entry moved, so it has the next free one.
        const { configService } = await import('../config/config-resources.js');
        const repos = await configService.listRepositories();
        if (repos.some(({ config }) => stable(config.repositoryGuid) === meant)) return undefined;
      }
      // The step moves the fork's entry to the backup's name: not done yet, or done already.
      const pending = fork === meant && (backup === 'null' || backup === meant);
      return pending || (fork === 'null' && backup === meant)
        ? undefined
        : { why: 'one of the names belongs to another repository now' };
    },
  },

  // The data of the name are other ones after the promote, and the name is the same repository.
  promoteStart: up,
  forkUp: up,
  pullDeploy: up,
  forkArrived: start(
    (p) =>
      `rdc repo fork ${str(p, 'parent')} --tag ${str(p, 'tag')} --to ${str(p, 'target')}${p.up === true ? ' --up' : ''}`
  ),
  // With `copyOf` it calls the repository a copy before it starts it.
  restoreDeploy: start(upCommand, async (p) => {
    const repo = await repoIdentity(str(p, 'repo'));
    return optStr(p, 'copyOf') === undefined ? repo : stable([repo, await lineageOfRepo(p)]);
  }),

  markRestoredCopy: record(
    (p) => `the mark that the restored repository "${str(p, 'repo')}" is a copy`,
    lineageOfRepo,
    (p) => `rdc repo policy get ${str(p, 'repo')}`
  ),

  attachForkedDatastore: {
    what: (p) => `attaching datastore fork "${str(p, 'datastore')}" to "${str(p, 'to')}"`,
    identity: (p) => datastoreHint(str(p, 'datastore')),
    repeat: (p) =>
      [
        `rdc datastore attach ${str(p, 'datastore')} --to ${str(p, 'to')}`,
        optStr(p, 'writes') && `--writes ${optStr(p, 'writes')}`,
      ]
        .filter(Boolean)
        .join(' '),
    async check(ctx, meant) {
      if (ctx.own) return undefined;
      const ref = str(ctx.params, 'datastore');
      const repeat = repeatOf(this, ctx);
      if (ctx.retried) return { why: 'it was tried before and did not finish', repeat };
      return (await datastoreHint(ref)) === meant && (await datastoreRecord(ref)) !== 'null'
        ? undefined
        : { why: 'the fork has been attached, detached or deleted since' };
    },
  },

  postRepoUpTasks: {
    what: (p) => `the DNS records of repository "${str(p, 'repo')}" on "${str(p, 'machine')}"`,
    identity: (p) => whereRepoIs(str(p, 'repo')),
    repeatIsSafe: true,
    repeat: (p) => `rdc repo up ${str(p, 'repo')}`,
    async check(ctx, meant) {
      if (ctx.own || (await whereRepoIs(str(ctx.params, 'repo'))) === meant) return undefined;
      return {
        why: 'the repository has moved since, or the name belongs to another one',
        repeat: repeatOf(this, ctx),
      };
    },
  },

  forgetDatastore: {
    what: (p) => `the config record of the discarded datastore "${str(p, 'datastore')}"`,
    identity: (p) => datastoreRecord(str(p, 'datastore')),
    look: () => 'rdc datastore list',
    async check(ctx, meant) {
      if (ctx.own) return undefined;
      const ref = str(ctx.params, 'datastore');
      // A fork that was made again under its name has the same record, so the machine is asked too.
      return (await datastoreRecord(ref)) === meant && !(await datastoreRow(ref, ctx.machine))
        ? undefined
        : { why: 'the datastore exists again' };
    },
  },

  recordDatastore: record(
    (p) => `the config record of datastore "${str(p, 'datastore')}"`,
    (p) => datastoreRecord(str(p, 'datastore')),
    () => 'rdc datastore list'
  ),
  setDatastoreSize: record(
    (p) => `the recorded size of datastore "${str(p, 'datastore')}"`,
    (p) => datastoreRecord(str(p, 'datastore')),
    () => 'rdc datastore list'
  ),
  advanceHeadCommit: record(
    (p) => `the recorded commit of repository "${str(p, 'repo')}"`,
    partOfRepo((repo) => repo.headCommit),
    (p) => `rdc repo log ${str(p, 'repo')}`
  ),
  recordRepoCommit: record(
    (p) => `commit ${str(p, 'commit')} of repository "${str(p, 'repo')}" in the config`,
    // The commit is registered in any case; the step itself leaves a newer tip alone.
    partOfRepo(() => null),
    (p) => `rdc repo log ${str(p, 'repo')}`
  ),
  recordPushBase: record(
    (p) => `the base of the next push of "${str(p, 'repo')}" to "${str(p, 'machine')}"`,
    partOfRepo((repo, p) => repo.pushState?.[str(p, 'machine')]),
    showRepo
  ),
  mirrorGpuGrants: record(
    (p) => `the recorded GPU grants of repository "${str(p, 'repo')}"`,
    partOfRepo((repo) => repo.gpuDevices),
    showRepo
  ),
  mirrorLifecycleGrants: record(
    (p) => `the recorded privileges of repository "${str(p, 'repo')}"`,
    partOfRepo((repo) => [repo.lifecycleRoot ?? null, repo.lifecyclePaths ?? null]),
    (p) => `rdc repo privilege show ${str(p, 'repo')}`
  ),
  renderPermissionShow: record(
    (p) => `the recorded privileges of repository "${str(p, 'repo')}"`,
    partOfRepo((repo) => [repo.lifecycleRoot ?? null, repo.lifecyclePaths ?? null]),
    (p) => `rdc repo privilege show ${str(p, 'repo')}`
  ),
  recordReplicaSet: record(
    (p) => `the record of replica set "${str(p, 'set')}"`,
    (p) => replicaSet(str(p, 'set')),
    () => 'rdc repo replicate status'
  ),
  recordCanary: record(
    (p) => `canary "${str(p, 'set')}"`,
    (p) => canary(str(p, 'set')),
    () => 'rdc repo canary status'
  ),
  forgetCanary: record(
    (p) => `the record of canary "${str(p, 'set')}"`,
    (p) => canary(str(p, 'set')),
    () => 'rdc repo canary status'
  ),
  setMachineInfra: record(
    (p) => `the infra settings of machine "${str(p, 'machine')}"`,
    async (p, machine) =>
      stable((await machineRecord(optStr(p, 'machine') ?? machine))?.infra ?? null),
    (p) => `rdc machine status ${str(p, 'machine')}`
  ),
  updateMachineCluster: record(
    (p) => `the cluster membership of machine "${optStr(p, 'machine') ?? '-'}"`,
    async (p, machine) =>
      stable((await machineRecord(optStr(p, 'machine') ?? machine))?.cluster ?? null),
    () => 'rdc cluster status'
  ),

  updateClusterRecord: retired('the record of a cluster', 'rdc cluster status'),
  materializeClusterMachines: retired('the machine records of a cluster', 'rdc machine list'),
  removeClusterMembers: retired('the machine records of a cluster', 'rdc machine list'),
  forgetReplicaSet: retired('the record of a replica set', 'rdc repo replicate status'),
};

async function canary(name: string): Promise<string> {
  return stable((await currentConfig())?.state?.canaries?.[name] ?? null);
}
