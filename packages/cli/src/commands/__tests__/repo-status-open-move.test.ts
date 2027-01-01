/**
 * `repo status` of a family whose move was cut off. The app had arrived, and the machine it left was reset during the last copy of its
 * fork: what each machine answered then is the data here, with other names.
 */

import { readFileSync } from 'node:fs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const APP = '0b1e2c3d-4e5f-4a6b-8c7d-9e0f1a2b3c4d';
const FORK = '33333333-3333-4333-8333-333333333333';
const GO_ON = 'rdc repo migrate shop --to box2';

const h = vi.hoisted(() => ({
  format: 'json',
  /** What the config has: the place, and the machine that a member is on its way from. */
  place: 'box2',
  from: {} as Record<string, { machine: string; at: string } | undefined>,
  asked: [] as string[],
  list: undefined as (() => Promise<object>) | undefined,
  covered: undefined as string[] | undefined,
  /** Who asks: an AI, or somebody whose connection has limits. */
  ai: false,
  limited: false,
  printed: [] as Record<string, unknown>[],
  lines: [] as string[],
}));

vi.mock('../../services/executor/executor-factory.js', () => ({
  isBackgroundRequested: () => false,
  getExecutor: () => ({
    execute: (call: { functionName: string; machineName: string }) => {
      h.asked.push(`${call.functionName} ${call.machineName}`);
      return h.list?.();
    },
  }),
}));
vi.mock('../../services/config/config-resources.js', () => {
  const configOf = (guid: string) => ({
    repositoryGuid: guid,
    placement: { machine: h.place },
    ...(h.from[guid] && { movedFrom: h.from[guid] }),
  });
  return {
    configService: {
      getCurrent: () =>
        Promise.resolve({
          resources: { repositories: {}, machines: { box1: {}, box2: {}, box3: {} } },
        }),
      getRepository: () => Promise.resolve(configOf(APP)),
      listRepositories: () =>
        Promise.resolve([
          { name: 'shop', config: configOf(APP) },
          { name: 'shop:test', config: configOf(FORK) },
          { name: 'other', config: configOf('44444444-4444-4444-8444-444444444444') },
        ]),
    },
  };
});
vi.mock('../../services/core/outside-names.js', async (original) => ({
  ...(await original<object>()),
  coverage: () => (guid: string) => !h.covered || h.covered.includes(guid),
}));
vi.mock('../../utils/ai-asking.js', async (original) => ({
  ...(await original<object>()),
  isAiAsking: () => h.ai,
}));
vi.mock('../../services/core/request-context.js', async (original) => ({
  ...(await original<object>()),
  areNamesHidden: () => h.limited,
}));
vi.mock('../../services/core/output.js', async (original) => ({
  ...(await original<object>()),
  outputService: {
    print: (record: Record<string, unknown>) => void h.printed.push(record),
    info: (line: string) => void h.lines.push(line),
    ...{ warn: vi.fn(), success: vi.fn(), error: vi.fn() },
  },
}));
vi.mock('../../utils/errors.js', async (original) => ({
  ...(await original<object>()),
  getOutputFormat: () => h.format,
}));

import { resolveStepHandler } from '../../services/jobs/steps.js';
import { openMoveError } from '../../services/repo/not-where-expected.js';
import { withCutMoves } from '../machine/repo-health-read.js';
import '../repo.js';

const stopped = {
  ...{ guid: FORK, name: 'shop:test', datastore: '/mnt/data', networkId: 2880, to: 'box2' },
  family: [
    { guid: APP, name: 'shop' },
    { guid: FORK, name: 'shop:test' },
  ],
  ...{ since: '2027-01-01T14:18:00Z', byOrder: false },
  fact: 'shop:test was stopped for its move to box2, and the move was cut off before it was decided. The app has been down since 2027-01-01 14:18:00 UTC, and its disk here is the valid one',
  ...{ start: `rdc repo up ${FORK}`, goOn: GO_ON, text: 'the words of the machine' },
};
const member = (guid: string, place: string) => ({
  ...{ guid, name: guid === APP ? 'shop' : 'shop:test', place },
  command: place === 'there' && guid === APP ? null : GO_ON,
});
const aside = (step = 'started', fork = 'here') => ({
  ...{ guid: APP, name: 'shop:latest', datastore: '/mnt/data', movedTo: 'box2', problemText: null },
  move: {
    ...{ to: 'box2', step, keepSource: false, needs: [] },
    family: [
      step === 'started' ? member(APP, 'there') : { ...member(APP, 'there'), command: GO_ON },
      member(FORK, fork),
    ],
  },
});
const answers = (value: object) => () =>
  Promise.resolve({ success: true, exitCode: 0, stdout: JSON.stringify(value) });
