/**
 * `repo status` of a fork whose move was cut off, asked at the new machine, where its disk has not arrived. The words of the machine, the
 * list of the old one and its note are what two machines answered then, with other names. The command is the real one, up to the executor.
 */

import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Command } from 'commander';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const APP = '0b1e2c3d-4e5f-4a6b-8c7d-9e0f1a2b3c4d';
const FORK = '33333333-3333-4333-8333-333333333333';
const GO_ON = 'rdc repo migrate shop --to box2';
const WORDS = `command failed: exit status 1: time="2027-01-01T15:04:14Z" level=fatal msg="repository shop:test: repository not found: repository shop:test: repository storage not found at /mnt/data/repositories/${FORK}"`;

const h = vi.hoisted(() => ({
  asked: [] as string[],
  list: undefined as (() => Promise<object>) | undefined,
  /** Missing in a config whose family another rdc has moved. */
  from: undefined as { machine: string; at: string } | undefined,
  rendered: [] as string[],
}));

const configOf = (guid: string) => ({
  ...{ repositoryGuid: guid, networkId: 2880, credential: 'c' },
  placement: { machine: 'box2' },
  ...(guid === FORK && h.from && { movedFrom: h.from }),
});
// The words of a machine are for a person: who asks is said here, and not by where the test runs.
vi.mock('../../utils/ai-asking.js', async (original) => ({
  ...(await original<object>()),
  isAiAsking: () => false,
}));
vi.mock('../../services/config/config-resources.js', () => ({
  configService: {
    getCurrent: () =>
      Promise.resolve({ resources: { repositories: {}, machines: { box1: {}, box2: {} } } }),
    getRepository: (name: string) => Promise.resolve(configOf(name === 'shop' ? APP : FORK)),
    getRepositoryKey: (ref: string) => Promise.resolve(ref),
    listRepositories: () =>
      Promise.resolve([
        { name: 'shop', config: configOf(APP) },
        { name: 'shop:test', config: configOf(FORK) },
      ]),
  },
}));
vi.mock('../../services/config/network-id-discovery.js', async (original) => ({
  ...(await original<object>()),
  ensureRepositoryNetworkId: () => Promise.resolve(),
}));
vi.mock('../../services/executor/executor-factory.js', () => ({
  isBackgroundRequested: () => false,
  getExecutor: () => ({
    execute: (call: { functionName: string; machineName: string }) => {
      h.asked.push(`${call.functionName} ${call.machineName}`);
      if (call.machineName === 'box2') return Promise.resolve(answer({ deleted: [], error: null }));
      return h.list?.();
    },
  }),
}));
vi.mock('../../utils/repo-target.js', () => ({
  resolveRepoRef: () =>
    Promise.resolve({ name: 'shop:test', repoKey: 'shop:test', machineName: 'box2' }),
}));
vi.mock('../../utils/local-execution-failures.js', () => ({
  renderLocalExecutionFailure: ({ error }: { error?: string }) => void h.rendered.push(`${error}`),
}));
vi.mock('../../services/core/output.js', async (original) => ({
  ...(await original<object>()),
  outputService: {
    ...{ info: vi.fn(), success: vi.fn(), warn: vi.fn(), error: vi.fn(), print: vi.fn() },
    ...{ setTimelineRendered: vi.fn(), getCommandName: () => undefined },
  },
}));
vi.mock('../../utils/errors.js', async (original) => ({
  ...(await original<object>()),
  getOutputFormat: () => 'json',
  handleError: (error: unknown) => {
    throw error;
  },
}));

const { setCommandJobDeps } = await import('../../services/jobs/command-job.js');
const { TicketStore } = await import('../../services/jobs/ticket-store.js');
const { registerRepoCommands } = await import('../repo.js');

const answer = (value: object) => ({ success: true, exitCode: 0, stdout: JSON.stringify(value) });
const member = (guid: string, place: string) => ({
  ...{ guid, name: guid === APP ? 'shop' : 'shop:test', place },
  command: place === 'there' ? null : GO_ON,
});
const FACT =
  'shop:test was stopped for its move to box2, and the move was cut off before it was decided. The app has been down since 2027-01-01 15:00:33 UTC, and its disk here is the valid one';
