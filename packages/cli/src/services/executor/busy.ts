/**
 * What rdc says when something else has the app. Two sides can find that out: the start of a job, which meets another job of rdc,
 * and the engine, which meets a lock (a backup of the machine's own schedule, for one). A person reads the same words for both.
 */

import type { JobOverlap } from '@rediacc/shared/cli-contract/wire';
import { t } from '../../i18n/index.js';
import type { NextAction } from '../../types/errors.js';
import { busy, type CliExitError, type CliExitErrorOptions } from '../../utils/cli-exit-error.js';
import { namesAtHand } from '../../utils/names-at-hand.js';
import { utcTime } from '../../utils/utc-time.js';
import { shortName } from '../config/short-name.js';
import { codedAnswerIn } from './coded-answer.js';
import type { ExecuteOptions, ExecuteResult } from './types.js';

/** What has the app, as far as the machine says it. */
export interface BusyWith {
  /** The function of the job, or the command of the process. */
  work?: string;
  /** The name of the app, or its GUID where the config is not at hand. */
  app?: string;
  machine: string;
  since?: string;
  jobId?: string;
  /** The whole text of the engine, where its answer has a code. */
  said?: string;
  /** What the engine adds: how long it can take, and how to end it. */
  advice?: string;
}

type Kind =
  'backup' | 'start' | 'stop' | 'copy' | 'move' | 'restore' | 'resize' | 'promote' | 'delete';

/** A function of a job (`repository_up`) or the words of a command (`renet repository up`), in one spelling. */
const KINDS: Readonly<Record<string, Kind>> = {
  backup_snapshot: 'backup',
  backup_unit: 'backup',
  backup_push: 'copy',
  backup_pull: 'restore',
  backup_restore: 'restore',
  backup_restore_path: 'restore',
  repository_up: 'start',
  repository_mount: 'start',
  repository_down: 'stop',
  repository_unmount: 'stop',
  repository_fork: 'copy',
  repository_migrate: 'move',
  repository_move_finish: 'move',
  repository_move_abandon: 'move',
  repository_resize: 'resize',
  repository_expand: 'resize',
  repository_promote: 'promote',
  repository_delete: 'delete',
  repository_delete_keep: 'delete',
  repository_delete_end: 'delete',
};

const WORDS: Readonly<Record<Kind, () => string>> = {
  backup: () => t('errors.jobs.work.backup'),
  start: () => t('errors.jobs.work.start'),
  stop: () => t('errors.jobs.work.stop'),
  copy: () => t('errors.jobs.work.copy'),
  move: () => t('errors.jobs.work.move'),
  restore: () => t('errors.jobs.work.restore'),
  resize: () => t('errors.jobs.work.resize'),
  promote: () => t('errors.jobs.work.promote'),
  delete: () => t('errors.jobs.work.delete'),
};

const kindOf = (work: string | undefined): Kind | undefined => {
  const name = (work ?? '').replace(/^renet /, '').replaceAll(/[ -]/g, '_');
  return Object.hasOwn(KINDS, name) ? KINDS[name] : undefined;
};

/** Work that is no kind of its own in a sentence, and that leaves something half done when it is ended. */
const HALF_DONE: ReadonlySet<string> = new Set([
  'backup_cancel',
  'ceph_image_resize',
  'daemon_restart',
  'daemons_restart',
  'datastore_resize',
  'machine_converge_runtime',
  'machine_prune',
  'repository_docker_prune',
  'repository_gc',
  'repository_merge',
  'repository_prune',
  'repository_takeover',
]);
const HALF_DONE_KINDS: ReadonlySet<Kind> = new Set([
  'backup',
  'move',
  'resize',
  'promote',
  'delete',
]);

/**
 * Whether rdc may name the command that ends this work. Not for a move, a resize, a backup that has the app stopped, a prune or a
 * restart: ended in the middle, they can leave the app stopped or its disk half changed.
 */
export function mayOfferEnd(work: string): boolean {
  const kind = kindOf(work);
  if (kind) return !HALF_DONE_KINDS.has(kind);
  return !HALF_DONE.has(work.replaceAll('-', '_'));
}

/** "Refused: a backup of shop has been running on r401a since ... (job ...). Nothing was started." */
export function busyMessage({ work, app, machine, since, jobId, said }: BusyWith): string {
  if (said !== undefined) return said;
  const kind = kindOf(work);
  const what = kind === undefined ? (work ?? t('errors.jobs.work.other')) : WORDS[kind]();
  return t('errors.jobs.refused', {
    what: app ? t('errors.jobs.work.of', { what, app: shortName(app) }) : what,
    machine,
    since: since ? t('errors.jobs.since', { when: utcTime(since) }) : '',
    job: jobId ? t('errors.jobs.holderJob', { id: jobId }) : '',
  });
}

