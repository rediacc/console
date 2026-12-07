/**
 * The executor's AI mode and approval routes (AI5 of agent/plans/PLAN-console-ai-assistant.md, D4
 * and D6). The account Worker forwards both from its session routes (`AI_EXECUTOR_ROUTES` in
 * private/account/src/routes/console-ai.ts) under the caller's executor bearer and config session.
 *
 * `POST /v1/ai/mode` changes a conversation's autonomy mode. The executor enforces the mode, so it
 * hears the change first and refuses a mode the org or team policy disabled (`aiModesDisabled`,
 * read from the same effective policy every command is authorized against); the account stores the
 * mode only once this route accepted it.
 *
 * `POST /v1/ai/approval` takes the user's answer to one `approval_required` event. The account ran
 * plan 2's server step-up before forwarding an approval it judged destructive or grand, and names
 * the method in `stepUpMethod`. The executor does not take that judgment on trust: it resolves the
 * command's target from its own config, and an approval of a destructive command or of a grand-repo
 * target without a step-up method is refused here, whatever the browser claimed about `grand`. The
 * single-use token itself is redeemed by the approval ledger (`AiApprovals`, services/ai/approvals.ts),
 * bound to the principal, the conversation, the tool call and the argv hash; every answer is
 * audited (approval-audit.ts), and an approval whose record cannot be delivered is withdrawn. An
 * approval of a `caution` command may ask for a conversation allowance: that command on the repos
 * the user picked (`remember: { repos: [...] }`, one or several) or on any repo (`{ repos: '*' }`),
 * never for a destructive or grand-repo command. The answer names the allowance it kept, which the
 * account stores with the conversation and hands back in every chat request (`allowances`), so it
 * outlives an executor restart. `POST /v1/ai/approvals` lists what a conversation approved and its
 * standing allowances for the chat's panel, and `POST /v1/ai/allowances/revoke` withdraws one.
 *
 * `POST /v1/ai/chat` runs one chat turn (AP7 of agent/plans/PLAN-console-ai-providers.md) and
 * answers NDJSON: `ai` lines from the loop (services/ai/loop.ts) and the renet `event` lines of each
 * tool call, tagged with its call id. The profile is resolved from the session's configs (D3), and
 * every tool call runs under the verified caller's principal (the grant's agent principal for a
 * grant-bound chat) and the agent overrides (no grand repos, no cluster operations), all set by the
 * route and never taken from the body (D9), then through the conversation's autonomy gate (services/ai/autonomy.ts), the Auto-mode judge included. A
 * chat bound to an agent grant (`grant` in the body) takes the grant's session: its config, its
 * opt-ins and its scope, through the same grant sessions `POST /v1/mcp/call` uses. The client
 * leaving aborts the provider stream and every running tool, and cancels each machine job a tool
 * call of the turn started (`renet job cancel`, authorized and audited as `job cancel`; a cancel that fails, its
 * `started` record included, is warned, since nobody is left to answer). A command
 * runs in-process between its machine calls, where nothing interrupts it: a job it starts after the
 * abort is cancelled as soon as it is announced, so it may run for that moment.
 *
 * Each tool call of a turn carries the conversation facts the guard pipeline reads (guards/pipeline.ts):
 * the user texts and card answers this executor heard (`HeardConversations`), the newest user message
 * of each turn and the answers judged against its own stored cards, never the history the page sends.
 *
 * A chat on the caller's own session is recorded (services/ai/recorder.ts `AiTranscripts`): the
 * turn's new messages are sealed under the session key and posted before the model runs, so a
 * page that reloads mid-turn finds the turn's question stored, and the reply is posted once the
 * turn ends, a turn the page left included: the client leaving ends the turn, and its reply keeps
 * the text and the finished commands so far, so the reopened conversation shows what ran.
 *
 * The account's approval route does not need the conversation row: it refuses only
 * another user's or a deleted conversation, so an unrecorded chat still has its held calls
 * approved. A grant-bound chat belongs to no user and is not recorded. A turn of a chat that
 * should be recorded and was not (no session key, a refusal such as a rotated config key or a full
 * share, an unreachable account server) says so on its own stream, as a warning `present` status
 * card carrying the account's own sentence, so the page never believes a conversation is saved
 * when it is not.
 *
 * `POST /v1/ai/tasks` starts the chat body as a background task (AX6, D5): the same turn on the
 * conversation's mode and gate, run detached from the request and recorded as an `ai.task` plan-4
 * run, one task per conversation and two live per user (`AI_TASK_LIMIT` past that). A held command
 * pauses the task as `needs_approval` until the approval route approves it (a rejection ends it),
 * and a session whose key expired ends it `failed`. `GET /v1/ai/tasks` lists the caller's tasks,
 * `GET /v1/ai/tasks/:conversationId` reads one with its events, and `POST .../cancel` stops one.
 *
 * `POST /v1/ai/context-note` drafts an AI context note (agent/plans/PLAN-ai-context-feedback.md
 * Design 3, 4) from the caller's run rows the account worker forwards and the conversation's typed
 * refusals, on the conversation's profile and model, and answers a note, nothing or a refusal
 * (services/ai/context-note.ts). Only rows whose run id belongs to the conversation are read. It
 * lives in ai-context-note-route.ts and registers with the per-profile routes.
 *
 * The per-profile routes (`/v1/ai/transcribe`, `/v1/ai/test`, `/v1/ai/models`) live in
 * ai-profile-routes.ts.
 *
 * `POST /v1/ai/form` answers a form card (agent/plans/PLAN-ai-ask-form.md D6) and lives in
 * ai-form-routes.ts. A streamed chat on the caller's own config offers the `ask_form` tool, mints
 * the form token of each card it shows (form-ledger.ts), and a resume naming the `ask_form` call
 * runs the commands the submit approved (ai-chat-resume.ts `runFormResume`).
 */

