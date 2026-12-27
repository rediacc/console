/** The jobs that one connection got back, so that it can follow its own work. Their ids live and end with its session. */

import { createHash } from 'node:crypto';

/**
 * The request id that a call of a connection starts its jobs under. A machine answers a start whose request id it has already with the job
 * of the first start, so the id has the connection in it: a call that is sent twice meets its own job, and never one of anybody else.
 */
export function startIdOf(grantId: string, requestId: string): string {
  const start = createHash('sha256').update(`${grantId} ${requestId}`).digest('hex').slice(0, 32);
  // The front is for a reader. What tells two starts apart is the hash.
  return `${requestId.slice(0, 60)}.${start}`;
}

/** How many of them a session keeps. The oldest goes first. */
export const MAX_STARTED_JOBS = 200;

export class StartedJobs {
  private readonly ids = new Set<string>();

  add(jobId: string): void {
    this.ids.delete(jobId);
    this.ids.add(jobId);
    for (const oldest of this.ids) {
      if (this.ids.size <= MAX_STARTED_JOBS) return;
      this.ids.delete(oldest);
    }
  }

  has(jobId: string): boolean {
    return this.ids.has(jobId);
  }
}
