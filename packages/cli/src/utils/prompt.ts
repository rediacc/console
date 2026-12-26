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
import { CONFIRM_CONTEXT, promptRefusal } from './prompt-refusal.js';

// Lazy-load inquirer (pulls in rxjs and the whole prompt graph) only when an interactive prompt is actually shown. Startup, including --version, --help, and every non-prompting command, never executes it. The dynamic
// import is cached by the module loader, so repeated prompts pay once.
async function getPrompt(
  streams?: Parameters<typeof import('inquirer')['createPromptModule']>[0]
): Promise<ReturnType<typeof import('inquirer')['createPromptModule']>> {
  const { createPromptModule } = await import('inquirer');
  return createPromptModule(streams);
}

/**
 * Refuse a prompt nobody can answer. A served request never prompts, even in a daemon started on a
 * terminal: that terminal belongs to whoever runs the daemon, not to the caller.
 */
function requireInteractive(context: string): void {
  const refusal = promptRefusal(context);
  if (currentRequestContext()) throw new CliExitError(ERROR_CODES.VALIDATION_ERROR, refusal);
  if (process.stdin.isTTY !== true) {
    writeStderr(`Error: ${refusal}\n`);
    exitProcess(EXIT_CODES.INVALID_ARGUMENTS);
  }
}

export async function askPassword(message: string): Promise<string> {
  requireInteractive('Password input');
  const prompt = await getPrompt();
  const { answer } = await prompt([
    {
      type: 'password',
      name: 'answer',
      message,
      mask: '*',
    },
  ]);
  return answer;
}

export async function askConfirm(message: string, defaultValue = false): Promise<boolean> {
  if (yesGiven()) return true;
  // The caller's client shows this question on its own terminal and sends the command again with the answer.
  const request = currentRequestContext();
  if (request) request.confirmQuestion = message;
  requireInteractive(CONFIRM_CONTEXT);
  const prompt = await getPrompt();
  const { answer } = await prompt([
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
  throw new CliExitError(ERROR_CODES.VALIDATION_ERROR, t('errors.personNeeded', { question }));
}

/** What a person types as the answer to `message`, trimmed. As with `askInPerson`, neither `--yes` nor a served request answers. */
export async function askTyped(message: string): Promise<string> {
  requirePerson(message);
  const prompt = await getPrompt();
  const { answer } = await prompt([{ type: 'input', name: 'answer', message }]);
  return String(answer).trim();
}

/**
 * A question whose answer only a person at this computer knows. `--yes` does not answer it, and neither does a served
 * request, which has nobody here.
 */
export async function askInPerson(message: string): Promise<boolean> {
  requirePerson(message);
  const prompt = await getPrompt();
  const { answer } = await prompt([{ type: 'confirm', name: 'answer', message, default: false }]);
  return answer;
}

/**
 * Ask for a short visible value that must match `pattern` (re-asks until it does).
 * Renders on stderr, so `--output json` stdout stays clean. Returns the trimmed input.
 */
export async function askInput(message: string, pattern: RegExp): Promise<string> {
  requireInteractive('Input');
  const prompt = await getPrompt({ output: process.stderr });
  const { answer } = await prompt([
    {
      type: 'input',
      name: 'answer',
      message,
      validate: (value: string) => pattern.test(value.trim()),
    },
  ]);
  return String(answer).trim();
}

/**
 * Pick one of `choices` from a list. Renders on stderr, so `--output json` stdout stays clean.
 * Returns the chosen `value`.
 */
export async function askChoice<V extends string>(
  message: string,
  choices: { name: string; value: V }[]
): Promise<V> {
  requireInteractive('Selection');
  const prompt = await getPrompt({ output: process.stderr });
  const { answer } = await prompt([{ type: 'select', name: 'answer', message, choices }]);
  return answer as V;
}
