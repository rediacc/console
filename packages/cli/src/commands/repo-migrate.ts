/**
 * Repository live migration command.
 *
 * The first copy is made while the app runs. Then the machine that it leaves stops it, sends the last changes, puts its own disk
 * aside and gives the copy its name, and the app starts on the target. Nothing is deleted. How far a move has come is written
 * on that machine and nowhere else (services/repo/move.ts), so the same command goes on after a break.
 *
 * --checkpoint is refused (utils/no-checkpoint.ts).
 * Optional --provision to auto-create the target machine via cloud provider.
 */

import { type RepoFamily } from '@rediacc/shared/config-schema';
import { formatElapsed } from '@rediacc/shared/formatters/elapsed';
import { type Command, Option } from 'commander';
import { t } from '../i18n/index.js';
import { placeConflictError } from '../services/addressing/place-rules.js';
import { resolveExecutionTarget } from '../services/cluster/cluster-target.js';
import { configService } from '../services/config/config-resources.js';
import { storedGrandTag } from '../services/config/grand-tag.js';
import { outputService } from '../services/core/output.js';
import { getExecutor, isBackgroundRequested } from '../services/executor/executor-factory.js';
import { downCommand, exactRef } from '../services/repo/exact-ref.js';
import type { Moving, SourceSays } from '../services/repo/move.js';
import { planFamilyMigration } from '../services/repo/repo-family-migrate.js';
import { assertTargetTakesRepo } from '../services/repo-migrate-license.js';
import { ERROR_CODES } from '../types/errors.js';
import type { RepositoryConfig } from '../types/index.js';
import { CliExitError } from '../utils/cli-exit-error.js';
import { excludes, rulesOn } from '../utils/command-rules.js';
import { handleError, ValidationError } from '../utils/errors.js';
import { assertNoCheckpoint } from '../utils/no-checkpoint.js';
import { resolveRemoteName } from '../utils/remote-resolve.js';
import { recordedDatastoreMount } from '../utils/repo-executor.js';
import { resolveRepoRef } from '../utils/repo-target.js';
import { withSpinner } from '../utils/spinner.js';
import { assertBwlimit, bwlimitParam } from './bwlimit-param.js';
import { assertOtherServer } from './other-server.js';
import { autoProvisionTarget, confirmContactOfNewTarget } from './repo-backup.js';
import { parseRepositoryListOutput } from './repo-list-parser.js';
import { giveUpMove, giveUpOfDeleted } from './repo-migrate-abandon.js';
import { withAwayAsData } from './repo-migrate-away.js';
import { runningThere } from './repo-migrate-back.js';
import { findUnfinished, howFar, mayMoveForks } from './repo-migrate-before.js';
import { arrive, reconcileBoth } from './repo-migrate-finish.js';
import { copyFirst, type MigrateTask, runMigrateJob } from './repo-migrate-job.js';
import type { MoveOf } from './repo-migrate-said.js';
import { keptOnTheWay, settingsOnTheWay } from './repo-migrate-settings.js';
import { isPersonAtTerminal } from './repo-policy-lineage.js';

export { migrateJobSteps } from './repo-migrate-job.js';
export { extractMigrateResult, renderMigrateResult } from './repo-migrate-result.js';

export function registerRepoMigrateCommand(repoCommand: Command): void {
  repoCommand
    .command('migrate')
    .summary(t('commands.repo.migrate.descriptionShort'))
    .description(t('commands.repo.migrate.description'))
    .argument('<ref>', t('options.repoRef'))
    .requiredOption('--to <place>', t('commands.repo.migrate.optionTo'))
    .option('--provision <provider>', t('commands.repo.migrate.optionProvision'))
    .option('--bwlimit <limit>', t('commands.repo.migrate.optionBwlimit'))
    .option('--checkpoint', t('commands.repo.migrate.optionCheckpoint'))
    .option('--delta-base <guid>', t('commands.repo.migrate.optionDeltaBase'))
    .addOption(
      new Option('--strategy <strategy>', t('commands.repo.migrate.optionStrategy')).choices([
        'auto',
        'physical',
        'shared',
      ])
    )
    .option('--skip-dns', t('commands.repo.migrate.optionSkipDns'))
    .option('--keep-source', t('commands.repo.migrate.optionKeepSource'))
    .option('--abandon', t('commands.repo.migrate.optionAbandon'))
    .option('-y, --yes', t('options.yes'))
    // --health-window / --health-timeout (spec §5.4) are intentionally NOT registered: the current migrate is a two-phase rsync with no post-cutover health-gate path, so advertising them would render dead console fields and promise behavior that does not run. They return with the gate (as-built §12).
    .option('--debug', t('options.debug'))
    .action(async (ref: string, options: MigrateOptions) => {
      try {
        await migrateRepo(ref, options);
      } catch (error) {
        handleError(error);
      }
    });
  rulesOn(repoCommand, 'migrate', [
    excludes('abandon', [
      ...['provision', 'bwlimit', 'checkpoint', 'delta-base', 'strategy', 'skip-dns'],
      'keep-source',
    ]),
  ]);
}

