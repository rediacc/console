import { DEFAULTS } from '@rediacc/shared/config';
import { programLines } from '../services/core/foreign-text.js';
import { outputService } from '../services/core/output.js';
import { answerWithinLimits, lineWithinLimits } from '../services/core/outside-names.js';
import {
  areNamesHidden,
  exitProcess,
  setExitCode,
  writeStderr,
  writeStdout,
} from '../services/core/request-context.js';
import { busyError } from '../services/executor/busy.js';
import type { ExecuteResult } from '../services/executor/types.js';
import { endOf, masked } from '../services/redact/shortened.js';
import { isAgentEnvironment } from './agent-guard.js';
import type { CliExitError } from './cli-exit-error.js';
import { getOutputFormat, showError } from './errors.js';
import { namesAtHand } from './names-at-hand.js';
import { errorTextForReader, machineTextForReader } from './text-for-ai.js';

const LOCAL_EXECUTION_FAILED_CODE = 'LOCAL_EXECUTION_FAILED';

const MAX_OUTPUT_TAIL_CHARS = 500;

/**
 * Tail of the captured renet output worth showing under the error: adds the
 * raw context when the one-line `result.error` reason isn't enough. Returns
 * undefined when there is nothing new to show (empty, or already contained
 * in the message).
 */
/** Prefer the stream that carries an explicit error line: the bridge puts
 * its own logrus noise in stderr while relaying the inner command's
 * "Error: ..." into stdout, so a non-empty stderr alone proves nothing. */
function pickFailureStream(stderr?: string, stdout?: string): string | undefined {
  const errorLineRe = /(^|\n)\s*(\[[^\]]+\]\s*)?Error: /;
  if (stderr && errorLineRe.test(stderr)) return stderr;
  if (stdout && errorLineRe.test(stdout)) return stdout;
  return stderr?.trim() ? stderr : stdout;
}

function failureOutputTail(message: string, stderr?: string, stdout?: string): string | undefined {
  const said = pickFailureStream(stderr, stdout)?.trim();
  if (!said) return undefined;
  // A value can hold an id, so the names come after the masks. They come before the cut, which would break an id.
  const isLong = said.length > MAX_OUTPUT_TAIL_CHARS;
  const tail = endOf(
    namesAtHand(isLong ? masked(said) : machineTextForReader(said)),
    MAX_OUTPUT_TAIL_CHARS
  );
  // Single-line tails that the enriched error already carries add nothing.
  if (!tail.includes('\n') && message.includes(tail.replace(/^Error:\s*/, ''))) {
    return undefined;
  }
  return tail;
}

// A rendered failure never exits 0: callers return right after it and rely on the code to fail closed.
// Only 1-255 survives as given; 0, NaN, a negative and 256+ (which a POSIX exit status wraps, 256 to 0) become 1.
function failureExitCode(exitCode: number | undefined): number {
  return Number.isInteger(exitCode) && exitCode !== undefined && exitCode > 0 && exitCode < 256
    ? exitCode
    : 1;
}

type Failed = Pick<ExecuteResult, 'outputEchoed' | 'withheld' | 'stderr' | 'stdout'>;

/** Undefined when the executor already echoed the full output (non-capture failure path), or when the words are not for whoever asks. */
const tailOf = (
  { outputEchoed, withheld, stderr, stdout }: Failed,
  message: string
): string | undefined => {
  const tail = outputEchoed || withheld ? undefined : failureOutputTail(message, stderr, stdout);
  return tail && areNamesHidden() ? lineWithinLimits(masked(tail)) : tail;
};

/** Something else has the app: said with its code and its next step. Like every rendered failure it does not end a batch. */
function renderBusy(error: CliExitError): void {
  showError(error);
  if (isAgentEnvironment()) exitProcess(error.exitCode);
  setExitCode(error.exitCode);
}

const guidanceOf = ({ errorGuidance }: Pick<ExecuteResult, 'errorGuidance'>): string | undefined =>
  errorGuidance === undefined ? undefined : namesAtHand(errorTextForReader(errorGuidance));

export function renderLocalExecutionFailure(
  result: Pick<
    ExecuteResult,
    | 'error'
    | 'errorCode'
    | 'errorGuidance'
    | 'stderr'
    | 'stdout'
    | 'outputEchoed'
    | 'withheld'
    | 'busyWith'
  > & {
    exitCode?: number;
    /** The machine's own answer to a refused call, for `data` of the JSON envelope. */
    data?: object;
  },
  fallbackMessage: string
): void {
  if (result.busyWith) return renderBusy(busyError(result.busyWith));
  const message = namesAtHand(errorTextForReader(result.error ?? fallbackMessage));
  const code = result.errorCode ?? LOCAL_EXECUTION_FAILED_CODE;
  const exitCode = failureExitCode(result.exitCode);
  const outputTail = tailOf(result, message);

  if (getOutputFormat() === 'json') {
    const envelope = {
      success: false,
      command: outputService.getCommandName() ?? DEFAULTS.TELEMETRY.UNKNOWN,
      data: result.data ?? null,
      errors: [
        {
          code,
          message,
          guidance: guidanceOf(result),
          details: outputTail,
          retryable: false,
        },
      ],
      warnings: outputService.getWarnings(),
      metrics: { duration_ms: outputService.getDurationMs() },
    };
    writeStdout(`${JSON.stringify(answerWithinLimits(envelope), null, 2)}\n`);

    // In agent mode, exit immediately so truncated output can't hide the error
    if (isAgentEnvironment()) {
      exitProcess(exitCode);
    }
    setExitCode(exitCode);
    return;
  }

  outputService.error(message);
  if (outputTail) {
    writeStderr(`--- renet output ---\n${programLines(outputTail)}\n---\n`);
  }
  if (isAgentEnvironment()) {
    exitProcess(exitCode);
  }
  setExitCode(exitCode);
}
