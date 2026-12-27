/**
 * The install of an app from a form (BP34 of agent/plans/PLAN-chat-app-installs.md). The card carries the app's
 * questions as fields; the command takes ordinary answers as `--answer id=value`, and secret ones beside itself, in the
 * proof of the request. So no secret stands in the command that a person approves, that is hashed, or that is logged.
 */
import type { AskFormInput } from '@rediacc/shared/ai/form';
import {
  ANSWER_PREFIX,
  APP_FIELD,
  appOf,
  askFieldName,
  askValueProblem,
  entryOfForm,
  INSTALL_PATH,
  SECRET_PREFIX,
} from '@rediacc/shared/ai/form-asks';
import { type ContractCommand, getCommand } from '@rediacc/shared/cli-contract';
import type { AiApprovalCommand } from '@rediacc/shared/cli-contract/wire';
import { formAsksOf } from '../ai/form-blueprints.js';
import { REACH_ID, reachOfAnswer } from '../ai/reach-guidance.js';

/** The option of the install that takes one ordinary answer. */
const ANSWER_OPTION = 'answer';

/** The question who will use the app; its answer goes into an option of its own. */
const REACH_FIELD = `${ANSWER_PREFIX}${REACH_ID}`;

function stateOf(answer: string): string {
  const state = reachOfAnswer(answer);
  // The form was checked against the choices before, so this is a fault and no answer to guess from.
  if (state === undefined)
    throw new Error('The answer to who will use the app is none of the choices.');
  return state;
}

/** The commands of one asked form, the questions of its app among the options of an install. */
export const entriesOfForm = (
  asked: Pick<AskFormInput, 'commands'>
): ((pathKey: string) => ContractCommand | undefined) => entryOfForm(asked, getCommand, formAsksOf);

/** Why a submitted install cannot stand, in words without a value; undefined for one that can and for any other command. */
export function installRefusal(
  asked: Pick<AskFormInput, 'commands'>,
  { pathKey, params, positionals }: AiApprovalCommand,
  typed: ReadonlyMap<string, string>
): string | undefined {
  if (pathKey !== INSTALL_PATH) return undefined;
  const app = appOf(asked);
  // Another app has other questions, which nobody has seen on this form.
  if ((positionals[APP_FIELD] ?? params[APP_FIELD]) !== app) {
    return 'the app of a form cannot be changed: ask for the other app on a form of its own';
  }
  for (const ask of formAsksOf(app) ?? []) {
    const value = typed.get(askFieldName(ask));
    const problem = value === undefined ? undefined : askValueProblem(ask, value);
    if (problem) return problem;
  }
  return undefined;
}

/** A submitted command as it runs: the answers of an install in its own option, its secret fields taken out. */
export function commandToRun(command: AiApprovalCommand): AiApprovalCommand {
  if (command.pathKey !== INSTALL_PATH) return command;
  const fields = Object.entries(command.params);
  const isAsk = (field: string) =>
    field.startsWith(ANSWER_PREFIX) || field.startsWith(SECRET_PREFIX);
  const reach = command.params[REACH_FIELD];
  const answers = fields
    .filter(([field]) => field.startsWith(ANSWER_PREFIX) && field !== REACH_FIELD)
    .map(([field, value]) => `${field.slice(ANSWER_PREFIX.length)}=${String(value)}`);
  return {
    ...command,
    params: {
      ...Object.fromEntries(fields.filter(([field]) => !isAsk(field))),
      ...(answers.length > 0 ? { [ANSWER_OPTION]: answers } : {}),
      ...(reach === undefined ? {} : { [REACH_ID]: stateOf(String(reach)) }),
    },
  };
}

/** The secret answers of an install by the id of their question, for the proof of its request. */
export function secretAnswers(
  pathKey: string,
  values: ReadonlyMap<string, string>
): Record<string, string> | undefined {
  if (pathKey !== INSTALL_PATH) return undefined;
  const found = [...values]
    .filter(([field]) => field.startsWith(SECRET_PREFIX))
    .map(([field, value]) => [field.slice(SECRET_PREFIX.length), value]);
  return found.length > 0 ? Object.fromEntries(found) : undefined;
}
