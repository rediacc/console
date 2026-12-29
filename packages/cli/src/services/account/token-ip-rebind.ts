/**
 * Move a first-use API token to the caller's new IP after a TOTP check
 * (PLAN-token-ip-rebind.md, section 4.2).
 *
 * The account server binds a first-use token to the address of its first
 * caller and refuses it from any other with 403 TOKEN_IP_MISMATCH. On an
 * interactive terminal this asks for the token creator's authenticator code and
 * POSTs it to the rebind route. Without a terminal it POSTs the code in
 * REDIACC_IP_REBIND_CODE once, and with that unset it explains the remedies.
 * REDIACC_IP_REBIND_CODE_COMMAND names a program that prints the current code
 * (the askpass pattern): when it is set, and REDIACC_IP_REBIND_CODE is not, the
 * program runs once with the active config name as its one argument, on a
 * terminal or not, so a vault-held seed answers without anyone typing.
 *
 * `accountServerFetch` is the only caller. It passes the rebind request in as
 * `rebind`, bound to the same token and server as the refused request, so this
 * module never imports the client and the refusal, the move and the retry all
 * carry one token.
 */

import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { STATUS_DEFAULTS } from '@rediacc/shared/config/defaults';
import {
  API_TOKEN_IP_REBIND_ERROR_CODES,
  type ApiTokenIpRebindResponse,
  TOKEN_IP_MISMATCH,
  type TokenIpRebindHint,
} from '@rediacc/shared/subscription/types';
import { t } from '../../i18n/index.js';
import { askInput } from '../../utils/prompt.js';
import { suspendSpinner } from '../../utils/spinner.js';
import { getEffectiveConfigName } from '../config/config-name.js';
import { writeStderr } from '../core/request-context.js';
import { endOf } from '../redact/shortened.js';
import type { AccountFetchError } from './account-client.js';

/** Code entries allowed per process before giving up; the server's own lock sits at 5 failures. */
const MAX_CODE_ENTRIES = 3;

const TOTP_PATTERN = /^\d{6}$/;

/** The authenticator code a run without a terminal supplies; read once, never logged. */
export const IP_REBIND_CODE_ENV = 'REDIACC_IP_REBIND_CODE';

/** A program that prints the current code on stdout; run once, its output never logged. */
export const IP_REBIND_CODE_COMMAND_ENV = 'REDIACC_IP_REBIND_CODE_COMMAND';

/** The code program's ceiling: it may fetch a vault entry and wait out the end of a 30 s step. */
const CODE_COMMAND_TIMEOUT_MS = 120_000;

/** How long the pipes may stay open after the program itself exited, before a grandchild holding them is cut loose. */
const CODE_COMMAND_DRAIN_MS = 2000;

/** The tail of the program's stderr a failure quotes (the program's own diagnostics, never a code). */
const CODE_COMMAND_STDERR_TAIL = 600;

interface EnsureReboundInput {
  /** The bearer token the server refused. */
  token: string;
  /** The `rebind` field of the 403: what can clear it. */
  hint: TokenIpRebindHint;
  /** POST the code to the rebind route with the same token and server. */
  rebind: (code: string) => Promise<ApiTokenIpRebindResponse>;
}

/**
 * One outcome per token per process. Parallel callers (license batch refresh,
 * relay polling) share one prompt and one POST; a failed or declined outcome
 * stays cached, so later 403s fail at once without prompting again.
 */
const inflight = new Map<string, Promise<void>>();

export function ensureRebound(input: EnsureReboundInput): Promise<void> {
  const key = createHash('sha256').update(input.token).digest('hex');
  let pending = inflight.get(key);
  if (!pending) {
    pending = runRebind(input);
    inflight.set(key, pending);
  }
  return pending;
}

/** Test-only: forget cached outcomes. Each CLI invocation is a fresh process in production. */
export function resetTokenIpRebindState(): void {
  inflight.clear();
}