/** What the old machine said after the cut. */
const cutList = { deleted: [aside()], arriving: [], stopped: [stopped], error: null, lives: null };

/** The step of the status, with what the machine of the config said. */
async function status(name = 'shop', more: object = {}): Promise<Record<string, unknown>> {
  const output = JSON.stringify({
    name: APP,
    mounted: true,
    docker_running: true,
    jobs: [],
    ...more,
  });
  const step = await resolveStepHandler('printRepoStatus');
  await (step as (context: object) => unknown)({ output, params: { name } });
  return h.printed.at(-1) ?? {};
}

beforeEach(() => {
  Object.assign(h, { format: 'json', place: 'box2', covered: undefined, asked: [] });
  Object.assign(h, { ai: false, limited: false });
  Object.assign(h, { printed: [], lines: [], list: answers(cutList) });
  h.from = { [FORK]: { machine: 'box1', at: '2027-01-01T14:17:00Z' } };
});
afterEach(() => void vi.useRealTimers());

describe('repo status at the new machine', () => {
  it('names the fork that the old one has down, since when, and the way that works from here', async () => {
    const record = await status();
    expect(h.asked).toEqual(['repository_deleted_list box1']);
    expect(record.unfinished_moves).toEqual([
      {
        ...{ name: 'shop:test', guid: FORK, from: 'box1', to: 'box2', state: 'stopped' },
        ...{ since: '2027-01-01T14:18:00Z', byOrder: false, commands: [GO_ON] },
        text: `${stopped.fact}. Go on with the move: ${GO_ON}`,
      },
    ]);
    // The config has the fork at the new place, so its start by name would not find it.
    expect(JSON.stringify(record)).not.toContain('repo up');
  });

  it('reads the example that the engine is tested with', async () => {
    const path =
      '../../services/repo/__tests__/fixtures/deleted-week/deleted_list-cut-and-down.json';
    h.list = answers(JSON.parse(readFileSync(new URL(path, import.meta.url), 'utf8')) as object);
    const record = await status();
    expect(record).not.toHaveProperty('unfinished_moves_unknown');
    expect(record.unfinished_moves).toEqual([
      expect.objectContaining({
        ...{ name: 'shop:test', state: 'stopped', since: '2026-12-25T20:31:00Z' },
        commands: [GO_ON],
      }),
    ]);
  });

  it('has it as a line of the table too', async () => {
    h.format = 'table';
    await status();
    expect(h.lines).toEqual([`${stopped.fact}. Go on with the move: ${GO_ON}`]);
  });

  it('has the name of this config there and in a refusal, when the machine knew another one', async () => {
    const cut = { ...stopped, name: 'bank', fact: stopped.fact.replace('shop:test', 'bank') };
    h.list = answers({ ...cutList, stopped: [cut] });
    const said = JSON.stringify((await status()).unfinished_moves);
    const move = { to: 'box2', step: 'started', family: [] } as never;
    const app = { name: 'shop:test', guid: FORK };
    const { message } = openMoveError(app, { from: 'box1', move, stopped: [cut] });
    for (const text of [said, message]) {
      expect(text).toContain('shop:test was stopped for its move to box2');
      expect(text).not.toContain('bank');
    }
  });

  it('asks nobody when no member is on its way', async () => {
    h.from = {};
    const record = await status();
    expect(h.asked).toEqual([]);
    expect(record).not.toHaveProperty('unfinished_moves');
    expect(record).not.toHaveProperty('unfinished_moves_unknown');
  });

  it('says nothing when the old machine has nothing open', async () => {
    h.list = answers({ ...cutList, deleted: [], stopped: [] });
    expect(await status()).not.toHaveProperty('unfinished_moves');
  });

  it.each([
    [
      'a fork that is not through, whether an attempt has stopped it and given it back or not',
      { ...cutList, stopped: [] },
      'here',
      `"text":"\\"shop:test\\" is still on \\"box1\\": the move of its family to \\"box2\\" is not complete. Go on with the move: ${GO_ON}"`,
    ],
    [
      'the same of an older renet',
      { deleted: [aside()], error: null },
      'here',
      'does not say whether it runs',
    ],
    [
      'a disk aside that the new one cannot start',
      { ...cutList, deleted: [aside('started', 'between')], stopped: [] },
      'between',
      'runs nowhere',
    ],
  ])('says %s', async (_, list, state, words) => {
    h.list = answers(list);
    const { unfinished_moves: moves } = await status();
    expect(moves).toEqual([
      expect.objectContaining({ name: 'shop:test', state, commands: [GO_ON] }),
    ]);
    expect(JSON.stringify(moves)).toContain(words);
  });

  it('says that a member is down which only the old machine knows, and not its name', async () => {
    const guid = '55555555-5555-4555-8555-555555555555';
    const list = aside();
    const family = [...list.move.family, { ...member(guid, 'here'), name: 'shop:elsewhere' }];
    const deleted = [{ ...list, move: { ...list.move, family } }];
    h.list = answers({ ...cutList, deleted, stopped: [stopped, { ...stopped, guid }] });
    const { unfinished_moves: moves } = await status();
    expect(moves).toEqual([
      expect.objectContaining({ name: 'shop:test', state: 'stopped' }),
      {
        ...{ from: 'box1', to: 'box2', state: 'stopped', since: stopped.since, commands: [] },
        text: 'The move of the app that this one belongs to is not complete',
      },
    ]);
  });

  it('says an app whose start the old machine has not heard of', async () => {
    h.list = answers({ ...cutList, deleted: [aside('released', 'there')], stopped: [] });
    const { unfinished_moves: moves } = await status();
    expect(moves).toEqual([
      expect.objectContaining({ name: 'shop', state: 'unconfirmed' }),
      expect.objectContaining({ name: 'shop:test', state: 'unconfirmed' }),
    ]);
  });
});

