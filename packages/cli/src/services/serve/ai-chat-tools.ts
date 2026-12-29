/**
 * The chat half of ai-routes.ts: the tool-call jobs, the per-turn tool host, the tool set a turn hands the model, the grant open and the smoke refusal. Moved out so the route module stays under the line budget; the routes themselves and their request schemas stay in ai-routes.ts.
 */

import { type AiConfigs, type EffortLevel, type Profile } from '@rediacc/shared/ai';
import { maskedFormCommand } from '@rediacc/shared/ai/form';
import { cliLineOf } from '@rediacc/shared/ai/suggestion';
import { getCommand } from '@rediacc/shared/cli-contract';
import { maskParams } from '@rediacc/shared/cli-contract/mask';
import {
  type AiApprovalCommand,
  type AiEvent,
  MAX_RUN_ID_CHARS,
  type StreamLine,
} from '@rediacc/shared/cli-contract/wire';
import type { RdcConfig } from '@rediacc/shared/config-schema';
import { listProxyTools, type McpToolEntry } from '@rediacc/shared/mcp/registry';
import { jsonSchema, type LanguageModel, type ToolSet, tool } from 'ai';
import { nameIdsOfInput } from '../../utils/ids-as-names.js';
import { chatDescriptionOf, chatSchemaOf } from '../ai/config-answer.js';
import type { AiConversationFacts } from '../ai/guards/pipeline.js';
import { askingForMore, withoutMore } from '../ai/list-first.js';
import { presentTool } from '../ai/present-table.js';
import { ProviderProfileError } from '../ai/provider.js';
import {
  chatResultStore,
  type ResultScope,
  resultScopeOf,
  scopeKeyOf,
} from '../ai/result-store.js';
import { searchTool } from '../ai/search/tool.js';
import { type SmokeResult } from '../ai/smoke.js';
import { SuggestionBudget } from '../ai/suggest.js';
import {
  heardByConnection,
  isMemoRead,
  modelOutputOf,
  resultQueryTool,
  withTurnMemo,
} from '../ai/tool-results.js';
import {
  type AiToolContext,
  type AiToolGate,
  type AiToolResult,
  type AiToolSpec,
  requestOf,
  runAiTool,
} from '../ai/tools.js';
import { PRESENT_TOOL } from '../ai/ui-tools.js';
import type { RequestProof } from '../core/request-context.js';
import type { ForensicsTicket } from '../forensics/client.js';
import { JOB_ATTACH_WINDOW_MS } from '../jobs/attach.js';
import { secretSpellings } from '../redact/spellings.js';
import {
  type AgentGrantHandle,
  AgentSessionRefused,
  AgentSessionUnavailable,
} from './agent-grant-session.js';
import { formToolsOf, netOf } from './ai-chat-form-tools.js';
import {
  createSessionRedactor,
  type SessionRedactor,
  secretNamesOfConfig,
  secretsOfConfig,
  secretsOfProviders,
} from './ai-redactor.js';
import { type BusyCounter } from './busy.js';
import { archiveRefusal } from './chat-archive.js';
import { readUntilOver } from './chat-job-wait.js';
import type { DispatchOutcome } from './command-dispatch.js';
import type { ServeDeps } from './deps.js';
import { type IntentAcks, intentFlusher } from './intent-flush.js';
import { type DispatchCall, dispatcher, HandedBack } from './mcp-call-dispatch.js';
import { globRefusal, scopeAdmitsTool } from './mcp-call-scope.js';
import { OneByOne } from './one-by-one.js';
import type { KeySource } from './request-keys.js';
import type { RequestTiming } from './request-timing.js';
import type { JobFollow } from './run-index.js';
import { currentRunConfig } from './sliced-config.js';

/** Refusal code of the chat route when the request's agent grant cannot be opened. */
export const AI_GRANT_UNAVAILABLE = 'AI_GRANT_UNAVAILABLE';

/** How long one tool call may run before its turn gives up on it (a started job is handed back sooner). */
const TOOL_WINDOW_MS = 5 * 60 * 1000;

