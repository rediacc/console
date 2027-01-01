/**
 * A backup request the account server answers with a background job (202 and an id): start it, poll
 * `GET /backups/jobs/:id` until it ends, and hand back the finished job. The server's request
 * deadline then bounds each short call and never the work.
 */

import { t } from '../../i18n/index.js';
import { accountServerFetch } from '../account/account-client.js';
import { outputService } from '../core/output.js';

const JOBS_PATH = '/account/api/v1/backups/jobs';

/** The first polls come quickly, so a small repository answers at once; the later ones are spaced out. */
const FIRST_POLLS = 6;
const FIRST_POLL_MS = 500;
const POLL_MS = 2_000;
/** A progress line is printed no more often than this. */
const PROGRESS_MS = 10_000;
/** Polls in a row that may fail on the way (a lost connection, a 5xx, a 429) before the wait gives up. */
const MAX_LOST_POLLS = 5;

/** What every job answers; the finished one also carries its result under a name of its own. */
interface AccountBackupJob {
  id: string;
  status: 'queued' | 'running' | 'done' | 'failed';
  error: { message: string; code: string | null; status: number } | null;
  /** More findings than one answer holds: the next poll hands them over, a finished job's too. */
  moreFindings?: boolean;
}

/** How a caller reads a job that hands its result over in parts. */
interface JobReader<Job> {
  /** Every answer about the job, the first and the last included. */
  take: (job: Job) => void;
  /** The query of the next poll, `?` included, or empty. */
  query: () => string;
}

interface JobAnswer {
  job: AccountBackupJob;
}

const pause = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

/** A refusal repeats; anything else (no answer, a server fault, a rate limit) may pass. */
function mayPass(error: unknown): boolean {
  const status = (error as { status?: unknown } | null)?.status;
  return typeof status !== 'number' || status >= 500 || status === 429;
}

/** The error of a failed job, in the shape of the account server's own refusals. */
function jobError(job: AccountBackupJob): Error {
  const { message, code, status } = job.error ?? {
    message: t('commands.backup.job.failedNoReason'),
    code: null,
    status: 500,
  };
  return Object.assign(new Error(message), { status, ...(code ? { code } : {}) });
}

const NO_PARTS: JobReader<unknown> = { take: () => undefined, query: () => '' };

/** One poll of the job, handed to its reader; null when the answer is lost on the way, after a pause. */
function jobPoller(id: string, reader: JobReader<unknown>): () => Promise<AccountBackupJob | null> {
  let lost = 0;
  return async () => {
    try {
      const { job } = await accountServerFetch<JobAnswer>(`${JOBS_PATH}/${id}${reader.query()}`);
      lost = 0;
      reader.take(job);
      return job;
    } catch (error) {
      if (!mayPass(error) || ++lost > MAX_LOST_POLLS) throw error;
      await pause(POLL_MS);
      return null;
    }
  };
}

/** Prints how long the job has been running, at most every PROGRESS_MS. */
function progressLine(startedAt: number): () => void {
  let next = PROGRESS_MS;
  return () => {
    const elapsed = Date.now() - startedAt;
    if (elapsed < next) return;
    next = elapsed + PROGRESS_MS;
    outputService.info(
      t('commands.backup.job.working', { seconds: String(Math.round(elapsed / 1000)) })
    );
  };
}

/** Whether another poll is owed: the job still works, or it holds findings it has not handed over. */
const owesAnswer = (job: AccountBackupJob) =>
  job.moreFindings === true || job.status === 'queued' || job.status === 'running';

/** What the server already holds is fetched at once; only work still running is waited for. */
function pollPause(job: AccountBackupJob, polls: number): number {
  if (job.moreFindings) return 0;
  return polls < FIRST_POLLS ? FIRST_POLL_MS : POLL_MS;
}

/**
 * Start the job at `path` and wait for it. A long one prints how long it has been running, on stderr.
 * Throws the job's own error when it failed.
 */
export async function runAccountBackupJob<Result>(
  path: string,
  body: Record<string, unknown>,
  reader = NO_PARTS as JobReader<Result>
): Promise<Result> {
  const report = progressLine(Date.now());
  let { job } = await accountServerFetch<JobAnswer>(path, { method: 'POST', body });
  const parts = reader as JobReader<unknown>;
  parts.take(job);
  const poll = jobPoller(job.id, parts);
  for (let polls = 0; owesAnswer(job); polls++) {
    await pause(pollPause(job, polls));
    report();
    job = (await poll()) ?? job;
  }
  if (job.status === 'failed') throw jobError(job);
  return job as unknown as Result;
}
