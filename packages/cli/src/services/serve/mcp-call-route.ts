/**
 * `POST /v1/mcp/call`: one hosted MCP `tools/call` under an agent grant
 * (agent/plans/PLAN-rmcp-agent-grants.md Design 4, PLAN-rmcp-remote-worker.md Design 1).
 *
 * The MCP Worker forwards `{grantId, secret, tool, args, requestId, attachMs}` through the proxy's
 * `McpExecutor` RPC (workers/proxy/src/org-executor.ts `mcpCall`), and this route answers
 * `{result: CallToolResult}` or `{job: {jobId, machine}}`, with `configChange` beside either when the run
 * changed its copy of the grant's document: its write intents are sealed under the grant's intent key and posted to
 * the account server for approval (agent-grant-intents.ts), never returned in clear; a grant run never pushes. In the container it is reachable only through that
 * RPC: the Durable Object's public forward refuses the path. A daemon (Design 8 of PLAN-rmcp-agent-grants.md)
 * has no MCP Worker in front of it, and the on-premise caller posts the same body to it directly. Neither
 * placement takes a bearer on this route: the split secret IS the grant's credential, and the account server
 * judges it (`POST /configs/agent-session`) before anything opens. The agent secret `secret` arrives in the
 * body and is handed to the grant session (agent-grant-session.ts) and nowhere else: not to a log line, an
 * audit event or an error.
 *
 * Every call takes the executor's own path, in its order, so a hosted call and the same command typed at
 * `/v1/command` get the same checks (D18):
 *
 *   1. the grant session opens or is rebuilt from `secret`, and its config is brought to the store's version;
 *   2. the tool must be a proxy-surface registry tool the grant's scope admits (read-only flag, tool list);
 *   3. the grant's machine and repo globs must admit the target the command resolves to (mcp-call-scope.ts);
 *   4. `runAiTool` (services/ai/tools.ts) prepares the command (`prepareCommand`) and asks `authorize`, the
 *      enforcement point of `decide`, with the grant's opt-ins, before anything is dispatched; the context
 *      carries `MCP_GATE`, so the guard pipeline's slots apply, and a call of a `destructive` command whose
 *      target is not a fork is refused with `IRREVERSIBLE_CLI_ONLY` and the CLI line that runs it
 *      (guards/mcp-irreversible.ts). A call `decide` holds for a confirmation is put to the grant's person on the
 *      approve page (mcp-approval.ts); with their yes for exactly this call it is judged once more, every slot
 *      included, under a gate that lends that one grant;
 *   5. a mutating command is audited as `started` first and is refused when that cannot be delivered, then
 *      runs against the session's config and has its outcome audited (mcp-call-dispatch.ts).
 *
 * Time: the container answers within `attachMs`. A run that has started a job by then answers its job
 * handle and keeps running, and `job_wait` answers its latest status at the ceiling.
 */

import type { CallToolResult } from '@modelcontextprotocol/server';
import { grantMayAskDelete } from '@rediacc/shared/approval';
import { type ContractCommand, getCommand } from '@rediacc/shared/cli-contract';
import { MAX_RUN_ID_CHARS, PROXY_ROUTES } from '@rediacc/shared/cli-contract/wire';
import { getMcpTool, type McpToolEntry } from '@rediacc/shared/mcp/registry';
import { FOREIGN_TEXT_NOTE, handsOnForeignText } from '@rediacc/shared/mcp/wire';
import { omitKey } from '@rediacc/shared/utils/omit-key';
import type { Context, Hono } from 'hono';
import { z } from 'zod';
import { nameIdsOfInput } from '../../utils/ids-as-names.js';
import { argvHashOf } from '../ai/approvals.js';
import { unknownRefProblem } from '../ai/config-refs.js';
import { type AiToolGate, GUARD_FAILED, MCP_GATE } from '../ai/guards/pipeline.js';
import { callTargetRef, requestOf, runAiTool } from '../ai/tools.js';
import { lineWithinLimits } from '../core/outside-names.js';
import {
  createOutputState,
  createRequestConfigScope,
  runInRequestContext,
} from '../core/request-context.js';
import { pieceOf } from '../redact/window.js';
import { type AgentIntentsOutcome, postAgentGrantIntents } from './agent-grant-intents.js';
import { registerAgentGrantRevokeRoute } from './agent-grant-revoke-route.js';
import {
  type AgentGrantHandle,
  type AgentGrantSessions,
  AgentSessionRefused,
  AgentSessionUnavailable,
} from './agent-grant-session.js';
import { createSessionRedactor } from './ai-redactor.js';
import { AUDIT_UNAVAILABLE, AuditUnavailableError } from './audit.js';
import type { BusyCounter } from './busy.js';
import type { DispatchOutcome } from './command-dispatch.js';
import { cannotKeep } from './delete-check.js';
import type { ServeDeps } from './deps.js';
import { JOB_WAIT_CEILING_MS, JOB_WAIT_INTERVAL_MS } from './job-wait-limits.js';
import { keepingDeletes } from './kept-delete.js';
import {
  APPROVAL_WAIT_MS,
  approvedCallGate,
  askPerson,
  type PinnedCall,
  pinnedCall,
} from './mcp-approval.js';
import { dispatcher, HandedBack, WindowPassed } from './mcp-call-dispatch.js';
import {
  type Envelope,
  envelopeOf,
  GRANT_ENDED,
  isPageable,
  jobFinished,
  toolError,
} from './mcp-call-result.js';
import { globRefusal, isLimited, scopeAdmitsTool, targetFrom } from './mcp-call-scope.js';
import { deleteFacts, type Spending, spendApproval } from './mcp-delete.js';
import { personAnswer, refusedCall } from './mcp-refusal.js';
import { resolveExecutorTarget } from './policy.js';
import { pageOf } from './result-page.js';
import { sliceRecorderOf } from './sliced-config.js';

