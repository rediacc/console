/** `repo migrate --abandon`: what is asked of the machines and in which order, and that nothing goes unless the app is at home. */

import { beforeEach, describe, expect, it, vi } from 'vitest';

const APP = '0b1e2c3d-4e5f-4a6b-8c7d-9e0f1a2b3c4d';
const FORK = '33333333-3333-4333-8333-333333333333';

const h = vi.hoisted(() => ({
  /** By name: at home, with an older disk beside it, given away, deleted, gone or silent. */
  state: {} as Record<string, string>,
  answers: {} as Record<string, object>,
  running: true as boolean | undefined,
  person: false,
  yes: true,
  start: false,
  calls: [] as string[],
  asked: [] as string[],
  started: [] as string[],
  said: [] as string[],
}));
const guidOf = (name: string) => (name === 'shop' ? APP : FORK);
const ok = (value: object) => ({ success: true, exitCode: 0, stdout: JSON.stringify(value) });
const no = (error: string, stderr = '') => ({ success: false, exitCode: 1, error, stderr });
const refusal = (code: string, message: string) =>
  JSON.stringify({ code, message, guid: APP, appStopped: false });
const cleared = (name: string, target = {}, source = {}) =>
  ok({
    guid: guidOf(name),
    target: { dropped: true, lives: false, bases: 1, freedBytes: 1024, ...target },
    source: { bases: 2, freedBytes: 1024, ...source },
  });

function listOf(guid: string) {
  const state = h.state[guid === APP ? 'shop' : 'shop:test'];
  if (state === 'silent') return no('no route to host');
  const move = { to: 'box2', step: state, keepSource: false, family: [], needs: [] };
  const until = '2027-01-01T20:15:00Z';
  const entries: Record<string, object[]> = {
    ...{ here: [], gone: [], both: [{ guid, until, livesHere: true, move: null }] },
    deleted: [{ guid, until, move: null }],
  };
  const lives = state === 'here' || state === 'both';
  return ok({ deleted: entries[state] ?? [{ guid, until, move }], error: null, lives, arriving: [] });
}

vi.mock('../../services/executor/executor-factory.js', () => ({
  getExecutor: () => ({
    execute: (call: {
      functionName: string;
      machineName: string;
      params: { repository: string; to?: string };
    }) => {
      const { functionName: fn, machineName, params } = call;
      if (fn === 'repository_deleted_list') return Promise.resolve(listOf(params.repository));
      h.calls.push(`${fn} ${params.repository} ${machineName} to ${params.to}`);
      return Promise.resolve(h.answers[params.repository] ?? cleared(params.repository));
    },
  }),
}));
vi.mock('../../services/machine/machine-status.js', async (original) => ({
  ...(await original<object>()),
  fetchMachineStatus: (machine: string) =>
    h.running === undefined
      ? Promise.reject(new Error('no route to host'))
      : Promise.resolve({
          repositories: [
            { name: APP, container_count: h.running && machine === 'box1' ? 2 : 0 },
            { name: FORK, container_count: 5 },
          ],
        }),
}));
vi.mock('../repo-backup.js', () => ({
  postPullDeploy: (name: string, machine: string) =>
    Promise.resolve(void h.started.push(`${name} ${machine}`)),
}));
vi.mock('../repo-migrate-before.js', () => ({
  findUnfinished: () =>
    Promise.resolve(h.state.shop === 'started' ? { from: 'box1', datastore: '/d' } : undefined),
}));
vi.mock('../repo-policy-lineage.js', () => ({ isPersonAtTerminal: () => h.person }));
vi.mock('../../utils/prompt.js', () => ({
  askConfirm: (question: string) => Promise.resolve(h.asked.push(question) > 0 && h.yes),
  askInPerson: (question: string) => Promise.resolve(h.asked.push(question) > 0 && h.start),
}));
vi.mock('../../services/core/output.js', () => {
  const say = (line: string) => void h.said.push(line);
  return { outputService: { info: say, success: say, warn: say, error: say, print: vi.fn() } };
});

import { giveUpMove } from '../repo-migrate-abandon.js';

const member = (name: string, from: string) => ({ name, guid: guidOf(name), from, to: 'box2' });
const run = (options: { yes?: boolean } = { yes: true }, from = 'box1') =>
  giveUpMove(
    {
      ...{ name: 'shop', from, to: 'box2', keepSource: false },
      members: Object.keys(h.state).map((name) => member(name, from)),
    },
    options
  );
const failure = () =>
  run().then(
    () => undefined,
    (error: unknown) => error as Error & { next?: { options: { run: string }[] } }
  );

beforeEach(() => {
  Object.assign(h, { state: { shop: 'here', 'shop:test': 'here' }, answers: {}, running: true });
  Object.assign(h, { person: false, yes: true, start: false });
  Object.assign(h, { calls: [], asked: [], started: [], said: [] });
});

