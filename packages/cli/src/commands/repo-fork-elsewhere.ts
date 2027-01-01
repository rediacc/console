/**
 * `repo fork <ref> --tag <tag> --to <machine>`: a fork of an app on another machine, in one command.
 *
 * An app and its forks have one place in the config, so a fork on another machine gets a family of its own there, named after the
 * app and the machine. It keeps the GUID that the fork step gives it, and its record names its parent, so it stays a fork.
 */

import { t } from '../i18n/index.js';
import { parseRef, validateTag } from '../services/addressing/ref-parser.js';
import { repoChangeMovesSchedule } from '../services/backup/backup-schedule-repo-change.js';
import { reconcileBackupSchedules } from '../services/backup/repo-change-hook.js';
import { configService } from '../services/config/config-resources.js';
import { isMadeByFork } from '../services/config/grand-tag.js';
import {
  allocateNetworkIdWithFloor,
  rerunAfterNetworkIdConflict,
  targetFloor,
} from '../services/config/network-id-discovery.js';
import { outputService } from '../services/core/output.js';
import { isMachineReadable } from '../services/core/output-format.js';
import { setExitCode } from '../services/core/request-context.js';
import { callFailed } from '../services/executor/busy.js';
import { getExecutor } from '../services/executor/executor-factory.js';
import type { ExecuteOptions, ExecuteResult } from '../services/executor/types.js';
import { pendingExitCode, runCommandJob } from '../services/jobs/command-job.js';
import { outstandingSteps } from '../services/jobs/run-job.js';
import { bindStepHandler, planStep } from '../services/jobs/steps.js';
import { deployRepoKeyIfNeeded } from '../services/repo/repo-key-deployment.js';
import { assertNoSlugCollision, repoDisplayKey } from '../services/repo/repo-slug-collision.js';
import {
  deleteTemporaryFork,
  forgetTemporaryFork,
  noteTemporaryFork,
} from '../services/repo/temporary-forks.js';
import {
  assertTargetTakesRepo,
  ensureTargetRepoLicense,
} from '../services/repo-migrate-license.js';
import type { OutputFormat, RepositoryConfig } from '../types/index.js';
import { stateMismatch } from '../utils/cli-exit-error.js';
import { assertNonLatestForkTag } from '../utils/config-schema.js';
import { getOutputFormat, ValidationError } from '../utils/errors.js';
import { recordedDatastoreMount } from '../utils/repo-executor.js';
import { assertMachineExists } from './_validate.js';
import { assertOtherServer } from './other-server.js';
import { attachSeedLineage, buildPushParams } from './repo-backup.js';
import { getBaseDomain, postRepoUpTasks } from './repo-batch-utils.js';
import { knownRepoKeys } from './repo-create-delete.js';
import { registerFork, rollbackFork } from './repo-fork-registration.js';
import { parseRepositoryListOutput } from './repo-list-parser.js';
import { applyForkSettings, readForkSettings } from './repo-migrate-settings.js';
import { isPersonAtTerminal } from './repo-policy-lineage.js';

/** The longest label that a name in the config, and in an address, can be. */
const LONGEST_LABEL = 63;

/** What is said of a machine that answered without a list and without an error. */
const NO_LIST = 'no list';

/** What a fork on another machine is made from and where it goes. */
export interface Elsewhere {
  /** The parent, by its key in the config. */
  parent: string;
  config: RepositoryConfig;
  tag: string;
  to: string;
}

const grandOf = ({ grandGuid, repositoryGuid }: RepositoryConfig): string =>
  grandGuid ?? repositoryGuid;

const isAt = ({ placement }: RepositoryConfig, machine: string): boolean =>
  placement !== undefined && 'machine' in placement && placement.machine === machine;

/** The key of the fork in the config: `<app>-<machine>:<tag>`. */
export function elsewhereKey({ parent, tag, to }: Omit<Elsewhere, 'config'>): string {
  const family = `${parseRef(parent).name}-${to}`;
  if (family.length > LONGEST_LABEL) {
    throw new ValidationError(
      t('commands.repo.fork.elsewhereNameTooLong', { family, machine: to })
    );
  }
  return `${family}:${tag}`;
}

/**
 * The fork that an earlier run of this very command has registered, or undefined when the name is free. It refuses, before anything
 * is written, a family that holds anything but forks of the same app on that machine, and a fork of another parent.
 */
