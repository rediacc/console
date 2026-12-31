/**
 * PLAN-run-animations RA8: the CLI draws `step_progress` and `step_retry` through the timeline's
 * line formatters, in a job's replay and in a proxied run, and keeps them off stdout under `-o json`.
 */
import { afterEach, describe, expect, it } from 'vitest';
import { setOutputFormat } from '../../../utils/errors.js';
import { createOutputState, runInRequestContext } from '../../core/request-context.js';
import { renderJobEvent } from '../job-remote.js';
import { renderEvent } from '../proxy-command.js';
import type { RenetEvent } from '../types.js';

const PROGRESS = {
  type: 'step_progress',
  name: 'compose_up',
  bytes_done: 1536,
  bytes_total: 3145728,
} as RenetEvent;
const RETRY = {
  type: 'step_retry',
  name: 'compose_up',
  attempt: 2,
  max_attempts: 3,
  reason: 'timeout',
} as RenetEvent;

async function captured(run: () => void): Promise<{ stdout: string; stderr: string }> {
  const context = {
    output: createOutputState(),
    stdout: [] as string[],
    stderr: [] as string[],
  };
  await runInRequestContext(context, () => {
    run();
    return Promise.resolve();
  });
  return { stdout: context.stdout.join(''), stderr: context.stderr.join('') };
}

afterEach(() => setOutputFormat('table'));

describe.each([
  ['a job replay', renderJobEvent],
  ['a proxied run', (event: RenetEvent) => renderEvent(event)],
])('%s', (_name, render) => {
  it('draws the byte counts of a step_progress event', async () => {
    const out = await captured(() => render(PROGRESS));
    expect(out.stdout).toContain('1.5 KiB of 3.0 MiB');
  });

  it('draws the attempt and reason of a step_retry event', async () => {
    const out = await captured(() => render(RETRY));
    expect(out.stdout).toContain('attempt 2 of 3 (timeout)');
  });

  it('moves both to stderr under -o json', async () => {
    setOutputFormat('json');
    const out = await captured(() => [PROGRESS, RETRY].forEach((event) => render(event)));
    expect(out.stdout).toBe('');
    expect(out.stderr).toContain('attempt 2 of 3');
  });
});
