import { DEFAULTS } from '@rediacc/shared/config';
import { closedOutputSignal } from '../services/core/closed-output.js';
import { outputService } from '../services/core/output.js';
import { currentOutputFormat, setCurrentOutputFormat } from '../services/core/output-format.js';
import { answerWithinLimits } from '../services/core/outside-names.js';
import {
  currentRequestContext,
  DispatchExit,
  exitProcess,
  writeStdout,
} from '../services/core/request-context.js';
import {
  type HintContext,
  printFeedbackHint,
  withFeedbackOption,
} from '../services/feedback/hint.js';
import { recordCommand } from '../services/feedback/ring.js';
import { telemetryService } from '../services/telemetry/telemetry.js';
import { errorOrigin } from '../types/error-origins.js';
import {
  type CliError,
  ERROR_CODES,
  FIRST_LOGIN_ERROR_CODES,
  isRetryableExitCode,
  type NextAction,
  PASSKEY_REQUIRED_CODE,
  ValidationError,
} from '../types/errors.js';
import { EXIT_CODES, type OutputFormat } from '../types/index.js';
import { CliExitError } from './cli-exit-error.js';
import { errorTextForReader } from './text-for-ai.js';

/**
 * Set the current output format for error handling.
 * Should be called after parsing CLI options but before running commands.
 */
export function setOutputFormat(format: OutputFormat): void {
  setCurrentOutputFormat(format);
}

export function getOutputFormat(): OutputFormat {
  return currentOutputFormat();
}

/** Determine if an error is retryable based on exit code */
function isRetryable(error: CliError): boolean {
  if (error.retryable !== undefined) return error.retryable;
  return isRetryableExitCode(error.exitCode);
}

/** A CliError that also carries the named machine-readable code of the failure behind it. */
type NamedCliError = CliError & { errorCode?: string };

/**
 * A DispatchExit that keeps the named code and guidance of the failure that ended the command. The served result is built from it, so a command that opens its own SSH connection reports the same errorCode an executor.execute failure does. Still a DispatchExit, so every instanceof check on it holds.
 */
class DispatchFailure extends DispatchExit {
  constructor(
    code: number,
    readonly errorCode: string,
    readonly guidance: string | undefined,
    readonly connectTarget: { host: string; port: number } | undefined
  ) {
    super(code);
  }
}

/** A named failure: its code, guidance and, for an unanswered connect, the address it never reached. */
interface NamedFailure {
  errorCode: string;
  guidance: string | undefined;
  connectTarget?: { host: string; port: number };
}

/** The address of an unanswered SSH connect (kind `unreachable`), which `rdc serve` names in its egress report. */
function unreachableTarget(error: unknown): { host: string; port: number } | undefined {
  const e = error as { kind?: unknown; host?: unknown; port?: unknown };
  return e.kind === 'unreachable' && typeof e.host === 'string' && typeof e.port === 'number'
    ? { host: e.host, port: e.port }
    : undefined;
}

/** The named code and guidance of an error that carries one (an SSH connect failure), or undefined. */
export function namedFailureOf(error: unknown): NamedFailure | undefined {
  if (error instanceof DispatchFailure) {
    return {
      errorCode: error.errorCode,
      guidance: error.guidance,
      ...(error.connectTarget && { connectTarget: error.connectTarget }),
    };
  }
  // A provisioner refusal, a failed first login and a run that lacks the passkey keep their code across `rdc serve`, so a served caller can act on it.
  if (
    error instanceof CliExitError &&
    (error.code.startsWith('RENET_') ||
      error.code === PASSKEY_REQUIRED_CODE ||
      FIRST_LOGIN_ERROR_CODES.has(error.code))
  ) {
    return { errorCode: error.code, guidance: error.guidance };
  }
  const named = sshConnectError(error);
  if (!named?.errorCode) return undefined;
  const connectTarget = unreachableTarget(error);
  return {
    errorCode: named.errorCode,
    guidance: named.guidance,
    ...(connectTarget && { connectTarget }),
  };
}

/** Get actionable guidance for an error */
function getGuidance(error: CliError): string | undefined {
  if (error.guidance) return error.guidance;
  const map: Record<number, string> = {
    [EXIT_CODES.AUTH_REQUIRED]: 'Run "rdc auth login" or set REDIACC_MASTER_PASSWORD',
    [EXIT_CODES.PERMISSION_DENIED]: 'Check team permissions or contact admin',
    [EXIT_CODES.NOT_FOUND]: 'Verify the resource name with "rdc machine status" or "rdc repo list"',
    [EXIT_CODES.NETWORK_ERROR]: 'Check network connectivity and retry',
    [EXIT_CODES.RATE_LIMITED]: 'Wait and retry after a brief delay',
    [EXIT_CODES.PAYMENT_REQUIRED]: 'Upgrade subscription or check usage limits',
    [EXIT_CODES.INVALID_ARGUMENTS]: 'Check command usage with --help',
  };
  return map[error.exitCode];
}