export const NO_GRANT_OVERRIDES = { allowGrandRepos: false, allowClusterOps: false } as const;

/** One chat's verified session: who the tools run as, and the config and scope they run in. */
export interface ChatSession {
  handle: AgentGrantHandle;
  sources: AiConfigs;
  /** The console config session a chat on the caller's own config runs under. */
  configSessionId?: string;
  /** The turn request's sealed keys (its conversation's tail scope key), for a chat on the caller's own config. */
  keySource?: KeySource;
  /**
   * The session's one secret redactor (ai-redactor.ts), built from the session config: every tool
   * output, stored result and history record of the chat passes it, and the second net of its
   * models (provider.ts) masks its known values in every outgoing prompt.
   */
  redactor: SessionRedactor;
}

/**
 * A chat session's redactor over its newest config: its secret values and registered secret names. A team config's turn
 * may call the provider with a key of the shared config, so the keys of its `sources` are masked as well.
 */
export function chatRedactorOf(config: RdcConfig, sources: AiConfigs = {}): SessionRedactor {
  const secrets = Object.values(sources).flatMap(secretsOfProviders);
  return createSessionRedactor({ config: currentRunConfig(config), secrets });
}

/**
 * The session's redactor, taught every value of the session's newest config first: a slice opened
 * since the session began adds its values, and none is ever dropped.
 */
export function learnedRedactorOf(session: ChatSession): SessionRedactor {
  const config = currentRunConfig(session.handle.config);
  session.redactor.learn(secretsOfConfig(config), secretNamesOfConfig(config));
  return session.redactor;
}

/** The model a chat runs on, and the profile it came from (the judge reads the profile). */
export interface BuiltModel {
  model: LanguageModel;
  profile: Profile;
  /** The name the profile resolved under, for the usage report. */
  name: string;
}

/** A session, or the refusal that answers the request instead. */
export type OpenedChat =
  { session: ChatSession } | { refusal: { error: string; code: string }; status: 400 | 403 | 503 };

/** A request id the job machinery accepts, from a conversation and a model-chosen tool call id. */
export function toolRequestId(conversationId: string, toolCallId: string): string {
  return `${conversationId}:${toolCallId}`
    .replaceAll(/[^A-Za-z0-9_.:-]/g, '_')
    .slice(0, MAX_RUN_ID_CHARS);
}

/** `work`, or a rejection when `signal` aborts first; the work itself keeps running to its own end. */
function untilAborted<T>(work: Promise<T>, signal: AbortSignal | undefined): Promise<T> {
  if (!signal) return work;
  return new Promise<T>((resolve, reject) => {
    const abort = () => reject(new Error('The chat was cancelled.'));
    if (signal.aborted) abort();
    signal.addEventListener('abort', abort, { once: true });
    work.then(resolve, reject).finally(() => signal.removeEventListener('abort', abort));
  });
}

/** A machine job a tool call started. */
export interface StartedJob {
  jobId: string;
  machine: string;
}

/**
 * The machine jobs of one tool call, cancelled when the chat aborts. Once the call settles without
 * an abort, a job it handed back is the user's to follow and is never cancelled; once the chat has
 * aborted, every job the still-running command announces is cancelled on arrival.
 */
class ToolCallJobs {
  private readonly jobs: (StartedJob & { startedAt: number })[] = [];
  /** Empty while the call runs, then `aborted` or `settled`, whichever came first. */
  private readonly phase = new Set<'aborted' | 'settled'>();

  constructor(
    signal: AbortSignal | undefined,
    private readonly cancel: (job: StartedJob) => void
  ) {
    if (!signal) return;
    const abort = () => {
      if (this.phase.size > 0) return;
      this.phase.add('aborted');
      // A job past the attach window is the user's to follow: a closed tab ends no setup that has run for a minute.
      const since = Date.now() - JOB_ATTACH_WINDOW_MS;
      for (const job of this.jobs) if (job.startedAt > since) this.cancel(job);
    };
    if (signal.aborted) abort();
    else signal.addEventListener('abort', abort, { once: true });
  }

