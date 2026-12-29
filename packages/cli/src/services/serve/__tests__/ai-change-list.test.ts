/**
 * The list of changes (operator, 2026-12-28: "One checked list"): every step is checked before the first one runs, what
 * stands in the way is told to the person, and Start runs exactly what was checked. Driven through the real routes,
 * approvals and guards; only the run of a command is a stand-in, which writes to the run's config as the command does.
 */
import { AI_CHANGE_LIST_TOOL as LIST } from '@rediacc/shared/ai/change-list';
import type { RdcConfig } from '@rediacc/shared/config-schema';
import type { PolicyDocument } from '@rediacc/shared/policy';
import { afterEach, describe, expect, it, vi } from 'vitest';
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
  form: { kind?: string; commands: { pathKey: string; values?: Record<string, string> }[] };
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
    ['a single change', [FORK, { tool: 'repo_list', input: {} }], /two or more changes/],
    [
      'a delete',
      [FORK, { tool: 'repo_delete', input: { ref: 'shop:try' } }],
      /step 2 \(repo_delete\)/,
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

it('is no tool of a chat that does not offer it', async () => {
  const { buildFormTool } = await import('../../ai/form-tool.js');
  expect(Object.keys(buildFormTool({} as never))).toEqual(['ask_form']);
});