async function runRebind({ hint, rebind }: EnsureReboundInput): Promise<void> {
  if (hint === 'relogin') {
    throw mismatchError(t('errors.subscription.ipRebind.reloginOnly'));
  }
  // A literal read, so the env manifest's reader sees it; IP_REBIND_CODE_COMMAND_ENV names the same variable.
  const codeCommand = process.env.REDIACC_IP_REBIND_CODE_COMMAND;
  if (codeCommand && !process.env.REDIACC_IP_REBIND_CODE) {
    await suspendSpinner(async () => rebindWithCode(rebind, await codeFromCommand(codeCommand)));
    return;
  }
  if (process.stdin.isTTY !== true || process.stderr.isTTY !== true) {
    await rebindFromEnvironment(rebind);
    return;
  }

  await suspendSpinner(async () => {
    for (let entry = 1; entry <= MAX_CODE_ENTRIES; entry++) {
      const code = await askInput(t('errors.subscription.ipRebind.prompt'), TOTP_PATTERN);
      try {
        const result = await rebind(code);
        writeStderr(`${t('errors.subscription.ipRebind.moved', { ip: result.boundIp })}\n`);
        return;
      } catch (error) {
        const retryable = describeRebindFailure(error);
        if (retryable === null) throw error;
        writeStderr(`${retryable}\n`);
      }
    }
    throw mismatchError(t('errors.subscription.ipRebind.attemptsExhausted'));
  });
}

/**
 * The non-interactive path: one POST with the code from REDIACC_IP_REBIND_CODE.
 * A wrong or reused code is final here, since nobody is there to type the next
 * one; a malformed value is refused before any request.
 */
async function rebindFromEnvironment(
  rebind: (code: string) => Promise<ApiTokenIpRebindResponse>
): Promise<void> {
  // A literal read, so the env manifest's reader sees it; IP_REBIND_CODE_ENV names the same variable.
  const code = process.env.REDIACC_IP_REBIND_CODE;
  if (code === undefined || code === '') {
    throw mismatchError(t('errors.subscription.ipRebind.nonInteractive'));
  }
  if (!TOTP_PATTERN.test(code)) {
    throw mismatchError(t('errors.subscription.ipRebind.envCodeMalformed'));
  }
  await rebindWithCode(rebind, code);
}

/** One POST with `code`; a wrong or reused code is final, since nobody is there to supply the next one. */
async function rebindWithCode(
  rebind: (code: string) => Promise<ApiTokenIpRebindResponse>,
  code: string
): Promise<void> {
  let result: ApiTokenIpRebindResponse;
  try {
    result = await rebind(code);
  } catch (error) {
    const retryable = describeRebindFailure(error);
    if (retryable === null) throw error;
    throw mismatchError(retryable);
  }
  writeStderr(`${t('errors.subscription.ipRebind.moved', { ip: result.boundIp })}\n`);
}

type CodeOutcome = { code: string; detail: null } | { code: ''; detail: string };

function judgeCodeOutcome(
  status: number | null,
  signal: NodeJS.Signals | null,
  stdout: string
): CodeOutcome {
  if (status !== 0)
    return { code: '', detail: signal ? `signal ${signal}` : `exit ${String(status)}` };
  const code = stdout.trim();
  if (!TOTP_PATTERN.test(code)) {
    return { code: '', detail: t('errors.subscription.ipRebind.codeCommandMalformed') };
  }
  return { code, detail: null };
}

/**
 * Run the REDIACC_IP_REBIND_CODE_COMMAND program once with the active config
 * name and return the six digits it printed. Its stdin is closed, its stdout
 * is read and never echoed, and its stderr is quoted only when it fails.
 */
