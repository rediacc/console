/**
 * The failure hint: one pointer to `rdc feedback report --last` after a command
 * fails. It is on for every caller, CI and agents included, and
 * `REDIACC_FEEDBACK_HINT=0` turns it off.
 */
import { t } from '../../i18n/index.js';
import type { NextAction } from '../../types/errors.js';
import { EXIT_CODES } from '../../types/index.js';
import { currentRequestContext, writeStderr } from '../core/request-context.js';
import { commandWords } from './redact.js';

const FEEDBACK_HINT_RUN = 'rdc feedback report --last';

const NO_FAULT: ReadonlySet<number> = new Set([0, EXIT_CODES.INVALID_ARGUMENTS, EXIT_CODES.BUSY]);

/** Endings with a name of their own that rdc itself may have caused. */
const MAY_BE_OURS: ReadonlySet<string> = new Set(['NOT_CHECKED', 'REPAIR_FAILED']);

export interface HintContext {
  argv: readonly string[];
  exitCode: number;
  /** The name that the command gave its own ending (outputService.recordedCode). */
  code?: string;
}

/**
 * Whether the hint applies: not disabled, not a usage error, not a failing `feedback`, not a served request. Nor is anything
 * broken when something else has the app or the lock: the same command works once that has ended. A command that found something
 * has worked. One that could not look, and a repair that failed, may be at fault itself, whatever the exit code.
 */
export function shouldHint(ctx: HintContext): boolean {
  if (process.env.REDIACC_FEEDBACK_HINT === '0') return false;
  if (ctx.code === 'PROBLEMS_FOUND') return false;
  if (NO_FAULT.has(ctx.exitCode) && !MAY_BE_OURS.has(ctx.code ?? '')) return false;
  if (currentRequestContext() !== undefined) return false;
  return commandWords(ctx.argv)[0] !== 'feedback';
}

/** The stderr line, or undefined when the hint does not apply. */
export function feedbackHint(ctx: HintContext): string | undefined {
  return shouldHint(ctx) ? t('feedback.hint', { run: FEEDBACK_HINT_RUN }) : undefined;
}

/** The error's `next` with the report option appended (a summary is created when the error had none). */
export function withFeedbackOption(
  next: NextAction | undefined,
  ctx: HintContext
): NextAction | undefined {
  if (!shouldHint(ctx)) return next;
  const option = { description: t('feedback.hintDescription'), run: FEEDBACK_HINT_RUN };
  return {
    summary: next?.summary ?? t('feedback.hintSummary'),
    options: [...(next?.options ?? []), option],
  };
}

/** Write the hint line to stderr when it applies. */
export function printFeedbackHint(ctx: HintContext): void {
  const line = feedbackHint(ctx);
  if (line) writeStderr(`${line}\n`);
}