export interface MigrateOptions {
  to: string;
  provision?: string;
  bwlimit?: string;
  checkpoint?: boolean;
  deltaBase?: string;
  strategy?: string;
  skipDns?: boolean;
  keepSource?: boolean;
  /** Give up a move that broke off (repo-migrate-abandon.ts). */
  abandon?: boolean;
  yes?: boolean;
  debug?: boolean;
}

/** Check that the repo is not already mounted on the target machine. */
async function assertNotMountedOnTarget(
  repoName: string,
  repoGuid: string,
  targetMachine: string
): Promise<void> {
  const targetCheck = await getExecutor().execute({
    functionName: 'repository_list',
    machineName: targetMachine,
    params: {},
    captureOutput: true,
    // A probe: the listing decides whether the migrate may go on, so `--background` must not hand back a ticket here.
    probe: true,
  });
  if (!targetCheck.success || !targetCheck.stdout) return;
  try {
    // renet's `list repositories --json` keys repos by GUID under `name` and has no `guid` field. parseRepositoryListOutput tolerates log-prefixed / non-array stdout.
    const repos = parseRepositoryListOutput(targetCheck.stdout) as {
      name: string;
      mounted: boolean;
    }[];
    const mounted = repos.find((r) => r.name === repoGuid && r.mounted);
    if (mounted) {
      throw new ValidationError(
        t('errors.repositoryAlreadyMounted', {
          name: repoName,
          machine: targetMachine,
          command: downCommand(await exactRef(repoName), targetMachine, '--unmount'),
        })
      );
    }
  } catch (e) {
    if (e instanceof ValidationError) throw e;
  }
}

/**
 * The params of the `repository_migrate` source job: the first copy retains `retainBase` on both machines, the last one deltas
 * against `deltaBase` (an explicit `--delta-base`, never pruned) or that base, and prunes it. The seeds pre-seed the
 * destination with the closest relatives first. `family` names everything that moves together, the app first, and goes along
 * also for one alone: a call without it is refused as one of an older rdc.
 */
export function migrateParams(
  { move, member, seeds, options }: MigrateTask,
  { retainBase, firstCopyOnly }: { retainBase: string; firstCopyOnly: boolean }
): Record<string, unknown> {
  const family = move.members.map(({ guid, name }) => ({ guid, name }));
  return {
    repository: member.name,
    to: move.to,
    family: JSON.stringify(family),
    retainBase,
    ...(move.keepSource ? { keepSource: true } : {}),
    ...(firstCopyOnly ? { firstCopyOnly: true } : {}),
    ...(options.deltaBase ? { deltaBase: options.deltaBase } : {}),
    ...(seeds.length > 0 ? { seed: seeds.join(',') } : {}),
    ...(options.strategy ? { strategy: options.strategy } : {}),
    ...(options.bwlimit === undefined ? {} : { bwlimit: bwlimitParam(options.bwlimit) }),
  };
}

/**
 * Resolve the migrate destination (`--to`) to a machine name. A cluster name
 * resolves to its control-node machine (design D14: the whole repo-verb funnel
 * maps a cluster to its control node), so migrate works machine<->machine,
 * machine<->cluster, and cluster<->cluster (the source side is derived from the
 * ref's placement in migrateRepo). The data plane (CoW images + rsync/FIEMAP) is
 * runtime-agnostic, so no per-endpoint special-casing beyond this name
 * resolution is needed before buildPushParams.
 */
