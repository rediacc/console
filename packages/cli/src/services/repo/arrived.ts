/**
 * What the machine says of a copy that it has just got: what may reach the network there, and which limits did not go along. The
 * machine finds the sentence and the command, and rdc only shows them. An older renet says nothing of it, and then rdc claims nothing.
 */

import { t } from '../../i18n/index.js';
import { isAiAsking } from '../../utils/ai-asking.js';
import { outputService } from '../core/output.js';

const textIn = (value: unknown): string | undefined =>
  typeof value === 'string' && value.trim() !== '' ? value : undefined;

/** A sentence of the machine with its command, which is for a person on that machine. */
function say(said: unknown, machine: string): void {
  const { text, command } = (said ?? {}) as { text?: unknown; command?: unknown };
  const sentence = textIn(text);
  if (sentence === undefined) return;
  const line = textIn(command);
  outputService.warn(
    line === undefined || isAiAsking()
      ? sentence
      : t('commands.repo.arrivedWith', {
          text: sentence.replace(/[.:]$/, ''),
          machine,
          command: line,
        })
  );
}

/** `answer`: the result of a push, a pull or a restore. `machine`: where the copy is now. */
export function sayArrived(answer: object | undefined, machine: string): void {
  const { arrived, limitsNotSent } = (answer ?? {}) as Record<string, unknown>;
  say(arrived, machine);
  say(limitsNotSent, machine);
}

/** The limits that a fork did not get from its parent. The sentence of the machine has the command of rdc in it. */
export function sayLimitsNotCopied(output: string | undefined): void {
  for (const line of (output ?? '').split('\n')) {
    const start = line.indexOf('{');
    if (start < 0 || !line.includes('"limits_not_copied"')) continue;
    try {
      const said = textIn(
        (JSON.parse(line.slice(start)) as Record<string, unknown>).limits_not_copied
      );
      if (said !== undefined) outputService.warn(said);
    } catch {
      // A part of a line, or a log line that has the word in it.
    }
  }
}
