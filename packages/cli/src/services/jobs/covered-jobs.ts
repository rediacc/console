/**
 * Which jobs of a machine a connection with limits sees: those of the apps that it covers (coverage in outside-names.ts), and those that
 * it started itself. A job of no app, or of an app that the config does not have, is not. Without limits every job is.
 */

import { t } from '../../i18n/index.js';
import { ERROR_CODES } from '../../types/errors.js';
import { CliExitError } from '../../utils/cli-exit-error.js';
import { coverage } from '../core/outside-names.js';
import { areNamesHidden, currentRequestContext } from '../core/request-context.js';

interface OfJob {
  job_id?: string;
  repo_guid?: string;
}

/** Whether this connection got the job back from a call of its own. */
export const isStartedHere = (jobId: string | undefined): boolean =>
  jobId !== undefined && (currentRequestContext()?.startedJobs?.has(jobId) ?? false);

/** Whether the job is one of an app that this connection covers. Only such a job can be stopped by it. */
export const isJobCovered = ({ repo_guid: app }: OfJob): boolean =>
  !areNamesHidden() || (app !== undefined && coverage()(app));

/** Whether this request may hear of the job at all. */
export const isJobWithinLimits = (job: OfJob): boolean =>
  isJobCovered(job) || isStartedHere(job.job_id);

/** A job of the whole machine can write about every app, so a connection with limits gets its state and not its text. */
export const isTextWithinLimits = ({ repo_guid: app }: OfJob): boolean =>
  !areNamesHidden() || app !== undefined;

/** What a connection with limits hears of a job of the whole machine: these fields, and no other that a job may get. */
const STATE: ReadonlySet<string> = new Set([
  'job_id',
  'state',
  'exit_code',
  'started_at',
  'finished_at',
]);

/** The job as this request may read it. */
export const jobWithinLimits = <T extends OfJob>(job: T): T =>
  isTextWithinLimits(job)
    ? job
    : (Object.fromEntries(Object.entries(job).filter(([field]) => STATE.has(field))) as T);

/** The jobs of a list that this request may hear of. How many others there are is not said. An older renet lists none. */
export const jobsWithinLimits = <T extends OfJob>(jobs: readonly T[] | undefined): T[] =>
  (jobs ?? []).filter(isJobWithinLimits).map(jobWithinLimits);

/** The other jobs that a start met: those of the apps that it covers. */
export const overlapsWithinLimits = <T extends { repoGuid?: string }>(overlaps: T[]): T[] =>
  overlaps.filter(({ repoGuid }) => isJobCovered({ repo_guid: repoGuid }));

const refused = (message: string) => new CliExitError(ERROR_CODES.PERMISSION_DENIED, message);

/** One answer for a job outside of the limits, of no app, of an unknown app, and for no job at all: the difference would tell of it. */
export const jobNotCovered = (jobId: string) => refused(t('commands.job.notCovered', { jobId }));

export const textNotCovered = (jobId: string) =>
  refused(t('commands.job.textNotCovered', { jobId }));

export const machineJobsNotCovered = (machine: string) =>
  refused(t('commands.job.gc.notCovered', { machine }));