/** The reason a local-only tool gives when its registry entry states none. */
const NOT_SERVED_REMOTELY = 'it is not served remotely';

const GRANT_ID = /^[A-Za-z0-9_-]{1,128}$/;

/** What the MCP Worker posts (workers/mcp/src/executor.ts `McpCallForward`). Strict: no field can smuggle anything in. */
const McpCallRequestSchema = z.strictObject({
  grantId: z.string().regex(GRANT_ID),
  secret: z.string().min(1).max(256),
  tool: z.string().min(1).max(200),
  args: z.record(z.string(), z.unknown()),
  requestId: z.string().min(1).max(MAX_RUN_ID_CHARS),
  attachMs: z.number().int().min(1).max(120_000),
});

/** What the proxy posts to the revoke route: the grant id alone, never the secret. */
const McpRevokeRequestSchema = z.strictObject({ grantId: z.string().regex(GRANT_ID) });

export interface McpCallRouteOptions {
  busy: BusyCounter;
}

/** The pause between two `job_wait` reads, with the test override REDIACC_MCP_JOB_WAIT_INTERVAL_MS (a positive integer), as the heartbeat's REDIACC_PROXY_HEARTBEAT_MS. */
function jobWaitIntervalMs(): number {
  const raw = process.env.REDIACC_MCP_JOB_WAIT_INTERVAL_MS;
  const positive = raw !== undefined && /^[1-9]\d*$/.test(raw);
  return positive ? Number.parseInt(raw, 10) : JOB_WAIT_INTERVAL_MS;
}

/** One tool call's pieces. */
interface CallContext {
  deps: ServeDeps;
  options: McpCallRouteOptions;
  /** Replaced when the connection is opened anew after a person's yes ({@link approvedRun}). */
  handle: AgentGrantHandle;
  entry: McpToolEntry;
  requestId: string;
  attachMs: number;
  /** The agent's secret, for the one request to its person; see the module doc. */
  secret: string;
  /** The end of a call that was answered while it goes on: only then is its change of the config whole. */
  settled?: Promise<unknown>;
  /** When the call began (epoch ms): waiting for the person takes from the window of the run. */
  startedAt: number;
}

/** What one call answers: a result for the Worker to pass on, or the handle of a job that outlived the window. */
type Answer = { result: CallToolResult } | { job: { jobId: string; machine?: string } };

/** A finished dispatch, or the answer that ends the call before or without one. */
type Ran = { outcome: DispatchOutcome; command: string } | Answer;

