/**
 * The questions of a blueprint as fields of the form card (BP34 of agent/plans/PLAN-chat-app-installs.md): a card carries
 * what a command has in the contract, and "the title of the site" is no option of `blueprint install`.
 *
 * An ordinary question is the field `answer-<id>`, a secret one `secret-<id>`. That name alone makes it secret
 * ({@link isSensitiveParam}), because not every reader knows the blueprint: the summary that the account server judges is
 * masked by whoever made the page, and a field the contract does not have would stand there in clear text.
 *
 * The questions come from the packages built into rdc, never from what a model or an image says.
 */
import { type BlueprintAsk } from '../blueprint/index.js';
import { ANSWER_PREFIX, SECRET_PREFIX } from '../cli-contract/ask-names.js';
import type { ContractOption } from '../cli-contract/types.js';
import type { AskFormInput, FormCommandEntry } from './form-base.js';
import type { AiFormLayout } from './form-layout.js';

export { ANSWER_PREFIX, SECRET_PREFIX };

/** The one command whose fields depend on a value of the form. */
export const INSTALL_PATH = 'blueprint install';
/** The field that says which blueprint; its questions follow from it. */
export const APP_FIELD = 'app';

/** A shorter secret stands in ordinary words by chance, so no output could be cleaned of it. */
export const ASK_SECRET_MIN = 8;
/** One line of a settings file. */
const ASK_VALUE_MAX = 1000;
const NO_LINE = /[\p{Cc}\u2028\u2029\ufeff]/u;

/** The questions of an app that is offered; undefined for every other word. */
export type AsksOf = (app: string) => readonly FormAsk[] | undefined;

/** A question on a form: one of an app, or one that every install asks, which can say what to know before the answer. */
export interface FormAsk extends BlueprintAsk {
  /** Each a sentence of its own, shown in small words under the question. */
  hints?: readonly string[];
}

export const askFieldName = ({ id, secret }: BlueprintAsk): string =>
  `${secret ? SECRET_PREFIX : ANSWER_PREFIX}${id}`;

/** A question as a form carries it: the field it fills, and what the card says and offers. */
interface AskedField {
  field: string;
  label: string;
  choices?: readonly string[];
  default?: string;
}

/** A question as the option that the form reads. Its name says whether it is secret. */
function optionOf({ field, label, choices, default: start }: AskedField): ContractOption {
  const isSecret = field.startsWith(SECRET_PREFIX);
  return {
    // The shape of an option, for the form alone: no command takes it. The answers go to the install in an option of
    // its own, and a secret one beside the command (packages/cli/src/services/serve/form-install.ts).
    flags: `--${field} <value>`,
    long: field,
    valueTaking: true,
    variadic: false,
    mandatory: start === undefined,
    // A secret has no value to start from, whatever a manifest says.
    defaultValue: isSecret ? null : (start ?? null),
    label,
    descriptionKey: null,
    tier: 'common',
    ...(choices ? { choices: [...choices] } : {}),
    ...(isSecret ? { sensitive: true } : {}),
  };
}

const askedField = (ask: BlueprintAsk): AskedField => ({ ...ask, field: askFieldName(ask) });

/**
 * The commands as the page reads them for one asked form: the contract's, and behind the options of an install the
 * questions the layout brought along. The page knows no blueprint itself.
 */
export function entryOfLayout<E extends FormCommandEntry>(
  { asks = [] }: { asks?: readonly AskedField[] },
  entryOf: (pathKey: string) => E | undefined
): (pathKey: string) => E | undefined {
  if (asks.length === 0) return entryOf;
  return (pathKey) => {
    const entry = entryOf(pathKey);
    if (!entry || pathKey !== INSTALL_PATH) return entry;
    return { ...entry, options: [...entry.options, ...asks.map(optionOf)] };
  };
}

const installsOf = ({ commands }: Pick<AskFormInput, 'commands'>) =>
  commands.filter(({ pathKey }) => pathKey === INSTALL_PATH);

/** The app an install of a form names, as text. */
export function appOf(form: Pick<AskFormInput, 'commands'>): string {
  const app = installsOf(form)[0]?.values?.[APP_FIELD];
  return typeof app === 'string' ? app : '';
}

/**
 * The commands as one form reads them: the contract's, and behind the options of an install the questions of the app that
 * this form names. A form has one install at most ({@link installProblems}); one with two has no questions at all, so that
 * the second app is never judged by those of the first.
 */
