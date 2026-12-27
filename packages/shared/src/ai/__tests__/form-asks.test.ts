/**
 * The questions of a blueprint as fields of the form card (BP34 of agent/plans/PLAN-chat-app-installs.md). What must hold
 * first: a secret question is masked by its NAME, for every reader, also one that has never heard of the blueprint.
 */

import { describe, expect, it } from 'vitest';
import type { StepKey } from '../../advisory/index.js';
import { CLI_CONTRACT } from '../../cli-contract/index.js';
import type { ContractCommand } from '../../cli-contract/types.js';
import {
  type AskFormInput,
  formInputProblems,
  formLayoutOf,
  isSecretField,
  maskedFormCommand,
} from '../form.js';
import {
  ANSWER_PREFIX,
  ASK_SECRET_MIN,
  askedProblems,
  askFieldName,
  askValueProblem,
  entryOfForm,
  entryOfLayout,
  INSTALL_PATH,
  installProblems,
  layoutAsks,
  SECRET_PREFIX,
} from '../form-asks.js';
import { AiFormLayoutSchema } from '../form-layout.js';
import { AI_SEALED_ROUTES, aiSummaryOf } from '../sealed-relay.js';

const TYPED = 'winter-Morning-7!';
const STEP_KEY = { key: new Uint8Array(32).fill(7), configId: 'c', configKeyVersion: 1 } as StepKey;
const option = (long: string) => ({
  flags: `--${long} <v>`,
  long,
  valueTaking: true,
  variadic: false,
});
/** `blueprint install` as BP7 will have it: the contract knows none of the questions. */
const INSTALL = {
  pathKey: INSTALL_PATH,
  proxyCapable: true,
  positionals: [{ name: 'app', kind: 'text', required: true, variadic: false }],
  options: [option('machine'), option('repo')],
  machineOption: 'machine',
} as unknown as ContractCommand;
const contract = (pathKey: string) => (pathKey === INSTALL_PATH ? INSTALL : undefined);

const ASKS = [
  { id: 'site_title', label: 'What is the title of the site?', default: 'My site' },
  { id: 'size', label: 'How many people?', choices: ['few', 'many'] },
  { id: 'smtp', label: 'What is the password of the mail account?', secret: true as const },
];
const asksOf = (app: string) => (app === 'wordpress' ? ASKS : undefined);
const form = (
  values: Record<string, string>,
  more: AskFormInput['commands'] = []
): AskFormInput => ({
  title: 'Install',
  commands: [{ pathKey: INSTALL_PATH, values }, ...more],
});
const good = form({ app: 'wordpress', machine: 'm1' });
const entryOf = entryOfForm(good, contract, asksOf);

describe('a secret question', () => {
  it('is secret by its name alone, on any command and for a reader without the blueprint', () => {
    for (const entry of [INSTALL, undefined, entryOf(INSTALL_PATH)]) {
      expect(isSecretField(entry, 'secret-smtp')).toBe(true);
      // A counting word takes a name out of the usual rule for secret names; not here.
      expect(isSecretField(entry, 'secret-token_count')).toBe(true);
      expect(isSecretField(entry, 'answer-site_title')).toBe(false);
      const masked = maskedFormCommand(entry, {
        params: { 'secret-smtp': TYPED },
        positionals: {},
      });
      expect(JSON.stringify(masked)).not.toContain(TYPED);
    }
  });

  it('is not in the summary that leaves the page, even when the page put the value into the command', async () => {
    const body = {
      conversationId: 'c',
      toolCallId: 't',
      formToken: 'f',
      commands: [
        {
          pathKey: INSTALL_PATH,
          params: { 'secret-smtp': TYPED, machine: 'm1' },
          positionals: { app: 'wordpress' },
        },
      ],
    };
    for (const reader of [contract, () => undefined, entryOf]) {
      const summary = await aiSummaryOf(AI_SEALED_ROUTES.form, body, reader, STEP_KEY);
      expect(JSON.stringify(summary)).not.toContain(TYPED);
    }
    // What the person approves is one for one app and one set of answers.
    const digest = async (params: object, app = 'wordpress') =>
      JSON.stringify(
        await aiSummaryOf(
          AI_SEALED_ROUTES.form,
          { ...body, commands: [{ pathKey: INSTALL_PATH, params, positionals: { app } }] },
          contract,
          STEP_KEY
        )
      );
    const one = await digest({ 'answer-site_title': 'A' });
    expect(await digest({ 'answer-site_title': 'B' })).not.toBe(one);
    expect(await digest({ 'answer-site_title': 'A' }, 'nextcloud')).not.toBe(one);
  });

  it('is never prefilled by the model', () => {
    const asked = form({ app: 'wordpress', 'secret-smtp': TYPED });
    const problems = formInputProblems(asked, entryOfForm(asked, contract, asksOf));
    expect(problems.join()).toContain('secret-smtp');
    expect(problems.join()).not.toContain(TYPED);
  });

  it('is refused under the open name, and the refusal does not repeat the value', () => {
    const asked = form({ app: 'wordpress', 'answer-smtp': TYPED });
    const problems = formInputProblems(asked, entryOfForm(asked, contract, asksOf));
    expect(problems.join()).toContain('answer-smtp');
    expect(problems.join()).not.toContain(TYPED);
  });
});