/** Output error in JSON envelope format */
function outputJsonError(cliError: CliError): void {
  const origin = errorOrigin(cliError.code, (cliError as NamedCliError).errorCode);
  const envelope = {
    success: false,
    command: outputService.getCommandName() ?? DEFAULTS.TELEMETRY.UNKNOWN,
    data: cliError.data ?? null,
    errors: [
      {
        code: cliError.code,
        ...(origin && { origin }),
        message: cliError.message,
        ...(cliError.details?.length && { details: cliError.details }),
        ...((cliError as NamedCliError).errorCode && {
          errorCode: (cliError as NamedCliError).errorCode,
        }),
        retryable: isRetryable(cliError),
        guidance: getGuidance(cliError),
        ...(cliError.next && { next: cliError.next }),
        ...((cliError as { overlaps?: unknown[] }).overlaps?.length && {
          overlaps: (cliError as { overlaps?: unknown[] }).overlaps,
        }),
      },
    ],
    warnings: outputService.getWarnings(),
    metrics: { duration_ms: outputService.getDurationMs() },
  };
  // writeStdout, not process.stdout: inside an executor dispatch the envelope belongs to the
  // request that failed, and the client reads it from there.
  writeStdout(`${JSON.stringify(answerWithinLimits(envelope), null, 2)}\n`);
}

/** Output error in text format */
function outputTextError(cliError: CliError): void {
  outputService.error(`Error: ${cliError.message}`);
  if (cliError.details?.length) {
    for (const detail of cliError.details) {
      if (detail !== cliError.message) {
        outputService.error(`  - ${detail}`);
      }
    }
  }
  outputWayOn(cliError);
}

/** Who runs it, and the commands that come next. */
function outputWayOn({ forPerson, guidance, next }: CliError): void {
  if (forPerson && guidance) outputService.error(guidance);
  if (next) {
    outputService.error('');
    outputService.error(`What to do: ${next.summary}`);
    for (const opt of next.options ?? []) {
      outputService.error(`  • ${opt.description}`);
      outputService.error(`      ${opt.run}`);
    }
  }
}

/** A refusal with a way on is no failure to report, and neither is one of what only a person may do. */
const explainsItself = ({ exitCode, next, forPerson }: CliError): boolean =>
  forPerson === true ||
  ((exitCode === EXIT_CODES.BUSY || exitCode === EXIT_CODES.STATE_MISMATCH) &&
    (next?.options?.length ?? 0) > 0);

function withHint(cliError: CliError, context: HintContext): CliError {
  if (explainsItself(cliError)) return cliError;
  const next = withFeedbackOption(cliError.next, context);
  return next ? { ...cliError, next } : cliError;
}

function hintAfter(cliError: CliError, context: HintContext): void {
  if (!explainsItself(cliError)) printFeedbackHint(context);
}

/** The error in the words for whoever runs the command. */
const forReader = (cliError: CliError): CliError => ({
  ...cliError,
  message: errorTextForReader(cliError.message),
  ...(cliError.details && { details: cliError.details.map(errorTextForReader) }),
  ...(cliError.guidance && { guidance: errorTextForReader(cliError.guidance) }),
});

/** Show a refusal in the format of the command, and leave the exit to the caller. */
export function showError(error: CliExitError): void {
  const cliError = forReader(normalizeError(error));
  if (currentOutputFormat() === 'json') outputJsonError(cliError);
  else outputTextError(cliError);
}

/**
 * Handle errors with format-aware output.
 *
 * - JSON mode: outputs structured error JSON to stdout (for piping)
 * - Other modes: outputs error message to stderr
 */
export function handleError(error: unknown): never {
  const cliError = forReader(normalizeError(error));

  // Track error in telemetry
  telemetryService.trackError(error, {
    code: cliError.code,
    exitCode: cliError.exitCode,
    hasDetails: Boolean(cliError.details?.length),
  });

  const argv = process.argv.slice(2);
  const hintContext = { argv, exitCode: cliError.exitCode };
  const json = currentOutputFormat() === 'json';
  if (json) {
    outputJsonError(withHint(cliError, hintContext));
    // The reader of the envelope has gone, so the error is said where it can still be read.
    if (closedOutputSignal('stdout').aborted) outputTextError(cliError);
  } else {
    outputTextError(cliError);
  }

  recordCommand({
    argv,
    exitCode: cliError.exitCode,
    errorCode: cliError.code,
    errorMessage: cliError.message,
  });
  // JSON mode carries the hint in the envelope's `next`; text mode prints it after the error.
  if (!json) hintAfter(cliError, hintContext);

  // Fire-and-forget telemetry shutdown (don't block exit). Inside an executor dispatch the process keeps serving other callers, and a shut-down SDK cannot be restarted, so one failed request would silence telemetry for all of them.
  if (!currentRequestContext()) {
    void telemetryService.shutdown().catch(() => {
      // Ignore shutdown errors - we're exiting anyway
    });
  }

  // Exit synchronously. On a laptop this is process.exit() as it always was. Inside an executor dispatch it throws instead, because a command that fails
  // for one tenant must not kill the process serving everyone else.
  const named = namedFailureOf(error);
  if (named && currentRequestContext()) {
    throw new DispatchFailure(
      cliError.exitCode,
      named.errorCode,
      named.guidance,
      named.connectTarget
    );
  }
  exitProcess(cliError.exitCode);
}

