/**
 * The second half of a move, for one app: from the moment its disk is aside on the source until the source knows that it runs on the
 * target. The step after the job runs it, and so does the same `repo migrate` again after a break. It goes by what the source says
 * at that moment, so running it twice changes nothing, and it never deletes, stops or starts anything on the source.
 */

import { t } from '../i18n/index.js';
import { reconcileBackupSchedules } from '../services/backup/repo-change-hook.js';
import { configService } from '../services/config/config-resources.js';
import { rerunAfterNetworkIdConflict } from '../services/config/network-id-discovery.js';
import { outputService } from '../services/core/output.js';
import { callFailed } from '../services/executor/busy.js';
import { getExecutor } from '../services/executor/executor-factory.js';
import type { ExecuteResult } from '../services/executor/types.js';
import { bindStepHandler } from '../services/jobs/steps.js';
import type { Scalar } from '../services/jobs/steps-support.js';
import type { MovedAnswer, MoveState } from '../services/repo/deleted-contract.js';
import { faultIn, faultOf, machineWords } from '../services/repo/machine-words.js';
import {
  askSource,
  confirmMove,
  finishMove,
  type Moving,
  moveCommand,
  readMoved,
  wordsOf,
} from '../services/repo/move.js';
import { deployRepoKeyIfNeeded } from '../services/repo/repo-key-deployment.js';
import { ensureTargetRepoLicense } from '../services/repo-migrate-license.js';
import { stateMismatch } from '../utils/cli-exit-error.js';
import { sayWhatStaysDown } from './repo-autostart-stays-down.js';
import { postRepoUpTasks } from './repo-batch-utils.js';
import { awayOf, awaySince, sawTheCopyEnd, sayAway } from './repo-migrate-away.js';
import { applyLimits, hadOnlyLimits, limitsFirst } from './repo-migrate-limits.js';
import { extractMigrateResult, type MigrateJobResult } from './repo-migrate-result.js';
import {
  type MoveOf,
  movedElsewhere,
  moveFailed,
  oldDiskHere,
  writtenAfterwards,
} from './repo-migrate-said.js';
import { applyForkSettings, SettingsMissing } from './repo-migrate-settings.js';
import { recordSource, saySourceKept } from './repo-migrate-source.js';

/** One app on its way, with what its start at the new home needs. */
export interface Arrival {
  move: MoveOf;
  member: Moving;
  skipDns: boolean;
  /** Somebody at a terminal ordered the migrate ({@link applyForkSettings}). */
  person: boolean;
  /** What a fork may do, as the source had it before the move. */
  settings?: string;
  /** Its limits on the source, as `readLimits` gives them. */
  limits?: string;
  /** The answer of the job, when it has just ended. */
  moved?: MovedAnswer;
  /** What the job said of the stop and the last copy, and when it was done. */
  copied?: { result: MigrateJobResult | undefined; at: number };
}

/**
 * The place of the family in the config. It has one, and the app goes first, so its forks follow it there one by one. The old machine
 * is written down with it: from here on it is the only one that knows of a member that has not come along yet.
 */
async function placeAt(name: string, { from, to: machine }: Moving): Promise<void> {
  const placement = (await configService.getRepository(name))?.placement;
  if (placement && 'machine' in placement && placement.machine === machine) return;
  await configService.setRepositoryPlacement(name, { machine }, from);
  outputService.info(`  ${t('commands.repo.migrate.placementUpdated', { name, machine })}`);
}

/** The old machine has the word that `member` runs at its new home. With the last one of the family nothing is left to ask it. */
async function isThrough({ guid }: Moving, { family }: MoveState): Promise<void> {
  const members = family.map((one) => one.guid);
  const isAll = family.every((one) => one.command === null);
  await configService.forgetMovedFrom(isAll ? [guid, ...members] : [guid]);
}