/** The answer for what the dispatch threw: the window, an unrecordable change, or (rethrown) a fault. */
function thrownAnswer(error: unknown, call: CallContext): Answer {
  if (error instanceof HandedBack) {
    call.settled = error.settled;
    return { job: { jobId: error.jobId, ...(error.machine ? { machine: error.machine } : {}) } };
  }
  if (error instanceof WindowPassed) {
    call.settled = error.settled;
    const seconds = Math.round(call.attachMs / 1000);
    return {
      result: toolError(
        'TIMEOUT',
        `The command did not finish within ${seconds} s and started no job to follow; check its effect before retrying.`
      ),
    };
  }
  if (error instanceof AuditUnavailableError) {
    return {
      result: toolError(
        AUDIT_UNAVAILABLE,
        `The executor refuses "rdc ${call.entry.command}": its audit record could not be delivered (${error.message}), and a change it cannot record is not made. Retry when the account server is reachable.`
      ),
    };
  }
  throw error;
}

/** The code of a call `decide()` holds for a person's confirmation, the one hold an approval clears. */
const NEEDS_PERSON = 'CONFIRMATION_REQUIRED';

/** Steps 4 and 5 for one call: `runAiTool` decides and, when allowed, runs the dispatch; a held call is put to the person. */
async function guarded(
  call: CallContext,
  command: ContractCommand,
  request: ReturnType<typeof requestOf>,
  toolArgs: Record<string, unknown>,
  gate: AiToolGate
): Promise<Ran> {
  const { handle, entry } = call;
  const waited = Date.now() - call.startedAt;
  let captured: DispatchOutcome | undefined;
  const dispatch = dispatcher(
    {
      deps:
        gate.deletes === true
          ? { ...call.deps, executor: keepingDeletes(call.deps.executor) }
          : call.deps,
      busy: call.options.busy,
      handle,
      requestId: call.requestId,
      windowMs: gate === MCP_GATE ? call.attachMs : Math.max(1, call.attachMs - waited),
    },
    request
  );
  const redactor = redactorOf(call);
  try {
    const answer = await runAiTool(
      {
        principal: handle.principal,
        config: handle.config,
        agentGrant: handle.overrides,
        namesHidden: isLimited(handle.scope),
        authorize: call.deps.authorize,
        gate,
        redactor,
        placeholders: redactor.placeholders,
        run: async (run) => {
          const outcome = await dispatch(run);
          captured = pieceOf(command.pathKey, request.params, outcome, redactor);
          return outcome;
        },
      },
      entry,
      toolArgs,
      { toolCallId: call.requestId }
    );
    if (answer.status === 'refused' || answer.status === 'approval_required') {
      const told = answer.code === GUARD_FAILED ? foreseenByNobody(answer, handle) : answer;
      return await afterHold(call, command, request, toolArgs, { answer: told, gate });
    }
    return captured ? { outcome: captured, command: entry.command } : { result: GRANT_ENDED };
  } catch (error) {
    return thrownAnswer(error, call);
  }
}

/** What a refused call was about: its resolved target, and the name in it that the config does not hold. */
async function meantBy(
  { handle }: CallContext,
  command: ContractCommand,
  request: ReturnType<typeof requestOf>
) {
  const { params, positionals } = request;
  const machine = targetFrom(command.machineOption, command.machinePositional, params, positionals);
  const ref = callTargetRef(command, request, machine);
  const listed = !isLimited(handle.scope);
  const unknown = unknownRefProblem(command, params, positionals, handle.config, listed);
  return {
    target: await resolveExecutorTarget(command, ref, handle.config),
    ...(unknown ? { unknown } : {}),
  };
}

/** What a held or refused call answers: its run after the person's yes, where the person says it, or the refusal. */
async function afterHold(
  call: CallContext,
  command: ContractCommand,
  request: ReturnType<typeof requestOf>,
  toolArgs: Record<string, unknown>,
  { answer, gate }: { answer: Parameters<typeof refusedCall>[0]; gate: AiToolGate }
): Promise<Ran> {
  const { params, positionals } = request;
  const asked = {
    entry: command,
    request: { params, positionals },
    ...(await meantBy(call, command, request)),
  };
  const askable =
    answer.status === 'approval_required' && answer.code === NEEDS_PERSON && gate === MCP_GATE;
  const pinned = askable && (await pinnedCall(command, toolArgs, call.handle.config));
  if (!pinned) return { result: refusedCall(answer, asked) };
  const signed = requestOf(call.entry, command, pinned.args);
  const deletion = await deletionOf(call, command, signed, pinned);
  const refused = deletion && (await cannotKeep(call.deps.executor, call.handle, deletion.ref));
  if (refused) return { result: refused };
  const said = await askPerson(sessionsOf(call), {
    ...(deletion ? { deletion } : {}),
    grantId: call.handle.grantId,
    secret: call.secret,
    entry: command,
    params: signed.params,
    positionals: signed.positionals,
    guid: pinned.guid,
    waitMs: Math.min(APPROVAL_WAIT_MS, call.attachMs),
  });
  if (said.kind === 'approved') {
    return await approvedRun(call, command, toolArgs, pinned, said.seal);
  }
  const notAsked = said.kind === 'not-asked' ? said.why : undefined;
  const shown = { entry: command, request: signed };
  return { result: personAnswer(said, shown) ?? refusedCall(answer, asked, notAsked) };
}

