/**
 * Running a command through `--proxy`, from the root preAction hook.
 *
 * Interception happens HERE, before the action body runs, and that placement is
 * the whole point of this file. A command's action body reads local config on its
 * way to the executor (utils/repo-executor.ts asks configService for the
 * repository, then writes back a network id), and a proxy client has no config.
 * Intercepting deeper meant the command died before it reached the wire.
 *
 * So the local action never runs at all. This turns the parsed command back into
 * intent (a path and its options), sends that, renders the executor's events as
 * though the work were local, prints whatever the command printed, and ends the
 * process with the exit code the command chose.
 */

import type { ContractCommand } from '@rediacc/shared/cli-contract';
import { getCommand } from '@rediacc/shared/cli-contract';
import { formatElapsed } from '@rediacc/shared/formatters/elapsed';
import type { Command } from 'commander';
import { t } from '../../i18n/index.js';
import { getOutputFormat } from '../../utils/errors.js';
import {
  formatStepProgressLine,
  formatStepRetryLine,
  getActiveLabel,
  getDoneLine,
  type StepProgressFields,
  type StepRetryFields,
} from '../../utils/timeline.js';
import { plainEvent, plainWords, programLines } from '../core/foreign-text.js';
import { writeNames } from '../core/names-on-stdout.js';
import { outputService } from '../core/output.js';
import { answersItself } from '../core/own-answer.js';
import { exitProcess, writeStderr, writeStdout, yesGiven } from '../core/request-context.js';
import { backgroundEnvelope, backgroundStartedHint } from './job-client.js';
import type { ProxyCommandOutcome } from './proxy-client.js';
import { proxyClientOf } from './proxy-client-of-login.js';
import type { ProxyClientOptions, ProxyGate, ProxyRunOptions } from './proxy-client-options.js';
import type { RenetEvent } from './types.js';

/**
 * Commands that always run here and never take the proxy branch, whatever `--proxy` or REDIACC_PROXY_URL say. The
 * `telemetry` verbs switch the usage data of THIS device, also for somebody who works through a proxy. `auth token` mints the credential the proxy
 * itself needs, from the account server: with REDIACC_PROXY_URL exported, `REDIACC_TOKEN=$(rdc auth token)`
 * used to hit the proxy branch, print its refusal envelope on stdout, and hand that JSON to the next
 * call as a token (bench, 2026-11-05).
 */
const NEVER_PROXIED_COMMANDS: ReadonlySet<string> = new Set([
  'auth token',
  'telemetry off',
  'telemetry on',
  'telemetry status',
]);

/** The proxy URL a command runs through, or undefined when it runs here. */
export function proxyUrlFor(
  commandPath: string,
  flag: string | undefined,
  env: string | undefined
): string | undefined {
  if (NEVER_PROXIED_COMMANDS.has(commandPath)) return undefined;
  return flag ?? env;
}

/**
 * Refuse a command that cannot work through the proxy.
 *
 * Three kinds cannot, and the contract marks each one with a reason:
 *   - INTERACTIVE (term connect, repo tunnel): they need a TTY on the operator's
 *     terminal wired to a live session.
 *   - CLIENT-SIDE TRANSFER (repo sync upload/download/status): the files are on
 *     the operator's laptop, and the executor cannot reach them.
 *   - LOCAL EFFECT (config cert-cache pull, cluster kubeconfig, config machine
 *     scan-keys): the command reaches a machine, but its real effect is a write
 *     into the CALLER's own state. Proxied, the executor would write the file on
 *     its own disk and hand back a path that does not exist here. `scan-keys` is
 *     worse still: it would scan from the executor's network position, not yours,
 *     and record the answer in the wrong config.
 *
 * The reason string comes from the contract rather than from this function, so a
 * newly excluded command explains itself without anyone editing this file. A
 * contract invariant guarantees the reason is present whenever proxyCapable is
 * false, which is why it can be printed unconditionally.
 *
 * Called from the root preAction hook, so the operator learns this before
 * anything runs rather than after a confusing failure deep inside a request.
 */
export function assertProxyCapable(
  commandPath: string,
  proxyCapable: boolean,
  proxyBlockedReason?: string
): void {
  if (proxyCapable) return;

  throw new Error(
    proxyBlockedReason ??
      `"rdc ${commandPath}" cannot run through --proxy. It needs your local terminal or ` +
        `filesystem, which the executor cannot reach. Run it without --proxy.`
  );
}