async function resolveMigrateEndpoint(name: string): Promise<string> {
  const resolved = await resolveRemoteName(name);
  if (resolved.type === 'cluster') {
    const { machineName } = await resolveExecutionTarget({ cluster: name });
    return machineName;
  }
  return name;
}

/**
 * R2: migrate moves a whole FAMILY to one home (spec/04 §1.2.1, placement is single-valued per family). A ref naming
 * a non-grand tag is a fork ref, exit 2, teaching push/promote: a single fork elsewhere is `repo push`. A grand with
 * forks is moved together with them (see migrateFamily). Exit 2 via ValidationError, the same precedent `repo
 * promote` uses.
 */
export function assertFamilyMigratable(
  name: string,
  tag: string,
  family: RepoFamily | undefined
): void {
  if (!family) return;
  if (tag !== storedGrandTag(name, family)) {
    throw new ValidationError(t('commands.repo.migrate.forkRefError', { name, tag }));
  }
  // Refused before any provisioning or transfer: a chain of N jobs cannot ride the J4 successor model yet (PLAN-detached-jobs).
  if (hasForks(name, family) && isBackgroundRequested()) {
    throw new ValidationError(t('commands.repo.migrate.familyBackground', { name }));
  }
}

/** A family has forks when it records any tag besides the grand. */
function hasForks(name: string, family: RepoFamily | undefined): family is RepoFamily {
  if (family === undefined) return false;
  const grand = storedGrandTag(name, family);
  return Object.keys(family.tags).some((tg) => tg !== grand);
}

async function assertMachinesKnown(names: readonly string[]): Promise<void> {
  const { machines } = await configService.getLocalConfig();
  const unknown = names.find((name) => !machines[name]);
  if (unknown !== undefined) {
    throw new ValidationError(t('errors.machineNotFound', { name: unknown }));
  }
}

async function provisionTarget(
  machine: string,
  provider: string,
  from: string,
  debug: boolean
): Promise<void> {
  await confirmContactOfNewTarget(machine);
  const label = t('commands.repo.migrate.provisioning', { machine, provider });
  await withSpinner(label, () => autoProvisionTarget(machine, provider, from, debug), label);
}

/** Everything that moves, the app first, with the relatives that its data can come from. */
type Planned = Moving & { seeds: string[] };

function planMembers(
  app: { name: string; repoKey: string; config: RepositoryConfig },
  family: RepoFamily | undefined,
  { from, to, datastore, debug }: Pick<Moving, 'from' | 'to' | 'datastore' | 'debug'>
): Planned[] {
  const way = { from, to, datastore, debug };
  if (hasForks(app.name, family)) {
    return planFamilyMigration(app.name, family).members.map(({ repoKey, guid, seeds }) => ({
      ...way,
      guid,
      name: repoKey,
      seeds: [guid, ...seeds],
    }));
  }
  const { repositoryGuid: guid, parentGuid, grandGuid } = app.config;
  const seeds = [guid, parentGuid, grandGuid].filter((one): one is string => !!one);
  return [{ ...way, guid, name: app.repoKey, seeds: [...new Set(seeds)] }];
}

type PlannedMove = Omit<MoveOf, 'members'> & { members: readonly Planned[] };

/**
 * Every question about the two machines, before a byte is copied. The way of each member that has not gone yet, or undefined when a
 * person says no.
 */
async function mayStart(
  move: PlannedMove,
  yes: boolean | undefined
): Promise<SourceSays[] | undefined> {
  const { members, name: appName, from, to } = move;
  const said = await howFar(members);
  // A move that has begun goes on, wherever it goes.
  if (said[0].is === 'here') await assertOtherServer(appName, from, to);
  const staying = members.filter((_, i) => said[i].is === 'here');
  if (staying.length === 0) return said;
  for (const { name, guid } of staying) await assertNotMountedOnTarget(name, guid, to);
  const [app, ...forks] = members;
  // With the app over there already, this run only goes on, and its question has been answered.
  if (said[0].is !== 'here') return said;
  await assertTargetTakesRepo(to, app.guid);
  return (await mayMoveForks(forks, { ...move, yes })) ? said : undefined;
}

