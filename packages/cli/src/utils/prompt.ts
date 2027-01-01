import { questionDigest } from '@rediacc/shared/approval';
import { t } from '../i18n/index.js';
import {
  currentRequestContext,
  exitProcess,
  writeStderr,
  yesGiven,
} from '../services/core/request-context.js';
import { ERROR_CODES } from '../types/errors.js';
import { EXIT_CODES } from '../types/index.js';
import { CliExitError } from './cli-exit-error.js';
import { personOnly, personOnlyValue } from './person-only.js';
import { CONFIRM_CONTEXT, promptRefusal } from './prompt-refusal.js';
import { promptWhileSeen } from './seen-question.js';

/**
 * Refuse a prompt nobody can answer. A served request never prompts, even in a daemon started on a
 * terminal: that terminal belongs to whoever runs the daemon, not to the caller.
 */
function requireInteractive(context: string, question?: string): void {
  const refusal = promptRefusal(context, question);
  if (currentRequestContext()) throw new CliExitError(ERROR_CODES.VALIDATION_ERROR, refusal);
  if (process.stdin.isTTY !== true) {
    writeStderr(`Error: ${refusal}\n`);
    exitProcess(EXIT_CODES.INVALID_ARGUMENTS);
  }
}

export async function askPassword(message: string): Promise<string> {
  requireInteractive('Password input');
  const { answer } = await promptWhileSeen<{ answer: string }>([
    {
      type: 'password',
      name: 'answer',
      message,
      mask: '*',
    },
  ]);
  return answer;
}

/** A yes to the one question that the approval was given for. Another question, or a second one, ends the command. */
async function answerApproved(one: { digest?: string }, message: string): Promise<true> {
  const { digest } = one;
  one.digest = undefined;
  if (digest !== undefined && (await questionDigest(message)) === digest) return true;
  throw personOnly(t('errors.approval.otherQuestion', { question: message }));
}

export async function askConfirm(message: string, defaultValue = false): Promise<boolean> {
  if (yesGiven()) return true;
  // The caller's client shows this question on its own terminal and sends the command again with the answer.
  const request = currentRequestContext();
  if (request?.oneQuestion) return answerApproved(request.oneQuestion, message);
  if (request) request.confirmQuestion = message;
  requireInteractive(CONFIRM_CONTEXT, message);
  const { answer } = await promptWhileSeen<{ answer: boolean }>([
    {
      type: 'confirm',
      name: 'answer',
      message,
      default: defaultValue,
    },
  ]);
  return answer;
}

/** Refuse a question for a person at this computer where there is none, whatever `--yes` says. */
export function requirePerson(question: string): void {
  if (!currentRequestContext() && process.stdin.isTTY === true) return;
  throw personOnlyValue(t('errors.personNeeded', { question }));
}

/** What a person types as the answer to `message`, trimmed. As with `askInPerson`, neither `--yes` nor a served request answers. */
export async function askTyped(message: string): Promise<string> {
  requirePerson(message);
  const { answer } = await promptWhileSeen<{ answer: string }>([
    { type: 'input', name: 'answer', message },
  ]);
  return String(answer).trim();
}

/**
 * A question whose answer only a person at this computer knows. `--yes` does not answer it, and neither does a served
 * request, which has nobody here.
 */
export async function askInPerson(message: string): Promise<boolean> {
  requirePerson(message);
  const { answer } = await promptWhileSeen<{ answer: boolean }>([
    { type: 'confirm', name: 'answer', message, default: false },
  ]);
  return answer;
}

/**
 * Ask for a short visible value that must match `pattern` (re-asks until it does).
 * Renders on stderr, so `--output json` stdout stays clean. Returns the trimmed input.
 */
export async function askInput(message: string, pattern: RegExp): Promise<string> {
  requireInteractive('Input');
  const { answer } = await promptWhileSeen<{ answer: string }>(
    [
      {
        type: 'input',
        name: 'answer',
        message,
        validate: (value: string) => pattern.test(value.trim()),
      },
    ],
    'stderr'
  );
  return String(answer).trim();
}

/**
 * Pick one of `choices` from a list. Renders on stderr, so `--output json` stdout stays clean.
 * Returns the chosen `value`.
 */
export async function askChoice<V extends string>(
  message: string,
  choices: { name: string; value: V }[],
  /** The answer that Enter gives; the first choice when absent. */
  proposed?: V
): Promise<V> {
  requireInteractive('Selection');
  const { answer } = await promptWhileSeen<{ answer: V }>(
    [{ type: 'select', name: 'answer', message, choices, default: proposed }],
    'stderr'
  );
  return answer;
}