  started(jobId: string, machine: string | undefined): void {
    if (this.phase.has('settled') || !machine) return;
    const job = { jobId, machine };
    this.jobs.push({ ...job, startedAt: Date.now() });
    if (this.phase.has('aborted')) this.cancel(job);
  }

  /** The call answered; without an abort its jobs are no longer the turn's to cancel. */
  settled(): void {
    if (this.phase.size === 0) this.phase.add('settled');
  }
}

export interface ChatToolHost {
  deps: ServeDeps;
  busy: BusyCounter;
  session: ChatSession;
  conversationId: string;
  forward: (line: StreamLine) => void;
  gate: AiToolGate;
  /** A page reads this turn as it runs. Absent for a task, which goes on without anybody. */
  isAttended?: true;
  /** What the submit of a form proved about the command being run; absent for every call of the model. */
  proof?: RequestProof;
  /**
   * The turn's conversation facts the guard pipeline reads (guards/pipeline.ts): the user-authored
   * texts and question-card answers, read from the stored conversation and never from the model,
   * the turn id and the clock. Absent: the gate's own, else none, so a guard reading them finds no
   * target named.
   */
  facts?: AiConversationFacts;
  /** Cancel one job of an aborted chat: authorized and audited as `job cancel`; never rejects. */
  cancelJob: (job: StartedJob) => void;
  /** The turn's single-use forensics read ticket, shared by every tool call of the turn (D8). */
  forensicsTicket?: ForensicsTicket;
  /** The conversation's stored results; {@link chatResultsOf} of the session when absent. */
  results?: ResultScope;
  /** Remembers each finished tool run so the bug-report offer can read it back (AF4). */
  runLog?: ToolRunLog;
  /** One read of a handed-back job, so a detached tool run's row ends with its job (mcp-call-dispatch.ts `followJob`). */
  followJob?: (jobId: string, machine: string | undefined) => Promise<JobFollow>;
  /** The turn request's timing, which each tool run's steps are measured from. */
  timing?: RequestTiming;
  /**
   * Writes a line to the client still reading the turn's stream, with the config change waits of
   * sliced runs (intent-flush.ts); absent for a turn nobody streams (an AI task).
   */
  intents?: { emit: (line: StreamLine) => Promise<void>; acks: IntentAcks };
  /** The next steps of the turn: they are judged by which machines did their work in it, so each run is noted there. */
  suggestions?: SuggestionBudget;
  /** Offer the `ask_form` tool (form-tool.ts): a streamed chat on the caller's own config only. */
  offerForm?: boolean;
  /** Offer the `change_list` tool beside it (change-list.ts). */
  offerList?: boolean;
  /** The page draws the questions of an app (`knowsAsks` of the turn's sealed body). */
  knowsAsks?: boolean;
  /** The page draws a list of changes; without its word none is offered. */
  knowsLists?: boolean;
  /** Keep no stored result of a run: a form command that carried a secret (ai-form-routes.ts). */
  storeResults?: false;
}

/**
 * What a turn has while a page reads it: somebody who answers, and the channel of config changes (intent-flush.ts). A task
 * has neither: it runs on without its page, so nobody sits at it, whatever was approved before.
 */
export const readerOf = (
  emit: ((line: StreamLine) => Promise<void>) | undefined,
  acks: IntentAcks | undefined
): Pick<ChatToolHost, 'isAttended' | 'intents'> | undefined =>
  emit && { isAttended: true, ...(acks ? { intents: { emit, acks } } : {}) };

/** One finished tool run, as the bug-report offer reads it: the outcome and the end of what it printed. */
interface ToolRunRecord {
  pathKey: string;
  state: 'succeeded' | 'failed';
  exitCode: number;
  errorCode?: string;
  tail: string;
}

/** The runs of one turn by request id; never params, and bounded by the 12 tool steps of a turn. */
export class ToolRunLog {
  private readonly runs = new Map<string, ToolRunRecord>();