/**
 * How to see it and how to wait for it. To end it is never offered: a job that is ended in the middle of a move, a resize or a
 * cold backup can leave the app stopped, or its disk half changed.
 */
function nextOf({ work, machine, jobId }: BusyWith): NextAction {
  const isBackup = kindOf(work) === 'backup';
  if (!jobId) {
    return {
      summary: t('errors.jobs.waitThenAgain'),
      options: isBackup
        ? [{ description: t('errors.jobs.seeBackups'), run: `rdc backup status -m ${machine}` }]
        : [],
    };
  }
  return {
    summary: t('errors.jobs.waitThenAgain'),
    options: [
      {
        description: t('errors.jobs.seeProgress'),
        run: `rdc job logs ${jobId} -m ${machine} --follow`,
      },
      { description: t('errors.jobs.wait'), run: `rdc job wait ${jobId} -m ${machine}` },
    ],
  };
}

/** The options of the refusal (exit 15): the same command can succeed later as it is. */
export const busyOptions = (by: BusyWith): CliExitErrorOptions => ({
  retryable: true,
  next: nextOf(by),
  ...(by.advice && by.said === undefined ? { details: [by.advice] } : {}),
});

export const busyError = (by: BusyWith): CliExitError => busy(busyMessage(by), busyOptions(by));

/** What a message calls the repository of a call. */
const nameIn = ({ params, label }: Pick<ExecuteOptions, 'params' | 'label'>): string | undefined =>
  label ?? (typeof params?.repository === 'string' ? params.repository : undefined);

/** The other job of a refused start. Jobs of one repository meet only on the same one, so it is the one the command names. */
export function busyWithJob(
  overlap: JobOverlap | undefined,
  { machineName, params, label }: Pick<ExecuteOptions, 'machineName' | 'params' | 'label'>
): BusyWith {
  if (!overlap) return { machine: machineName };
  const own = nameIn({ params, label });
  const isSame = overlap.repoGuid !== undefined && overlap.lockClass?.startsWith('repo-') === true;
  return {
    work: overlap.function ?? overlap.command,
    app: overlap.repo ?? (isSame ? own : undefined) ?? overlap.repoGuid,
    machine: machineName,
    since: overlap.startedAt,
    jobId: overlap.jobId,
  };
}

/** `repository '<guid>': another operation is in progress: renet backup snapshot (process 813, since <time>). <advice>` */
const ENGINE =
  /repository '([^']+)': another operation is in progress(?:: ([^(\n]+?) \(process \d+(?:, since ([^)\s]+))?\)([^\n]*))?/;

/** What has the app by the words of a call that failed on a lock, or undefined for every other failure. */
export function busyInAnswer(
  result: Pick<ExecuteResult, 'success' | 'error' | 'stderr' | 'stdout'>,
  { machineName, params, label }: Pick<ExecuteOptions, 'machineName' | 'params' | 'label'>
): BusyWith | undefined {
  if (result.success) return undefined;
  const found = [result.error, result.stderr, result.stdout]
    .map((text) => (text ? ENGINE.exec(text) : null))
    .find((match) => match !== null);
  if (!found) return undefined;
  const answer = codedAnswerIn([result.stderr, result.stdout].filter(Boolean).join('\n'));
  // Another refusal can name the lock in passing.
  if (answer && answer.code !== 'busy') return undefined;
  const [, guid, work, since, rest] = found;
  // The text can stand in a line of JSON, which goes on after it.
  const advice = rest?.split(/\\n|\\"|"/)[0].replace(/^[.,\s]+/, '');
  return {
    // A job of rdc is a process `renet job run`, which does not say what it does.
    ...(work && work !== 'renet job run' ? { work } : {}),
    app: nameIn({ params, label }) ?? guid,
    machine: machineName,
    ...(answer ? { said: answer.message } : {}),
    ...(since ? { since } : {}),
    ...(advice ? { advice } : {}),
  };
}

/** The error of a call that failed: the refusal while something else has the app, or `words` with the names of this config. */
export const callFailed = (result: Pick<ExecuteResult, 'busyWith'>, words: string): Error =>
  result.busyWith ? busyError(result.busyWith) : new Error(namesAtHand(words));