/** How far the move is, brought to where the target has the app. Throws when it is not on its way there. */
async function released({ move, member, moved }: Arrival): Promise<MoveState> {
  if (moved?.state === 'aside' && moved.move.step === 'released') return moved.move;
  const says = await askSource(member);
  const about = { name: member.name, from: member.from, to: member.to };
  switch (says.is) {
    case 'decided':
    case 'written':
    case 'released':
    case 'started':
      break;
    case 'deleted':
      throw await oldDiskHere(member, says.entry);
    case 'here':
      throw stateMismatch(t('commands.repo.migrate.stillHere', about), {
        next: {
          summary: t('commands.repo.migrate.next.goesOn'),
          options: [{ description: t('commands.repo.migrate.next.again'), run: moveCommand(move) }],
        },
      });
    default:
      throw stateMismatch(
        t('commands.repo.migrate.sourceUnknown', {
          ...about,
          reason:
            says.is === 'unknown'
              ? machineWords(says.reason)
              : t('commands.repo.migrate.sourceGone'),
        })
      );
  }
  if (says.move.to !== member.to) throw movedElsewhere(member, says.move);
  if (says.is === 'written') throw writtenAfterwards(member, says.entry.problemText);
  if (says.is !== 'decided') return says.move;
  outputService.info(`  ${t('commands.repo.migrate.finishing', about)}`);
  outputService.info(`  ${t('commands.repo.migrate.finishLong')}`);
  const call = await finishMove(member);
  if ('failed' in call) throw await moveFailed(move, member, call.failed);
  return call.moved.move;
}

/**
 * The result of a start at the new home. Another repository there can have the network number of the app; then the app takes a
 * free one and starts with that, as a restored copy does. Both numbers are said, since a file of the app can name the old one.
 */
async function onFreeNumber(
  repoKey: string,
  machine: string,
  failed: ExecuteResult,
  up: () => Promise<ExecuteResult>
): Promise<ExecuteResult> {
  if (failed.success) return failed;
  const old = (await configService.getRepository(repoKey))?.networkId;
  let taken: number | undefined;
  const again = await rerunAfterNetworkIdConflict({
    failed,
    repoKey,
    target: { machine },
    rerun: (next) => {
      taken = next;
      return up();
    },
  });
  if (again?.success && taken !== undefined && old !== undefined && taken !== old) {
    outputService.warn(
      t('commands.repo.migrate.networkOther', { name: repoKey, machine, old, now: taken })
    );
  }
  return again ?? failed;
}

/** The autostart does not travel with the disk, so the app gets it on its new machine. */
async function switchAutostartOn({ name: repoKey, guid, to: machine }: Moving): Promise<void> {
  const result = await getExecutor().execute({
    functionName: 'repository_autostart_enable',
    machineName: machine,
    params: { repository: repoKey },
    captureOutput: true,
    probe: true,
  });
  if (result.success) return await sayWhatStaysDown(machine, { guid, name: repoKey });
  const command = `rdc repo admin autostart enable ${repoKey}`;
  outputService.warn(t('commands.repo.undelete.autostartFailed', { name: repoKey, command }));
}

/**
 * What an app needs at the new home before anything can be done with it there. A licence is bound to its machine, and the move carries
 * none (ensureTargetRepoLicense). It comes before the settings of a fork: without it the machine refuses to write them.
 */
async function prepareThere({ name, to }: Moving): Promise<void> {
  await deployRepoKeyIfNeeded(name, to);
  await ensureTargetRepoLicense(name, to);
}

/** Start it at the new home. Its image is in the default datastore there, so this names none, whatever the source had. */
async function startThere({ name, to, debug }: Moving): Promise<void> {
  const up = (): Promise<ExecuteResult> =>
    getExecutor().execute({
      functionName: 'repository_up',
      machineName: to,
      params: { repository: name },
      debug,
      quietSpinners: true,
    });
  const result = await onFreeNumber(name, to, await up(), up);
  if (!result.success) throw callFailed(result, `repository_up failed: ${wordsOf(result)}`);
}

/** Tell the source that it runs. A word that is lost costs nothing: the old disk then stays until the same command says it again. */
async function confirm({ move, member }: Arrival): Promise<void> {
  const about = { name: member.name, from: member.from };
  let reason: string;
  try {
    const call = await confirmMove(member);
    if ('moved' in call) {
      await isThrough(member, call.moved.move);
      await recordSource(member, call.moved.kept);
      await saySourceKept(member, call.moved.kept);
      return;
    }
    reason = machineWords(wordsOf(call.failed), faultOf(call.failed));
  } catch (error) {
    reason = machineWords(error instanceof Error ? error.message : String(error), faultIn(error));
  }
  const command = moveCommand(move);
  outputService.warn(t('commands.repo.migrate.notConfirmed', { ...about, reason, command }));
}