export async function earlierRun(meant: Elsewhere): Promise<RepositoryConfig | undefined> {
  const { parent, config, to } = meant;
  const key = elsewhereKey(meant);
  const [family] = key.split(':');
  const relatives = (await configService.listRepositories()).filter(
    ({ name }) => name.split(':')[0] === family
  );
  const isForeign = relatives.some(
    ({ config: one }) => !isMadeByFork(one) || one.grandGuid !== grandOf(config) || !isAt(one, to)
  );
  if (isForeign) {
    const app = parseRef(parent).name;
    throw new ValidationError(
      t('commands.repo.fork.elsewhereFamilyTaken', { family, app, machine: to })
    );
  }
  const same = relatives.find(({ name }) => name === key)?.config;
  if (same && same.parentGuid !== config.repositoryGuid) {
    throw new ValidationError(t('commands.repo.fork.elsewhereOther', { name: key }));
  }
  return same;
}

export interface ForkElsewhereOptions {
  tag: string;
  from: string;
  to: string;
  up: boolean;
  /** Do not wait until the containers are healthy (`--no-wait`). */
  detach: boolean;
  debug: boolean;
  /** Without an option that changes what kind of fork it is. */
  isPlain: boolean;
  isInCluster: boolean;
}

/** A fork on its way. Everything after the copy goes by this alone, so that a later run and another observer can do it too. */
interface Way {
  name: string;
  guid: string;
  /** The parent, as a person writes it. */
  parent: string;
  tag: string;
  from: string;
  to: string;
  /** The mount of the parent on `from`; undefined for the default one. */
  datastore?: string;
  up: boolean;
  detach: boolean;
  person: boolean;
  format: OutputFormat;
  debug: boolean;
}

/** The same command again. It asks both machines first and goes on from there. */
const commandOf = ({ parent, tag, to, up }: Pick<Way, 'parent' | 'tag' | 'to' | 'up'>): string =>
  `rdc repo fork ${parent} --tag ${tag} --to ${to}${up ? ' --up' : ''}`;

const say = (key: string, vars: Record<string, string>): void => outputService.info(t(key, vars));

const sayRepeat = (way: Way): void =>
  outputService.warn(t('commands.repo.fork.elsewhereRepeat', { command: commandOf(way) }));

const wordsOf = (error: unknown): string =>
  error instanceof Error ? error.message : String(error);

/** What a machine has, by GUID, and whether it runs. A machine that does not say it is no machine without apps, so that throws. */
async function appsOn(machine: string, datastore?: string): Promise<Map<string, boolean>> {
  try {
    const result = await getExecutor().execute({
      functionName: 'repository_list',
      machineName: machine,
      datastore,
      params: {},
      captureOutput: true,
      quietSpinners: true,
      probe: true,
    });
    if (!result.success || !result.stdout) throw callFailed(result, result.error ?? NO_LIST);
    return new Map(
      parseRepositoryListOutput(result.stdout).map((one) => [
        String(one.name),
        one.containers_running === true,
      ])
    );
  } catch (error) {
    throw stateMismatch(
      t('commands.repo.fork.elsewhereNoAnswer', { machine, error: wordsOf(error) })
    );
  }
}

/** A call that has to be over before the next one. One that is still at work is no success. */
async function attached(options: ExecuteOptions): Promise<ExecuteResult> {
  const result = await getExecutor().execute({ ...options, quietSpinners: true, probe: true });
  return result.state === 'running' ? { ...result, success: false } : result;
}

/** Make the temporary fork beside its parent. A record that this run wrote goes again when the machine certainly has no copy. */
async function makeCopy(way: Way, parentKey: string, isNew: boolean): Promise<void> {
  const { name, guid, from, datastore, debug } = way;
  say('commands.repo.fork.elsewhereMaking', { machine: from });
  try {
    await assertTargetTakesRepo(way.to, guid);
    const record = await configService.getRepository(name);
    await noteTemporaryFork(guid, { machine: from, datastore });
    const fork = (network: number | undefined) =>
      attached({
        functionName: 'repository_fork',
        machineName: from,
        datastore,
        params: { repository: parentKey, tag: guid, network_id: network },
        debug,
      });
    const result = await onFreeNumber(way, from, await fork(record?.networkId), fork);
    if (!result.success) throw callFailed(result, t('commands.repo.fork.failed'));
  } catch (error) {
    const isAbsent = await appsOn(from, datastore).then(
      (apps) => !apps.has(guid),
      () => false
    );
    if (isAbsent) await forgetTemporaryFork(guid);
    if (isNew && isAbsent) await rollbackFork(name, {}, guid);
    else sayRepeat(way);
    throw error;
  }
}

/** The answer, or that of `again` with another network ID, free on both machines, when the machine refused the one it had. */
async function onFreeNumber(
  { name, from, to }: Way,
  machine: string,
  failed: ExecuteResult,
  again: (network: number) => Promise<ExecuteResult>
): Promise<ExecuteResult> {
  if (failed.success) return failed;
  const rerun = await rerunAfterNetworkIdConflict({
    failed,
    repoKey: name,
    target: { machine },
    rerun: again,
    allocate: async (floor) =>
      allocateNetworkIdWithFloor([
        ...floor,
        ...(await targetFloor({ machine: machine === from ? to : from })),
      ]),
  });
  return rerun ?? failed;
}