describe('giving up a move', () => {
  it('is one call for each to the machine that has the app, the app last, and says that it runs', async () => {
    await run();
    expect(h.calls).toEqual([
      'repository_move_abandon shop:test box1 to box2',
      'repository_move_abandon shop box1 to box2',
    ]);
    expect(h.said.join('\n')).toMatch(/2\.0 KB are free again[\s\S]*"shop" runs on "box1"/);
    expect(h.asked).toEqual([]);
  });

  it('an older disk of the app beside it is no reason against it', async () => {
    h.state.shop = 'both';
    await run();
    expect(h.calls).toHaveLength(2);
  });

  it.each(['decided', 'written', 'released', 'started'])(
    'one that is %s: refused before anything is removed, with the command that goes on',
    async (step) => {
      h.state.shop = step;
      const error = await failure();
      expect(error?.message).toMatch(/too far.*away shop\. Nothing/);
      expect(error?.next?.options.map((one) => one.run)).toEqual([
        'rdc repo migrate shop --to box2',
      ]);
      expect(h.calls).toEqual([]);
    }
  );

  it.each([
    ['silent', 'no route to host'],
    ['gone', 'neither there nor'],
    ['deleted', 'it is deleted there'],
  ])('one that is %s on its machine: nothing is removed', async (state, reason) => {
    h.state['shop:test'] = state;
    const error = await failure();
    expect(error?.message).toContain(reason);
    expect(h.calls).toEqual([]);
  });

  it('asks once, with the names and what does not come back; a no changes nothing', async () => {
    h.yes = false;
    await run({});
    expect(h.asked).toHaveLength(1);
    expect(h.asked[0]).toMatch(/shop, shop:test.*earlier 'repo push'.*does not come back/);
    expect(h.calls).toEqual([]);
  });

  it('the config has the new place already: too far, or nothing to give up', async () => {
    await run({ yes: true }, 'box2');
    expect(h.said.join()).toContain('nothing to give up');
    h.state.shop = 'started';
    await expect(run({ yes: true }, 'box2')).rejects.toThrow(/too far/);
    expect(h.calls).toEqual([]);
  });
});

describe('what the machine answers', () => {
  it('nothing was left, and a copy with the name there was not touched', async () => {
    const zeros = { dropped: false, lives: true, bases: 0, freedBytes: 0 };
    h.answers.shop = cleared('shop', zeros, { bases: 0, freedBytes: 0 });
    await run();
    expect(h.said.join('\n')).toMatch(/Nothing was left[\s\S]*has a copy of "shop".*not touched/);
  });

  it('decided between the question and the call: its words, and the command that goes on', async () => {
    h.answers.shop = no('failed', refusal('move_decided', 'shop has left box1'));
    const error = await failure();
    expect(error?.message).toBe('shop has left box1');
    expect(error?.next?.options[0].run).toBe('rdc repo migrate shop --to box2');
    expect(h.said.join()).toContain('Given up: shop:test. Not yet: "shop"');
  });

  it('busy is said as busy, and the app after it is not tried', async () => {
    h.answers['shop:test'] = no('failed', refusal('busy', 'a push runs'));
    expect(await failure()).toMatchObject({ code: 'BUSY', exitCode: 15 });
    expect(h.calls).toHaveLength(1);
  });

  it('the target is silent: nothing was removed, and the same call again', async () => {
    h.answers['shop:test'] = no('no route to box2');
    const error = await failure();
    expect(error?.message).toMatch(/no route to box2\. Nothing of it was removed/);
    expect(error?.next?.options[0].run).toBe('rdc repo migrate shop --to box2 --abandon');
  });

  it('an answer without its facts is no success', async () => {
    h.answers['shop:test'] = ok({ guid: FORK });
    expect(await failure()).toBeDefined();
    expect(h.calls).toHaveLength(1);
  });

  it('a renet that does not know this: the command that updates it', async () => {
    h.answers['shop:test'] = no('unknown function: repository_move_abandon');
    const error = await failure();
    expect(error?.next?.options[0].run).toBe('rdc machine setup box1');
  });
});

describe('an app that does not run', () => {
  beforeEach(() => void (h.running = false));

  it('is said with its command, and nobody is asked where there is no person', async () => {
    await run();
    expect(h.said.at(-1)).toContain('rdc repo up shop');
    expect([h.asked, h.started]).toEqual([[], []]);
  });

  it.each([true, false])('a person is asked, and the answer counts: %s', async (start) => {
    Object.assign(h, { person: true, start });
    await run();
    expect(h.asked).toEqual([expect.stringContaining('Start "shop" on "box1" now?')]);
    expect(h.started).toEqual(start ? ['shop box1'] : []);
  });

  it('a machine that does not say is no app that is stopped', async () => {
    Object.assign(h, { running: undefined, person: true });
    await run();
    expect(h.said.at(-1)).toContain('did not say whether');
    expect(h.asked).toEqual([]);
  });
});
