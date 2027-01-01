/** A command that passes by a finished job reads the output that a step needs, within limits (observed-log.ts). */
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  finishNotice,
  type NoticeDeps,
  shouldRunNotice,
  startNoticeCheck,
} from '../finished-notice.js';
import { LogTooLongError, PASSING_LOG_BYTES } from '../observed-log.js';
import type { StepRunnerDeps } from '../run-job.js';
import { withinLimits } from '../run-job-live.js';
import { planStep, toTicketSteps } from '../steps.js';
import type { StepHandler } from '../steps-support.js';
import { TicketStore, type TicketVia } from '../ticket-store.js';

const JOB_ID = 'j1a2b-0123abcd';
const HOUR = 3_600_000;
const START = Date.now();
const LOG = { markers: [], output: '{"state":"healthy"}\n' };
const PENDING = expect.stringContaining(`steps pending: rdc job wait ${JOB_ID}`);
const DONE_LINE = expect.stringContaining('succeeded');

let base: string;
let store: TicketStore;
beforeEach(() => {
  base = mkdtempSync(join(tmpdir(), 'rdc-passing-output-'));
  store = new TicketStore('rediacc', base);
});
afterEach(() => {
  process.exitCode = undefined;
  vi.useRealTimers();
  rmSync(base, { recursive: true, force: true });
});

function addFinished(step: string, params: Record<string, unknown>, via?: TicketVia): void {
  store.append('starting', 'r1', {
    machine: 'm2',
    config: 'rediacc',
    verb: 'machine status',
    startedAt: new Date(START - HOUR).toISOString(),
    steps: toTicketSteps([planStep(step, params)]),
  });
  store.append('started', 'r1', { jobId: JOB_ID, via: via ?? { kind: 'ssh' } });
  store.append('finished', 'r1', {
    state: 'succeeded',
    exitCode: 0,
    finishedAt: new Date(START - HOUR).toISOString(),
  });
}
const addCertSync = (via?: TicketVia) =>
  addFinished('renderMachineStatus', { machine: 'm2', sections: '', syncCerts: true }, via);

interface Run {
  on?: string;
  after?: number;
  readLog?: StepRunnerDeps['readLog'];
  handler?: StepHandler;
  config?: string;
}

async function command(run: Run = {}) {
  const said: string[] = [];
  const claim = vi.fn<StepRunnerDeps['claim']>(({ steps, done }) =>
    Promise.resolve(steps.map((name) => ({ name, result: done ? 'done' : 'claimed' })))
  );
  const readLog = vi.fn(run.readLog ?? (() => Promise.resolve(LOG)));
  const ran = vi.fn<StepHandler>(run.handler ?? (() => Promise.resolve()));
  const deps: NoticeDeps = {
    store,
    observe: () => Promise.resolve(undefined),
    write: (line) => void said.push(line),
    interactive: true,
    commandMachine: () => Promise.resolve(run.on),
    steps: {
      claim,
      readLog,
      hold: () => Promise.resolve(() => undefined),
      observer: { configName: run.config ?? 'rediacc' },
      warn: (line) => void said.push(line),
      judge: () => Promise.resolve({}),
      resolve: () => Promise.resolve(ran),
    },
  };
  vi.useFakeTimers({ now: START + (run.after ?? 0), toFake: ['Date'] });
  const params = { commandPath: 'term connect', quiet: false, format: 'table' };
  if (shouldRunNotice({ ...params, inExecutorRequest: false })) startNoticeCheck(deps);
  await finishNotice(() => deps);
  vi.useRealTimers();
  return { said, claim, readLog, ran };
}

