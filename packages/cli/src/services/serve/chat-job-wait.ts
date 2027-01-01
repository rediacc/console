/**
 * `job_wait` in the served chat: `job status` read again until the job is over, as the call route of the connected
 * programs does it (mcp-call-route.ts). Read once, it answered "running" at once, and the model asked again and again.
 */
import { JOB_WAIT_CEILING_MS, JOB_WAIT_INTERVAL_MS } from './job-wait-limits.js';
import { envelopeOf, jobFinished } from './mcp-call-result.js';

const JOB_WAIT_TOOL = 'job_wait';

interface WaitOptions {
  tool: string;
  /** The path of the command that the tool runs. */
  command: string;
  signal?: AbortSignal;
}

/** A pause that ends early when the turn is stopped. */
function pause(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve) => {
    const done = () => {
      clearTimeout(timer);
      signal?.removeEventListener('abort', done);
      resolve();
    };
    const timer = setTimeout(done, ms);
    signal?.addEventListener('abort', done, { once: true });
  });
}

/** `read` itself for every tool but `job_wait`, which reads until the job is over or the longest wait has passed. */
export async function readUntilOver<Outcome extends Parameters<typeof envelopeOf>[0]>(
  read: () => Promise<Outcome>,
  { tool, command, signal }: WaitOptions
): Promise<Outcome> {
  const end = Date.now() + JOB_WAIT_CEILING_MS;
  for (;;) {
    const outcome = await read();
    if (tool !== JOB_WAIT_TOOL) return outcome;
    const envelope = envelopeOf(outcome, command);
    const isOver = !envelope.success || jobFinished(envelope);
    if (isOver || signal?.aborted || Date.now() + JOB_WAIT_INTERVAL_MS >= end) return outcome;
    await pause(JOB_WAIT_INTERVAL_MS, signal);
  }
}