function codeFromCommand(command: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const fail = (detail: string, stderr: string): void => {
      const tail = endOf(stderr.trim(), CODE_COMMAND_STDERR_TAIL);
      reject(
        mismatchError(
          t('errors.subscription.ipRebind.codeCommandFailed', {
            command,
            detail: tail === '' ? detail : `${detail}: ${tail}`,
          })
        )
      );
    };
    let stdout = '';
    let stderr = '';
    let child: ReturnType<typeof spawn>;
    try {
      child = spawn(command, [getEffectiveConfigName()], {
        stdio: ['ignore', 'pipe', 'pipe'],
        timeout: CODE_COMMAND_TIMEOUT_MS,
      });
    } catch (error) {
      fail((error as Error).message, '');
      return;
    }
    child.stdout?.on('data', (chunk: Buffer) => {
      stdout += chunk.toString('utf8');
    });
    child.stderr?.on('data', (chunk: Buffer) => {
      stderr += chunk.toString('utf8');
    });
    child.on('error', (error) => fail(error.message, stderr));
    let settled = false;
    const settle = (status: number | null, signal: NodeJS.Signals | null): void => {
      if (settled) return;
      settled = true;
      const outcome = judgeCodeOutcome(status, signal, stdout);
      if (outcome.detail === null) resolve(outcome.code);
      else fail(outcome.detail, stderr);
    };
    child.on('close', settle);
    // 'close' waits for the pipes to end, and a grandchild that inherited them holds them open past the
    // timeout, which kills only the direct child. After the program exits the pipes get a short drain, then go.
    child.on('exit', (status, signal) => {
      setTimeout(() => {
        child.stdout?.destroy();
        child.stderr?.destroy();
        settle(status, signal);
      }, CODE_COMMAND_DRAIN_MS).unref();
    });
  });
}

/**
 * For a wrong or reused code, the line to print before asking again. Every
 * other refusal is final and is thrown from here with its localized message;
 * an error this module does not recognise (401, CLIENT_IP_UNKNOWN, a network
 * failure) is rethrown as the server or transport reported it.
 */
function describeRebindFailure(error: unknown): string | null {
  const e = error as Partial<AccountFetchError>;
  const details = e.details ?? {};
  switch (e.code) {
    case API_TOKEN_IP_REBIND_ERROR_CODES.TOTP_INVALID:
      return t('errors.subscription.ipRebind.wrongCode', {
        remaining: String(details.attemptsRemaining ?? STATUS_DEFAULTS.UNKNOWN_PLACEHOLDER),
      });
    case API_TOKEN_IP_REBIND_ERROR_CODES.TOTP_REPLAYED:
      return t('errors.subscription.ipRebind.replayed');
    case API_TOKEN_IP_REBIND_ERROR_CODES.IP_REBIND_LOCKED: {
      const retryAfter = Number(details.retryAfter);
      const minutes = Number.isFinite(retryAfter) ? Math.max(1, Math.ceil(retryAfter / 60)) : 1;
      throw refusal(e, t('errors.subscription.ipRebind.locked', { minutes: String(minutes) }));
    }
    case API_TOKEN_IP_REBIND_ERROR_CODES.IP_REBIND_DISABLED:
      throw refusal(e, t('errors.subscription.ipRebind.disabled'));
    case API_TOKEN_IP_REBIND_ERROR_CODES.IP_REBIND_UNAVAILABLE:
      throw refusal(
        e,
        details.reason === 'not_first_use'
          ? t('errors.subscription.ipRebind.notFirstUse')
          : t('errors.subscription.ipRebind.reloginOnly')
      );
    default:
      return null;
  }
}

/** The refused request's own status and code, so call sites that check either keep working. */
function mismatchError(message: string): AccountFetchError {
  return Object.assign(new Error(message), {
    status: 403,
    code: TOKEN_IP_MISMATCH,
  });
}

/**
 * A final refusal from the rebind route, localized. It keeps the ORIGINAL
 * request's 403 TOKEN_IP_MISMATCH, so call sites see one failure whatever the
 * move ran into; the route's own code and body stay in `details`.
 */
function refusal(source: Partial<AccountFetchError>, message: string): AccountFetchError {
  return Object.assign(mismatchError(message), {
    details: {
      ...source.details,
      rebindStatus: source.status,
      rebindCode: source.code,
    },
  });
}