describe('an old machine that does not say it all', () => {
  it('that is away leaves it not known, and never well', async () => {
    h.list = () => Promise.resolve({ success: false, exitCode: 1, error: 'no route to host' });
    const { unfinished_moves_unknown: unknown } = await status();
    expect(unknown).toMatchObject({ machine: 'box1', reason: 'no route to host' });
    h.format = 'table';
    await status();
    expect(h.lines.at(-1)).toBe(
      'Not known whether the move from "box1" is complete: no route to host'
    );
  });

  it('with an incomplete list says what it has, and that it is not all', async () => {
    h.list = answers({ ...cutList, error: 'a datastore is detached' });
    const record = await status();
    expect(record.unfinished_moves).toHaveLength(1);
    expect(record.unfinished_moves_unknown).toMatchObject({ reason: 'a datastore is detached' });
  });

  it('that is too old for the list leaves it not known', async () => {
    h.list = () =>
      Promise.resolve({
        success: false,
        exitCode: 1,
        error: 'unknown function: repository_deleted_list',
      });
    expect(await status()).toHaveProperty('unfinished_moves_unknown');
  });

  const REASONS = [
    [
      'a call that failed',
      () => Promise.resolve({ success: false, exitCode: 1, error: 'bank: no route to host' }),
      'it answered, and the answer was not understood',
    ],
    [
      'a list that is not complete',
      answers({ ...cutList, error: 'bank: /mnt/data is detached' }),
      'its answer is for a person',
    ],
    [
      'a refusal in another place',
      () => Promise.reject(new Error('bank: no key')),
      'the question was never sent, which is a fault of rdc',
    ],
  ] as const;

  it.each(REASONS)(
    'the reason of %s is for a person whose connection has no limits',
    async (_, list, kind) => {
      Object.assign(h, { list, format: 'table' });
      const heard = async (who: { ai?: boolean; limited?: boolean }) => {
        Object.assign(h, { ai: false, limited: false, lines: [], ...who });
        const record = JSON.stringify((await status()).unfinished_moves_unknown);
        return `${record} ${h.lines.at(-1)}`;
      };
      expect(await heard({})).toContain('bank: ');
      const limited = await heard({ limited: true });
      expect(limited).toContain('the reason is not given to this connection');
      const ai = await heard({ ai: true });
      expect(ai).toContain(kind);
      expect(limited + ai + (await heard({ ai: true, limited: true }))).not.toContain('bank');
    }
  );

  it('that is only slow or old is named to everybody, in the words of rdc', async () => {
    Object.assign(h, { ai: true, limited: true });
    h.list = () =>
      Promise.resolve({
        ...{ success: false, exitCode: 1 },
        error: 'unknown function: repository_deleted_list',
      });
    const { unfinished_moves_unknown: old } = await status();
    expect(JSON.stringify(old)).not.toMatch(/not given|for a person/);
    vi.useFakeTimers();
    h.list = () => new Promise(() => {});
    const done = status();
    await vi.advanceTimersByTimeAsync(10_100);
    expect((await done).unfinished_moves_unknown).toMatchObject({
      reason: '"box1" did not answer within 10 seconds',
    });
  });

  it('is waited for ten seconds and not longer', async () => {
    vi.useFakeTimers();
    h.list = () => new Promise(() => {});
    const done = status();
    await vi.advanceTimersByTimeAsync(9_900);
    expect(h.printed).toEqual([]);
    await vi.advanceTimersByTimeAsync(200);
    expect((await done).unfinished_moves_unknown).toMatchObject({
      reason: '"box1" did not answer within 10 seconds',
    });
  });
});