/**
 * Run the call the person approved. The connection is opened anew first, so it is judged by the config, the policy
 * and the rights of this moment and not by those from before the wait: a withdrawn connection runs nothing. The call
 * runs as it was made, since the rights of a connection name a repository as the call does; it has to mean the very
 * repository the person signed (`pinned`), or the yes does not cover it.
 */
async function approvedRun(
  call: CallContext,
  command: ContractCommand,
  toolArgs: Record<string, unknown>,
  pinned: PinnedCall,
  /** Set for a delete ({@link deletionOf}). */
  seal?: string
): Promise<Ran> {
  const opened = await openGrant(sessionsOf(call), call.handle.grantId, call.secret);
  if (!('handle' in opened)) return { result: GRANT_ENDED };
  call.handle = opened.handle;
  const now = await pinnedCall(command, toolArgs, call.handle.config);
  const commandOf = (args: Record<string, unknown>) => {
    const { params, positionals } = requestOf(call.entry, command, args);
    return { pathKey: command.pathKey, params, positionals };
  };
  const same = (other: PinnedCall) =>
    other.guid === pinned.guid &&
    argvHashOf(commandOf(other.args)) === argvHashOf(commandOf(pinned.args));
  const stands = now !== undefined && same(now) && ticked(call, seal);
  // Last of all, so that nothing refuses after it: a delete runs on a yes that was never used before.
  const spending = stands ? await spend(seal) : 'used';
  if (spending !== 'first') {
    const asked = { entry: command, request: commandOf(pinned.args) };
    return {
      result:
        personAnswer({ kind: spending === 'used' ? 'spent' : 'no-memory' }, asked) ?? GRANT_ENDED,
    };
  }
  return await checkedRun(
    call,
    command,
    toolArgs,
    approvedCallGate(commandOf(toolArgs), { deletes: seal !== undefined })
  );
}

/** Whether the connection, as opened anew, still carries the tick its delete was approved under. */
const ticked = (call: CallContext, seal: string | undefined): boolean =>
  seal === undefined || sessionsOf(call).deletes(call.handle.grantId) !== undefined;

/** A change that can be undone needs no memory: the account server hands its receipt out once. */
const spend = (seal: string | undefined): Promise<Spending> =>
  seal === undefined ? Promise.resolve('first') : spendApproval(seal);

/** What a person is told and signs with when the call is the one delete their connection was ticked for; undefined for any other call. */
async function deletionOf(
  call: CallContext,
  command: ContractCommand,
  signed: { params: Record<string, unknown>; positionals: Record<string, unknown> },
  pinned: PinnedCall
) {
  const deletes = sessionsOf(call).deletes(call.handle.grantId);
  const ref = command.repoPositional && pinned.args[command.repoPositional];
  if (!deletes || typeof ref !== 'string' || !grantMayAskDelete(command, signed)) return undefined;
  const { config, scope } = call.handle;
  return { ref, facts: await deleteFacts(ref, config, scope), key: deletes.key };
}

/** The grant sessions the route was registered with (`registerMcpCallRoute` serves nothing without them). */
function sessionsOf({ deps }: CallContext): NonNullable<ServeDeps['agentGrants']> {
  if (!deps.agentGrants) throw new Error('The hosted MCP route runs with agent grants only.');
  return deps.agentGrants;
}

/** The refusal of a tool the grant does not list. */
const outsideScope = (tool: string): CallToolResult =>
  toolError('POLICY_DENIED', `The tool ${tool} is outside this grant's scope.`);

