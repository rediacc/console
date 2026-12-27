/** What the job commands print of a job, with the name of its app. */

import { formatJobDuration, type JobStatus } from '../services/executor/job-client.js';
import { getOutputFormat } from '../utils/errors.js';

/** The app of a job by its name. In data the id stays and the name stands beside it, as in `machine status`. */
export function withAppName(status: JobStatus, nameOf: (guid: string) => string) {
  const { repo_guid: guid } = status;
  return guid ? { ...status, repository: nameOf(guid) } : status;
}

/** The rows `rdc job list -m` prints. */
export function toListRow(status: JobStatus, nameOf: (guid: string) => string) {
  const { repo_guid: guid } = status;
  const isTable = getOutputFormat() === 'table';
  return {
    id: status.job_id,
    state: status.state,
    function: status.function,
    repo: guid && isTable ? nameOf(guid) : (guid ?? '-'),
    ...(guid && !isTable && { repository: nameOf(guid) }),
    started: status.started_at,
    duration: formatJobDuration(status),
  };
}