/** Bring `member` to its new home from wherever its move stands, and tell the source. */
export async function arrive(arrival: Arrival): Promise<void> {
  const { move, member } = arrival;
  const { name, from, to } = member;
  const state = await released(arrival);
  const told = Date.now();
  if (state.step === 'started') {
    await placeAt(move.name, member);
    await isThrough(member, state);
    outputService.info(`  ${t('commands.repo.migrate.wasDone', { name, from, to })}`);
    return;
  }
  await placeAt(move.name, member);
  outputService.info(`  ${t('commands.repo.migrate.startingTarget')}`);
  const startBegan = Date.now();
  const command = moveCommand(move);
  let limited: number | undefined;
  try {
    await prepareThere(member);
    await applyForkSettings({ ...arrival, command });
    limited = await limitsFirst(member, arrival.limits);
    await startThere(member);
  } catch (error) {
    if (!(error instanceof SettingsMissing)) {
      outputService.warn(t('commands.repo.migrate.startRetryHint', { name, from, to, command }));
    }
    throw error;
  }
  outputService.info(`  ${t('commands.repo.migrate.targetStarted')}`);
  await applyLimits(member, arrival.limits, limited);
  const { copied } = arrival;
  const started = Date.now();
  sayAway(
    copied
      ? awayOf(name, copied.result, { copied: copied.at, startBegan, started }, state)
      : awaySince(name, state, started - told)
  );
  if (state.needs.includes('autostart')) await switchAutostartOn(member);
  if (state.needs.includes('docker_grants') && !hadOnlyLimits(arrival.limits)) {
    outputService.warn(t('commands.repo.migrate.grants', { name, from, to }));
  }
  if (!arrival.skipDns) {
    outputService.info(`  ${t('commands.repo.migrate.switchingDns')}`);
    await postRepoUpTasks(name, to);
  }
  await confirm(arrival);
}

/** The backup units of both machines are written anew: the app has left the one and joined the other. */
export async function reconcileBoth({ from, to }: Pick<MoveOf, 'from' | 'to'>): Promise<void> {
  await reconcileBackupSchedules(from);
  await reconcileBackupSchedules(to);
}

const text = (value: Scalar | undefined): string | undefined =>
  typeof value === 'string' && value !== '' ? value : undefined;

/** What a step knows of its app. The members of the family are read from its own params, so a later run needs nothing else. */
function arrivalOf(params: Record<string, Scalar>): Arrival {
  const [name, ref, guid, from, to] = ['repo', 'ref', 'guid', 'source', 'target'].map((key) =>
    text(params[key])
  );
  if (!name || !ref || !guid || !from || !to) {
    throw new Error('step param "repo", "ref", "guid", "source" or "target" is missing');
  }
  const datastore = text(params.datastore);
  const debug = params.debug === true;
  const member: Moving = { guid, name: ref, from, to, datastore, debug };
  const keepSource = params.keepSource === true;
  return {
    move: { name, from, to, keepSource, members: [member] },
    member,
    skipDns: params.skipDns === true,
    person: params.person === true,
    settings: text(params.settings),
    limits: text(params.limits),
  };
}

/** Whoever finds the step later can have another app under the name by now. */
async function assertSameApp({ member }: Arrival): Promise<void> {
  const now = (await configService.getRepository(member.name))?.repositoryGuid;
  if (now?.toLowerCase() === member.guid.toLowerCase()) return;
  throw stateMismatch(t('commands.repo.migrate.otherApp', { name: member.name }));
}

bindStepHandler('moveArrived', async ({ params, own }) => {
  const arrival = arrivalOf(params);
  const { move, member } = arrival;
  if (own !== true) {
    // The marker says how it was then. Since then somebody can have taken the app back.
    await assertSameApp(arrival);
    const says = await askSource(member);
    if ((says.is !== 'released' && says.is !== 'started') || says.move.to !== member.to) return;
  }
  await placeAt(move.name, member);
  // The disk has a name from here on, also when this run ends now.
  await recordSource(member, { datastore: member.datastore, until: null, earliestEnd: null });
});

bindStepHandler('moveComplete', async ({ params, own, output, finishedAt }) => {
  const arrival = arrivalOf(params);
  if (own !== true) await assertSameApp(arrival);
  outputService.info(`\n${t('commands.repo.migrate.phase3')}`);
  await arrive({
    ...arrival,
    // What the job said counts only for the one who saw it end.
    ...(own === true && { moved: readMoved(output, arrival.member.guid) }),
    copied: {
      result: extractMigrateResult(output),
      // The clock of the machine counts only for a job that ended while nobody was here.
      at: (!sawTheCopyEnd() && Date.parse(finishedAt ?? '')) || Date.now(),
    },
  });
  // The loop of a family does it once for all.
  if (params.alone !== true) return;
  const { name, from, to } = arrival.move;
  await reconcileBoth(arrival.move);
  outputService.success(t('commands.repo.migrate.complete', { name, from, to }));
});