export function entryOfForm<E extends FormCommandEntry>(
  form: Pick<AskFormInput, 'commands'>,
  entryOf: (pathKey: string) => E | undefined,
  asksOf: AsksOf
): (pathKey: string) => E | undefined {
  const asks = (installsOf(form).length === 1 ? asksOf(appOf(form)) : undefined) ?? [];
  return (pathKey) => {
    const entry = entryOf(pathKey);
    if (!entry || pathKey !== INSTALL_PATH || asks.length === 0) return entry;
    return {
      ...entry,
      options: [...entry.options, ...asks.map((ask) => optionOf(askedField(ask)))],
    };
  };
}

type LayoutAsk = NonNullable<AiFormLayout['asks']>[number];

/** What the layout of a form carries of the questions, or nothing for a form without an install. */
export function layoutAsks(
  form: Pick<AskFormInput, 'commands'>,
  asksOf: AsksOf
): { asks?: LayoutAsk[] } {
  const asks = asksOf(appOf(form)) ?? [];
  if (asks.length === 0) return {};
  return {
    asks: asks.map((ask) => ({
      field: askFieldName(ask),
      label: ask.label,
      ...(ask.hints?.length ? { hints: [...ask.hints] } : {}),
      ...(ask.choices ? { choices: ask.choices } : {}),
      // A secret has no value to start from, whatever a manifest says.
      ...(ask.default !== undefined && !ask.secret ? { default: ask.default } : {}),
    })),
  };
}

/** Why the answers a form carries already cannot stand; the words never hold a value. */
export function answerProblems(form: Pick<AskFormInput, 'commands'>, asksOf: AsksOf): string[] {
  const values = installsOf(form)[0]?.values ?? {};
  return (asksOf(appOf(form)) ?? []).flatMap((ask) => {
    const value = values[askFieldName(ask)];
    if (value === undefined || value === '') return [];
    const problem = askValueProblem(ask, String(value));
    return problem ? [problem] : [];
  });
}

/** A problem with a field that only a named app has: `answer-<id>` or `secret-<id>`. */
const isAboutAsk = (problem: string): boolean =>
  problem.includes(` ${ANSWER_PREFIX}`) || problem.includes(` ${SECRET_PREFIX}`);

/**
 * The problems of a form in the order that helps: as long as it is open which app is meant, that comes first, and nothing
 * is said of the fields that would follow from it. A small model otherwise looks for another command.
 */
export const askedProblems = (
  install: readonly string[],
  contract: readonly string[]
): string[] => [
  ...install,
  ...(install.length > 0 ? contract.filter((problem) => !isAboutAsk(problem)) : contract),
];

/** Said in place of a form to a page that is older than these questions: it would draw a secret one as an open field. */
export const OLD_PAGE =
  'this page is older than the questions of the app: ask the person to reload the page, or to run the install in a terminal';

/** Why an install cannot go on a form; `offered` are the words the command takes. */
export function installProblems(
  form: Pick<AskFormInput, 'commands'>,
  asksOf: AsksOf,
  offered: readonly string[]
): string[] {
  const installs = installsOf(form);
  if (installs.length === 0) return [];
  if (installs.length > 1) {
    return [
      `a form carries one install, this one has ${installs.length}: put the other app on a form of its own`,
    ];
  }
  if (asksOf(appOf(form)) !== undefined) return [];
  return [
    offered.length > 0
      ? `${INSTALL_PATH} needs the value ${APP_FIELD}, one of: ${offered.join(', ')}. Its other fields follow from it`
      : `no app is offered for ${INSTALL_PATH}`,
  ];
}

/** Why a value cannot answer a question, in words that never hold the value; undefined when it can. */
export function askValueProblem(ask: BlueprintAsk, value: string): string | undefined {
  const about = `The answer to "${ask.label}"`;
  if (NO_LINE.test(value)) return `${about} is one line without control characters.`;
  if (value.length > ASK_VALUE_MAX) return `${about} has at most ${ASK_VALUE_MAX} characters.`;
  if (ask.secret && value.length < ASK_SECRET_MIN) {
    return `${about} is a secret and has at least ${ASK_SECRET_MIN} characters.`;
  }
  return ask.choices && !ask.choices.includes(value)
    ? `${about} is one of: ${ask.choices.join(', ')}.`
    : undefined;
}