/**
 * Detachable verbs that `--background` must still refuse locally, with the reason, until agent/plans/PLAN-detached-jobs.md (J4, J22) runs each as one job with its follow-up code on the ticket. A verb leaves this table in the change that adds it to CONVERTED (packages/cli/src/services/jobs/plans.ts).
 *
 * `--background` gives EVERY machine call of the verb a zero attach window, probes included (executor-factory's attachDecorator), so each returns its ticket at once. For these verbs that is unsafe, per the J0 audit in that plan: a later call starts before the earlier job finishes, a probe answers empty and fails open, or a local step records a result that has not happened. `repo migrate -b` deletes the source while its delta push still reads it. The proxy path is unaffected: it detaches and follows each call to completion.
 */
export const BACKGROUND_UNSAFE: Record<string, string> = {};

/**
 * Refuse `--background` for a command that cannot become a detached job.
 *
 * Two checks, in order. A detachable verb named in BACKGROUND_UNSAFE is refused with its reason, because `--background` detaches every machine call of a verb with follow off. Otherwise the message derives from the contract's `proxyBlockedReason`, since `detachable` is `proxyCapable` minus jobs: a command that cannot be proxied cannot be detached for the same reasons (it needs a terminal, transfers local files, or writes the caller's own config), and a `rdc job *` command manages jobs rather than doing machine work, so backgrounding one is circular.
 */
export function assertDetachable(commandPath: string, entry: ContractCommand | undefined): void {
  const unsafe = BACKGROUND_UNSAFE[commandPath];
  if (entry?.detachable && unsafe) {
    throw new Error(
      `"rdc ${commandPath}" cannot run with --background yet: it ${unsafe}. ` +
        `Run it without --background; it keeps running on the machine only through --proxy.`
    );
  }
  if (entry?.detachable) return;

  if (entry?.detachBlockedReason) {
    throw new Error(
      `"rdc ${commandPath}" cannot run in the background: ${entry.detachBlockedReason}`
    );
  }

  if (entry?.domain === 'job') {
    throw new Error(
      `"rdc ${commandPath}" manages detached jobs, so it cannot itself run in the background. ` +
        `Follow a job you started with "rdc job logs".`
    );
  }

  throw new Error(
    entry?.proxyBlockedReason ??
      `"rdc ${commandPath}" cannot run in the background: --background starts the work as a ` +
        `detached job, which only machine-plane commands that survive a dropped connection support.`
  );
}

/**
 * Commander camelCases a long flag when it stores the value: `--skip-router-restart`
 * is read back as `skipRouterRestart`. The wire speaks long flags, because that
 * is what the contract declares and what the executor validates against.
 */
function optionKey(long: string): string {
  return long.replaceAll(/-([a-z])/g, (_, letter: string) => letter.toUpperCase());
}

/**
 * The options the operator actually gave, keyed the way the wire wants them.
 *
 * Read from the ACTION command, so only that command's own options travel. The
 * root's options (--proxy, --config, --output) are the client's business and stay
 * here; sending --proxy to a proxy would be absurd, and sending --config would be
 * asking the executor to use a config file that exists on somebody else's laptop.
 *
 * Only DECLARED options are read, so nothing can travel that the executor would
 * not accept: the contract is the same list on both sides of the wire.
 */
export function paramsFromCommand(
  entry: ContractCommand,
  actionCommand: Command
): Record<string, unknown> {
  const opts = actionCommand.opts();
  const params: Record<string, unknown> = {};

  for (const option of entry.options) {
    if (!option.valueTaking && option.long.startsWith('no-')) {
      // Commander stores `--no-start` as `start: false`, so the flag is read there: under its own name it never existed, and a proxied `repo up --no-start` started the services.
      if (opts[optionKey(option.long.slice(3))] === false) params[option.long] = true;
      continue;
    }
    const value = opts[optionKey(option.long)];
    if (value === undefined) continue;
    // A switch the operator did not pass is absent, not false. Sending `false` would be harmless but noisy in the audit record of what was asked for.
    if (!option.valueTaking && value === false) continue;
    params[option.long] = value;
  }

  return params;
}

/**
 * The positional values the operator gave, keyed by positional NAME.
 *
 * Read off the parsed command's `processedArgs`, which Commander fills in the
 * exact order it registered its arguments, the same order the generator emitted
 * `entry.positionals`, so index i is positional i. Only DECLARED positionals
 * travel: nothing here can carry a token the contract did not describe.
 */