/**
 * Move an app, and its forks after it. What an earlier run has begun is finished first. Then every other member is copied while it
 * runs, and after that each one goes by itself, the app first: its last copy, its start on the target, the word to the source. So
 * each is in one place at any time, and a move that breaks off goes on with the same command, from what the source says.
 */
async function moveAll(
  move: PlannedMove,
  said: readonly SourceSays[],
  options: MigrateOptions,
  onLastCopy: () => void
): Promise<'done' | 'pending'> {
  // Asked now: after a restart of the machine nobody could say it any more.
  const ran = said.some(({ is }) => is === 'here') ? await runningThere(move) : undefined;
  const tasks = move.members.map(
    (member): MigrateTask => ({ move, member, seeds: member.seeds, options, ran })
  );
  const alone = tasks.length === 1;
  let count = 0;
  const next = (task: MigrateTask) => {
    if (!alone) outputService.info(`  ${task.member.name} (${++count}/${tasks.length})`);
    // A refusal at the first one has changed nothing yet, which `isUntouched` reads from it.
    onLastCopy();
  };
  // One that an earlier run has left on its way can run nowhere now, so no copy of another one comes before it.
  for (const [i, task] of tasks.entries()) {
    if (said[i].is === 'here') continue;
    next(task);
    await goOn(task, said[i]);
  }
  const staying = tasks.filter((_, i) => said[i].is === 'here');
  if (staying.length === 0) return 'done';
  outputService.info(`\n${t('commands.repo.migrate.phase1')}`);
  if (!alone && (await copyAll(staying)) === 'pending') return 'pending';
  for (const task of staying) {
    next(task);
    if ((await runMigrateJob(task, { alone })) === 'pending') return 'pending';
  }
  return 'done';
}

async function copyAll(tasks: readonly MigrateTask[]): Promise<'done' | 'pending'> {
  for (const task of tasks) {
    outputService.info(`  ${task.member.name}`);
    if ((await copyFirst(task)) === 'pending') return 'pending';
  }
  return 'done';
}

/** Whether the machine says that the app is where it was, so that no schedule has anything new to learn. */
function isUntouched(error: unknown): boolean {
  const { source } = ((error as { data?: object }).data ?? {}) as { source?: unknown };
  return source === 'untouched' || source === 'restored';
}

/** Finish the move of one that an earlier run has left on its way. */
async function goOn({ move, member, options }: MigrateTask, says: SourceSays): Promise<void> {
  const settings = says.is === 'started' ? undefined : await settingsOnTheWay(member);
  const limits = keptOnTheWay(member, 'limits');
  const skipDns = options.skipDns === true;
  await arrive({ move, member, skipDns, person: isPersonAtTerminal(), settings, limits });
}

/** The machine that the app leaves, and the datastore it lies in there. */
interface Way {
  from: string;
  datastore?: string;
}

/**
 * The way of a move to the home that the config names already. The config has the new place as soon as the app is there, so what is
 * left of that move is on the machine that it left. Undefined when nothing is left.
 */
async function wayOfUnfinished(
  members: readonly Planned[],
  { name, to }: { name: string; to: string }
): Promise<Way | undefined> {
  const unfinished = await findUnfinished(members, { name, to });
  outputService.info(
    unfinished
      ? t('commands.repo.migrate.goesOn', { name, to, from: unfinished.from })
      : t('commands.repo.migrate.noOpSameHome', { name, machine: to })
  );
  return unfinished;
}

/**
 * The app that `ref` names, its home, and the machine that it goes to. After a break the config can have the new place already, while
 * the same command still names the machine that the app leaves. That machine is `left`: it is held against what the machines say of
 * the move, and not against the config. Any other place that contradicts the config is refused, as everywhere.
 */
async function resolveMoving(
  ref: string,
  options: MigrateOptions
): Promise<{
  name: string;
  repoKey: string;
  home: string;
  tag: string;
  to: string;
  left?: string;
}> {
  const resolve = (one: string) =>
    resolveRepoRef(one, { verifyMount: () => Promise.resolve(true) });
  const at = ref.indexOf('@');
  const { name, repoKey, machineName: home, tag } = await resolve(at < 0 ? ref : ref.slice(0, at));
  // With --provision the target machine is created later, so its name is not known yet and is taken as it stands.
  const to = options.provision ? options.to : await resolveMigrateEndpoint(options.to);
  const app = { name, repoKey, home, tag, to };
  if (at < 0) return app;
  if (home !== to) {
    await resolve(ref);
    return app;
  }
  const left = await resolveMigrateEndpoint(ref.slice(at + 1));
  return left === home ? app : { ...app, left };
}

