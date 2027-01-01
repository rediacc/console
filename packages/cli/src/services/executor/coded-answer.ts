/**
 * A refusal of the engine: one line of JSON with a code and the whole text for a person. It wins over the last lines of the log,
 * which are cut and say the same again, and it is shown once, by the command.
 */

import { hasAppText } from './app-output.js';
import { isMachineReadableRelayLine, stripRelayPrefix } from './output-lines.js';

export interface CodedAnswer {
  code: string;
  message: string;
}

/** The refusal on this line, or undefined. */
export function codedAnswer(line: string): CodedAnswer | undefined {
  if (!line.includes('"appStopped"') || !isMachineReadableRelayLine(line)) return undefined;
  const { code, message, guid, appStopped } = JSON.parse(stripRelayPrefix(line).trim());
  const isOne = [code, message, guid].every((one) => typeof one === 'string');
  return isOne && typeof appStopped === 'boolean' ? { code, message } : undefined;
}

/** The first refusal in a whole output. */
export const codedAnswerIn = (output: string): CodedAnswer | undefined =>
  output
    .split('\n')
    .map(codedAnswer)
    .find((one) => one !== undefined);

/** As much of the text as every repetition of it in a log still has. */
const REPEATED_CHARS = 60;

export interface AnswerFilter {
  /** Whether this line of the log is the refusal, or says it again. */
  hides(line: string): boolean;
  /** Whether one was there. The command says it, so the withheld lines explain nothing more. */
  readonly found: boolean;
}

/** `functionName`: what is run. A line of an app is no refusal, whatever it says. */
export function createAnswerFilter(functionName?: string): AnswerFilter {
  let answer: CodedAnswer | undefined;
  return {
    hides(line) {
      const own = hasAppText(functionName) ? undefined : codedAnswer(line);
      answer ??= own;
      return (
        own !== undefined || (!!answer && line.includes(answer.message.slice(0, REPEATED_CHARS)))
      );
    },
    get found() {
      return answer !== undefined;
    },
  };
}