export function positionalsFromCommand(
  entry: ContractCommand,
  actionCommand: Command
): Record<string, unknown> {
  // Commander fills processedArgs at parse time, aligned with registeredArguments.
  const args = actionCommand.processedArgs as unknown[];
  const positionals: Record<string, unknown> = {};

  entry.positionals.forEach((positional, index) => {
    const value = args[index];
    if (value == null || (Array.isArray(value) && value.length === 0)) return;
    positionals[positional.name] = value;
  });

  return positionals;
}

/**
 * The machine this command targets, read from whichever binding the operator
 * used: the FLAG (`machineOption`, in params) or the POSITIONAL
 * (`machinePositional`, in positionals). Undefined when the command names no
 * machine (a cluster op), in which case a dropped stream cannot be re-attached
 * and the client surfaces the truncation as before.
 */
function targetMachine(
  entry: ContractCommand,
  params: Record<string, unknown>,
  positionals: Record<string, unknown>
): string | undefined {
  const fromFlag = entry.machineOption ? params[entry.machineOption] : undefined;
  if (typeof fromFlag === 'string') return fromFlag;
  const fromPositional = entry.machinePositional ? positionals[entry.machinePositional] : undefined;
  return typeof fromPositional === 'string' ? fromPositional : undefined;
}

/** The engine sends each line without its line break, and an empty one without a text. */
const asLine = (msg = ''): string => (msg.endsWith('\n') ? msg : `${msg}\n`);

/**
 * Render a proxied event exactly as a local run renders it.
 *
 * The events ARE renet's events, forwarded verbatim, so they go through the same
 * timeline helpers. An operator watching `rdc --proxy repo up` sees the same
 * steps ticking over in the same shapes as `rdc repo up`; the only difference is
 * where the SSH happened. The output of a program that was asked for itself (`repo exec`) is printed as it is.
 */
export function renderEvent(said: RenetEvent, isAnswerOfRdc = true): void {
  const event = plainEvent(said);
  // Under `-o json` stdout is the one envelope, so the step timeline goes to stderr.
  const writeStep = getOutputFormat() === 'json' ? writeStderr : writeStdout;
  switch (event.type) {
    case 'step_start':
      writeStep(`⠋ ${getActiveLabel(event.name ?? '')}...`);
      break;
    case 'step_done':
      if (!event.name || event.duration_ms === undefined) break;
      writeStep(
        `\r✔ ${getDoneLine(event.name, event.detail)} (${formatElapsed(event.duration_ms)})\n`
      );
      break;
    case 'step_progress':
      writeStep(`\r${formatStepProgressLine(event as RenetEvent & StepProgressFields)}`);
      break;
    case 'step_retry':
      writeStep(`\r${formatStepRetryLine(event as RenetEvent & StepRetryFields)}\n`);
      break;
    case 'log':
      if (event.level === 'error' || event.level === 'fatal' || event.level === 'warning') {
        writeStderr(`  ${event.msg ?? ''}\n`);
      }
      break;
    case 'output':
      writeStdout(asLine(isAnswerOfRdc ? programLines(event.msg ?? '') : event.msg));
      break;
  }
}

/** Where a run goes and how; the rest is what this device's login holds (proxy-client-of-login.ts), unless it is given here. */
export interface ProxyRunContext extends Partial<Omit<ProxyClientOptions, 'baseUrl'>> {
  baseUrl: string;
  /** `-b` / `--background`: ask the executor for the job's ticket at once instead of following the job. */
  background?: boolean;
  /** The approval that the account server wants before the command is sent. */
  gate?: ProxyGate;
}

/**
 * Run the command at the executor and end the process with its exit code.
 *
 * Never returns: the local action must not run afterwards. `exitProcess` is used
 * rather than process.exit so that this stays correct if it is ever reached from
 * inside a dispatch (it unwinds that request instead of killing the process).
 */
