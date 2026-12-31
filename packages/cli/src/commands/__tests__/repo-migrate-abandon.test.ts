/** `repo migrate --abandon`: what is asked of the machines and in which order, and that nothing goes unless the app is at home. */

import { beforeEach, describe, expect, it, vi } from 'vitest';

const APP = '0b1e2c3d-4e5f-4a6b-8c7d-9e0f1a2b3c4d';
const FORK = '33333333-3333-4333-8333-333333333333';

const h = vi.hoisted(() => ({
  /** By name: at home, with an older disk beside it, given away, deleted, gone or silent. */
  state: {} as Record<string, string>,
  answers: {} as Record<string, object>,
  /** By name: what else the old machine says of its deleted disk. */
  entry: {} as Record<string, object | undefined>,
  machines: ['box1', 'box2'],
  /** By name: what the target has. */
  there: {} as Record<string, 'waiting' | 'lives' | 'nothing' | 'silent'>,
  live: ['shop'],
  archived: [] as object[],
  covered: true,
  /** What a silent machine says instead of its own words. */
  words: undefined as string | undefined,
  /** What happens while a person thinks about the question. */
  meanwhile: undefined as (() => void) | undefined,
  /** By name: whether it runs at home; null for a machine that cannot tell, undefined for one that does not say it. */
  runs: {} as Record<string, boolean | null | undefined>,
  yes: true,
  /** Whether an AI is the one who asks. */
  ai: false,
  /** Whether the connection has limits. */
  limited: false,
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
  if (state === 'silent') return no(h.words ?? 'no route to host');
  if (state === 'half') return ok({ deleted: [], error: h.words, lives: null, arriving: [] });
  const move = { to: 'box2', step: state, keepSource: false, family: [], needs: [] };
  const until = '2027-01-01T20:15:00Z';
  const entries: Record<string, object[]> = {
    ...{ here: [], gone: [], both: [{ guid, until, livesHere: true, move: null }] },
    deleted: [
      {
        ...{ guid, until, move: null, step: 'aside', problem: null, problemText: null },
        ...h.entry[guid === APP ? 'shop' : 'shop:test'],
      },
    ],
  };
  const lives = state === 'here' || state === 'both';
  return ok({
    deleted: entries[state] ?? [{ guid, until, move }],
    error: null,
    lives,
    arriving: [],
  });
}

function targetList(guid: string) {
  const there = h.there[guid === APP ? 'shop' : 'shop:test'];
  if (there === 'silent') return no(h.words ?? 'no route to box2');
  const arriving = there === 'waiting' ? [{ guid }] : [];
  return ok({ deleted: [], error: null, lives: there === 'lives', arriving });
}

vi.mock('../../services/config/config-resources.js', () => ({
  configService: {
    getCurrent: () =>
      Promise.resolve({
        resources: { machines: Object.fromEntries(h.machines.map((name) => [name, {}])) },
      }),
    getLiveGrand: (name: string) =>
      Promise.resolve(h.live.includes(name) ? { repositoryGuid: APP } : undefined),
    getRepository: () => Promise.resolve(undefined),
    listRepositories: () => Promise.resolve([]),
    listArchivedRepositories: () => Promise.resolve(h.archived),
  },
}));
vi.mock('../../services/core/outside-names.js', async (original) => ({
  ...(await original<object>()),
  coverage: () => () => h.covered,
}));
interface Call {
  functionName: string;
  machineName: string;
  params: { repository: string; to?: string };
}
/** What a machine answers to a call that removes something. */
function removal({ functionName: fn, machineName, params }: Call) {
  // The machine gets the GUID. The names below are those of the test.
  const name = params.repository === APP ? 'shop' : 'shop:test';
  if (params.repository !== guidOf(name)) throw new Error(`no GUID: ${params.repository}`);
  if (fn === 'repository_arriving_drop') {
    h.calls.push(`${fn} ${name} ${machineName}`);
    return h.answers[name] ?? ok({ guid: params.repository, dropped: true, lives: false });
  }
  h.calls.push(`${fn} ${name} ${machineName} to ${params.to}`);
  return h.answers[name] ?? cleared(name);
}

vi.mock('../../services/executor/executor-factory.js', () => ({
  getExecutor: () => ({
    execute: (call: Call) => {
      if (call.functionName !== 'repository_deleted_list') return Promise.resolve(removal(call));
      const list = call.machineName === 'box2' ? targetList : listOf;
      return Promise.resolve(list(call.params.repository));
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
vi.mock('../../utils/ai-asking.js', () => ({ isAiAsking: () => h.ai }));
vi.mock('../../services/core/request-context.js', async (original) => ({
  ...(await original<object>()),
  areNamesHidden: () => h.limited,
}));
vi.mock('../../utils/prompt.js', () => ({
  askConfirm: (question: string) => {
    h.asked.push(question);
    h.meanwhile?.();
    return Promise.resolve(h.yes);
  },
}));
vi.mock('../../services/core/output.js', () => {
  const say = (line: string) => void h.said.push(line);
  return { outputService: { info: say, success: say, warn: say, error: say, print: vi.fn() } };
});

import { giveUpMove, giveUpOfDeleted } from '../repo-migrate-abandon.js';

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
  Object.assign(h, { entry: {}, machines: ['box1', 'box2'], live: ['shop'], archived: [] });
  Object.assign(h, { there: { shop: 'waiting', 'shop:test': 'waiting' } });
  Object.assign(h, { words: undefined });
  Object.assign(h, { covered: true, meanwhile: undefined, ai: false, limited: false });
  removeKey.mockReset();
});

/** The copy can be the last one of the data: it stays, and no way to remove it is named. */
function refusesTheLast(error: Awaited<ReturnType<typeof failure>>, reason: string) {
  expect(error?.message).toContain(reason);
  expect(error?.message).toMatch(/waits on "box2" may be the last copy of it, so nothing was/);
  expect(`${error?.message} ${JSON.stringify(error?.next ?? '')}`).not.toMatch(
    /rdc |renet|repo delete/
  );
  expect(h.calls).toEqual([]);
}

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
  ])(
    'one that is %s on its machine: nothing is removed, and it says why',
    async (state, reason) => {
      h.state['shop:test'] = state;
      refusesTheLast(await failure(), reason);
    }
  );

  it('an AI hears what kind of fault it is, and not the words of the machine', async () => {
    Object.assign(h, { ai: true, state: { shop: 'here', 'shop:test': 'silent' } });
    const error = await failure();
    refusesTheLast(error, 'the answer was not understood');
    expect(error?.message).not.toContain('no route to host');
  });

  it('a machine that is not in the config any more: nothing is removed, and it says why', async () => {
    h.machines = ['box2'];
    refusesTheLast(await failure(), 'not in the config any more');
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
    expect(error?.message).toBe(
      'The move of "shop" to "box2" was not given up: shop has left box1.'
    );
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

  const WORDS = 'bank runs in /mnt/data';
  const atEach: [string, () => void][] = [
    ['the old machine is silent', () => void (h.state['shop:test'] = 'silent')],
    ['the old machine does not say all', () => void (h.state['shop:test'] = 'half')],
    [
      'a deleted disk has a problem',
      () => {
        h.state['shop:test'] = 'deleted';
        h.entry['shop:test'] = { problem: 'not_this_image', problemText: WORDS };
      },
    ],
    ['it is refused', () => void (h.answers['shop:test'] = no('x', refusal('held', WORDS)))],
    ['it is busy', () => void (h.answers['shop:test'] = no('x', refusal('busy', WORDS)))],
    ['the call fails', () => void (h.answers['shop:test'] = no(WORDS))],
    [
      'the target is silent about a deleted one',
      () => {
        h.state['shop:test'] = 'deleted';
        h.there['shop:test'] = 'silent';
      },
    ],
    [
      'the target does not remove it',
      () => {
        h.state['shop:test'] = 'deleted';
        h.answers['shop:test'] = no(WORDS);
      },
    ],
  ];
  it.each(atEach)(
    '%s: its words are for a person whose connection has no limits',
    async (_, set) => {
      h.words = WORDS;
      set();
      const heard = async (who: { ai?: boolean; limited?: boolean }) => {
        Object.assign(h, { ai: false, limited: false, ...who });
        return (await failure())?.message ?? '';
      };
      expect(await heard({})).toContain(WORDS);
      const others = [{ limited: true }, { ai: true }, { ai: true, limited: true }];
      for (const who of others) {
        const said = await heard(who);
        expect(said).not.toBe('');
        expect(said).not.toContain('bank');
      }
    }
  );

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

describe('an app that is deleted on the machine it comes from', () => {
  const record = (more: object = {}) => ({
    ...{ name: 'shop', tag: 'latest', repositoryGuid: APP, deletedAt: '2026-12-28T10:00:00Z' },
    ...{ asideOn: 'box1', ...more },
  });
  const giveUp = (ref = 'shop', yes = true) =>
    giveUpOfDeleted(ref, { to: () => Promise.resolve('box2'), yes });
  const refused = (ref?: string) =>
    giveUp(ref).then(
      () => undefined,
      (error: unknown) => error as Error & { next?: { options: { run: string }[] } }
    );
  const DROPPED = ['repository_arriving_drop shop box2'] as const;

  beforeEach(() => {
    Object.assign(h, { state: { shop: 'deleted' }, live: [], archived: [record()] });
  });

  it('only the target is told, and the deleted disk stays', async () => {
    expect(await giveUp()).toBe(true);
    expect(h.calls).toEqual(DROPPED);
    expect(h.said).toEqual([expect.stringContaining('"box1" still keeps the deleted disk')]);
  });

  it('an AI does not give it up, not with --yes either, and a live app stays as it was for it', async () => {
    h.ai = true;
    try {
      expect(await refused()).toMatchObject({ message: expect.stringContaining('Only a person') });
      expect(h.calls).toEqual([]);
      h.state.shop = 'here';
      await run();
      expect(h.calls).not.toEqual([]);
    } finally {
      h.ai = false;
    }
  });

  it('its key goes from the target with the copy, and one that got its name meanwhile keeps both', async () => {
    await giveUp();
    expect(removeKey.mock.calls).toEqual([['shop', 'box2', APP]]);
    removeKey.mockReset();
    Object.assign(h, {
      said: [],
      answers: { shop: ok({ guid: APP, dropped: false, lives: true }) },
    });
    await giveUp();
    expect(removeKey).not.toHaveBeenCalled();
    expect(h.said.join()).toContain('It was not touched');
    expect(h.said.join()).not.toContain('is gone');
  });

  it('a person is asked once, and a no changes nothing', async () => {
    h.yes = false;
    expect(await giveUp('shop', false)).toBe(true);
    expect(h.asked).toEqual([
      'Give up the move of shop to "box2"? What was sent to "box2" is removed there. "box1" has shop as deleted and keeps the disk until 2027-01-01T20:15:00Z. After that, neither of the two machines has it any more.',
    ]);
    expect(h.calls).toEqual([]);
  });

  it('the later one of the two ends of its week is the one that is named', async () => {
    h.entry.shop = { earliestEnd: '2027-01-03T08:00:00Z' };
    await giveUp('shop', false);
    expect(h.asked[0]).toContain('until 2027-01-03T08:00:00Z.');
  });

  it.each([{ until: null }, { endless: true }, { problem: 'no_end' }])(
    'a disk without an end (%o) has none in the question',
    async (entry) => {
      h.entry.shop = entry;
      await giveUp('shop', false);
      expect(h.asked[0]).toMatch(/"box1" has shop as deleted and still keeps the disk\.$/);
    }
  );

  it('one of a family is named beside those that stay', async () => {
    h.state = { shop: 'here', 'shop:test': 'deleted' };
    await run({});
    expect(h.asked).toEqual([
      expect.stringMatching(
        /shop, shop:test.*"box1" has shop:test as deleted.*until 2027-01-01T20/
      ),
    ]);
  });

  it('is asked for once more after the question: a week that is over meanwhile leaves the copy', async () => {
    h.meanwhile = () => void (h.state.shop = 'gone');
    const error = await giveUp('shop', false).then(
      () => undefined,
      (e: unknown) => e as Error
    );
    refusesTheLast(error, 'neither there nor');
  });

  it.each(['no_end', 'not_counted'])(
    'a disk that stays longer (%s) is a whole one',
    async (problem) => {
      h.entry.shop = { problem, problemText: 'words' };
      await giveUp();
      expect(h.calls).toEqual(DROPPED);
    }
  );

  it.each([
    [
      'an unreadable note',
      { problem: 'note_unreadable', problemText: 'its note is damaged' },
      'damaged',
    ],
    ['another image', { problem: 'not_this_image', problemText: 'another disk' }, 'another disk'],
    ['an end that has begun', { step: 'ending' }, 'not whole'],
    ['a delete on its way', { step: 'moving' }, 'not whole'],
    ['a renet that says nothing of moves', { move: undefined }, 'not whole'],
  ])('%s: nothing is removed', async (_name, entry, reason) => {
    h.entry.shop = entry;
    refusesTheLast(await refused(), reason);
  });

  it.each([
    ['gone', 'neither there nor'],
    ['silent', 'no route to host'],
  ])('%s there: nothing is removed', async (state, reason) => {
    h.state.shop = state;
    refusesTheLast(await refused(), reason);
  });

  it.each([{ asideOn: undefined }, { asideOn: 'box2' }])(
    'a record that does not say where the copy comes from (%o): nothing is removed',
    async (more) => {
      h.archived = [record(more)];
      const error = await refused();
      expect(error?.message).toContain('may be the last copy');
      expect(error?.next).toBeUndefined();
      expect(h.calls).toEqual([]);
    }
  );

  it('a move that is decided goes on, and is not given up', async () => {
    h.state.shop = 'decided';
    expect((await refused())?.message).toContain('too far');
    expect(h.calls).toEqual([]);
  });

  it.each([
    ['nothing', 1],
    ['lives', 2],
  ])('the target has %s: it is not told anything', async (there, lines) => {
    h.there.shop = there as 'nothing' | 'lives';
    await giveUp();
    expect(h.calls).toEqual([]);
    expect(h.said).toHaveLength(lines);
    expect(h.said[0]).toContain('Nothing waits on "box2"');
  });

  it('a target that is silent: the same command again', async () => {
    h.there.shop = 'silent';
    const error = await refused();
    expect(error?.message).toMatch(/no route to box2\. Nothing of it was removed/);
    expect(error?.next?.options[0].run).toBe('rdc repo migrate shop --to box2 --abandon');
  });

  it('one that is live, unknown, or not covered is not taken for it', async () => {
    h.live = ['shop'];
    expect(await giveUp()).toBe(false);
    Object.assign(h, { live: [], covered: false });
    expect(await giveUp()).toBe(false);
    Object.assign(h, { covered: true, archived: [] });
    expect(await giveUp()).toBe(false);
    expect(h.calls).toEqual([]);
  });

  it('two of one name: each by its GUID', async () => {
    h.archived = [record(), record({ repositoryGuid: FORK, asideOn: 'box3' })];
    const error = await refused();
    expect(error?.next?.options.map(({ run: one }) => one)).toEqual([
      `rdc repo migrate ${APP} --to box2 --abandon`,
      `rdc repo migrate ${FORK} --to box2 --abandon`,
    ]);
    expect(h.calls).toEqual([]);
  });

  it('a fork that is deleted beside an app that lives: each its own way, and only the app runs', async () => {
    Object.assign(h, { state: { shop: 'here', 'shop:test': 'deleted' } });
    await run();
    expect(h.calls).toEqual([
      'repository_arriving_drop shop:test box2',
      'repository_move_abandon shop box1 to box2',
    ]);
    expect(h.said.at(-1)).toBe('Running on "box1": shop.');
  });
});
