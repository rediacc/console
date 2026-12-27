/** A job that still counts as running while its machine does not answer, or is gone from the config (finished-notice.ts). */
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { HostKeyMismatchError } from '../../../remote/sftp/connect-helpers.js';
import { createOutputState, runInRequestContext } from '../../core/request-context.js';
import {
  finishNotice,
  type NoticeDeps,
  shouldRunNotice,
  startNoticeCheck,
} from '../finished-notice.js';
import { planStep, toTicketSteps } from '../steps.js';
import { TicketStore, type TicketVia } from '../ticket-store.js';

const JOB_ID = 'j1a2b-0123abcd';
const MINUTE = 60_000;
const DAY = 24 * 60 * MINUTE;
const START = Date.now();
const GONE = `Job ${JOB_ID} (repo up web@m2): the machine "m2" is not in this config any more, so rdc no longer follows the job.`;

let base: string;
let store: TicketStore;
beforeEach(() => {
  base = mkdtempSync(join(tmpdir(), 'rdc-silent-machine-'));
  store = new TicketStore('rediacc', base);
});
afterEach(() => {
  vi.useRealTimers();
  rmSync(base, { recursive: true, force: true });
});

function addRunning(via: TicketVia = { kind: 'ssh' }): void {
  store.append('starting', 'r1', {
    machine: 'm2',
    repo: 'web',
    verb: 'repo up',
    startedAt: new Date(START).toISOString(),
    steps: toTicketSteps([planStep('postRepoUpTasks', { repo: 'web', machine: 'm2' })]),
  });
  store.append('started', 'r1', { jobId: JOB_ID, via });
}

async function command(
  after: number,
  observe: NoticeDeps['observe'],
  rest: Partial<NoticeDeps> & { quiet?: boolean } = {}
) {
  const said: string[] = [];
  const asked = vi.fn(observe);
  const { quiet = false, ...more } = rest;
  const deps: NoticeDeps = {
    store,
    observe: asked,
    write: (line) => void said.push(line),
    interactive: false,
    ...more,
  };
  vi.useFakeTimers({ now: START + after, toFake: ['Date'] });
  const format = quiet ? 'json' : 'table';
  if (shouldRunNotice({ commandPath: 'term connect', quiet, format, inExecutorRequest: false })) {
    startNoticeCheck(deps);
  }
  await finishNotice(() => deps);
  vi.useRealTimers();
  return { said, asked };
}

const mismatch = () => Promise.reject(new HostKeyMismatchError('other key'));
const silence = () => new Promise<undefined>(() => undefined);
const running = () => Promise.resolve({ state: 'running' as const });

describe('a running job whose machine does not answer', () => {
  it.each([
    ['host-key', mismatch],
    ['no-answer', silence],
  ])(
    'keeps its ticket with the reason %s, says nothing, and never expires',
    async (reason, observe) => {
      addRunning();
      expect((await command(0, observe)).said).toEqual([]);
      expect(store.find(JOB_ID)?.unreached?.reason).toBe(reason);
      expect((await command(30 * DAY, observe)).said).toEqual([]);
      expect(store.pending()).toHaveLength(1);
    }
  );

  it('is not asked again within a minute', async () => {
    addRunning();
    await command(0, mismatch);
    expect((await command(MINUTE / 2, running)).asked).not.toHaveBeenCalled();
    expect((await command(2 * MINUTE, running)).asked).toHaveBeenCalledTimes(1);
    expect(store.find(JOB_ID)?.unreached).toBeUndefined();
  });

  it('is asked for 3 seconds by another command, and by one about it as long as ever, at once', async () => {
    addRunning();
    const about = (machine: string) => ({ commandMachine: () => Promise.resolve(machine) });
    const other = await command(0, mismatch, about('m1'));
    expect(other.asked.mock.calls.map(([, limit]) => limit.withinMs)).toEqual([3_000]);
    expect((await command(1_000, running, about('m1'))).asked).not.toHaveBeenCalled();
    const own = await command(1_000, running, about('m2'));
    expect(own.asked.mock.calls.map(([, limit]) => limit.withinMs)).toEqual([undefined]);
  });

  it('does not keep a command: the check is given up at its end', async () => {
    addRunning();
    const { asked } = await command(0, silence);
    expect(asked.mock.calls[0]?.[1].signal?.aborted).toBe(true);
  });

  it('is left alone by a command that a server runs for a request', async () => {
    addRunning();
    const request = (fn: () => Promise<void>) =>
      runInRequestContext({ output: createOutputState(), stdout: [], stderr: [] }, fn);
    const params = { commandPath: 'repo list', quiet: false, format: 'table' };
    let signal: AbortSignal | undefined;
    const write = vi.fn();
    const observe: NoticeDeps['observe'] = (_ticket, limit) => {
      signal = limit.signal;
      return silence();
    };
    expect(shouldRunNotice({ ...params, inExecutorRequest: false })).toBe(true);
    startNoticeCheck({ store, observe, write, interactive: false });
    await request(async () => {
      expect(shouldRunNotice({ ...params, inExecutorRequest: true })).toBe(false);
      await finishNotice();
    });
    expect(signal?.aborted).toBe(false);
    // The command that started the check still ends it.
    await finishNotice();
    expect(signal?.aborted).toBe(true);
    expect(write).not.toHaveBeenCalled();
  });

  it('is not called silent for an error that a machine gave', async () => {
    addRunning();
    await command(0, () => Promise.reject(new Error('renet exited 1')));
    expect(store.find(JOB_ID)?.unreached).toBeUndefined();
  });
});

describe('a job whose machine is not in the config any more', () => {
  const machineExists = vi.fn((_machine: string) => Promise.resolve<boolean | undefined>(false));

  it.each([false, true])('goes with one line (quiet: %s)', async (quiet) => {
    addRunning();
    expect((await command(0, running, { machineExists, quiet })).said).toEqual([GONE]);
    expect(store.find(JOB_ID)?.expiredReason).toBe('no-machine');
    expect((await command(DAY, running, { machineExists, quiet })).said).toEqual([]);
  });

  it('goes as well when it has finished and owes work', async () => {
    addRunning();
    store.append('finished', 'r1', { state: 'succeeded' });
    expect((await command(0, running, { machineExists })).said).toEqual([GONE]);
  });

  it('stays when the config cannot be read, and at a proxy', async () => {
    addRunning();
    const unknown = () => Promise.resolve(undefined);
    expect((await command(0, running, { machineExists: unknown })).said).toEqual([]);
    store.append('started', 'r1', {
      jobId: JOB_ID,
      via: { kind: 'proxy', url: 'https://proxy.example' },
    });
    expect((await command(DAY, running, { machineExists })).said).toEqual([]);
    expect(store.pending()).toHaveLength(1);
  });
});