/**
 * Authentication/credential error (master password, subscription token).
 */
export class AuthError extends Error {
  readonly exitCode: number;
  constructor(message: string, exitCode: number = EXIT_CODES.AUTH_REQUIRED) {
    super(message);
    this.name = 'AuthError';
    this.exitCode = exitCode;
  }
}

/**
 * Validation error that carries a structured `next` action hint.
 * Use this (instead of plain ValidationError) when you can suggest
 * concrete commands the user/agent can run to resolve the failure.
 */
export class PreconditionValidationError extends ValidationError {
  readonly next: NextAction;
  readonly code: string;
  constructor(message: string, next: NextAction, code: string = ERROR_CODES.PRECONDITION_MISMATCH) {
    super(message);
    // ValidationError's `name` is a read-only literal; instanceof PreconditionValidationError
    // is sufficient discriminator. Don't reassign.
    this.next = next;
    this.code = code;
  }
}

/**
 * The remote-config adapter's errors (adapters/remote-config-errors.ts), matched by name so this module does not
 * import the adapter. Before 2026-09-26 every one reached the envelope as GENERAL_ERROR, so an agent could not tell
 * "re-enroll this device" from a crash; the eu live test showed it on RemoteStaleSlotError after a CEK rotation.
 */
const REMOTE_CONFIG_ERRORS: Record<
  string,
  {
    code: 'AUTH_REQUIRED' | 'NETWORK_ERROR' | 'PERMISSION_DENIED' | 'NOT_FOUND' | 'STATE_MISMATCH';
    retryable: boolean;
  }
> = {
  RemoteAuthError: { code: 'AUTH_REQUIRED', retryable: false },
  RemoteTokenExpiredError: { code: 'AUTH_REQUIRED', retryable: false },
  RemoteTokenIpMismatchError: { code: 'AUTH_REQUIRED', retryable: false },
  RemoteStaleSlotError: { code: 'AUTH_REQUIRED', retryable: false },
  RemotePasskeySecretMissingError: { code: 'AUTH_REQUIRED', retryable: false },
  RemoteUnreachableError: { code: 'NETWORK_ERROR', retryable: true },
  RemoteWriteFailedClosedError: { code: 'NETWORK_ERROR', retryable: true },
  RemoteTeamForbiddenError: { code: 'PERMISSION_DENIED', retryable: false },
  RemoteTeamNotFoundError: { code: 'NOT_FOUND', retryable: false },
  RemoteVersionConflictError: { code: 'STATE_MISMATCH', retryable: true },
  RemotePreconditionError: { code: 'STATE_MISMATCH', retryable: false },
  RemoteRollbackError: { code: 'STATE_MISMATCH', retryable: false },
  RemoteConfigUndecryptableError: { code: 'STATE_MISMATCH', retryable: false },
};

/** The CliError for a remote-config adapter error, or undefined for any other error. */
function remoteConfigError(error: unknown): CliError | undefined {
  const remote = error instanceof Error ? REMOTE_CONFIG_ERRORS[error.name] : undefined;
  if (!remote) return undefined;
  const message = (error as Error).message;
  return {
    code: ERROR_CODES[remote.code],
    message,
    exitCode: EXIT_CODES[remote.code],
    retryable: remote.retryable,
    // The message already names the remedy (`rdc vault enable`, `rdc auth login`, ...); the exit code's generic guidance would contradict it.
    guidance: message,
  };
}

/**
 * A named SSH connect failure (remote/sftp/connect-error.ts), matched by name like the remote-config errors so this module does not import the SFTP client.
 */
function sshConnectError(error: unknown): NamedCliError | undefined {
  if (!(error instanceof Error) || error.name !== 'SshConnectError') return undefined;
  const named = error as Error & {
    exitCode?: number;
    retryable?: boolean;
    guidance?: string;
    errorCode?: string;
  };
  const network = named.exitCode === EXIT_CODES.NETWORK_ERROR;
  return {
    code: network ? ERROR_CODES.NETWORK_ERROR : ERROR_CODES.GENERAL_ERROR,
    message: error.message,
    exitCode: network ? EXIT_CODES.NETWORK_ERROR : EXIT_CODES.GENERAL_ERROR,
    retryable: named.retryable === true,
    ...(named.errorCode && { errorCode: named.errorCode }),
    ...(named.guidance && { guidance: named.guidance }),
  };
}