describe('the fields of an install', () => {
  it('stand behind those of the command, in the order of the questions', () => {
    expect(formLayoutOf(good, entryOf).sections[0]?.fields).toEqual([
      ...['app', 'machine', 'repo'],
      ...['answer-site_title', 'answer-size', 'secret-smtp'],
    ]);
  });

  it('takes a value of a choice and refuses another, and a question that nobody asks', () => {
    const problemsOf = (values: Record<string, string>) => {
      const asked = form({ app: 'wordpress', ...values });
      return formInputProblems(asked, entryOfForm(asked, contract, asksOf));
    };
    expect(problemsOf({ 'answer-size': 'few' })).toEqual([]);
    expect(problemsOf({ 'answer-size': 'huge' }).join()).toContain('few, many');
    expect(problemsOf({ 'answer-color': 'red' }).join()).toContain('answer-color');
  });

  it('leaves every other command as the contract has it', () => {
    const other = { ...INSTALL, pathKey: 'machine add' } as ContractCommand;
    expect(entryOfForm(good, () => other, asksOf)('machine add')).toBe(other);
  });
});

describe('the questions a layout brought along', () => {
  const ASKED = [
    { field: 'answer-title', label: 'Title?', default: 'My site' },
    { field: 'answer-kind', label: 'Kind?', choices: ['a', 'b'] },
    { field: 'secret-mail', label: 'Password?', default: 'never' },
  ];
  const read = entryOfLayout({ asks: ASKED }, contract)(INSTALL_PATH);
  const optionOf = (long: string) => read?.options.find((option) => option.long === long);

  it('are options with their words, choices and start value, and a secret one has none', () => {
    expect(optionOf('answer-title')).toMatchObject({
      ...{ label: 'Title?', defaultValue: 'My site', mandatory: false, tier: 'common' },
    });
    expect(optionOf('answer-kind')).toMatchObject({ choices: ['a', 'b'], mandatory: true });
    expect(optionOf('secret-mail')).toMatchObject({ sensitive: true, defaultValue: null });
    expect(optionOf('answer-title')).not.toHaveProperty('sensitive');
  });

  it('change no other command, and nothing where the layout has none', () => {
    const other = { pathKey: 'machine add' } as never;
    expect(entryOfLayout({ asks: ASKED }, () => other)('machine add')).toBe(other);
    expect(entryOfLayout({}, contract)).toBe(contract);
  });
});

it('a form with two installs has the questions of neither app', () => {
  const [install] = good.commands;
  const two = { ...good, commands: [install, install] } as typeof good;
  const names = (form: typeof good) =>
    entryOfForm(form, contract, asksOf)(INSTALL_PATH)?.options.map(({ long }) => long) ?? [];
  expect(names(good).some((name) => name.startsWith('answer-'))).toBe(true);
  expect(names(two).some((name) => /^(?:answer|secret)-/.test(name))).toBe(false);
});

