/** `repo migrate --abandon`: what is asked of the machines and in which order, and that nothing goes unless the app is at home. */

import { beforeEach, describe, expect, it, vi } from 'vitest';

const APP = '0b1e2c3d-4e5f-4a6b-8c7d-9e0f1a2b3c4d';
const FORK = '33333333-3333-4333-8333-333333333333';

const h = vi.hoisted(() => ({
  /** By name: at home, with an older disk beside it, given away, deleted, gone or silent. */
  state: {} as Record<string, string>,
  answers: {} as Record<string, object>,
  /** By name: whether it runs at home; null for a machine that cannot tell, undefined for one that does not say it. */
  runs: {} as Record<string, boolean | null | undefined>,
  yes: true,
  calls: [] as string[],
  asked: [] as string[],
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
    ...(h.runs[name] !== undefined && {
      app: { runs: h.runs[name], command: `rdc repo up ${guidOf(name)}` },
    }),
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
  return ok({
    deleted: entries[state] ?? [{ guid, until, move }],
    error: null,
    lives,
    arriving: [],
  });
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
      // The machine gets the GUID. The names below are those of the test.
      const name = params.repository === APP ? 'shop' : 'shop:test';
      if (params.repository !== guidOf(name)) throw new Error(`no GUID: ${params.repository}`);
      h.calls.push(`${fn} ${name} ${machineName} to ${params.to}`);
      return Promise.resolve(h.answers[name] ?? cleared(name));
    },
  }),
}));
vi.mock('../repo-migrate-before.js', () => ({
  findUnfinished: () =>
    Promise.resolve(h.state.shop === 'started' ? { from: 'box1', datastore: '/d' } : undefined),
}));
const removeKey = vi.hoisted(() => vi.fn());
vi.mock('../../services/repo/repo-key-deployment.js', () => ({
  removeRepoKeyIfDeployed: removeKey,
}));
vi.mock('../../utils/prompt.js', () => ({
  askConfirm: (question: string) => Promise.resolve(h.asked.push(question) > 0 && h.yes),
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
  Object.assign(h, { state: { shop: 'here', 'shop:test': 'here' }, answers: {} });
  Object.assign(h, { runs: { shop: true, 'shop:test': true }, yes: true });
  Object.assign(h, { calls: [], asked: [], said: [] });
  removeKey.mockReset();
});

describe('giving up a move', () => {
  it('is one call for each to the machine that has the app, the app last, and says that it runs', async () => {
    await run();
    expect(h.calls).toEqual([
      'repository_move_abandon shop:test box1 to box2',
      'repository_move_abandon shop box1 to box2',
    ]);
    expect(h.said.join('\n')).toMatch(
      /2\.0 KB are free again[\s\S]*Running on "box1": shop, shop:test\./
    );
    expect(h.asked).toEqual([]);
    // The key came to the target before the copy did.
    expect(removeKey.mock.calls.map(([name, at]) => `${name} ${at}`)).toEqual([
      'shop:test box2',
      'shop box2',
    ]);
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
    expect(removeKey.mock.calls.map(([name]) => name)).toEqual(['shop:test']);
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

describe('whether they run, by the answers of the machine', () => {
  it('those that do not are named in one sentence, the app first, and nobody is asked', async () => {
    h.runs = { shop: false, 'shop:test': false };
    await run();
    expect(h.said.at(-1)).toMatch(
      /Not running on "box1": shop, shop:test\..*down before it.*rdc repo up shop, rdc repo up shop:test$/
    );
    expect(h.asked).toEqual([]);
  });

  it('one that was down beside one that runs: each in its own sentence', async () => {
    h.runs = { shop: true, 'shop:test': false };
    await run();
    expect(h.said.at(-2)).toBe('Running on "box1": shop.');
    expect(h.said.at(-1)).toContain('Not running on "box1": shop:test.');
  });

  it.each([null, undefined])(
    'a machine that does not say (%s): no word of a stop',
    async (runs) => {
      h.runs = { shop: runs, 'shop:test': true };
      await run();
      expect(h.said.at(-1)).toMatch(/did not say whether these run: shop\..*rdc repo status shop$/);
      expect(h.said.join()).not.toContain('Not running');
    }
  );

  it('while the machine still starts the app again: its words, and no fault', async () => {
    const words = 'The move of shop has just been ended, and shop is being started here again';
    h.answers['shop:test'] = no('failed', refusal('busy', words));
    const error = await failure();
    expect(error).toMatchObject({ code: 'BUSY', message: expect.stringContaining(words) });
    expect(h.said.join()).not.toMatch(/failed|Not running/);
  });
});
