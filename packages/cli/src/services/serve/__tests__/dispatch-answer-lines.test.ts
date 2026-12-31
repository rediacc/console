/**
 * A call that also prints other lines names the lines that are its answer (`answerLines`). A request gets those and nothing
 * else: not in the result that is sent when the command prints nothing, not in its error, and not in a live event.
 */
import { Command } from 'commander';
import { describe, expect, it, vi } from 'vitest';
import type { ExecuteOptions, ExecuteResult, RenetEvent } from '../../executor/types.js';
import type { DispatchArgs } from '../command-dispatch.js';

const call = vi.hoisted(() => ({ options: {} as Record<string, unknown> }));
vi.mock('../../../cli.js', async () => {
  const { getExecutor } = await import('../../executor/executor-factory.js');
  return {
    createCli: () => {
      const program = new Command();
      program.command('probe').action(async () => {
        await getExecutor().execute({
          functionName: 'backup-cancel',
          machineName: 'm1',
          ...call.options,
        });
      });
      return program;
    },
  };
});

const { dispatchCommand } = await import('../command-dispatch.js');

const WORDS = '| the words of an app';
const STDOUT = `${WORDS}\ncancelled a.service\n`;

async function dispatched(options: Partial<ExecuteOptions>, ended: Partial<ExecuteResult>) {
  call.options = options;
  const events: RenetEvent[] = [];
  const outcome = await dispatchCommand({
    prepared: {
      entry: { pathKey: 'probe' } as DispatchArgs['prepared']['entry'],
      argv: ['probe'],
    },
    executor: {
      execute: ({ onEvent }) => {
        onEvent?.({ type: 'output', msg: WORDS });
        return Promise.resolve({
          ...{ success: true, exitCode: 0, durationMs: 1, stdout: STDOUT, stderr: WORDS },
          ...ended,
        });
      },
    },
    onEvent: (event) => events.push(event),
  });
  return { result: outcome.result, events };
}

describe('the answer of a call that also prints other lines', () => {
  const answerLines = '^cancelled ';

  it('is all that the request gets', async () => {
    const { result } = await dispatched({ answerLines }, {});
    expect(result.stdout).toBe('cancelled a.service\n');
    expect(JSON.stringify(result)).not.toContain('words of an app');
  });

  it('stands alone in a failure too, whose error carries the last lines of the job', async () => {
    const failed = { success: false, exitCode: 1, error: `exit status 1: ${WORDS}` };
    const { result } = await dispatched({ answerLines }, { ...failed, jobId: 'j1-00000001' });
    expect(result).toMatchObject({ exitCode: 1, error: 'renet exited with code 1' });
    expect(JSON.stringify(result)).not.toContain('words of an app');
  });

  it('leaves the reason of a call that made no job', async () => {
    const failed = { success: false, exitCode: 1, error: 'm1 does not answer' };
    const { result } = await dispatched({ answerLines }, failed);
    expect(result.error).toBe('m1 does not answer');
  });

  it('is followed by no live line, --debug included', async () => {
    const { events } = await dispatched({ answerLines, debug: true }, {});
    expect(events.filter(({ type }) => type === 'output')).toEqual([]);
  });

  it('control: a call without it is answered with all that it printed', async () => {
    const { result, events } = await dispatched({ debug: true }, {});
    expect(result.stdout).toBe(STDOUT);
    expect(events.map(({ msg }) => msg)).toContain(WORDS);
  });
});
