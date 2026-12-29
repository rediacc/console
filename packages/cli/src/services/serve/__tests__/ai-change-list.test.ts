/**
 * The list of changes (operator, 2026-12-28: "One checked list"): every step is checked before the first one runs, what
 * stands in the way is told to the person, and Start runs exactly what was checked. Driven through the real routes,
 * approvals and guards; only the run of a command is a stand-in, which writes to the run's config as the command does.
 */

import { AI_CHANGE_LIST_TOOL as LIST } from '@rediacc/shared/ai/change-list';
import { MASKED } from '@rediacc/shared/cli-contract/mask';
import type { RdcConfig } from '@rediacc/shared/config-schema';
import { listProxyTools } from '@rediacc/shared/mcp/registry';
import type { PolicyDocument } from '@rediacc/shared/policy';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { chatSchemaOf } from '../../ai/config-answer.js';
import { askingForMore } from '../../ai/list-first.js';
import type { PreparedCommand } from '../command-dispatch.js';
import type { DispatchCall } from '../mcp-call-dispatch.js';
import { SliceIntentRecorder, sliceRecorderOf } from '../sliced-config.js';
import { CONFIG, calls, conversation, formOf, says } from './form-conversation.js';

const ran = vi.hoisted(() => ({
  step: vi.fn<(line: string, args: unknown) => Promise<boolean>>(),
}));

vi.mock('../mcp-call-dispatch.js', async (original) => ({
  ...(await original<typeof import('../mcp-call-dispatch.js')>()),
  dispatcher:
    ({ handle }: DispatchCall) =>
    async ({ prepared }: { prepared: PreparedCommand }) => {
      const success = await ran.step(
        prepared.argv.join(' ').replace('--output json --yes ', ''),
        handle
      );
      const recorder = sliceRecorderOf(handle.config);
      const sent = recorder?.intents();
      if (recorder && sent) recorder.markSaved(2, sent);
      const result = { success, exitCode: success ? 0 : 1, durationMs: 1 };
      return { result, stdout: JSON.stringify({ success }), stderr: '' };
    },
}));
afterEach(() => void ran.step.mockReset());

type Families = NonNullable<NonNullable<RdcConfig['resources']>['repositories']>;
const guid = (n: number) => `00000000-0000-4000-8000-00000000000${n}`;
const SHOP = {
  ...{ grand: 'latest', placement: { machine: 'prod' } },
  tags: { latest: { repositoryGuid: guid(1) } },
};
const COPY = { repositoryGuid: guid(2), grandGuid: guid(1), parentGuid: guid(1) };
const target = { storeId: 's', configId: 'c', teamId: null };

/** What the client seals for each request; the test can move it between two of them. */
const world: { shop: object; policy: PolicyDocument } = {
  shop: SHOP,
  policy: CONFIG.policy as PolicyDocument,
};
afterEach(() => void Object.assign(world, { shop: SHOP, policy: CONFIG.policy }));
const served = () => {
  const base = structuredClone(CONFIG);
  Object.assign(base.resources ?? {}, { repositories: { shop: structuredClone(world.shop) } });
  return new SliceIntentRecorder({ ...base, policy: world.policy }, target, 1, {} as never).config;
};
/** The run of a fork: its tag gets into the config, as the command writes it. */
const forks = async (line: string, args: unknown): Promise<boolean> => {
  const tag = /^repo fork shop --tag (\S+)/.exec(line)?.[1];
  if (tag === undefined) return true;
  const { config } = args as DispatchCall['handle'];
  await sliceRecorderOf(config)?.write((c) => {
    const repositories = { shop: { ...SHOP, tags: { ...SHOP.tags, [tag]: COPY } } } as Families;
    return { ...c, resources: { ...c.resources, repositories } };
  });
  return true;
};

const FORK = { tool: 'repo_fork', input: { ref: 'shop', tag: 'try' } };
const UP = { tool: 'repo_up', input: { ref: 'shop:try' } };

async function ask(steps: object[], ...then: ReturnType<typeof says>[]) {
  const talk = conversation([calls('l1', LIST, { steps }), ...then], served);
  const events = await talk.say('fork shop as try and start it');
  return { talk, events, shown: formOf(events) as Shown | undefined };
}
interface Shown {
  form: {
    kind?: string;
    intro?: string;
    commands: { pathKey: string; values?: Record<string, string> }[];
  };
  list: { blocked: object[]; notes: object[] };
}
const lines = () => ran.step.mock.calls.map(([line]) => line);