/** Steps 3 to 5 for one call. */
async function runTool(call: CallContext, args: Record<string, unknown>): Promise<Ran> {
  const { entry } = call;
  const command = getCommand(entry.command);
  if (!command) {
    return { result: toolError('INVALID_REQUEST', `There is no tool named ${entry.name}.`) };
  }
  // A `confirm` an AI fills in is nobody's word (mcp-refusal.ts): the call is judged without it.
  return await checkedRun(call, command, omitKey(omitKey(args, 'page'), 'confirm'), MCP_GATE);
}

/** The grant's scope for one call, then steps 4 and 5. */
async function checkedRun(
  call: CallContext,
  command: ContractCommand,
  toolArgs: Record<string, unknown>,
  gate: AiToolGate
): Promise<Ran> {
  const { entry, handle } = call;
  if (!scopeAdmitsTool(handle.scope, entry)) {
    return { result: outsideScope(entry.name) };
  }
  const request = requestOf(entry, command, toolArgs);
  const refusal = await globRefusal(handle.scope, command, request, handle.config);
  if (refusal) {
    return { result: toolError('POLICY_DENIED', refusal.reason, { missing: refusal.missing }) };
  }
  // After the limits: a refusal by them says the id that was given, and no name that the connection may not know.
  const named = nameIdsOfInput(command, toolArgs, handle.config);
  return await guarded(call, command, requestOf(entry, command, named), named, gate);
}

const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

/** The job handle of a dispatch that handed its ticket back, or undefined for one that finished. */
function jobOf(outcome: DispatchOutcome): Answer | undefined {
  const { jobId, state } = outcome.result;
  if (state !== 'running' || !jobId) return undefined;
  return { job: { jobId, ...(outcome.machineName ? { machine: outcome.machineName } : {}) } };
}

/** What cleans an answer of this call: the values its config holds now, and the shapes and names of secrets. */
const redactorOf = ({ handle }: Pick<CallContext, 'handle'>) =>
  createSessionRedactor({ config: handle.config });

/** A refusal or another answer that no command printed, as it may leave; {@link resultOf} cleans what one printed. */
function cleaned(answer: Answer, call: CallContext): Answer {
  return 'result' in answer ? { result: redactorOf(call).scrubResult(answer.result) } : answer;
}

/** Words that no command printed, as this connection may hear them: with a limit, by its names alone. */
function wordsWithin({ config, scope }: AgentGrantHandle, words: string): string {
  if (!isLimited(scope)) return words;
  const context = {
    ...{ output: createOutputState(), stdout: [], stderr: [], agent: true },
    config: createRequestConfigScope(config),
    limits: { machines: scope.machines, repos: scope.repos },
  };
  return runInRequestContext(context, () => lineWithinLimits(words));
}

/** A check that failed says why in the words of the error, which no check wrote for a connection. */
const foreseenByNobody = <T extends { reason: string }>(
  answer: T,
  handle: AgentGrantHandle
): T => ({
  ...answer,
  reason: wordsWithin(handle, answer.reason),
});

/** The same error with its words cleaned, for the answer of an unforeseen failure: first the values, then the names. */
export function cleanedError(error: unknown, call: Pick<CallContext, 'handle'>): Error {
  const words = redactorOf(call).redact(error instanceof Error ? error.message : String(error));
  const clean = new Error(wordsWithin(call.handle, words));
  if (error instanceof Error) clean.name = error.name;
  return clean;
}

/** One tool's envelope as a result: the requested page of it, an error when the command failed. */
function resultOf(
  call: CallContext,
  args: Record<string, unknown>,
  outcome: DispatchOutcome,
  command: string,
  extra: Partial<Envelope> = {}
): CallToolResult {
  const page = typeof args.page === 'number' ? args.page : 1;
  const foreign = handsOnForeignText(call.entry.name);
  const about = foreign ? { about: FOREIGN_TEXT_NOTE } : {};
  const envelope = { ...about, ...envelopeOf(outcome, command), ...extra };
  // Cleaned as an object, so that it is still JSON, and before it is cut into pages, where half a value would pass.
  // Over the finished text only the known values go, for one that stands in a key or across two fields.
  const redactor = redactorOf(call);
  const text = redactor.redactKnown(JSON.stringify(redactor.scrub(envelope), null, 2)).text;
  const result = pageOf(text, page, isPageable(call.entry), !envelope.success);
  // A later page starts in the middle of the text, so the note stands before it.
  if (!foreign || page === 1) return result;
  const note = { type: 'text' as const, text: FOREIGN_TEXT_NOTE };
  return { ...result, content: [note, ...(result.content ?? [])] };
}