describe('repo status while the config still has the old machine', () => {
  it('takes the word of that machine, with both ways, and asks nobody else', async () => {
    Object.assign(h, { place: 'box1', from: {} });
    const record = await status('shop:test', { cut_moves: [stopped] });
    expect(h.asked).toEqual([]);
    expect(record).not.toHaveProperty('cut_moves');
    expect(record.unfinished_moves).toEqual([
      expect.objectContaining({
        commands: [GO_ON, 'rdc repo up shop:test'],
        text: `${stopped.fact}. Go on with the move: ${GO_ON}. Only if "box2" does not come back, start it here: rdc repo up shop:test`,
      }),
    ]);
  });
});

describe('machine health of the old machine', () => {
  const entry = {
    ...{ guid: FORK, name: 'shop:test', level: 'error' as const },
    cut_move: stopped,
  };
  const said = async (more = {}) => {
    const whole = { ...entry, error: stopped.text, ...more };
    const fold = await withCutMoves({ status: 'ok', repositories: [whole] }, 'box1');
    return fold.repositories[0];
  };

  it('has the words of the status, without a start that this config cannot make', async () => {
    const one = await said();
    expect(one.error).toBe(`${stopped.fact}. Go on with the move: ${GO_ON}`);
    expect(one).not.toHaveProperty('cut_move');
    h.place = 'box1';
    expect((await said()).error).toContain(
      `${GO_ON}. Only if "box2" does not come back, start it here: rdc repo up shop:test`
    );
  });

  it('says of another disk that its data can be older', async () => {
    h.place = 'box1';
    const older = 'its data can be older: rdc repo up shop:test';
    expect((await said()).error).not.toContain('can be older');
    expect((await said({ cut_move: { ...stopped, otherDisk: true } })).error).toContain(older);
  });

  it('has the doubt of the machine about the disk, and claims nothing of its own', async () => {
    h.place = 'box1';
    const fact = `${stopped.fact}. Whether the disk here is the one that was stopped cannot be told, because the note about the move was damaged`;
    expect((await said({ cut_move: { ...stopped, fact } })).error).toBe(
      `${fact}. Go on with the move: ${GO_ON}. Only if "box2" does not come back, start it here: rdc repo up shop:test`
    );
  });

  it('leaves the words of the machine to an app that this config does not have', async () => {
    const guid = '55555555-5555-4555-8555-555555555555';
    expect((await said({ guid, cut_move: { ...stopped, guid } })).error).toBe(stopped.text);
    expect((await said({ cut_move: undefined })).error).toBe(stopped.text);
  });
});

describe('a connection with limits', () => {
  it('hears that something is open, and not the name of an app that it does not cover', async () => {
    h.covered = [APP];
    const record = await status();
    expect(record.unfinished_moves).toEqual([
      {
        ...{ from: 'box1', to: 'box2', state: 'stopped', since: '2027-01-01T14:18:00Z' },
        ...{ commands: [], text: 'The move of the app that this one belongs to is not complete' },
      },
    ]);
    expect(JSON.stringify(record)).not.toContain('shop:test');
    expect(JSON.stringify(record)).not.toContain(FORK);
  });
});