describe('the check', () => {
  it('shows every step before one runs, and a later step can name what an earlier one makes', async () => {
    const { shown } = await ask([FORK, UP]);
    expect(shown?.form.kind).toBe('changes');
    expect(shown?.form.commands.map(({ pathKey }) => pathKey)).toEqual(['repo fork', 'repo up']);
    expect(shown?.list.blocked).toEqual([]);
    // The machine has no domain, which is worth to know and stops nothing.
    expect(shown?.list.notes).toEqual([{ command: 1, kind: 'no-domain', machine: 'prod' }]);
    expect(lines()).toEqual([]);
  });

  it('tells the person a name in use, a rule, and the machine where the app is already', async () => {
    world.shop = { ...SHOP, tags: { ...SHOP.tags, try: COPY } };
    world.policy = {
      version: 1,
      defaults: { commands: { allow: ['*'], deny: ['repo down'] } },
    } as PolicyDocument;
    const away = { tool: 'repo_fork', input: { ref: 'shop', tag: 'b', to: 'prod' } };
    const { shown } = await ask([FORK, { tool: 'repo_down', input: { ref: 'shop' } }, away]);
    expect(shown?.list.blocked).toMatchObject([
      { command: 0, kind: 'taken', name: 'shop:try', machine: 'prod' },
      { command: 1, kind: 'policy' },
      { command: 2, kind: 'here', name: 'shop', machine: 'prod' },
    ]);
  });

  it.each<[string, object[], RegExp]>([
    [
      'a wrong name',
      [FORK, { tool: 'repo_up', input: { ref: 'shpo' } }],
      /step 2 \(repo_up\).*no repository/s,
    ],
    [
      'a wrong field',
      [{ tool: 'repo_fork', input: { ref: 'shop', label: 'x' } }, UP],
      /step 1 \(repo_fork\).*label/s,
    ],
    [
      'no tool',
      [FORK, { tool: 'repo_start', input: {} }],
      /step 2 \(repo_start\): there is no such tool/,
    ],
    ['no change at all', [{ tool: 'repo_list', input: {} }], /no step of the list changes/],
    [
      'an app given as a machine',
      [FORK, { tool: 'backup_run', input: { machine: 'shop' } }],
      /is a repository, on the machine prod\./,
    ],
    [
      'a delete first',
      [{ tool: 'repo_delete', input: { ref: 'shop:try' } }, FORK],
      /call the tool itself/,
    ],
    [
      'a shorter time for backups',
      [FORK, { tool: 'backup_purge', input: {} }],
      /step 2 \(backup_purge\)/,
    ],
  ])('sends %s back to the model, and the person sees nothing of it', async (_case, steps, why) => {
    const { talk, shown } = await ask(steps, says('Sorry.'));
    expect(shown).toBeUndefined();
    expect(talk.heardByModel()).toMatch(why);
    expect(lines()).toEqual([]);
  });
});

describe('Start', () => {
  const start = async (
    typed: Record<string, string>[] = [],
    taps: (string | null)[] = ['passkey', null]
  ) => {
    const { talk, shown } = await ask([FORK, UP], says('Done.'));
    return await talk.send(shown as never, typed, undefined, taps);
  };

  it('starts nothing where a step that needs the passkey came without one', async () => {
    ran.step.mockImplementation(forks);
    const { answer } = await start([], [null, null]);
    expect(answer).toContain('needs a fresh re-authentication');
    expect(answer).toContain('another step of the list cannot run');
    expect(lines()).toEqual([]);
  });

  it('runs exactly these commands, in order', async () => {
    ran.step.mockImplementation(forks);
    const { events, answer } = await start();
    expect(answer).not.toContain('refused');
    expect(lines()).toEqual(['repo fork shop --tag try', 'repo up shop:try']);
    expect(JSON.stringify(events)).not.toContain('refused');
  });

  it('refuses a list of which a value was changed after the check', async () => {
    ran.step.mockImplementation(forks);
    const { answer } = await start([{}, { ref: 'shop' }]);
    expect(answer).toContain('AI_FORM_MISMATCH');
    expect(lines()).toEqual([]);
  });

  it('runs nothing where the name was taken in the meantime, also not the step on that name', async () => {
    ran.step.mockImplementation(forks);
    const { talk, shown } = await ask([FORK, UP], says('Done.'));
    world.shop = { ...SHOP, tags: { ...SHOP.tags, try: { ...COPY, repositoryGuid: guid(7) } } };
    const { answer } = await talk.send(shown as never, [], undefined, ['passkey', null]);
    expect(answer).toContain('the name shop:try is in use');
    expect(answer).toContain('another step of the list cannot run');
    expect(lines()).toEqual([]);
  });

  it('stops at the first failure, and does not run the next step on an older thing of the same name', async () => {
    // The fork fails, and by the time of the second step something else has that name.
    ran.step.mockImplementation(async (line, args) => {
      await forks(line, args);
      return !line.startsWith('repo fork');
    });
    const { events } = await start();
    expect(lines()).toEqual(['repo fork shop --tag try']);
    expect(JSON.stringify(events)).toContain('before it did not succeed');
  });
});