/**
 * `job_wait`: repeat `job status` until the job is terminal, the read fails, or the next read would pass the
 * ceiling (Design 5), each read a full call through the same checks.
 */
async function waitForJob(call: CallContext, args: Record<string, unknown>): Promise<Answer> {
  const started = Date.now();
  const ceiling = Math.min(call.attachMs, JOB_WAIT_CEILING_MS);
  const interval = jobWaitIntervalMs();
  for (;;) {
    const ran = await runTool(call, args);
    if (!('outcome' in ran)) return cleaned(ran, call);
    const { outcome, command } = ran;
    const waited = Date.now() - started;
    const envelope = envelopeOf(outcome, command);
    if (!envelope.success || jobFinished(envelope)) {
      return { result: resultOf(call, args, outcome, command, { waited_ms: waited }) };
    }
    if (waited + interval >= ceiling) {
      const hint = { waited_ms: waited, next: 'job_wait', nextPollSeconds: interval / 1000 };
      return { result: resultOf(call, args, outcome, command, hint) };
    }
    await sleep(interval);
  }
}

/** The answer of one call, as the Worker passes it on. */
async function answerCall(call: CallContext, args: Record<string, unknown>): Promise<Answer> {
  if (call.entry.name === 'job_wait') return await waitForJob(call, args);
  const ran = await runTool(call, args);
  if (!('outcome' in ran)) return cleaned(ran, call);
  return jobOf(ran.outcome) ?? { result: resultOf(call, args, ran.outcome, ran.command) };
}

/** An HTTP answer, or the grant handle step 1 produced. */
type Opened = { handle: AgentGrantHandle } | { status: 200 | 502; body: unknown };

/** Step 1: open or rebuild the grant session, and say what a refused or unavailable account means for the call. */
async function openGrant(
  sessions: NonNullable<ServeDeps['agentGrants']>,
  grantId: string,
  secret: string
): Promise<Opened> {
  try {
    return { handle: await sessions.acquire(grantId, secret) };
  } catch (error) {
    if (error instanceof AgentSessionRefused) return { status: 200, body: { result: GRANT_ENDED } };
    if (error instanceof AgentSessionUnavailable) {
      return { status: 502, body: { error: error.message, code: 'EXECUTOR_FAILED' } };
    }
    throw error;
  }
}

/** The refusal of a tool this server does not serve: a local tool names its registry reason (D57: it reads the caller's own disk or needs a terminal), any other name is unknown. */
function unservedTool(tool: string, entry: McpToolEntry | undefined): CallToolResult {
  const refusal = entry
    ? `The tool ${tool} runs only on the caller's own machine: ${entry.localReason ?? NOT_SERVED_REMOTELY}`
    : `There is no tool named ${tool} on this server.`;
  return toolError('INVALID_REQUEST', refusal);
}

/** The answer with what became of its config change: a note in the result's text, and the state beside it. */
/** Said of a call that was answered with its job while it had changed the config already. */
const CHANGE_FOLLOWS: AgentIntentsOutcome = {
  state: 'pending',
  note: 'This call changes the config. The change is handed over when the job has ended; then it waits for the grant owner to approve it in the portal.',
};

function withChangeNote(answer: Answer, change: AgentIntentsOutcome) {
  const configChange = { state: change.state, note: change.note };
  if (!('result' in answer)) return { ...answer, configChange };
  const content = [...(answer.result.content ?? []), { type: 'text' as const, text: change.note }];
  return { result: { ...answer.result, content }, configChange };
}

/** The audit's word for a change of the config that nobody can approve any more. */
const CONFIG_CHANGE_DROPPED = 'config_change_dropped';

const recordDropped = ({ deps, handle, entry, requestId }: CallContext) =>
  Promise.resolve(
    deps.audit?.({
      ...{ principal: handle.principal, commandPath: entry.command, requestId },
      ...{ functionName: CONFIG_CHANGE_DROPPED, params: {}, destructive: false },
      ...{ success: false, exitCode: 1, durationMs: 0 },
    })
  );

/**
 * The answer, with what became of the call's change of the config. A call that was answered with its job, or because its
 * window had passed, goes on and can still change it, so its change is handed over once, whole, when it has ended. Nobody
 * reads an answer any more then, so a change that is dropped is written into the audit.
 */