import { type AiConfigs, type Profile } from '@rediacc/shared/ai';
import type { AiQuestion, AiQuestionAnswerRecord } from '@rediacc/shared/ai/question';
import { type AiEvent, PROXY_ROUTES, type StreamLine } from '@rediacc/shared/cli-contract/wire';
import type { RdcConfig } from '@rediacc/shared/config-schema';
import type { Context, Hono } from 'hono';
import { streamText } from 'hono/streaming';
import { z } from 'zod';
import type { ApprovalState } from '../ai/approvals.js';
import { autonomyHold, effectiveMode, fixHold, fixHoldState } from '../ai/autonomy.js';
import { ledgerOf } from '../ai/context-trim.js';
import { FixQuestionCards } from '../ai/fix-question-cards.js';
import { AiFormLedger } from '../ai/form-ledger.js';
import type { AiConversationFacts } from '../ai/guards/pipeline.js';
import { createJudgeTally } from '../ai/judge.js';
import { runAiTurn } from '../ai/loop.js';
import { promptCacheKeyOf } from '../ai/provider.js';
import { SuggestionBudget } from '../ai/suggest.js';
import { type AiGateCall, type AiToolGate } from '../ai/tools.js';
import type { FenceRedactor } from '../ai/untrusted.js';
import { turnUsage } from '../ai/usage.js';
import { outputService } from '../core/output.js';
import { ForensicsTicket } from '../forensics/client.js';
import { type AgentGrantHandle } from './agent-grant-session.js';
import { BadAiRequest, disabledModesFor } from './ai-approval.js';
import { AI_APPROVAL_ROUTES, registerApprovalRoutes } from './ai-approval-routes.js';
import { cancelChatJob, judgedCall } from './ai-chat-guards.js';
import { historyRanCommands, messagesOf, replyFold, resourceNamesOf } from './ai-chat-history.js';
import { formTurnOf, runResumedCalls } from './ai-chat-resume.js';
import {
  type ChatSession,
  type ChatToolHost,
  chatRedactorOf,
  chatResultsOf,
  chatTools,
  commandLineOf,
  NO_GRANT_OVERRIDES,
  type OpenedChat,
  openGrant,
  type StartedJob,
  ToolRunLog,
  toolRequestId,
  turnEffortOf,
} from './ai-chat-tools.js';
import { chatFeedbackHost } from './ai-feedback-host.js';
import { AI_FORM_ROUTES, AiFormAnswers, registerFormRoute } from './ai-form-routes.js';
import { AI_PROFILE_ROUTES, registerProfileRoutes } from './ai-profile-routes.js';
import {
  type ChatRequest,
  ChatRequestSchema,
  screenAttestedFields,
  TaskRequestSchema,
  TestRequestSchema,
} from './ai-request-schemas.js';
import { type AiRouteDeps } from './ai-route-types.js';
import { modelBuildersOf } from './ai-routes-model.js';
import {
  AI_TASK_ROUTES,
  type PreparedTask,
  registerTaskRoutes,
  taskResumeMessage,
} from './ai-task-routes.js';
import { type RecordedTurn, recordedTurnOf, warnUnrecorded } from './ai-turn-record.js';
import { createBusyCounter } from './busy.js';
import type { ServeDeps } from './deps.js';
import { type JobRouteHelpers } from './job-routes.js';
import { type RequestTiming, requestTimingOf } from './request-timing.js';
import { aiConfig } from './run-config.js';
import type { SessionPrincipal } from './sessions.js';