describe('the way to the list', () => {
  const up = (more?: boolean) =>
    calls(`u${String(more)}`, 'repo_up', {
      ref: 'shop:x',
      ...(more === undefined ? {} : { more_changes: more }),
    });
  const down = calls('d1', 'repo_fork', { ref: 'shop:x', tag: 'y', more_changes: false });
  const COPIES = { ...SHOP, tags: { ...SHOP.tags, x: COPY } };
  const talkOf = async (text: string, ...steps: ReturnType<typeof says>[]) => {
    world.shop = COPIES;
    ran.step.mockResolvedValue(true);
    const one = conversation(steps, served);
    const events = await one.say(text);
    return { one, events, shown: formOf(events) as Shown | undefined };
  };
  const talk = (...steps: ReturnType<typeof says>[]) =>
    talkOf('start shop:x and copy it as y', ...steps);

  it('runs a single change at once, without the question in its command', async () => {
    const { events } = await talk(up(false), says('Done.'));
    expect(lines()).toEqual(['repo up shop:x']);
    expect(events).toContainEqual(expect.objectContaining({ commandLine: 'rdc repo up shop:x' }));
  });

  it('runs nothing where more changes follow, and asks for the list', async () => {
    const { one } = await talk(up(true), says('Fine.'));
    expect(lines()).toEqual([]);
    expect(one.heardByModel()).toContain('AI_LIST_FIRST');
  });

  it('takes a list of one step, so that a model sent here with a single change is not sent back', async () => {
    const steps = [{ tool: 'repo_up', input: { ref: 'shop:x' } }];
    const { shown } = await talk(up(true), calls('l1', LIST, { steps }));
    expect(shown?.form.commands).toHaveLength(1);
  });

  it('holds a second change that no list covers, and takes a list of what is left', async () => {
    const rest = { steps: [{ tool: 'repo_fork', input: { ref: 'shop:x', tag: 'y' } }] };
    const { one, shown } = await talk(up(), down, calls('l1', LIST, rest));
    expect(lines()).toEqual(['repo up shop:x']);
    expect(one.heardByModel()).toContain('AI_LIST_FIRST');
    expect(shown?.form.commands.map(({ pathKey }) => pathKey)).toEqual(['repo fork']);
  });

  it('takes the field of a step as the tool spells it, and tells the model later what stood in the way', async () => {
    const steps = [
      { tool: 'backup_snapshot', input: { repo_ref: 'shop:x', more_changes: true } },
      { tool: 'repo_fork', input: { ref: 'shop', tag: 'x' } },
    ];
    const { shown } = await talk(calls('l1', LIST, { steps }));
    expect(shown?.form.commands[0]?.values).toEqual({ 'repo-ref': 'shop:x' });
    expect(shown?.form.intro).toMatch(/Cannot start.*step 2: the name shop:x is in use on prod/);
  });

  it('masks in a later step each field that can hold a secret', async () => {
    const steps = [
      { tool: 'repo_fork', input: { ref: 'shop:x', tag: 'y' } },
      { tool: 'repo_delete', input: { ref: 'shop:x' } },
      { tool: 'provider_add', input: { name: 'cloud', token_env: 'HCLOUD_S3NTINEL' } },
    ];
    const { events, shown } = await talk(calls('l1', LIST, { steps }));
    expect(shown?.form.intro).toContain(
      `run: repo_delete {"ref":"shop:x"}, then provider_add {"name":"cloud","token_env":"${MASKED}"}`
    );
    expect(JSON.stringify(events)).not.toContain('S3NTINEL');
  });

  it('ends before a delete, which gets its own card after the list has run', async () => {
    const gone = { tool: 'repo_delete', input: { ref: 'shop:x' } };
    const copy = { tool: 'repo_fork', input: { ref: 'shop:x', tag: 'y' } };
    const remove = calls('g1', 'repo_delete', { ref: 'shop:x' });
    const { one, shown } = await talk(calls('l1', LIST, { steps: [copy, gone] }), remove);
    expect(shown?.form.commands.map(({ pathKey }) => pathKey)).toEqual(['repo fork']);
    expect(shown?.form.intro).toContain('to be called itself once the list has run: repo_delete');
    const { events } = await one.send(shown as never, []);
    expect(lines()).toEqual(['repo fork shop:x --tag y']);
    expect(one.heardByModel()).toContain('make them now');
    expect(events).toContainEqual(
      expect.objectContaining({ type: 'approval_required', name: 'repo_delete' })
    );
  });

  it('lets no delete run ahead of a change that was sent to the list before it', async () => {
    const gone = (id: string) => calls(id, 'repo_delete', { ref: 'shop:x' });
    const steps = [{ tool: 'repo_up', input: { ref: 'shop:x' } }];
    const early = await talk(up(true), gone('g1'), calls('l1', LIST, { steps }));
    expect(early.one.heardByModel()).toContain('may come only after it');
    expect(early.events.some(({ type }) => type === 'approval_required')).toBe(false);
    expect(early.shown?.form.commands).toHaveLength(1);
    // Without a change that waits, it is asked for at once.
    const { events } = await talk(gone('g2'));
    expect(events).toContainEqual(expect.objectContaining({ type: 'approval_required' }));
  });

  it('sends a list back once that lost the command it was held back for', async () => {
    const steps = [{ tool: 'repo_down', input: { ref: 'shop:x' } }];
    const { one, shown } = await talk(up(true), calls('l1', LIST, { steps }), says('Later.'));
    expect(one.heardByModel()).toContain('repo_up was called before this list and is not on it');
    expect(shown).toBeUndefined();
    // The same list again is what the model means: the person sees what is on it.
    const again = await talk(up(true), calls('l1', LIST, { steps }), calls('l2', LIST, { steps }));
    expect(again.shown?.form.commands).toHaveLength(1);
  });

  it('tells the person of an app they named and no step is about, and the model that they know', async () => {
    const copy = { tool: 'repo_down', input: { ref: 'shop:x' } };
    const own = { tool: 'repo_up', input: { ref: 'shop' } };
    const text = 'Start shop, and stop shop:x.';
    const all = await talkOf(text, calls('l1', LIST, { steps: [copy, own] }));
    expect(all.shown?.list).not.toHaveProperty('unused');
    const less = await talkOf(text, calls('l1', LIST, { steps: [copy] }));
    expect(less.shown?.list).toMatchObject({ unused: ['shop'], blocked: [] });
    expect(less.shown?.form.intro).toContain('shop was named, and no step is about it');
  });

  it('counts no refused call and no read, and lets a delete pass to its own card', async () => {
    const wrong = calls('w1', 'repo_up', { ref: 'shop:x', bogus: 1 });
    const read = calls('r1', 'repo_list', {});
    const gone = calls('g1', 'repo_delete', { ref: 'shop:x' });
    const { events } = await talk(wrong, read, up(), gone);
    expect(lines()).toEqual(['repo up shop:x']);
    expect(events).toContainEqual(
      expect.objectContaining({ type: 'approval_required', name: 'repo_delete' })
    );
  });
});