/** The move, and after it the backup units of both machines, unless a job does that or nothing has moved. */
async function moveAndSchedule(
  move: PlannedMove,
  said: readonly SourceSays[],
  options: MigrateOptions,
  isJobOnly: boolean
): Promise<'done' | 'pending'> {
  let begun = 0;
  let isUnmoved = false;
  try {
    return await moveAll(move, said, options, () => void begun++);
  } catch (error) {
    const isFirst = begun === 0 || (begun === 1 && isUntouched(error));
    // Ctrl-C while rdc waited for a machine: the same command again does it then.
    const isStopped = error instanceof CliExitError && error.code === ERROR_CODES.DETACHED;
    isUnmoved = isStopped || (isFirst && said.every(({ is }) => is === 'here'));
    throw error;
  } finally {
    // Also after a break: the members that have gone are backed up from their new home.
    if (!isJobOnly && !isUnmoved) await reconcileBoth(move);
  }
}

export async function migrateRepo(ref: string, options: MigrateOptions): Promise<void> {
  assertNoCheckpoint(options.checkpoint);
  // Refused before any provisioning or transfer, not at the first phase that reads it.
  assertBwlimit(options.bwlimit);
  if (options.abandon) {
    const target = () => resolveMigrateEndpoint(options.to);
    if (await giveUpOfDeleted(ref, { to: target, yes: options.yes })) return;
  }
  await migrateLive(ref, options);
}

async function migrateLive(ref: string, options: MigrateOptions): Promise<void> {
  const { provision, debug } = options;
  // Source is DERIVED from the repo's config placement (spec/03 §2.3): `machineName` is the ref's home machine (a cluster repo's home is its control node). Migrate's data plane (CoW images + rsync/FIEMAP) is runtime-agnostic, so it operates machine<->machine and does not thread kubeCluster (see resolveMigrateEndpoint).
  // `repoKey` (name or name:tag) drives config + renet; `name` is for messages.
  // Whether the app is in its place there is no question for the general check: after the decision of a move it lies aside on
  // purpose, and this command goes on from there. `howFar` asks both machines, and refuses an app that is really not there.
  const { name, repoKey, home, tag, to, left } = await resolveMoving(ref, options);
  const migrationStart = Date.now();

  const config = await configService.getRepository(repoKey);
  if (!config) {
    throw new ValidationError(t('errors.repositoryNotFound', { name }));
  }

  const currentConfig = await configService.getCurrent();
  const family = currentConfig?.resources?.repositories?.[name];
  assertFamilyMigratable(name, tag, family);
  const membersOf = (way: Way) =>
    planMembers({ name, repoKey, config }, family, { ...way, to, debug });
  if (options.abandon) {
    const members = membersOf({ from: home, datastore: await recordedDatastoreMount(repoKey) });
    await giveUpMove({ name, from: home, to, keepSource: false, members }, options);
    return;
  }
  const way =
    !provision && to === home
      ? await wayOfUnfinished(membersOf({ from: home }), { name, to })
      : { from: home, datastore: await recordedDatastoreMount(repoKey) };
  if (!way) return;
  const { from } = way;
  if (left !== undefined && left !== from) throw placeConflictError(name, home, left);
  if (provision) await provisionTarget(to, provision, from, !!debug);

  await assertMachinesKnown([from, to]);

  const move = { name, from, to, keepSource: options.keepSource === true, members: membersOf(way) };
  const said = await mayStart(move, options.yes);
  if (!said) return;

  await withAwayAsData({ name, from, to }, async () => {
    // A lone app in the background ends its move in the step of its job, which writes the backup units itself.
    const isJobOnly = move.members.length === 1 && said[0].is === 'here';
    const ended = await moveAndSchedule(move, said, options, isJobOnly);
    if (ended === 'pending') return;
    if (!isJobOnly) {
      outputService.success(t('commands.repo.migrate.complete', { name, from, to }));
    }
    outputService.info(`  Total: ${formatElapsed(Date.now() - migrationStart)}`);
  });
}