it('the hints of a question reach the layout, each a sentence, and a label is short', () => {
  const layoutOf = (ask: object) =>
    layoutAsks(good, () => [{ id: 'reach', label: 'Who?', ...ask }]).asks ?? [];
  const isLayout = (asks: object[]) =>
    AiFormLayoutSchema.shape.asks.safeParse(JSON.parse(JSON.stringify(asks))).success;
  const hinted = layoutOf({ hints: ['No git.', 'No phones.'] });
  expect(hinted).toEqual([
    { field: 'answer-reach', label: 'Who?', hints: ['No git.', 'No phones.'] },
  ]);
  expect(isLayout(hinted)).toBe(true);
  expect(layoutOf({})[0]).not.toHaveProperty('hints');
  // 120 is also the most a question of a package may have (blueprint/manifest.ts).
  expect(isLayout(layoutOf({ label: 'x'.repeat(120) }))).toBe(true);
  expect(isLayout(layoutOf({ label: 'x'.repeat(121) }))).toBe(false);
});

describe('an install that cannot go on a form', () => {
  it('says first that the app is missing, and nothing of the fields that would follow from it', () => {
    const contract = [
      'command 1 (blueprint install) has no field answer-domain; its fields: app, machine',
      'command 1 (blueprint install) has no field colour; its fields: app, machine',
    ];
    expect(askedProblems(['needs the value app'], contract)).toEqual([
      'needs the value app',
      contract[1],
    ]);
    expect(askedProblems([], contract)).toEqual(contract);
  });

  const names = ['nextcloud', 'wordpress'];
  it.each([
    ['without an app', form({ machine: 'm1' })],
    ['with an app nobody has', form({ app: 'confluence' })],
    [
      'twice on one card',
      form({ app: 'wordpress' }, [{ pathKey: INSTALL_PATH, values: { app: 'wordpress' } }]),
    ],
  ])('is refused %s, with a way on', (_, asked) => {
    const problems = installProblems(asked, asksOf, names);
    expect(problems).toHaveLength(1);
    expect(problems[0]).toMatch(/nextcloud, wordpress|one install/);
  });
  it('is fine with one app that is there, and says nothing of a form without an install', () => {
    expect(installProblems(good, asksOf, names)).toEqual([]);
    expect(installProblems({ commands: [{ pathKey: 'machine add' }] }, asksOf, names)).toEqual([]);
  });
});

describe('what a value may be', () => {
  const [open, , secret] = ASKS as [(typeof ASKS)[0], (typeof ASKS)[1], (typeof ASKS)[2]];
  it.each(['a\nb', 'a\rb', 'a\0b', 'a\u001bb', 'a\u2028b'])(
    'refuses %j, and names the question only',
    (value) => {
      for (const ask of [open, secret]) {
        const problem = askValueProblem(ask, `${TYPED}${value}`);
        expect(problem).toContain(ask.label);
        expect(problem).not.toContain(TYPED);
      }
    }
  );
  it('takes signs that a shell or compose would read, unchanged', () => {
    for (const value of [`a$b'c"d#e\\f`, 'häßlich ğü 日本'])
      expect(askValueProblem(secret, value.padEnd(9, 'x'))).toBeUndefined();
  });
  it('refuses a secret that is too short to be found in an output, and one without end', () => {
    expect(askValueProblem(secret, 'x'.repeat(ASK_SECRET_MIN - 1))).toContain(
      String(ASK_SECRET_MIN)
    );
    expect(askValueProblem(open, 'x')).toBeUndefined();
    expect(askValueProblem(secret, 'x'.repeat(5000))).toBeDefined();
  });
});

it('no option of any command begins like a question', () => {
  const taken = CLI_CONTRACT.commands.flatMap((c) => [
    ...c.options.map((o) => o.long),
    ...c.positionals.map((p) => p.name),
  ]);
  expect(taken.filter((n) => n.startsWith(ANSWER_PREFIX) || n.startsWith(SECRET_PREFIX))).toEqual(
    []
  );
  expect(ASKS.map(askFieldName)).toEqual(['answer-site_title', 'answer-size', 'secret-smtp']);
});