/** Send it. This is the long part, so it is the job that `--background` hands back, and the rest is on its ticket. */
async function send(way: Way, config: RepositoryConfig): Promise<void> {
  const { name, guid, from, to, datastore, debug } = way;
  say('commands.repo.fork.elsewhereSending', { machine: to });
  const { params } = buildPushParams(name, guid, 'machine', to, {});
  attachSeedLineage(params, {
    parentGuid: config.repositoryGuid,
    grandGuid: grandOf(config),
  });
  const { from: source, to: target, ...rest } = way;
  const stepParams = Object.fromEntries(
    Object.entries({ ...rest, repo: name, source, target }).filter(
      ([key, value]) => key !== 'name' && value !== undefined
    )
  );
  const outcome = await runCommandJob(
    'repo fork',
    { functionName: 'backup_push', machineName: from, datastore, params, debug },
    [
      planStep('reportPushStats', {
        ...{ repo: name, target: to, targetType: 'machine', format: 'table', entry: name },
      }),
      planStep('forkArrived', stepParams),
    ]
  );
  if (outcome.kind === 'pending') {
    const code = pendingExitCode(outcome);
    if (code !== undefined) setExitCode(code);
    return;
  }
  const left = outcome.result.success ? outstandingSteps(outcome.steps) : [];
  if (outcome.result.success && left.length === 0) return;
  if (left.length > 0) throw new Error(`repo fork did not complete: ${left.join(', ')} failed`);
  sayRepeat(way);
  throw callFailed(outcome.result, t('commands.repo.fork.failed'));
}

/** The key, the license and the settings of a fork, before its first start: the machine has to know that it is one. */
async function prepare(way: Way, isHere: boolean): Promise<void> {
  const { name, guid, from, to, datastore, person, debug } = way;
  say('commands.repo.fork.elsewherePreparing', { machine: to });
  await deployRepoKeyIfNeeded(name, to);
  await ensureTargetRepoLicense(name, to);
  // Once the temporary fork is gone, an earlier run has handed them over.
  if (!isHere) return;
  const member = { name, guid, from, to, datastore, debug };
  const settings = await readForkSettings(member);
  await applyForkSettings({ member, person, settings, command: commandOf(way) });
}

/**
 * The caller has read from both machines that they have this GUID, and the record says that the name is this GUID. A temporary copy
 * that stays holds nothing up, since it is stopped.
 */
async function endWithoutTemporary(way: Way): Promise<void> {
  const { name, guid, from, datastore, debug } = way;
  say('commands.repo.fork.elsewhereRemoving', { machine: from });
  const { isGone, reason } = await deleteTemporaryFork(guid, { machine: from, datastore }, debug);
  const vars = { name, machine: from, command: commandOf(way) };
  if (!isGone) outputService.warn(t('commands.repo.fork.elsewhereLeftover', vars));
  else if (reason !== undefined) outputService.warn(reason);
}

async function start(way: Way): Promise<void> {
  const { name, to, detach, debug } = way;
  say('commands.repo.fork.elsewhereStarting', { machine: to });
  const grand = (await configService.getRepository(name))?.grandGuid;
  const up = () =>
    attached({
      functionName: 'repository_up',
      machineName: to,
      params: { repository: name, mount: true, grand, ...(detach && { detach: true }) },
      debug,
    });
  const result = await onFreeNumber(way, to, await up(), up);
  if (!result.success) throw callFailed(result, t('commands.repo.up.failed'));
}

/** The end of the command: where the copy is, and its address or why it has none. */
async function sayWhere(way: Way, isStarted: boolean): Promise<void> {
  const { name, guid, parent, to, format } = way;
  say(isStarted ? 'commands.repo.fork.elsewhereStarted' : 'commands.repo.fork.elsewhereStopped', {
    name,
    machine: to,
  });
  const addresses = isStarted ? await postRepoUpTasks(name, to) : [];
  const reason = await noDomain(way);
  if (reason !== undefined) outputService.warn(reason);
  if (!isMachineReadable(format)) return;
  outputService.print(
    {
      ...{ repository: name, repositoryGuid: guid, parent, machine: to, started: isStarted },
      addresses,
      ...(reason === undefined ? {} : { reason }),
    },
    format
  );
}

async function noDomain({ name, to }: Pick<Way, 'name' | 'to'>): Promise<string | undefined> {
  if (await getBaseDomain(to)) return undefined;
  return t('commands.repo.fork.elsewhereNoDomain', { name, machine: to });
}