const oldMachine = {
  deleted: [
    {
      ...{ guid: APP, name: 'shop:latest', datastore: '/mnt/data', movedTo: 'box2' },
      ...{ until: '2027-01-08T14:59:56Z', earliestEnd: null, problemText: null },
      move: {
        ...{ to: 'box2', step: 'started', keepSource: false, needs: ['autostart'] },
        family: [member(APP, 'there'), member(FORK, 'here')],
      },
    },
  ],
  stopped: [
    {
      ...{ guid: FORK, name: 'shop:test', datastore: '/mnt/data', networkId: 2880, to: 'box2' },
      family: [
        { guid: APP, name: 'shop' },
        { guid: FORK, name: 'shop:test' },
      ],
      ...{ since: '2027-01-01T15:00:33Z', byOrder: false, fact: FACT, start: '', goOn: GO_ON },
      text: 'the words of the machine',
    },
  ],
  ...{ arriving: [], error: null, lives: null },
};

let dir: string;
let failure: string;

async function status(): Promise<unknown> {
  const program = new Command();
  program.exitOverride();
  registerRepoCommands(program);
  try {
    return await program.parseAsync(['node', 'rdc', 'repo', 'status', 'shop:test']);
  } catch (error) {
    return error;
  }
}

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'status-not-there-'));
  failure = WORDS;
  Object.assign(h, { asked: [], rendered: [], list: () => Promise.resolve(answer(oldMachine)) });
  h.from = { machine: 'box1', at: '2027-01-01T15:00:00Z' };
  setCommandJobDeps({
    executor: () => ({
      execute: () =>
        Promise.resolve({
          ...{ success: false, exitCode: 1, durationMs: 5, state: 'failed', jobId: 'job-1' },
          ...{ attached: true, stdout: '', error: failure },
        } as never),
    }),
    store: () => new TicketStore('test', dir),
    stepDeps: () =>
      Promise.resolve({
        ...{ observer: { configName: 'test' }, warn: () => undefined },
        claim: () => Promise.resolve([]),
      }),
  });
});

afterEach(() => {
  setCommandJobDeps();
  rmSync(dir, { recursive: true, force: true });
  process.exitCode = 0;
});

describe('repo status of a fork whose disk has not arrived', () => {
  it.each([
    ['with the old machine in the config', { machine: 'box1', at: '2027-01-01T15:00:00Z' }],
    ['without it', undefined],
  ])('names the move, since when it is down, and the command (%s)', async (_, from) => {
    h.from = from;
    const refusal = await status();
    expect(refusal).toMatchObject({
      code: 'STATE_MISMATCH',
      next: { options: [{ run: GO_ON }] },
    });
    const { message } = refusal as Error;
    expect(message).toContain('from "box1" to "box2" is not complete');
    expect(message).toContain('The app has been down since 2027-01-01 15:00:33 UTC');
    expect(message).not.toMatch(/storage not found|\/mnt\/|repo up/);
    expect(h.rendered).toEqual([]);
  });

  it('with the old machine away: it is not known, and no raw words', async () => {
    h.list = () => Promise.reject(new Error('no route to host'));
    const refusal = await status();
    expect(refusal).toMatchObject({ code: 'STATE_MISMATCH' });
    expect((refusal as Error).message).toMatch(
      /^"shop:test" has no disk on "box2".*Not known whether the move from "box1" is complete: .*no route to host/
    );
    expect(h.rendered).toEqual([]);
  });

  it('control: a disk that is missing without a move or a delete keeps the words of the machine', async () => {
    h.from = undefined;
    h.list = () => Promise.resolve(answer({ deleted: [], stopped: [], error: null, lives: null }));
    expect(await status()).not.toBeInstanceOf(Error);
    expect(h.rendered).toEqual([WORDS]);
  });

  it('control: another failure asks no machine', async () => {
    failure = 'connection reset';
    await status();
    expect(h.rendered).toEqual(['connection reset']);
    expect(h.asked).toEqual([]);
  });
});
