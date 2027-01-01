import { afterEach, describe, expect, it, vi } from 'vitest';
import { busyInAnswer } from '../busy.js';
import { createAnswerFilter } from '../coded-answer.js';
import { createJobOutputCollector, jobStatusToExecuteResult } from '../job-client.js';
import { settleRenetRun } from '../renet-settle.js';
import { createQuietStderrPump } from '../stderr-pump.js';

/** The answer of the engine is long, comes as a line of level info, and the log says a cut form of it again. */
const TEXT = `shop was not moved. ${'It says in full what runs, since when and what to do. '.repeat(18)}The last word`;
const LINE = JSON.stringify({ code: 'busy', message: TEXT, guid: 'g', appStopped: false });
const AGAIN = `time="2026-12-26T13:30:23Z" level=error msg="Failed: exit status 1: ${TEXT.slice(0, 250)}..."`;
const QUIET = 'time="2026-12-26T13:30:23Z" level=info msg="Starting..."';

const collected = () => {
  const collector = createJobOutputCollector();
  collector.consume({ type: 'log', level: 'info', msg: LINE });
  collector.consume({ type: 'log', level: 'error', msg: AGAIN });
  return collector;
};

afterEach(() => void vi.restoreAllMocks());

describe('the answer of the engine', () => {
  it('of a job is whole, and wins over the cut error of the job', () => {
    const status = { job_id: 'j', state: 'failed', exit_code: 1, error: AGAIN.slice(0, 200) };
    const result = jobStatusToExecuteResult(status as never, 1, collected());
    expect(result.error).toBe(TEXT);
    expect(result.stderr?.split('\n')).toContain(LINE);
  });

  it.each([
    ['with events', { stderr: '', collector: collected() }],
    ['as text', { stderr: `${QUIET}\n[repository_up] ${LINE}\n${AGAIN}\n` }],
  ])('of a direct call is whole %s', (_how, more) => {
    expect(settleRenetRun({ exitCode: 1, stdout: '', ...more }).error).toBe(TEXT);
  });

  it('is hidden with its repetition, and nothing else is', () => {
    const filter = createAnswerFilter();
    expect([QUIET, AGAIN, LINE, AGAIN, QUIET].map(filter.hides)).toEqual([
      ...[false, false, true, true, false],
    ]);
  });

  it('is not on the screen when the command says it, also when it comes in pieces', () => {
    const write = vi.spyOn(process.stderr, 'write').mockReturnValue(true);
    const pump = createQuietStderrPump();
    const all = `${QUIET}\n${LINE}\n${AGAIN}\n`;
    for (let at = 0; at < all.length; at += 97) pump.write(all.slice(at, at + 97));
    pump.flush(true);
    expect(write.mock.calls.join('')).not.toContain('shop was not moved');
    expect(write.mock.calls.join('')).not.toContain('Starting');
  });

  it('control: without one the withheld lines are shown after a failure', () => {
    const write = vi.spyOn(process.stderr, 'write').mockReturnValue(true);
    const pump = createQuietStderrPump();
    pump.write(`${QUIET}\n`);
    pump.flush(true);
    expect(write.mock.calls.join('')).toContain('Starting');
  });

  it('another refusal that names the lock in passing is not one of a busy app', () => {
    const lock =
      "repository 'g': another operation is in progress: renet backup snapshot (process 8)";
    const at = { machineName: 'm1', params: { repository: 'shop' } };
    const refusedWith = (code: string) =>
      busyInAnswer(
        {
          success: false,
          stderr: JSON.stringify({
            code,
            message: `Not now. ${lock}`,
            guid: 'g',
            appStopped: false,
          }),
        },
        at
      );
    expect(refusedWith('other_target')).toBeUndefined();
    expect(refusedWith('busy')).toMatchObject({ machine: 'm1', work: 'renet backup snapshot' });
  });
});
