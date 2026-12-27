/** A form for an install in the command service: its questions come from the packages built in, and only to a page that draws them. */
import { INSTALL_PATH, OLD_PAGE } from '@rediacc/shared/ai/form-asks';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

const TYPED = 'winter-Morning-7!';
/** `blueprint install` as BP7 brings it; every other command stays the contract's. */
const option = (long: string) => ({
  flags: `--${long} <v>`,
  long,
  valueTaking: true,
  variadic: false,
});
vi.mock('@rediacc/shared/cli-contract', async (original) => {
  const real = await original<typeof import('@rediacc/shared/cli-contract')>();
  const install = {
    ...real.getCommand('repo create'),
    pathKey: 'blueprint install',
    positionals: [{ name: 'app', kind: 'text', required: true, variadic: false }],
    options: [option('machine'), option('repo')],
  };
  return {
    ...real,
    getCommand: (path: string) => (path === 'blueprint install' ? install : real.getCommand(path)),
  };
});

const { formBlueprints } = await import('../form-blueprints.js');
const { checkAskForm } = await import('../form-tool.js');
const { uiEventOf } = await import('../ui-tools.js');

const ASKS = [
  { id: 'site_title', label: 'What is the title of the site?', default: 'My site' },
  {
    id: 'smtp',
    label: 'What is the password of the mail account?',
    default: 'never',
    secret: true as const,
  },
];
beforeEach(() => {
  formBlueprints.asksOf = (app) => ({ wordpress: ASKS, 'uptime-kuma': [] })[app];
  formBlueprints.offered = () => ['uptime-kuma', 'wordpress'];
});
afterEach(() => {
  formBlueprints.asksOf = () => undefined;
  formBlueprints.offered = () => [];
});

const ctx = (knowsAsks: boolean) =>
  ({
    principal: {
      orgId: 'o',
      teamId: null,
      userId: 'u',
      userEmail: 'u@example.com',
      orgRole: 'owner',
    },
    config: { version: 1, resources: { machines: { m1: { ip: '192.0.2.1', user: 'u' } } } },
    agentGrant: { allowGrandRepos: false, allowClusterOps: false },
    authorize: () => Promise.resolve({ outcome: 'allow' }),
    ...(knowsAsks ? { knowsAsks } : {}),
  }) as unknown as Parameters<typeof checkAskForm>[0];
const form = (values: Record<string, string>) => ({
  title: 'Install',
  commands: [{ pathKey: INSTALL_PATH, values: { machine: 'm1', ...values } }],
});
/** The problems that these questions make; the policy of a planted command is not what is looked at here. */
const problemsOf = async (values: Record<string, string>, knowsAsks = true) =>
  (await checkAskForm(ctx(knowsAsks), form(values), new Set([INSTALL_PATH]))).join('\n');

it('gives an old page no form with questions, but a sentence with the way on', async () => {
  expect(await problemsOf({ app: 'wordpress' }, false)).toContain(OLD_PAGE);
  expect(await problemsOf({ app: 'wordpress' }, true)).not.toContain(OLD_PAGE);
  // Every install asks who will use the app, so an old page gets none.
  expect(await problemsOf({ app: 'uptime-kuma' }, false)).toContain(OLD_PAGE);
});

it('refuses an install without a known app, and names the words that exist', async () => {
  for (const values of [{}, { app: 'confluence' }] as Record<string, string>[]) {
    expect(await problemsOf(values)).toContain('one of: uptime-kuma, wordpress');
  }
});

it('refuses a secret from the model under both names, and never repeats it', async () => {
  for (const field of ['secret-smtp', 'answer-smtp']) {
    const problems = await problemsOf({ app: 'wordpress', [field]: TYPED });
    expect(problems).toContain(field);
    expect(problems).not.toContain(TYPED);
  }
});

it('hands the page each question with its words, and no value for a secret one', () => {
  const event = uiEventOf(
    {
      toolCallId: 't',
      toolName: 'ask_form',
      input: form({ app: 'wordpress' }),
      output: { status: 'form_shown' },
    } as never,
    ...([undefined, () => 'token'] as never[])
  );
  const { layout } = event as unknown as {
    layout: { sections: { fields: string[] }[]; asks: object[] };
  };
  expect(layout.sections[0]?.fields.slice(-3)).toEqual([
    ...['answer-site_title', 'secret-smtp', 'answer-reach'],
  ]);
  expect(layout.asks).toEqual([
    { field: 'answer-site_title', label: ASKS[0]?.label, default: 'My site' },
    { field: 'secret-smtp', label: ASKS[1]?.label },
    expect.objectContaining({
      // The package of WordPress proposes everybody, which only the person chooses: nothing is chosen already.
      ...{ field: 'answer-reach', label: 'Who will use this app?' },
      choices: expect.arrayContaining(['Everybody on the internet']),
      hints: [expect.stringContaining('nobody can reach the app')],
    }),
  ]);
});