async function withItsChange(
  call: CallContext,
  answer: Answer,
  from: { sessions: AgentGrantSessions; grantId: string; secret: string; requestId: string }
): Promise<Answer | ReturnType<typeof withChangeNote>> {
  const recorder = sliceRecorderOf(call.handle.config);
  const handOver = async () => {
    const intents = recorder?.intents();
    return intents ? await postAgentGrantIntents(from.sessions, from, intents) : undefined;
  };
  const { settled } = call;
  if (settled === undefined) {
    const change = await handOver();
    return change ? withChangeNote(answer, change) : answer;
  }
  // Tracked, so that the executor stays awake until the change is out.
  void call.options.busy
    .track(async () => {
      await settled.catch(() => undefined);
      if ((await handOver())?.state === 'dropped') await recordDropped(call);
    })
    .catch(() => undefined);
  return recorder?.intents() ? withChangeNote(answer, CHANGE_FOLLOWS) : answer;
}

/** The longest reason an unforeseen failure carries on. */
const FAILURE_REASON_MAX = 300;

/** The body of an unforeseen failure: the error's name and message with the call's secret cut out, under `EXECUTOR_FAILED`. */
export function failureBody(error: unknown, raw: unknown): { error: string; code: string } {
  const secret = (raw as { secret?: unknown } | null)?.secret;
  const name = error instanceof Error ? error.name : typeof error;
  let message = error instanceof Error ? error.message : String(error);
  if (typeof secret === 'string' && secret !== '') message = message.split(secret).join('[secret]');
  return {
    error: Array.from(`${name}: ${message}`).slice(0, FAILURE_REASON_MAX).join(''),
    code: 'EXECUTOR_FAILED',
  };
}

/** Register `POST /v1/mcp/call` in both placements, and the revoke route of each: see the module doc. */
export function registerMcpCallRoute(
  app: Hono,
  deps: ServeDeps,
  options: McpCallRouteOptions
): void {
  const sessions = deps.agentGrants;
  if (!sessions) return;

  const serveCall = async (c: Context, raw: unknown) => {
    const parsed = McpCallRequestSchema.safeParse(raw);
    if (!parsed.success) {
      return c.json({ error: 'The call is malformed.', code: 'INVALID_REQUEST' }, 400);
    }
    const { grantId, secret, tool, args, requestId, attachMs } = parsed.data;

    const entry = getMcpTool(tool);
    if (entry?.surface !== 'proxy') return c.json({ result: unservedTool(tool, entry) });
    const opened = await openGrant(sessions, grantId, secret);
    if (!('handle' in opened)) return c.json(opened.body, opened.status);
    const { handle } = opened;
    if (!scopeAdmitsTool(handle.scope, entry)) {
      return c.json({ result: outsideScope(tool) });
    }
    const startedAt = Date.now();
    const call: CallContext = {
      deps,
      options,
      handle,
      entry,
      requestId,
      attachMs,
      secret,
      startedAt,
    };
    const answer = await answerCall(call, args).catch((error: unknown) => {
      throw cleanedError(error, call);
    });
    // A grant run changes only its own copy of the document. The change never leaves in clear: it is sealed under the
    // grant's intent key and waits on the account server for its person's approval, or is dropped, and the call says which.
    return c.json(await withItsChange(call, answer, { sessions, grantId, secret, requestId }));
  };

  app.post(PROXY_ROUTES.mcpCall, async (c) => {
    const raw: unknown = await c.req.json().catch(() => null);
    try {
      return await serveCall(c, raw);
    } catch (error) {
      // An unforeseen throw answers JSON with a code and the real reason, never the framework's bare 500 text.
      return c.json(failureBody(error, raw), 500);
    }
  });

  // A daemon's revoke route takes a bearer of an org owner or admin (box AG-OP1): the account server's push arrives over HTTP.
  if (deps.mode === 'daemon') {
    registerAgentGrantRevokeRoute(app, deps);
    return;
  }

  // A pushed revocation (box AG-S5): drop the grant's session and cached config. Only the proxy's `revokeGrant` reaches it.
  app.post(PROXY_ROUTES.mcpRevoke, async (c) => {
    const parsed = McpRevokeRequestSchema.safeParse(await c.req.json().catch(() => null));
    if (!parsed.success) {
      return c.json({ error: 'The revocation is malformed.', code: 'INVALID_REQUEST' }, 400);
    }
    return c.json({ dropped: sessions.revoke(parsed.data.grantId) });
  });
}
