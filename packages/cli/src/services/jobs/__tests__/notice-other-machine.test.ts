/** What the finished-while-away notice of one command does with the steps of another command (finished-notice.ts). */
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { HostKeyMismatchError } from '../../../remote/sftp/connect-helpers.js';
import {
  finishNotice,
  type NoticeDeps,
  shouldRunNotice,
  startNoticeCheck,
} from '../finished-notice.js';
import type { ClaimExec } from '../run-job.js';
import { listStepNames, planStep, toTicketSteps } from '../steps.js';
import { onlyShows, showingSteps } from '../steps-that-show.js';
import { TicketStore } from '../ticket-store.js';

const JOB_ID = 'j1a2b-0123abcd';
const HOUR = 3_600_000;
const DAY = 24 * HOUR;
const START = Date.now();
const DONE_LINE = expect.stringContaining('succeeded');

let base: string;
let store: TicketStore;
beforeEach(() => {
  base = mkdtempSync(join(tmpdir(), 'rdc-other-machine-'));
  store = new TicketStore('rediacc', base);
});
afterEach(() => {
  vi.useRealTimers();
  rmSync(base, { recursive: true, force: true });
});

function addFinished(
  step: string,
  params: Record<string, unknown>,
  id = 'r1',
  jobId = JOB_ID
): void {
  store.append('starting', id, {
    machine: 'm2',
    verb: 'machine status',
    startedAt: new Date(START - HOUR).toISOString(),
    steps: toTicketSteps([planStep(step, params)]),
  });
  store.append('started', id, { jobId, via: { kind: 'ssh' } });
  store.append('finished', id, {
    state: 'succeeded',
    exitCode: 0,
    finishedAt: new Date(START - HOUR).toISOString(),
  });
}
const addWork = (id?: string, jobId?: string) =>
  addFinished('postRepoUpTasks', { repo: 'web', machine: 'm2' }, id, jobId);

interface Run {
  /** The machine of the command. */
  on?: string;
  after?: number;
  hold?: () => Promise<() => void>;
  claim?: ClaimExec;
  handler?: () => Promise<void>;
  verdict?: { refusal: string; open: 'silent' };
  quiet?: boolean;
}

/** One interactive command, with what it said and the machines it asked. */
async function command(run: Run = {}) {
  const said: string[] = [];
  const claim = vi.fn<ClaimExec>(
    run.claim ??
      (({ steps, done }) =>
        Promise.resolve(steps.map((name) => ({ name, result: done ? 'done' : 'claimed' }))))
  );
  const hold = vi.fn(run.hold ?? (() => Promise.resolve(() => undefined)));
  const ran = vi.fn(run.handler ?? (() => Promise.resolve()));
  const deps: NoticeDeps = {
    store,
    observe: () => Promise.resolve(undefined),
    write: (line) => void said.push(line),
    interactive: true,
    commandMachine: () => Promise.resolve(run.on),
    steps: {
      claim,
      hold,
      observer: { configName: 'rediacc' },
      warn: (line) => void said.push(line),
      judge: () => Promise.resolve(run.verdict ?? {}),
      resolve: () => Promise.resolve(ran),
    },
  };
  vi.useFakeTimers({ now: START + (run.after ?? 0), toFake: ['Date'] });
  const quiet = run.quiet ?? false;
  if (
    shouldRunNotice({
      commandPath: 'term connect',
      quiet,
      format: quiet ? 'json' : 'table',
      inExecutorRequest: false,
    })
  ) {
    startNoticeCheck(deps);
  }
  await finishNotice(() => deps);
  vi.useRealTimers();
  return { said, claim, hold, ran };
}

const mismatch = () =>
  Promise.reject(new HostKeyMismatchError('Host key mismatch for "m2" (192.0.2.2)'));

