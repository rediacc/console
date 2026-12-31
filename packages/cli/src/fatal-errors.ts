/** The last handlers of the process: an error nothing caught ends rdc once, and always ends it. */

import { plainWords } from './services/core/foreign-text.js';
import { writeStderr } from './services/core/request-context.js';
import { printFeedbackHint } from './services/feedback/hint.js';
import { recordCommand } from './services/feedback/ring.js';
import { telemetryService } from './services/telemetry/telemetry.js';

/** How long the closing report may take before the process ends without it. */
const REPORT_BUDGET_MS = 3_000;

function attempt(step: () => void): void {
  try {
    step();
  } catch {
    // The process ends either way; a report that fails must not start the handler again.
  }
}

export function installFatalErrorHandlers(): void {
  let ending = false;

  process.on('uncaughtException', (error) => {
    // An error raised while the process is ending, by the report itself or by work still running, is not reported again.
    if (ending) return;
    ending = true;
    setTimeout(() => process.exit(1), REPORT_BUDGET_MS);
    const argv = process.argv.slice(2);
    const errorMessage = error instanceof Error ? error.message : String(error);
    // Said first: the hint alone names no reason.
    attempt(() => writeStderr(`${plainWords(errorMessage)}\n`));
    attempt(() =>
      recordCommand({
        argv,
        exitCode: 1,
        errorCode: 'UNCAUGHT_EXCEPTION',
        errorMessage,
      })
    );
    attempt(() => printFeedbackHint({ argv, exitCode: 1 }));
    attempt(() => telemetryService.trackError(error, { source: 'uncaughtException' }));
    void telemetryService
      .shutdown()
      .catch(() => undefined)
      .finally(() => process.exit(1));
  });

  process.on('unhandledRejection', (reason) => {
    attempt(() =>
      telemetryService.trackError(reason instanceof Error ? reason : new Error(String(reason)), {
        source: 'unhandledRejection',
      })
    );
  });
}