  record(runId: string, run: ToolRunRecord): void {
    this.runs.set(runId, run);
  }

  read(runId: string): ToolRunRecord | undefined {
    return this.runs.get(runId);
  }
}

/**
 * The finished run an `AiToolResult` describes; undefined for a call that never ran. The tail is
 * the redacted view: the bug-report offer hands it to a model.
 */
function runRecordOf(
  pathKey: string,
  result: AiToolResult,
  redactor: SessionRedactor
): ToolRunRecord | undefined {
  if (result.status !== 'ok' && result.status !== 'failed') return undefined;
  return {
    pathKey,
    state: result.status === 'ok' ? 'succeeded' : 'failed',
    exitCode: result.exitCode,
    ...(result.errorCode ? { errorCode: result.errorCode } : {}),
    tail: redactor.redact(result.raw ?? result.output),
  };
}

/** The stored tool results of one principal's conversation, in the executor's shared store. */
export function chatResultsOf(session: ChatSession, conversationId: string): ResultScope {
  return resultScopeOf(chatResultStore, scopeKeyOf(session.handle.principal, conversationId));
}

/**
 * The command line a page shows for one registry tool call: the contract path, positionals, flags.
 * Every sensitive value is the redacted placeholder (the shared masker, by the contract's
 * `sensitive` flags): the line is drawn on the card, kept on the stored run ref, and read back
 * into later turns' context, so it never carries a secret.
 */
export function commandLineOf(name: string, input: unknown): string | undefined {
  const entry = listProxyTools().find((e) => e.name === name);
  const command = entry ? getCommand(entry.command) : undefined;
  if (!entry || !command) return undefined;
  const request = requestOf(entry, command, withoutMore((input ?? {}) as Record<string, unknown>));
  return cliLineOf({
    pathKey: command.pathKey,
    params: maskParams(command, request.params),
    positionals: maskParams(command, request.positionals),
  });
}

/** The argv the judge reads: the path, the positionals in order, then each option as `--name value`. */
export function judgeArgvOf(command: AiApprovalCommand): string[] {
  const argv = [...command.pathKey.split(' ')];
  for (const value of Object.values(command.positionals)) argv.push(String(value));
  for (const [name, value] of Object.entries(command.params)) {
    if (value === true) argv.push(`--${name}`);
    else if (value !== false && value !== undefined) argv.push(`--${name}`, String(value));
  }
  return argv;
}

/** The secret values of the session's config in every spelling a command line may hold them in. */
const sessionValues = (config: RdcConfig | undefined): string[] =>
  config ? secretsOfConfig(config).flatMap(({ value }) => secretSpellings(value)) : [];

/** A command as the gate and its grants read it: every secret field masked (shared form.ts). */
function maskedCommand(command: AiApprovalCommand): AiApprovalCommand {
  return { pathKey: command.pathKey, ...maskedFormCommand(getCommand(command.pathKey), command) };
}

/**
 * The gate of a form command's run: the grant the submit left is bound to the MASKED command, and
 * the hold (with the Auto-mode judge, a model) reads the masked command, so a secret never reaches
 * the judge or a grant key.
 *
 * `secrets` are the session's own values, masked inside a free text as well, for whatever reads the command. The grant
 * is not looked up by that text: two commands that differ only in such a value would share one yes.
 */
export function maskedGate(gate: AiToolGate, secrets: readonly string[] = []): AiToolGate {
  const shown = (command: AiApprovalCommand): AiApprovalCommand => {
    const { pathKey, params, positionals } = maskedCommand(command);
    const entry = getCommand(pathKey);
    return {
      pathKey,
      params: maskParams(entry, params, secrets),
      positionals: maskParams(entry, positionals, secrets),
    };
  };
  const fixHold = gate.fixHold?.bind(gate);
  const unasked = gate.unasked?.bind(gate);
  return {
    takeGrant: (command) => gate.takeGrant(maskedCommand(command)),
    isPasskeyGrant: (command) => gate.isPasskeyGrant?.(maskedCommand(command)) === true,
    hold: (call) => gate.hold({ ...call, command: shown(call.command) }),
    ...(fixHold ? { fixHold: (call) => fixHold({ ...call, command: shown(call.command) }) } : {}),
    ...(unasked ? { unasked: (call) => unasked({ ...call, command: shown(call.command) }) } : {}),
    ...(gate.facts ? { facts: gate.facts } : {}),
  };
}