export { UNRECORDED_CARD_ID } from './ai-turn-record.js';

/** The issue text when the schema names none. */
const UNNAMED_ISSUE = 'invalid';

/** The most conversations whose user texts and card answers this executor keeps (oldest dropped first). */
const HEARD_CONVERSATIONS_MAX = 2048;
/** The most user texts, and the most answered cards, kept of one conversation (oldest dropped first). */
const HEARD_ENTRIES_MAX = 200;

/** What one conversation said to this executor: the user messages it received and the answers it judged. */
interface Heard {
  texts: string[];
  /** The words of each answered card, by the card's tool call id. */
  answers: Map<string, string[]>;
}

/**
 * The conversation facts the guard pipeline reads (guards/pipeline.ts `AiConversationFacts`), kept by
 * this executor and never read from a request body: the page sends the whole history on every turn,
 * and a client could write into it an earlier user message the user never sent. Each turn adds only
 * its newest user message (the one the turn opens with), and a card answer counts only once it was
 * judged against the card this executor's model asked (fix-question-cards.ts), with that card's own
 * questions. Kept in memory, keyed like the cards by org and conversation: after a restart a
 * conversation's facts start again from its next turn, so a guard then finds fewer targets named and
 * asks rather than lets a call through.
 */
class HeardConversations {
  private readonly heard = new Map<string, Heard>();

  hear(
    orgId: string,
    conversationId: string,
    said: { text?: string; answers: readonly AiQuestionAnswerRecord[] }
  ): void {
    const key = `${orgId}\u0000${conversationId}`;
    const entry = this.heard.get(key) ?? { texts: [], answers: new Map<string, string[]>() };
    this.heard.delete(key);
    this.heard.set(key, entry);
    // A resumed turn sends the same newest message again; it is heard once.
    if (said.text !== undefined && entry.texts.at(-1) !== said.text) entry.texts.push(said.text);
    entry.texts.splice(0, Math.max(0, entry.texts.length - HEARD_ENTRIES_MAX));
    for (const record of said.answers) {
      entry.answers.delete(record.toolCallId);
      entry.answers.set(record.toolCallId, answerWords(record));
    }
    dropOldest(entry.answers, HEARD_ENTRIES_MAX);
    dropOldest(this.heard, HEARD_CONVERSATIONS_MAX);
  }

  factsOf(orgId: string, conversationId: string, turnId: string): AiConversationFacts {
    const entry = this.heard.get(`${orgId}\u0000${conversationId}`);
    return {
      userTexts: [...(entry?.texts ?? [])],
      answers: [...(entry?.answers.values() ?? [])].flat(),
      turnId,
      // The id the dispatcher runs each call under (runChatTool), which the repeat ledger is keyed over.
      requestIdOf: (toolCallId) => toolRequestId(conversationId, toolCallId),
      now: () => Date.now(),
    };
  }
}

/** Drop the oldest entries of an insertion-ordered map until it holds at most `max`. */
function dropOldest(map: Map<string, unknown>, max: number): void {
  for (const key of map.keys()) {
    if (map.size <= max) return;
    map.delete(key);
  }
}

/** The labels picked and the free text of each answered question of a card; a skipped question says nothing. */
function answerWords(record: AiQuestionAnswerRecord): string[] {
  return record.answers.flatMap((answer) =>
    answer.skipped
      ? []
      : [...answer.selected, ...(answer.other === undefined ? [] : [answer.other])]
  );
}

/**
 * The id of the question card a guard asked for a stopped call: its own id, apart from the call's,
 * so the card's answer reads as its own `ask_user` call and the refused call keeps its result.
 */
function guardCardIdOf(toolCallId: string): string {
  return `${toolCallId}-which`;
}

/** A turn's id: the ordinal of its user message, the same on every resume of the turn. */
function turnIdOf(body: ChatRequest): string {
  return String(body.messages.filter((m) => m.role === 'user').length);
}

/** Route paths; the account Worker's `AI_EXECUTOR_ROUTES` names the same two. */
export const AI_ROUTES = {
  ...AI_APPROVAL_ROUTES,
  chat: PROXY_ROUTES.aiChat,
  ...AI_PROFILE_ROUTES,
  ...AI_TASK_ROUTES,
  ...AI_FORM_ROUTES,
} as const;