export async function runCommandThroughProxy(
  commandPath: string,
  actionCommand: Command,
  context: ProxyRunContext
): Promise<never> {
  const entry = getCommand(commandPath);
  if (!entry) {
    // Unreachable in practice: the contract is generated from this very tree.
    throw new Error(`"rdc ${commandPath}" is not in the contract, so it cannot be proxied.`);
  }

  const { baseUrl, background = false, gate, ...given } = context;
  const client = proxyClientOf(baseUrl, given);

  const params = paramsFromCommand(entry, actionCommand);
  const positionals = positionalsFromCommand(entry, actionCommand);
  const machine = targetMachine(entry, params, positionals);

  const isAnswerOfRdc = answersItself(entry);
  const render = (event: RenetEvent) => renderEvent(event, isAnswerOfRdc);
  const run = (answered: Pick<ProxyRunOptions, 'confirmed' | 'question' | 'askFirst'>) =>
    client.run(commandPath, params, positionals, render, machine ? { machine } : undefined, {
      background,
      ...(gate ? { gate } : {}),
      ...answered,
    });
  const outcome = await runConfirmed(run);
  if (!outcome) return exitProcess(0);

  const ticketed = Boolean(outcome.running && outcome.jobId && outcome.machine);
  writeOutcome(
    ticketed && getOutputFormat() === 'json' ? withoutCapturedOutput(outcome) : outcome,
    isAnswerOfRdc
  );
  if (ticketed && outcome.jobId && outcome.machine) {
    writeTicket(outcome.jobId, outcome.machine, commandPath);
  }
  return exitProcess(outcome.exitCode);
}

/**
 * Run the command, and put the question it was refused at to this terminal: a yes sends it again as
 * confirmed, a no ends it here (undefined). With no terminal the refusal is the answer, as it is for
 * a run without `--proxy`. Where the first run was approved with a passkey, the second needs an approval of its own, which names
 * the question: the first one covered a command that had not asked yet.
 */
export async function runConfirmed(
  run: (
    answered: Pick<ProxyRunOptions, 'confirmed' | 'question' | 'askFirst'>
  ) => Promise<ProxyCommandOutcome>
): Promise<ProxyCommandOutcome | undefined> {
  const outcome = await run({ confirmed: yesGiven() });
  const question = outcome.confirmQuestion;
  if (question === undefined || process.stdin.isTTY !== true) return outcome;
  const { askConfirm } = await import('../../utils/prompt.js');
  if (await askConfirm(question)) {
    return run({ confirmed: true, question, askFirst: outcome.isApproved === true });
  }
  outputService.info(t('status.cancelled'));
  return undefined;
}

/** Under `-o json` a `-b` ticket is the one envelope on stdout, so the output the starting result line carried is not printed beside it. */
export function withoutCapturedOutput(outcome: ProxyCommandOutcome): ProxyCommandOutcome {
  const rest: ProxyCommandOutcome = { ...outcome, stdout: '' };
  delete rest.stdoutBytes;
  return rest;
}

/** Hand the `-b` ticket to the operator: the one envelope under `-o json`, the hint on stderr otherwise (stdout belongs to the command). */
function writeTicket(jobId: string, machine: string, verb: string): void {
  if (getOutputFormat() === 'json') {
    writeStdout(`${JSON.stringify(backgroundEnvelope({ jobId, machine, verb }))}\n`);
    return;
  }
  writeStderr(`${backgroundStartedHint(jobId, machine)}\n`);
}

/** Print what the command produced at the executor, the way it would have printed locally. */
function writeOutcome(outcome: ProxyCommandOutcome, isAnswerOfRdc: boolean): void {
  // Whatever the command printed at the executor is printed here, so `rdc --proxy repo status` shows what `rdc repo status` shows. A list of file
  // names came raw, and is cleaned here when this is a terminal (names-on-stdout.ts).
  // Bytes are written exactly as the executor captured them: no newline, no re-encoding.
  if (outcome.stdoutBytes) writeStdout(outcome.stdoutBytes);
  else if (outcome.stdout) (isAnswerOfRdc ? writeNames : writeStdout)(`${outcome.stdout}\n`);
  if (outcome.stderr) {
    // What a program wrote for `repo exec` or `repo logs` is the answer itself; anything else is progress.
    writeStderr(`${isAnswerOfRdc ? programLines(outcome.stderr) : outcome.stderr}\n`);
  }

  // Renet's raw capture is deliberately NOT carried or printed. A local run drops every renet line that is not a step (or that a captureOutput verb did not choose to print itself), so printing the capture put renet's own JSON (the machine probe's repository list) on the stdout of `repo up` and `repo down`. What a verb wants shown is in `outcome.stdout` (what its action body printed) or arrives live as `output` events (passthroughOutput verbs).

  if (outcome.error) writeStderr(`${plainWords(outcome.error)}\n`);
}