/** The gate a chat host's tool calls run under: its chat gate, carrying the turn's conversation facts. */
export function chatGateOf(host: Pick<ChatToolHost, 'gate' | 'facts'>): AiToolGate {
  const { gate } = host;
  const facts = host.facts ?? gate.facts;
  if (!facts) return gate;
  const fixHold = gate.fixHold?.bind(gate);
  const unasked = gate.unasked?.bind(gate);
  return {
    takeGrant: (command) => gate.takeGrant(command),
    isPasskeyGrant: (command) => gate.isPasskeyGrant?.(command) === true,
    hold: (call) => gate.hold(call),
    ...(fixHold ? { fixHold } : {}),
    ...(unasked ? { unasked } : {}),
    facts,
  };
}

/**
 * One approved command of an answered form (ai-form-routes.ts), run as a model's call is: the
 * grant's globs, prepare, decide, the audited dispatch. Its gate reads the masked command, its
 * renet events reach the page scrubbed, and a run carrying a secret keeps no stored result.
 */
export function runFormCommand(
  host: ChatToolHost,
  spec: AiToolSpec,
  input: Record<string, unknown>,
  call: { toolCallId: string; abortSignal?: AbortSignal },
  options: { store: boolean; scrub: <T>(value: T) => T; proof?: RequestProof }
): Promise<AiToolResult> {
  const formHost: ChatToolHost = {
    ...host,
    gate: maskedGate(host.gate, sessionValues(host.session.handle.config)),
    forward: (line) => host.forward(options.scrub(line)),
    ...(options.store ? {} : { storeResults: false as const }),
    ...(options.proof ? { proof: options.proof } : {}),
  };
  return runChatTool(formHost, spec, input, call);
}

/** The optional dispatch fields a chat host carries: the session and its keys, the forensics ticket, the job follow and the config change flush. */
function dispatchOptionsOf(
  host: ChatToolHost
): Pick<
  DispatchCall,
  'configSessionId' | 'keySource' | 'forensicsTicket' | 'followJob' | 'timing' | 'flushIntents'
> {
  const { intents } = host;
  return {
    ...(host.session.configSessionId ? { configSessionId: host.session.configSessionId } : {}),
    ...(host.session.keySource ? { keySource: host.session.keySource } : {}),
    ...(intents
      ? {
          flushIntents: intentFlusher({
            config: host.session.handle.config,
            acks: intents.acks,
            sessionId: host.session.configSessionId,
            principal: host.session.handle.principal,
            emit: intents.emit,
          }),
        }
      : {}),
    ...(host.forensicsTicket ? { forensicsTicket: host.forensicsTicket } : {}),
    ...(host.followJob ? { followJob: host.followJob } : {}),
    ...(host.timing ? { timing: host.timing } : {}),
  };
}

/** The outcome of a call whose job goes on past the window: the job, and no end. */
function goingOn(error: unknown): DispatchOutcome {
  if (!(error instanceof HandedBack)) throw error;
  const { jobId, machine } = error;
  return {
    result: { success: true, exitCode: 0, durationMs: TOOL_WINDOW_MS, state: 'running', jobId },
    stdout: '',
    stderr: '',
    ...(machine ? { machineName: machine } : {}),
  };
}