it('asks its question on the tools that a list can hold, and on no other', () => {
  const fieldsOf = (name: string) => {
    const tool = listProxyTools().find((one) => one.name === name);
    if (!tool) throw new Error(`no ${name}`);
    const schema = askingForMore(tool, chatSchemaOf(tool));
    return {
      has: Object.hasOwn(schema.properties ?? {}, 'more_changes'),
      required: schema.required ?? [],
    };
  };
  for (const name of ['repo_up', 'repo_fork', 'machine_setup']) {
    expect(fieldsOf(name), name).toMatchObject({ has: true });
    expect(fieldsOf(name).required, name).toContain('more_changes');
  }
  for (const name of ['repo_list', 'repo_delete']) {
    expect(fieldsOf(name), name).toMatchObject({ has: false });
  }
  // A hosted connection has no page to show a list on: its tools are the registry's, without the question.
  expect(JSON.stringify(listProxyTools())).not.toContain('more_changes');
});

it('offers neither the list nor its question where the chat has no list', async () => {
  const offered = async (world: { list?: boolean; oldPage?: boolean }) => {
    const talk = conversation([says('Hello.')], served, world);
    await talk.say('hello');
    return [talk.offered().includes(`"${LIST}"`), talk.offered().includes('more_changes')];
  };
  expect(await offered({})).toEqual([true, true]);
  expect(await offered({ list: false })).toEqual([false, false]);
  // A page that was open before the update could not show one.
  expect(await offered({ oldPage: true })).toEqual([false, false]);
});
