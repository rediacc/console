/** The executor's own steps reach a console while they happen, and once (operator, 2026-12-28: four ticks at once after 36 s). */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { beginStep, type CliStep, keepStep, RENET_RUN_STEP } from '../../executor/live-steps.js';
import type { ExecuteResult, Executor, RenetEvent } from '../../executor/types.js';
import { dispatchCommand, prepareCommand } from '../command-dispatch.js';
import { LiveStepEvents, OWN_STEP_WITHIN_MS } from '../live-step-events.js';
import { CONFIG } from './form-conversation.js';

beforeEach(() => void vi.useFakeTimers());
afterEach(() => void vi.useRealTimers());

const later = (ms: number) => vi.advanceTimersByTimeAsync(ms);
const told = (events: readonly RenetEvent[]) => events.map(({ type, name }) => `${type} ${name}`);

/** Runs a read whose machine call does `work`, and returns what a console had heard after each second. */
async function heard(
  work: (steps: CliStep[], options: Parameters<Executor['execute']>[0]) => Promise<void>
) {
  const events: RenetEvent[] = [];
  let start: () => void = () => undefined;
  const hasStarted = new Promise<void>((resolve) => {
    start = resolve;
  });
  const executor: Executor = {
    execute: async (options): Promise<ExecuteResult> => {
      start();
      const cliSteps: CliStep[] = [];
      await work(cliSteps, options);
      return { success: true, exitCode: 0, durationMs: 1, stdout: '[]', cliSteps };
    },
  };
  const bySecond: string[][] = [];
  let isOver = false;
  const run = dispatchCommand({
    prepared: prepareCommand('repo list', { machine: 'prod' }, {}),
    config: CONFIG,
    executor,
    onEvent: (event) => events.push(event),
  } as Parameters<typeof dispatchCommand>[0]).finally(() => {
    isOver = true;
  });
  await hasStarted;
  for (let i = 0; i < 200 && !isOver; i += 1) {
    await later(1_000);
    bySecond.push(told(events));
  }
  await run;
  return { events, bySecond };
}

describe('a served command', () => {
  it('tells each step when it begins and when it ends, and none of them again', async () => {
    const { events, bySecond } = await heard(async (steps) => {
      const connect = beginStep('ssh_connect');
      await new Promise((resolve) => setTimeout(resolve, 1_500));
      keepStep(steps, 'ssh_connect', connect);
      const run = beginStep(RENET_RUN_STEP);
      await new Promise((resolve) => setTimeout(resolve, 3_000));
      keepStep(steps, RENET_RUN_STEP, run);
    });
    expect(bySecond[0]).toEqual(['step_start ssh_connect']);
    expect(bySecond[2]).toEqual([
      'step_start ssh_connect',
      'step_done ssh_connect',
      'step_start renet_run',
    ]);
    expect(told(events)).toEqual([
      'step_start ssh_connect',
      'step_done ssh_connect',
      'step_start renet_run',
      'step_done renet_run',
    ]);
    const [, connected, , ran] = events;
    expect([connected?.duration_ms, connected?.place]).toEqual([1_500, 'network']);
    expect([ran?.duration_ms, ran?.place]).toEqual([3_000, 'machine']);
  });

  it('control: tells the steps of an executor that keeps them to itself, at the end', async () => {
    const { events } = await heard((steps) => {
      steps.push({ name: 'config', duration_ms: 20, startedAtMs: 1_000 });
      return Promise.resolve();
    });
    expect(told(events)).toEqual(['step_done config']);
  });
});

describe('the run on the machine', () => {
  const live = () => {
    const events: RenetEvent[] = [];
    return { events, steps: new LiveStepEvents((event) => events.push(event)) };
  };

  it('is not told where the machine names its own steps at once', async () => {
    const { events, steps } = live();
    steps.begins(RENET_RUN_STEP, Date.now());
    await later(100);
    steps.machineStep();
    await later(OWN_STEP_WITHIN_MS * 2);
    expect(events).toEqual([]);
    expect(steps.rest([])).toEqual([]);
  });

  it('ends where the machine names one late', async () => {
    const { events, steps } = live();
    steps.begins(RENET_RUN_STEP, Date.now());
    await later(2_000);
    steps.machineStep();
    steps.machineStep();
    expect(told(events)).toEqual(['step_start renet_run', 'step_done renet_run']);
    expect(events[1]?.duration_ms).toBe(2_000);
  });
});
