/**
 * The check of several lines without an assistant (one box: pasted commands, the steps of a recipe): it asks what each
 * line is asked when it runs, on the config as the lines before it would leave it, and approves nothing.
 */
import { AI_TYPED_LIST_MAX, AiListCheckSchema } from '@rediacc/shared/ai/change-list';
import type { RdcConfig } from '@rediacc/shared/config-schema';
import type { PolicyDocument } from '@rediacc/shared/policy';
import { describe, expect, it } from 'vitest';
import { checkCommands } from '../../ai/change-list.js';
import type { SessionPrincipal } from '../sessions.js';
import { CONFIG, conversation } from './form-conversation.js';

const PERSON: SessionPrincipal = {
  ...{ orgId: 'org-1', teamId: null, userId: 'user-owner' },
  ...{ userEmail: 'owner@example.com', orgRole: 'owner' },
};

const guid = (n: number) => `00000000-0000-4000-8000-00000000000${n}`;
const withShop = (policy: unknown = CONFIG.policy): RdcConfig => ({
  ...structuredClone(CONFIG),
  policy: policy as PolicyDocument,
  resources: {
    ...structuredClone(CONFIG.resources),
    repositories: {
      shop: {
        ...{ grand: 'latest', placement: { machine: 'prod' } },
        tags: { latest: { repositoryGuid: guid(1) } },
      },
    },
  } as RdcConfig['resources'],
});
const line = (pathKey: string, positionals: object, params: object = {}) => ({
  ...{ pathKey, positionals: { ...positionals }, params: { ...params } },
});
const FORK = line('repo fork', { ref: 'shop' }, { tag: 'try' });

/** The answer of the route, in a world without any assistant. */
async function check(commands: object[], config = withShop()) {
  const { post } = conversation([], () => structuredClone(config), { ai: false });
  return JSON.parse(await post('/v1/ai/list/check', { commands })) as unknown;
}

describe('the check of typed lines', () => {
  it('works where no assistant is set up, and knows what an earlier line makes', async () => {
    const answer = await check([FORK, line('repo up', { ref: 'shop:try' })]);
    expect(AiListCheckSchema.parse(answer)).toEqual({
      problems: [],
      list: { blocked: [], notes: [{ command: 1, kind: 'no-domain', machine: 'prod' }] },
    });
    // Without the first line the second one names nothing.
    expect(await check([line('repo up', { ref: 'shop:try' })])).toMatchObject({
      problems: [{ command: 0 }],
    });
  });

  it('takes a read, and a delete, which asks for its name when it runs', async () => {
    const lines = [line('repo list', {}), line('repo delete', { ref: 'shop' })];
    const open = { version: 1, defaults: { commands: { allow: ['*'] }, allowGrandRepos: true } };
    const free = { problems: [], list: { blocked: [] } };
    expect(await check(lines, withShop(open))).toMatchObject(free);
    // Where the organization closes its originals, the line says so before anything ran.
    const closed = { list: { blocked: [{ command: 1, kind: 'policy' }] } };
    expect(await check(lines)).toMatchObject(closed);
  });

  it('reports a line that a rule stops, and not the lines behind it for its sake', async () => {
    const deny = (rule: string) =>
      withShop({ version: 1, defaults: { commands: { allow: ['*'], deny: [rule] } } });
    const up = (ref: string) => line('repo up', { ref });
    // The app is still there, since its delete will not run; the copy is not, which the first line has said already.
    const cases: [object[], RdcConfig][] = [
      [[line('repo delete', { ref: 'shop' }), up('shop')], deny('repo delete')],
      [[FORK, up('shop:try')], deny('repo fork')],
    ];
    for (const [lines, config] of cases) {
      const { problems, list } = AiListCheckSchema.parse(await check(lines, config));
      expect(problems).toEqual([]);
      expect(list.blocked.map(({ command }) => command)).toContain(0);
    }
    // One that no line makes stays a problem.
    const gone = await check([FORK, up('shop:other')], deny('repo fork'));
    expect(gone).toMatchObject({ problems: [{ command: 1 }] });
  });

  it('names a line that is none, a rule of the organization, and a name in use, each at its line', async () => {
    const rule = { version: 1, defaults: { commands: { allow: ['*'], deny: ['repo down'] } } };
    const lines = [
      line('repo start', {}),
      line('repo down', { ref: 'shop' }),
      line('machine add', { name: 'prod' }, { ip: '10.1.1.9', user: 'root' }),
      line('repo up', { ref: 'shop' }, { bogus: 'x' }),
    ];
    const answer = AiListCheckSchema.parse(await check(lines, withShop(rule)));
    expect(answer.problems.map(({ command }) => command)).toEqual([0, 3]);
    expect(answer.list.blocked).toMatchObject([
      { command: 1, kind: 'policy' },
      { command: 2, kind: 'taken', name: 'prod' },
    ]);
  });

  it(`refuses no line and more than ${AI_TYPED_LIST_MAX}`, async () => {
    expect(await check([])).toHaveProperty('error');
    expect(await check(Array(AI_TYPED_LIST_MAX + 1).fill(FORK))).toHaveProperty('error');
  });
});

it('sees the whole list of a model too: a backup plan counts with the step that puts it on the machine', async () => {
  const own = { askForOriginals: true, knowsAsks: true } as const;
  const ctx = { principal: PERSON, config: withShop(), ...own };
  const plan = line(
    'backup strategy set',
    { strategy: 'nightly' },
    { cron: '0 2 * * *', destination: 'hosted', machine: 'prod' }
  );
  const wrong = async (...commands: ReturnType<typeof line>[]) =>
    (await checkCommands(ctx, commands)).fix.map(({ command, text }) => `${command}: ${text}`);
  expect((await wrong(plan, FORK)).join()).toMatch(/0: .*changes only the config/);
  expect((await wrong(plan, line('backup schedule', { machine: 'prod' }))).join()).not.toMatch(
    /changes only the config/
  );
});