describe('a step that only shows something', () => {
  it.each(['m1', 'm2', undefined])(
    'never runs in a command on %s: one line, then closed',
    async (on) => {
      addFinished('renderMachineStatus', { machine: 'm2', sections: '' });
      const { said, claim, hold, ran } = await command({ on });
      expect(said).toEqual([DONE_LINE]);
      expect([...claim.mock.calls, ...hold.mock.calls, ...ran.mock.calls]).toEqual([]);
      expect(store.pending()).toEqual([]);
      // `rdc job wait` still finds the step.
      expect(store.find(JOB_ID)?.stepsDone).toEqual([]);
      expect((await command({ on })).said).toEqual([]);
    }
  );

  it('asks nobody to run it under -o json, and gets its one line later', async () => {
    addFinished('renderMachineStatus', { machine: 'm2', sections: '' });
    expect((await command({ quiet: true })).said).toEqual([]);
    expect((await command()).said).toEqual([DONE_LINE]);
    expect(store.pending()).toEqual([]);
  });

  it('is told of, not given up on, after a week', async () => {
    addFinished('renderMachineStatus', { machine: 'm2', sections: '' });
    expect((await command({ quiet: true, after: 8 * DAY })).said).toEqual([DONE_LINE]);
    expect(store.pending()).toEqual([]);
  });

  it('is work as soon as it also fetches certificates', async () => {
    addFinished('renderMachineStatus', { machine: 'm2', sections: '', syncCerts: true });
    expect((await command({ on: 'm1' })).ran).toHaveBeenCalledTimes(1);
  });

  it('is on the list by a name of the registry; any other step is work', () => {
    expect(showingSteps().filter((name) => !listStepNames().includes(name))).toEqual([]);
    const work = listStepNames().filter((name) => !onlyShows({ name, on: 'success' }));
    expect(work).toEqual(expect.arrayContaining(['settleRepoDelete', 'renderPermissionShow']));
  });
});

describe('a step that does work, of another machine', () => {
  it('runs in any command', async () => {
    addWork();
    const { said, ran, hold } = await command({ on: 'm1' });
    expect(ran).toHaveBeenCalledTimes(1);
    expect(hold.mock.calls[0]).toEqual(['m2', 3_000]);
    expect(said).toEqual([DONE_LINE]);
    expect(store.pending()).toEqual([]);
  });

  it.each([
    ['the connection', { hold: mismatch }],
    ['the claim', { claim: mismatch }],
    ['the step', { handler: mismatch }],
    [
      'the look before the step',
      { verdict: { refusal: '"m2" did not answer', open: 'silent' as const } },
    ],
  ])('says nothing when %s does not reach it, and stays open', async (_what, run) => {
    addWork();
    expect((await command({ on: 'm1', ...run })).said).toEqual([DONE_LINE]);
    expect(store.pending()).toHaveLength(1);
    expect((await command({ on: 'm1', after: HOUR / 2 })).claim).not.toHaveBeenCalled();
    const later = await command({ on: 'm1', after: 2 * HOUR });
    expect(later.ran).toHaveBeenCalledTimes(1);
    expect(store.pending()).toEqual([]);
  });

  it('waits once for a machine that owes several', async () => {
    addWork();
    addWork('r2', 'j1a2b-0123abce');
    const { said, hold } = await command({ on: 'm1', hold: mismatch });
    expect(hold).toHaveBeenCalledTimes(1);
    expect(said).toEqual([DONE_LINE, DONE_LINE]);
    expect(store.pending().map((ticket) => ticket.unreached?.reason)).toEqual([
      'host-key',
      'host-key',
    ]);
  });

  it('says any other failure of a step', async () => {
    addWork();
    const { said } = await command({
      on: 'm1',
      handler: () => Promise.reject(new Error('no such app')),
    });
    expect(said).toContain('no such app');
  });

  it('is named with its machine and the reason when it is given up on', async () => {
    addWork();
    await command({ on: 'm1', hold: mismatch });
    const { said } = await command({ on: 'm1', after: 8 * DAY });
    expect(said).toEqual([expect.stringMatching(/older than 7 days.*host key of "m2".*--dry-run/)]);
    expect(said[0]).not.toContain('\n');
    expect(store.pending()).toEqual([]);
  });
});

describe('a step that does work, of the machine of the command', () => {
  it('says why it could not run', async () => {
    addWork();
    const { said } = await command({ on: 'm2', hold: mismatch, claim: mismatch });
    expect(said[0]).toContain('Host key mismatch for "m2"');
    expect(said[2]).toContain('steps pending');
  });

  it('is tried although another command did not reach the machine a moment ago', async () => {
    addWork();
    await command({ on: 'm1', hold: mismatch });
    expect((await command({ on: 'm2' })).ran).toHaveBeenCalledTimes(1);
  });
});