/**
 * The access push's refusals (services/machine/access-push.ts, services/machine/authorized-keys.ts), matched by their
 * `code` so this module does not import the SSH stack. Each code is its own stable string in the envelope. A lockout, a
 * conflicting or duplicate key is the config's to fix (exit 2, not retryable); a file changed under the push is a race,
 * so it exits 1 and is retryable.
 */
const ACCESS_ERRORS: Record<string, { exitCode: number; retryable: boolean }> = {
  ACCESS_LOCKOUT: { exitCode: EXIT_CODES.INVALID_ARGUMENTS, retryable: false },
  ACCESS_KEY_CONFLICT: { exitCode: EXIT_CODES.INVALID_ARGUMENTS, retryable: false },
  ACCESS_KEY_DUPLICATE_BLOB: { exitCode: EXIT_CODES.INVALID_ARGUMENTS, retryable: false },
  ACCESS_FILE_CHANGED: { exitCode: EXIT_CODES.GENERAL_ERROR, retryable: true },
};

/** The CliError for an access-push refusal, or undefined for any other error. */
function accessError(error: unknown): CliError | undefined {
  if (!(error instanceof Error)) return undefined;
  const code = (error as Error & { code?: unknown }).code;
  const entry =
    typeof code === 'string' && Object.hasOwn(ACCESS_ERRORS, code)
      ? ACCESS_ERRORS[code]
      : undefined;
  if (!entry) return undefined;
  return {
    code: code as string,
    message: error.message,
    exitCode: entry.exitCode,
    retryable: entry.retryable,
    // The message names the remedy (run the push again, fix the range or the key); the exit code's generic guidance would contradict it.
    guidance: error.message,
  };
}

/** The CliError for an error matched by name (remote-config or SSH connect) or by access-push code, or undefined. */
function namedCliError(error: unknown): CliError | undefined {
  return remoteConfigError(error) ?? sshConnectError(error) ?? accessError(error);
}

/**
 * The account server's own code of a refusal (services/account/account-client.ts), or undefined. It has a status beside it, which an
 * error of Node (`ECONNREFUSED`) has not. The code tells a caller what happened, and the exit code stays that of the error's class.
 */
function serverCodeOf(error: unknown): string | undefined {
  const { status, code } = (error ?? {}) as { status?: unknown; code?: unknown };
  return typeof status === 'number' && typeof code === 'string' && /^[A-Z][A-Z0-9_]+$/.test(code)
    ? code
    : undefined;
}

/** The fields a CliExitError sets beside its code, message and exit code. */
function optionalFields(error: CliExitError): Partial<CliError> {
  return {
    ...(error.details?.length && { details: error.details }),
    ...(error.retryable !== undefined && { retryable: error.retryable }),
    ...(error.next && { next: error.next }),
    ...(error.guidance && { guidance: error.guidance }),
    ...(error.forPerson && { forPerson: true }),
    ...(error.data && { data: error.data }),
  };
}

/**
 * Normalize various error types into a consistent CliError structure.
 */
function normalizeError(error: unknown): CliError {
  // CliExitError already carries its code, exit code, and any next-action hint;
  // pass them through unchanged so the P4 refusal classes (AMBIGUOUS, STATE_MISMATCH, ...) surface with the exit code they were thrown with.
  if (error instanceof CliExitError) {
    return {
      code: error.code,
      message: error.message,
      exitCode: error.exitCode,
      ...optionalFields(error),
    };
  }

  if (error instanceof AuthError) {
    return {
      code: ERROR_CODES.AUTH_REQUIRED,
      message: error.message,
      exitCode: error.exitCode,
    };
  }

  // PreconditionValidationError must come BEFORE ValidationError since it extends.
  if (error instanceof PreconditionValidationError) {
    return {
      code: error.code,
      message: error.message,
      exitCode: EXIT_CODES.INVALID_ARGUMENTS,
      next: error.next,
    };
  }

  if (error instanceof ValidationError) {
    return {
      code: serverCodeOf(error) ?? ERROR_CODES.VALIDATION_ERROR,
      message: error.message,
      exitCode: EXIT_CODES.INVALID_ARGUMENTS,
    };
  }

  const named = namedCliError(error);
  if (named) return named;

  // A refusal of the account server, or an unknown error
  return {
    code: serverCodeOf(error) ?? ERROR_CODES.GENERAL_ERROR,
    message: error instanceof Error ? error.message : String(error),
    exitCode: EXIT_CODES.GENERAL_ERROR,
  };
}

export { ValidationError };
