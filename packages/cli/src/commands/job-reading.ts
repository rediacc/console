/** The connection of a job command to its machine, and the reading of a job for a connection with limits. */

import { t } from '../i18n/index.js';
import { outputService } from '../services/core/output.js';
import { areNamesHidden } from '../services/core/request-context.js';
import { isJobId, type JobStatus } from '../services/executor/job-client.js';
import {
  connectForJobs,
  type JobConnection,
  readJobStatus,
} from '../services/executor/job-remote.js';
import {
  isJobWithinLimits,
  isTextWithinLimits,
  jobNotCovered,
  jobWithinLimits,
  textNotCovered,
} from '../services/jobs/covered-jobs.js';
import type { RenetAccess } from '../services/renet/renet-execution.js';
import { getOutputFormat } from '../utils/errors.js';
import { appNamer } from '../utils/names-at-hand.js';
import { withAppName } from './job-rows.js';

/** Run a job command against a machine, always releasing the connection. */
export async function withJobConnection<T>(
  machineName: string,
  access: RenetAccess,
  fn: (conn: JobConnection) => Promise<T>
): Promise<T> {
  const conn = await connectForJobs(machineName, access);
  try {
    return await fn(conn);
  } finally {
    conn.lease.release();
  }
}

/**
 * The job that a connection with limits asks for, or undefined without limits. Whatever is not there for this connection is refused in one
 * way: a job of another app, of no app or of an unknown one, no job at all, and an id that is none. The tickets of this machine are
 * not asked, since they belong to whoever started them.
 */
export async function readWithinLimits(
  jobId: string,
  machine: string | undefined,
  may = isJobWithinLimits
): Promise<JobStatus | undefined> {
  if (!areNamesHidden()) return undefined;
  if (!machine || !isJobId(jobId)) throw jobNotCovered(jobId);
  const status = await withJobConnection(machine, 'read-only', (conn) =>
    readJobStatus(conn.lease.sftp, conn.remoteRenetPath, jobId, machine).catch((error: unknown) => {
      throw may({ job_id: jobId }) ? error : jobNotCovered(jobId);
    })
  );
  if (!may(status)) throw jobNotCovered(jobId);
  return status;
}

/** `job status` for a connection with limits. */
export async function printWithinLimits(jobId: string, machine: string | undefined): Promise<void> {
  const status = await readWithinLimits(jobId, machine);
  if (!status) return;
  if (!isTextWithinLimits(status)) outputService.warn(t('commands.job.textOfMachine'));
  outputService.print(withAppName(jobWithinLimits(status), await appNamer()), getOutputFormat());
}

/** Refuse what a job wrote, unless this request may read it. */
export async function assertTextWithinLimits(
  jobId: string,
  machine: string | undefined
): Promise<void> {
  const status = await readWithinLimits(jobId, machine);
  if (status && !isTextWithinLimits(status)) throw textNotCovered(jobId);
}