/** Everything after the copy, from wherever an earlier run has left it. */
async function arrive(way: Way): Promise<void> {
  try {
    await finish(way);
  } catch (error) {
    sayRepeat(way);
    throw error;
  }
}

async function finish(way: Way): Promise<void> {
  const { name, guid, from, to, datastore, up } = way;
  const [there, here] = [await appsOn(to), await appsOn(from, datastore)];
  const record = await configService.getRepository(name);
  if (!there.has(guid) || record?.repositoryGuid !== guid) {
    throw stateMismatch(t('commands.repo.fork.elsewhereNotThere', { name, machine: to }));
  }
  const isRunning = there.get(guid) === true;
  if (!isRunning) await prepare(way, here.has(guid));
  if (here.has(guid)) await endWithoutTemporary(way);
  else await forgetTemporaryFork(guid);
  if (up && !isRunning) await start(way);
  if (await repoChangeMovesSchedule(to, guid)) await reconcileBackupSchedules(to);
  await sayWhere(way, up || isRunning);
}

bindStepHandler('forkArrived', async ({ params }) => {
  const text = (key: string): string => {
    const value = params[key];
    if (typeof value !== 'string' || value === '')
      throw new Error(`step param "${key}" is missing`);
    return value;
  };
  await arrive({
    ...{ name: text('repo'), guid: text('guid'), parent: text('parent'), tag: text('tag') },
    ...{ from: text('source'), to: text('target'), format: text('format') as OutputFormat },
    ...('datastore' in params ? { datastore: text('datastore') } : {}),
    ...{ up: params.up === true, detach: params.detach === true },
    ...{ person: params.person === true, debug: params.debug === true },
  });
});

/** Everything that is refused by what the config and the command say, before a machine is asked. */
async function mayGo(parent: string, options: ForkElsewhereOptions): Promise<Elsewhere> {
  const { tag, from, to } = options;
  const shown = repoDisplayKey(parent);
  validateTag(tag);
  assertNonLatestForkTag(tag, t('commands.repo.fork.tagReservedLatest'));
  if (!options.isPlain) throw new ValidationError(t('commands.repo.fork.elsewhereOptions'));
  if (options.isInCluster) {
    throw new ValidationError(t('commands.repo.fork.elsewhereCluster', { parent: shown }));
  }
  if (from === to) {
    const vars = { parent: shown, machine: to };
    throw new ValidationError(t('commands.repo.fork.elsewhereSameMachine', vars));
  }
  await assertMachineExists(to);
  const config = await configService.getRepository(parent);
  if (!config) throw new ValidationError(t('errors.repositoryNotFound', { name: shown }));
  return { parent, config, tag, to };
}

/** `repo fork <parent> --tag <tag> --to <machine>`. Until the copy is made nothing has changed on either machine. */
export async function forkElsewhere(parent: string, options: ForkElsewhereOptions): Promise<void> {
  const { tag, from, to, up, detach, debug } = options;
  const meant = await mayGo(parent, options);
  const name = elsewhereKey(meant);
  const earlier = await earlierRun(meant);
  // One that an earlier run has begun goes on.
  if (!earlier) {
    await assertOtherServer(repoDisplayKey(parent), from, to);
    assertNoSlugCollision(name, await knownRepoKeys());
  }
  const datastore = await recordedDatastoreMount(parent);
  const [there, here] = [await appsOn(to), await appsOn(from, datastore)];

  const shown = repoDisplayKey(parent);
  say('commands.repo.fork.elsewhereData', { name, parent: shown, machine: to });
  const reason = await noDomain({ name, to });
  if (reason !== undefined) outputService.warn(reason);

  const { repositoryGuid: guid } =
    earlier ?? (await registerFork(parent, name, tag, from, meant.config, false, [], to));
  const way: Way = {
    ...{ name, guid, parent: shown, tag, from, to, up, detach, debug, datastore },
    person: isPersonAtTerminal(),
    format: getOutputFormat(),
  };
  if (there.has(guid)) return await goOn(way, { isHere: here.has(guid), runs: there.get(guid) });
  if (!here.has(guid)) await makeCopy(way, parent, !earlier);
  await send(way, meant.config);
}

/** The copy is there already, so nothing is sent over it. What an earlier run has left open is done, or the name is taken. */
async function goOn(
  way: Way,
  { isHere, runs = false }: { isHere: boolean; runs?: boolean }
): Promise<void> {
  if (isHere || (way.up && !runs)) return await arrive(way);
  await sayWhere(way, runs);
  throw new ValidationError(t('commands.repo.fork.alreadyExists', { name: way.name }));
}