/** One model-requested call: the grant's globs, then `runAiTool` (prepare, decide, dispatch with audit). */
async function runChatTool(
  host: ChatToolHost,
  entry: AiToolSpec,
  given: Record<string, unknown>,
  call: { toolCallId: string; abortSignal?: AbortSignal }
): Promise<AiToolResult> {
  const { proof } = host;
  const { handle } = host.session;
  const command = getCommand(entry.command);
  if (!command) return await runAiTool(unrunnable(host), entry, given, call);
  // The session's newest config: an earlier call of this turn may have registered the repo this one names.
  const config = currentRunConfig(handle.config);
  const asked = requestOf(entry, command, given);
  const outside = await globRefusal(handle.scope, command, asked, config);
  if (outside) return { status: 'refused', code: 'POLICY_DENIED', reason: outside.reason };
  const unseen = archiveRefusal(handle.config, command.pathKey, asked.params);
  if (unseen) return { status: 'refused', code: 'POLICY_DENIED', reason: unseen };
  // After the limits: a refusal by them says the id that was given, and no name that the connection may not know.
  const input = nameIdsOfInput(command, given, config);
  const request = requestOf(entry, command, input);
  const jobs = new ToolCallJobs(call.abortSignal, host.cancelJob);
  const dispatch = dispatcher(
    {
      deps: host.deps,
      busy: host.busy,
      handle,
      requestId: toolRequestId(host.conversationId, call.toolCallId),
      windowMs: TOOL_WINDOW_MS,
      attachWhole: true,
      ...dispatchOptionsOf(host),
      onJobStarted: (jobId, machine) => jobs.started(jobId, machine),
    },
    request
  );
  try {
    const result = await runAiTool(
      {
        ...unrunnable(host),
        run: (run) => {
          const prepared = proof ? { ...run.prepared, proof } : run.prepared;
          const read = () => dispatch({ ...run, prepared }).catch(goingOn);
          const { abortSignal: signal } = call;
          return untilAborted(
            readUntilOver(read, {
              tool: entry.name,
              command: entry.command,
              ...(signal ? { signal } : {}),
            }),
            signal
          );
        },
      },
      entry,
      input,
      call
    );
    if (result.status !== 'running') return result;
    return { ...result, runId: toolRequestId(host.conversationId, call.toolCallId) };
  } finally {
    jobs.settled();
  }
}

/**
 * An event as the caller of a session hears it. A result is the one event with text as a command printed it, for the
 * person's own page; every other one is made of what the model has read or written, which is masked already.
 */
export function toldTo({ handle }: ChatSession, event: AiEvent): AiEvent {
  if (handle.grantId === '' || event.type !== 'tool_result') return event;
  return { ...event, output: heardByConnection(event.output) };
}

/** The tool context minus a dispatcher: its `run` refuses, so a call that has none can never dispatch. */
function unrunnable(host: ChatToolHost): AiToolContext {
  const { handle } = host.session;
  return {
    ...(host.storeResults === false
      ? {}
      : { results: host.results ?? chatResultsOf(host.session, host.conversationId) }),
    principal: handle.principal,
    config: currentRunConfig(handle.config),
    onEnded: (...ended) => host.suggestions?.machines.note(...ended),
    // The agent principal: set here from the verified session, never from the request body.
    agentGrant: handle.overrides,
    ...(handle.grantId === '' ? { askForOriginals: true as const } : {}),
    ...(handle.grantId === '' && host.isAttended ? { isPersonPresent: true as const } : {}),
    authorize: host.deps.authorize,
    run: () => Promise.reject(new Error('This tool call has no dispatcher.')),
    // A person sees what their own command prints; a connection hears it as it hears the answer, its values masked.
    onEvent: (toolCallId, event) =>
      host.forward({
        kind: 'event',
        event: handle.grantId === '' ? event : host.session.redactor.scrub(event),
        toolCallId,
      }),
    gate: chatGateOf(host),
    redactor: learnedRedactorOf(host.session),
    placeholders: host.session.redactor.placeholders,
  };
}

/**
 * The AI SDK tool set of one chat turn: the proxy-surface registry tools the session's scope
 * admits, `result_query` over the conversation's stored results, and `search` over the CLI commands
 * and the docs, which hold nothing of the session. A read-only call repeated
 * with the same input in the turn is answered from its first call.
 */