describe('a step that needs the output of its job, in another command', () => {
  it.each(['m1', 'm2'])('gets it in a command on %s', async (on) => {
    addCertSync();
    const { said, ran } = await command({ on });
    expect(ran.mock.calls.map(([ctx]) => ctx.output)).toEqual([LOG.output]);
    expect(said).toEqual([DONE_LINE]);
    expect(store.pending()).toEqual([]);
  });

  it('asks for no more than the limits allow', async () => {
    addCertSync();
    const { readLog } = await command({ on: 'm2' });
    expect(readLog).toHaveBeenCalledWith('m2', JOB_ID, {
      maxBytes: PASSING_LOG_BYTES,
      signal: expect.any(AbortSignal),
    });
  });

  it.each([
    ['m2', [DONE_LINE, PENDING]],
    ['m1', [DONE_LINE]],
  ])(
    'stays open in a command on %s when the log cannot be read, and runs an hour later',
    async (on, lines) => {
      addCertSync();
      const { said, claim, ran } = await command({
        on,
        readLog: () => Promise.reject(new Error('cut off')),
      });
      expect(said).toEqual(lines);
      expect([...claim.mock.calls, ...ran.mock.calls]).toEqual([]);
      expect((await command({ on, after: HOUR / 2 })).readLog).not.toHaveBeenCalled();
      expect((await command({ on, after: 2 * HOUR })).ran).toHaveBeenCalledTimes(1);
      expect(store.pending()).toEqual([]);
    }
  );

  it('is run at once by the first command about a machine that was too slow for another one', async () => {
    addCertSync();
    await command({ on: 'm1', readLog: () => Promise.reject(new Error('too slow')) });
    expect((await command({ on: 'm1', after: 1_000 })).ran).not.toHaveBeenCalled();
    expect((await command({ on: 'm2', after: 2_000 })).ran).toHaveBeenCalledTimes(1);
    expect(store.pending()).toEqual([]);
  });

  it('waits 3 seconds for the log of another machine, and ends the read', async () => {
    addCertSync();
    let signal: AbortSignal | undefined;
    const started = Date.now();
    const { said, ran } = await command({
      on: 'm1',
      readLog: (_machine, _jobId, limits) => {
        signal = limits?.signal;
        return new Promise(() => undefined);
      },
    });
    expect(signal?.aborted).toBe(true);
    expect(Date.now() - started).toBeLessThan(4_500);
    expect(ran).not.toHaveBeenCalled();
    expect(said).toEqual([DONE_LINE]);
  });

  it.each<[string, TicketVia, StepRunnerDeps['readLog']]>([
    ['is too long', { kind: 'ssh' }, () => Promise.reject(new LogTooLongError(JOB_ID))],
    ['is at a proxy', { kind: 'proxy', url: 'https://proxy.example' }, undefined],
  ])('is left to rdc job wait when the log %s', async (_name, via, readLog) => {
    addCertSync(via);
    const { said, ran } = await command({ on: 'm1', readLog });
    expect(said).toEqual([DONE_LINE, PENDING]);
    expect(ran).not.toHaveBeenCalled();
    const next = await command({ on: 'm2', after: 2 * HOUR });
    expect([next.said, next.readLog.mock.calls]).toEqual([[], []]);
    expect(store.pending()).toHaveLength(1);
  });

  it('reads no log for a step without that need, or for one of another config', async () => {
    addFinished('postRepoUpTasks', { repo: 'web', machine: 'm2' });
    expect((await command({ on: 'm2' })).readLog).not.toHaveBeenCalled();
    addCertSync();
    expect((await command({ on: 'm2', config: 'other' })).readLog).not.toHaveBeenCalled();
  });

  it('does not change how the command ends', async () => {
    addCertSync();
    await command({
      on: 'm2',
      handler: () => {
        process.exitCode = 1;
        return Promise.resolve();
      },
    });
    expect(process.exitCode).toBeUndefined();
  });
});

describe('the limits of a read', () => {
  const never = () => new Promise<void>(() => undefined);
  const limits = (signal = new AbortController().signal) => ({ maxBytes: 10, signal });

  it('ends a read that grows too long, and takes nothing more', async () => {
    const taken: boolean[] = [];
    const reading = withinLimits(JOB_ID, limits(), (count) => {
      taken.push(count(6), count(6), count(0));
      return never();
    });
    await expect(reading).rejects.toBeInstanceOf(LogTooLongError);
    expect(taken).toEqual([true, false, false]);
  });

  it('ends a read whose time is over, also when it was over before', async () => {
    const controller = new AbortController();
    const reading = withinLimits(JOB_ID, limits(controller.signal), never);
    controller.abort();
    await expect(reading).rejects.toThrow('not read in time');
    const read = vi.fn(never);
    await expect(withinLimits(JOB_ID, limits(controller.signal), read)).rejects.toThrow();
    expect(read).not.toHaveBeenCalled();
  });

  it('has none for rdc job wait', async () => {
    await withinLimits(JOB_ID, undefined, (count) => {
      expect(count(Number.MAX_SAFE_INTEGER)).toBe(true);
      return Promise.resolve();
    });
  });
});
