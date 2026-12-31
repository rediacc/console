import { withoutHubUser } from '../../utils/hub-user-in-text.js';
import { isAiAtTerminal, machineTextForReader } from '../../utils/text-for-ai.js';
import { writeStderr } from '../core/request-context.js';
import { createAnswerFilter } from './coded-answer.js';
import { isQuietLogrusLine, writeWrappedToStderr } from './output-lines.js';

/** A chunk starting with one of these may be a logrus line or a refusal split across two reads. */
const PARTIAL_LINES = ['time="', '{"code"', '{"holder"'] as const;
/** Cap on withheld lines: a failing command's tail is what explains it. */
const WITHHELD_LIMIT = 200;
/**
 * A stderr pump that WITHHOLDS renet's info/debug chatter and replays it only if
 * the operation failed.
 *
 * Every place the CLI streams renet's stderr live used to be a raw byte pump
 * (`process.stderr.write(data)`), and there are seven of them. That put
 * 227-358 column logrus lines on the terminal and into every tutorial
 * recording. Dropping the lines outright is NOT the fix and was tried: a renet
 * child exited 1 and every explanatory line was info-level, so the failure
 * became unreadable. Hence withhold-and-replay, in one place so the seven
 * cannot drift apart.
 *
 * Spinner and progress repaints carry no newline, so a tail without one is
 * passed straight through -- holding it would freeze the animation on screen.
 */
export function createQuietStderrPump(options: { echoAll?: boolean; functionName?: string } = {}) {
  const echoAll = options.echoAll ?? false;
  const withheld: string[] = [];
  const answers = createAnswerFilter(options.functionName);
  let pending = '';

  /** The command says a refusal itself, and a quiet line is kept back until the outcome is known. */
  const showOrKeep = (said: string): void => {
    const line = withoutHubUser(machineTextForReader(said));
    if (echoAll) writeStderr(`${line}\n`);
    else if (answers.hides(line)) return;
    else if (isQuietLogrusLine(line)) {
      withheld.push(line);
      if (withheld.length > WITHHELD_LIMIT) withheld.shift();
    } else writeStderr(`${line}\n`);
  };
  /** A line that ended without a newline: a spinner, or the last one. */
  const isHeld = (line: string): boolean =>
    !echoAll && (isQuietLogrusLine(line) || answers.hides(line));

  return {
    write(chunk: string): void {
      const lines = (pending + chunk).split('\n');
      pending = lines.pop() ?? '';
      for (const line of lines) showOrKeep(line);
      // An AI watches no animation and gets whole lines.
      if (isAiAtTerminal()) return;
      if (pending && !PARTIAL_LINES.some((start) => pending.trimStart().startsWith(start))) {
        writeStderr(withoutHubUser(pending));
        pending = '';
      }
    },
    /** Call once the outcome is known. On failure the withheld lines are replayed. */
    flush(failed: boolean): void {
      if (pending && !isHeld(pending)) writeStderr(withoutHubUser(machineTextForReader(pending)));
      pending = '';
      // WRAPPED on replay: a line of 115-358 columns that the terminal wraps itself shreds the layout, and here a person reads it.
      if (failed && !answers.found) for (const line of withheld) writeWrappedToStderr(line);
      withheld.length = 0;
    },
  };
}