export { AI_ALLOWANCE_UNKNOWN } from './ai-approval-routes.js';
export {
  AI_MODE_DISABLED,
  AI_PROFILE_UNRESOLVED,
  type AiApprovalSubmit,
  type AiApprovalVerdict,
  type AiChatDeps,
  type AiChatRecording,
  type AiMode,
  type AiRouteDeps,
  type ApprovalRequest,
} from './ai-route-types.js';

export function registerAiRoutes(
  app: Hono,
  deps: ServeDeps,
  /** What server.ts lends these routes: the same helpers the job routes take. */
  helpers: JobRouteHelpers,
  ai: AiRouteDeps
): void {
  const chatBusy = createBusyCounter();
  /** The question cards this executor's model asked, which every answer is judged against. */
  const cards = new FixQuestionCards();
  /** The user texts and judged answers of each conversation, which a turn's tool calls carry as facts. */
  const heard = new HeardConversations();
  const judgeTally = createJudgeTally();
  /** The form cards' tokens and secret handles, and the answered forms waiting for their resume. */
  const forms = ai.forms ?? new AiFormLedger();
  const answers = new AiFormAnswers();
  /** Authenticate, parse, and open the config of the request's session. */
  async function admit<T>(c: Context, schema: z.ZodType<T>) {
    const principal = await helpers.authenticate(c.req.header('authorization'));
    const parsed = schema.safeParse(await c.req.json().catch(() => null));
    if (!parsed.success) {
      const issue = parsed.error.issues[0];
      const where = issue?.path.length ? `${issue.path.join('.')}: ` : '';
      throw new BadAiRequest(`Malformed AI request: ${where}${issue?.message ?? UNNAMED_ISSUE}`);
    }
    return { principal, body: parsed.data, ...(await sessionOf(c, principal)) };
  }

  /**
   * The config of the request's session, once the principal owns it (shared by every route, the
   * transcription one included): on a sealed session, the slice the client sealed beside the
   * request (run-config.ts; a team config's turn also carries the shared config's AI profiles).
   */
  async function sessionOf(c: Context, principal: SessionPrincipal) {
    const configSessionId = helpers.configSession(c.req.header('x-config-session'));
    if (configSessionId) deps.sessions.sessionForExec(principal, configSessionId);
    return { config: await aiConfig(deps, c.req.raw, principal, configSessionId), configSessionId };
  }

  /** One history message: passed as it stands unless it answers a card this executor holds (or a new answer to a lost card), which is judged. */
  function judgeMessage(
    principal: SessionPrincipal,
    body: ChatRequest,
    attested: boolean,
    m: ChatRequest['messages'][number],
    pastTurn: boolean
  ):
    | { message: ChatRequest['messages'][number] }
    | { refusal: { error: string; code: string }; status: 403 | 422 } {
    if (!m.questionAnswer) return { message: m };
    const lost = !cards.held(principal.orgId, body.conversationId, m.questionAnswer.toolCallId);
    if (pastTurn && lost) return { message: m };
    const verdict = cards.judge(principal.orgId, body.conversationId, m.questionAnswer, {
      attested,
      attestedApprover: attested && body.answerer?.approver === true,
      fixRun: body.fix !== undefined,
    });
    if (!verdict.ok) {
      return { status: verdict.status, refusal: { error: verdict.error, code: verdict.code } };
    }
    return { message: { ...m, questionAnswer: verdict.record } };
  }

  /**
   * Every answer in the page-supplied history is judged, not only the last: an earlier message
   * carrying a forged answer to a card this executor holds would otherwise reach the model unjudged
   * in the same request. An earlier answer to a card no longer held (aged out) is past the turn: the
   * conversation moved on after it, it clears no step, and judging it would refuse every later turn,
   * so it passes as it stands. A new answer (no assistant message after it) to a lost card is still
   * judged and refused unless an attested approver gave it.
   */
  function judgeHistory(
    principal: SessionPrincipal,
    body: ChatRequest,
    attested: boolean
  ):
    | { messages: ChatRequest['messages'] }
    | { refusal: { error: string; code: string }; status: 403 | 422 } {
    const messages: ChatRequest['messages'] = [];
    const lastAssistant = body.messages.findLastIndex((m) => m.role === 'assistant');
    for (const [index, m] of body.messages.entries()) {
      const judged = judgeMessage(principal, body, attested, m, index < lastAssistant);
      if ('refusal' in judged) return judged;
      messages.push(judged.message);
    }
    return { messages };
  }

  /**
   * The judged answers of a history whose card this executor still holds: each was re-read against
   * that stored card (fix-question-cards.ts), so it carries the card's own questions, never the page's.
   */
  function heldAnswers(
    principal: SessionPrincipal,
    conversationId: string,
    messages: ChatRequest['messages']
  ): AiQuestionAnswerRecord[] {
    return messages.flatMap(({ questionAnswer: answer }) =>
      answer && cards.held(principal.orgId, conversationId, answer.toolCallId) ? [answer] : []
    );
  }

  /**
   * The turn as the caller may send it, its answer to a question card re-read against the card this
   * executor asked, or the refusal that answers it: a field only the account sets is refused or
   * dropped from any other caller, an approver card takes the approver role the account attested,
   * and the model reads the stored card back, never the page's copy (fix-question-cards.ts).
   */
  function answeredTurn<B extends ChatRequest>(
    principal: SessionPrincipal,
    requested: B
  ): { body: B } | { refusal: { error: string; code: string }; status: 403 | 422 } {
    const attested = principal.attested === true;
    // The fields only the account's own leg sets are screened first (ai-request-schemas.ts).
    const screened = screenAttestedFields(requested, attested);
    if ('refusal' in screened) return screened;
    const { body } = screened;
    const judged = judgeHistory(principal, body, attested);
    if ('refusal' in judged) return judged;
    // The turn's newest message is what the user says now; an answer or a form answer is not typed text.
    const newest = body.messages.at(-1);
    const typed =
      newest && !newest.questionAnswer && !newest.formAnswer ? newest.content : undefined;
    heard.hear(principal.orgId, body.conversationId, {
      ...(typed?.trim() ? { text: typed } : {}),
      answers: heldAnswers(principal, body.conversationId, judged.messages),
    });
    return { body: { ...body, messages: judged.messages } };
  }

  /**
   * The fix run context a hold reads: the account's answered data-loss steps narrowed to those
   * this executor saw an attested approver let run on a card it asked, so a step digest the page
   * wrote clears nothing.
   */
  function confirmedFix(principal: SessionPrincipal, body: ChatRequest) {
    if (!body.fix) return undefined;
    const confirmed = cards.confirmedSteps(principal.orgId, body.conversationId);
    return {
      ...body.fix,
      dataLossAnswered: body.fix.dataLossAnswered.filter((d) => confirmed.includes(d)),
    };
  }

  function refusal(c: Context, error: unknown) {
    if (error instanceof BadAiRequest) return c.json({ error: error.message }, 400);
    const { status, message, code } = helpers.statusFor(error);
    return c.json({ error: message, ...(code ? { code } : {}) }, status);
  }

  /** The chat's session: the grant's when the body names one, else the caller's own config. */
  async function openChat(
    principal: SessionPrincipal,
    config: RdcConfig,
    grant: ChatRequest['grant'],
    configSessionId: string | undefined,
    request?: Request
  ): Promise<OpenedChat> {
    if (grant) return await openGrant(deps, grant);
    const handle: AgentGrantHandle = {
      grantId: '',
      principal,
      scope: { readOnly: false },
      overrides: NO_GRANT_OVERRIDES,
      config: helpers.requestScopedConfig(config) ?? config,
    };
    const sources = await profileSources(principal, config, configSessionId);
    // The turn request's sealed keys seal each run's tail under the conversation's scope key.
    const keySource = request && { request, sessions: deps.sessions, principal, configSessionId };
    const redactor = chatRedactorOf(handle.config);
    const session = { handle, sources, redactor, ...(configSessionId ? { configSessionId } : {}) };
    return { session: keySource ? { ...session, keySource } : session };
  }

  async function profileSources(
    principal: SessionPrincipal,
    config: RdcConfig,
    configSessionId: string | undefined
  ): Promise<AiConfigs> {
    return (await ai.chat?.aiConfigs?.(principal, config, configSessionId)) ?? { team: config.ai };
  }

  const { rediaccOf, modelOf, judgeOf, buildModel } = modelBuildersOf(ai);

  /** The Auto-mode judge's verdict on one call the policy allowed; true for an allow (ai-chat-guards.ts). */
  const judged = (
    principal: SessionPrincipal,
    profile: Profile,
    body: ChatRequest,
    call: AiGateCall,
    redactor: FenceRedactor
  ): Promise<boolean> =>
    judgedCall(
      {
        deps,
        ai,
        tally: judgeTally,
        judge: judgeOf(profile, rediaccOf(principal, body.conversationId)),
        redactor,
      },
      principal,
      body,
      call
    );

  /**
   * The autonomy gate of one turn: the conversation's mode as the policy admits it, its
   * allowances, the judge in Auto mode, and the grants approved tokens left.
   */
  function chatGate(session: ChatSession, profile: Profile, body: ChatRequest): AiToolGate {
    const { principal, config } = session.handle;
    const { conversationId } = body;
    const disabled = disabledModesFor(config, principal);
    return {
      takeGrant: (command) => ai.approvals.takeGrant(principal, conversationId, command),
      hold: async (call) => {
        const fix = confirmedFix(principal, body);
        return autonomyHold({
          mode: effectiveMode(ai.modes.get(principal, conversationId), disabled),
          risk: call.risk,
          pathKey: call.command.pathKey,
          allowed: ai.modes.allows(principal, conversationId, {
            pathKey: call.command.pathKey,
            repo: call.target.repo?.name ?? null,
          }),
          judge: () => judged(principal, profile, body, call, session.redactor),
          ...(fix ? { fix: await fixHoldState(fix, call) } : {}),
        });
      },
      fixHold: async (call) => {
        const fix = confirmedFix(principal, body);
        return fix ? fixHold(await fixHoldState(fix, call), call.command.pathKey) : null;
      },
    };
  }

  /** `renet job cancel` of one job an aborted chat started, authorized and audited (ai-chat-guards.ts). */
  const cancelAudited = (handle: AgentGrantHandle, job: StartedJob): Promise<void> =>
    cancelChatJob({ deps, helpers, ai }, handle, job);

  /**
   * The follow of a tool run handed back as a detached job: a chat on the caller's own config re-reads the config from the
   * live console session per read (server.ts `followHandedBackJob`), so the row ends with its job. A grant-bound chat has
   * no session to re-read once its grant handle is gone, so its detached rows still wait for a poll.
   */
  const followOf = (session: ChatSession): Pick<ChatToolHost, 'followJob'> => {
    const { followJob } = helpers;
    if (!followJob || session.handle.grantId !== '') return {};
    const { principal } = session.handle;
    return {
      followJob: (jobId, machine) =>
        followJob(principal, session.configSessionId, jobId, machine, session.handle.config),
    };
  };

  const chatHost = (
    session: ChatSession,
    conversationId: string,
    forward: ChatToolHost['forward'],
    gate: AiToolGate,
    forensicsTicket?: string,
    runLog?: ToolRunLog,
    timing?: RequestTiming,
    intents?: ChatToolHost['intents']
  ): ChatToolHost => ({
    ...(runLog ? { runLog } : {}),
    ...(intents ? { intents } : {}),
    ...(timing ? { timing } : {}),
    ...followOf(session),
    ...(forensicsTicket ? { forensicsTicket: new ForensicsTicket(forensicsTicket) } : {}),
    deps,
    busy: ai.chat?.busy ?? chatBusy,
    session,
    conversationId,
    forward,
    gate,
    // The client has left, so a failed cancel has nobody to answer; it is warned, and a cancel that ran carries its outcome in the audit record.
    cancelJob: (job) => {
      cancelAudited(session.handle, job).catch((error: unknown) => {
        const why = error instanceof Error ? error.message : String(error);
        outputService.warn(
          `AI chat aborted: job ${job.jobId} on ${job.machine} was not cancelled and may still run: ${why}`
        );
      });
    },
  });

  /** The allowances the account keeps with the conversation, so a restarted executor holds them. */
  function restoreAllowances(session: ChatSession, body: ChatRequest): void {
    if (!body.allowances) return;
    ai.modes.restoreAllowances(session.handle.principal, body.conversationId, body.allowances);
  }

  /** The config change channel of a turn a client streams (intent-flush.ts); none for a task. */
  const turnIntents = (
    emitLine: ((line: StreamLine) => Promise<void>) | undefined
  ): ChatToolHost['intents'] =>
    emitLine && helpers.intentAcks ? { emit: emitLine, acks: helpers.intentAcks } : undefined;

  /** One turn of a chat or a task: recorded, gated and run, its events handed to `emit`. */
  async function runTurn(
    turn: RecordedTurn,
    io: {
      signal: AbortSignal;
      emit: (event: AiEvent) => void;
      forward: (line: StreamLine) => void;
      /** The user message of a task turn that continues after an approval or an answer (not the page's `resume` call list). */
      continuation?: string;
      /** Writes a config change line to the client reading the turn; absent for a task (intent-flush.ts). */
      emitLine?: (line: StreamLine) => Promise<void>;
    }
  ): Promise<void> {
    const { built, session, body, record } = turn;
    const { model, profile } = built;
    const maxOutputTokens = profile.maxOutputTokens ?? ai.chat?.maxOutputTokens;
    // Before the model runs, so a page that reloads mid-turn finds the question stored.
    if (!io.continuation) await record.opening();
    warnUnrecorded(turn, io.emit);
    const reply = replyFold(body.conversationId);
    const messages = messagesOf(body, session.redactor);
    if (io.continuation) messages.push({ role: 'user', content: io.continuation });
    const usage = turnUsage(built.name, profile, body.conversationId);
    const runLog = new ToolRunLog();
    // The state of each call this turn held for a card, by tool call id, until its token records it.
    const heldStates = new Map<string, ApprovalState>();
    // The executor's own question card of each call a guard stopped with candidates (GR4), by the
    // stopped call's id, streamed right after that call's result.
    const guardCards = new Map<string, AiQuestion[]>();
    // The ids of those calls, kept after the card streams, so the turn stops after their step.
    const guardAsked = new Set<string>();
    restoreAllowances(session, body);
    const stored = chatResultsOf(session, body.conversationId).list();
    const host: ChatToolHost = {
      ...chatHost(
        session,
        body.conversationId,
        io.forward,
        chatGate(session, profile, body),
        body.forensicsTicket,
        runLog,
        turn.timing,
        turnIntents(io.emitLine)
      ),
      // What this executor heard of the conversation, never the page's history (HeardConversations),
      // and the approval tokens' record of target state (guards/state.ts, GR25).
      facts: {
        ...heard.factsOf(session.handle.principal.orgId, body.conversationId, turnIdOf(body)),
        questions: {
          ask: (toolCallId, questions) => {
            guardAsked.add(toolCallId);
            guardCards.set(toolCallId, questions);
          },
        },
        approvalState: {
          held: (toolCallId, state) => heldStates.set(toolCallId, state),
          approved: (command) =>
            ai.approvals.approvedState?.(session.handle.principal, body.conversationId, command),
        },
      },
    };
    const { principal } = session.handle;
    const emit = (event: AiEvent): void => {
      reply.take(event);
      // The card is kept as streamed, so its answer is judged against it, never the page's copy.
      if (event.type === 'question') {
        cards.remember(session.handle.principal.orgId, body.conversationId, {
          toolCallId: event.toolCallId,
          questions: event.questions,
        });
      }
      io.emit(event);
      const guardCard = event.type === 'tool_result' ? guardCards.get(event.toolCallId) : undefined;
      if (guardCard && event.type === 'tool_result') {
        guardCards.delete(event.toolCallId);
        emit({
          type: 'question',
          toolCallId: guardCardIdOf(event.toolCallId),
          questions: guardCard,
        });
      }
    };
    // A form card needs a page to answer it: a streamed chat on the caller's own config.
    const form = formTurnOf(
      { forms, answers, approvals: ai.approvals },
      io.emitLine !== undefined,
      host,
      {
        emit,
        onAnswered: (asked) => reply.answeredForm(asked),
        abortSignal: io.signal,
      }
    );
    const tools = chatTools({ ...host, offerForm: form.offered });
    // The approved calls run first, each on its own grant, so the model reads their results.
    if (body.resume) {
      messages.push(
        ...(await runResumedCalls(body.resume.calls, {
          tools,
          emit,
          commandLineOf,
          abortSignal: io.signal,
          formResume: form.resume,
        }))
      );
    }
    await runAiTurn({
      model,
      tools,
      feedback: chatFeedbackHost({
        conversationId: body.conversationId,
        flags: body.feedbackOffers,
        runLog,
        model,
        profile,
        abortSignal: io.signal,
        redactor: session.redactor,
      }),
      messages,
      context: ledgerOf(stored, session.redactor),
      cacheKey: promptCacheKeyOf(body.conversationId),
      factGuard: {
        priorEvidence: stored.length > 0 || historyRanCommands(body),
        names: resourceNamesOf(session.handle.config),
      },
      suggestions: new SuggestionBudget(session.handle.config),
      askedByExecutor: (toolCallId) => guardAsked.has(toolCallId),
      commandLineOf,
      ...turnEffortOf(body, profile),
      ...(maxOutputTokens ? { maxOutputTokens } : {}),
      abortSignal: io.signal,
      emit,
      issueApproval: ({ toolCallId, command }) =>
        ai.approvals.issue(
          principal,
          body.conversationId,
          toolCallId,
          command,
          heldStates.get(toolCallId)
        ),
      ...form.issuer,
      onModelCall: usage.take,
    });
    // Fire and forget: the usage report never holds the turn.
    ai.chat?.recording?.transcripts.usage(session.handle.principal, usage.report());
    await record.reply(reply.text(), profile.model, reply.extras());
    warnUnrecorded(turn, io.emit);
  }

  /** Stream one turn as NDJSON; the client leaving aborts the provider stream and the running tools. */
  function streamChat(c: Context, turn: Parameters<typeof runTurn>[0]) {
    const abort = new AbortController();
    c.req.raw.signal.addEventListener('abort', () => abort.abort(), { once: true });
    return streamText(c, async (stream) => {
      stream.onAbort(() => abort.abort());
      const forward = (line: StreamLine) => {
        stream.write(`${JSON.stringify(line)}\n`).catch(() => undefined);
      };
      await runTurn(turn, {
        signal: abort.signal,
        forward,
        emit: (event) => forward({ kind: 'ai', ai: event }),
        emitLine: async (line) => {
          await stream.write(`${JSON.stringify(line)}\n`);
        },
      });
    });
  }

  app.post(AI_ROUTES.chat, async (c) => {
    // The turn's account and routing legs, measured from this receipt (request-timing.ts).
    const timing = requestTimingOf(c.req.raw.headers);
    try {
      const admitted = await admit(c, ChatRequestSchema);
      const { principal, config, configSessionId } = admitted;
      const answered = answeredTurn(principal, admitted.body);
      if ('refusal' in answered) return c.json(answered.refusal, answered.status);
      const { body } = answered;
      const opened = await openChat(principal, config, body.grant, configSessionId, c.req.raw);
      if ('refusal' in opened) return c.json(opened.refusal, opened.status);
      const { session } = opened;
      const built = buildModel(
        session.sources,
        body.profile,
        rediaccOf(principal, body.conversationId),
        body.model
      );
      if ('refusal' in built) return c.json(built.refusal, built.status);
      return streamChat(c, {
        built,
        session,
        body,
        timing,
        ...recordedTurnOf(ai.chat?.recording, {
          principal,
          config,
          body,
          configSessionId,
          request: c.req.raw,
        }),
      });
    } catch (error) {
      return refusal(c, error);
    }
  });

  /** The turn a task starts from the request body, or the refusal that answers it. */
  async function prepareTask(c: Context): Promise<PreparedTask | Response> {
    const admitted = await admit(c, TaskRequestSchema);
    const { principal, config, configSessionId } = admitted;
    const answered = answeredTurn(principal, admitted.body);
    if ('refusal' in answered) return c.json(answered.refusal, answered.status);
    const { body } = answered;
    const opened = await openChat(principal, config, body.grant, configSessionId, c.req.raw);
    if ('refusal' in opened) return c.json(opened.refusal, opened.status);
    const { session } = opened;
    const built = buildModel(
      session.sources,
      body.profile,
      rediaccOf(principal, body.conversationId),
      body.model
    );
    if ('refusal' in built) return c.json(built.refusal, built.status);
    const turn = {
      built,
      session,
      body,
      ...recordedTurnOf(ai.chat?.recording, {
        principal,
        config,
        body,
        configSessionId,
        request: c.req.raw,
      }),
    };
    return {
      principal,
      conversationId: body.conversationId,
      configSessionId,
      ...(body.taskId ? { runId: body.taskId } : {}),
      ...(body.fix ? { fix: { caseId: body.fix.caseId, planHash: body.fix.planHash } } : {}),
      step: ({ signal, emit, resumed, held, answered, fix }) => {
        // A fix task resumed on a rebuilt fix run context reads its holds from it (autonomy.ts).
        if (fix) turn.body = { ...turn.body, fix };
        return runTurn(turn, {
          signal,
          emit,
          forward: () => undefined,
          ...(resumed ? { continuation: taskResumeMessage({ held, answered, fix }) } : {}),
        });
      },
    };
  }

  const tasks = registerTaskRoutes(app, { deps, helpers, refusal, prepare: prepareTask });
  registerApprovalRoutes(app, { deps, helpers, ai, admit, refusal, tasks });
  registerFormRoute(app, { deps, helpers, ai, forms, answers, admit, refusal });

  registerProfileRoutes(app, {
    helpers,
    ai,
    admit: (c) => admit(c, TestRequestSchema),
    sessionOf,
    profileSources,
    modelOf,
    rediaccOf,
    refusal,
  });
}