export function chatTools(host: ChatToolHost): ToolSet {
  const results = host.results ?? chatResultsOf(host.session, host.conversationId);
  const turnHost = { ...host, results };
  const { redactor } = host.session;
  const tools: ToolSet = {
    ...resultQueryTool(results, redactor),
    ...searchTool(redactor),
    // The loop's own one knows no results (ui-tools.ts).
    [PRESENT_TOOL]: presentTool({ results, redactor }),
  };
  const reads = new Set<string>();
  const changes = new OneByOne();
  const net = netOf(host);
  const schemaOf = (entry: McpToolEntry) =>
    net ? askingForMore(entry, chatSchemaOf(entry)) : chatSchemaOf(entry);
  for (const entry of listProxyTools()) {
    if (!scopeAdmitsTool(host.session.handle.scope, entry)) continue;
    if (isMemoRead(getCommand(entry.command))) reads.add(entry.name);
    tools[entry.name] = tool({
      description: chatDescriptionOf(entry),
      inputSchema: jsonSchema<Record<string, unknown>>(schemaOf(entry)),
      execute: async (input, options) => {
        const call = () =>
          runChatTool(turnHost, entry, withoutMore(input), {
            toolCallId: options.toolCallId,
            ...(options.abortSignal ? { abortSignal: options.abortSignal } : {}),
          });
        const run = () => (net ? net.run(entry, input, call) : call());
        const result = await (reads.has(entry.name)
          ? run()
          : changes.run(
              { step: options.messages, pathKey: entry.command },
              run,
              options.abortSignal
            ));
        const record = host.runLog ? runRecordOf(entry.command, result, redactor) : undefined;
        if (record) {
          host.runLog?.record(toolRequestId(host.conversationId, options.toolCallId), record);
        }
        return result;
      },
      toModelOutput: ({ output }) => modelOutputOf(output),
    });
  }
  const memoized = withTurnMemo(tools, (name) => reads.has(name), redactor);
  if (!host.offerForm) return memoized;
  return { ...memoized, ...formToolsOf(host, net) };
}

/** The next steps of one turn, checked against the session's newest config: a fork of this turn can be offered in it. */
export const suggestionsOf = ({ handle }: ChatSession): SuggestionBudget =>
  new SuggestionBudget(() => currentRunConfig(handle.config));

/**
 * The effort of one turn: the conversation's choice, else the profile's, else none, which leaves it to the model. Sonnet 5.6
 * and Opus 5.6 then take `medium`; on eight scenarios of the lab it did as well as `high` in little more than half the time (2026-12-28).
 */
export function turnEffortOf(
  body: { effort?: EffortLevel },
  profile: Partial<Pick<Profile, 'effort'>>
): { effort?: EffortLevel } {
  const effort = body.effort ?? profile.effort;
  return effort ? { effort } : {};
}

/** The smoke result of a profile the adapter refused to build, in the smoke's own shape. */
export function refusedSmoke(error: ProviderProfileError): SmokeResult {
  return {
    ok: false,
    reason: 'profile-refused',
    message: error.message,
    latencyMs: 0,
    observed: { tools: false, streaming: false },
  };
}

/** The grant session of a grant-bound chat, or the refusal that answers it. */
export async function openGrant(
  deps: ServeDeps,
  grant: { grantId: string; secret: string }
): Promise<OpenedChat> {
  if (!deps.agentGrants) {
    return {
      status: 400,
      refusal: { error: 'This executor serves no agent grants.', code: AI_GRANT_UNAVAILABLE },
    };
  }
  try {
    const handle = await deps.agentGrants.acquire(grant.grantId, grant.secret);
    return {
      session: {
        handle,
        sources: { team: handle.config.ai },
        redactor: chatRedactorOf(handle.config),
      },
    };
  } catch (error) {
    if (error instanceof AgentSessionRefused) {
      return { status: 403, refusal: { error: error.message, code: AI_GRANT_UNAVAILABLE } };
    }
    if (error instanceof AgentSessionUnavailable) {
      return { status: 503, refusal: { error: error.message, code: AI_GRANT_UNAVAILABLE } };
    }
    throw error;
  }
}
