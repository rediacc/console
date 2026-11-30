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
 */

import { type AiConfigs, type Profile, resolveProfile } from '@rediacc/shared/ai';
import { getCommand } from '@rediacc/shared/cli-contract';
import { type AiEvent, PROXY_ROUTES, type StreamLine } from '@rediacc/shared/cli-contract/wire';
import type { RdcConfig } from '@rediacc/shared/config-schema';
import { type LanguageModel } from 'ai';
import type { Context, Hono } from 'hono';
import { streamText } from 'hono/streaming';
import { z } from 'zod';
import { auditJudgment, auditModeChange, auditRefusal } from '../ai/approval-audit.js';
import { type AiAllowance, autonomyHold, effectiveMode } from '../ai/autonomy.js';
import { ledgerOf } from '../ai/context-trim.js';
import {
  buildJudgeInput,
  createJudgeTally,
  type JudgeInput,
  type JudgeVerdict,
  judgeInAutoMode,
  judgeModelOf,
  runJudge,
} from '../ai/judge.js';
import { runAiTurn } from '../ai/loop.js';
import {
  createProviderModel,
  type ProviderModelOptions,
  ProviderProfileError,
} from '../ai/provider.js';
import { type AiGateCall, type AiToolGate } from '../ai/tools.js';
import { turnUsage } from '../ai/usage.js';
import { outputService } from '../core/output.js';
import { ForensicsTicket } from '../forensics/client.js';
import { type AgentGrantHandle } from './agent-grant-session.js';
import {
  BadAiRequest,
  disabledModesFor,
  judgeApproval,
  recordApproval,
  recordRefusal,
} from './ai-approval.js';
import { historyRanCommands, messagesOf, replyFold, resourceNamesOf } from './ai-chat-history.js';
import { runResumedCalls } from './ai-chat-resume.js';
import {
  type BuiltModel,
  type ChatSession,
  type ChatToolHost,
  chatResultsOf,
  chatTools,
  commandLineOf,
  judgeArgvOf,
  NO_GRANT_OVERRIDES,
  type OpenedChat,
  openGrant,
  type StartedJob,
  ToolRunLog,
  toolRequestId,
  turnEffortOf,
} from './ai-chat-tools.js';
import { chatFeedbackHost } from './ai-feedback-host.js';
import { AI_PROFILE_ROUTES, registerProfileRoutes } from './ai-profile-routes.js';
import {
  type ChatRequest,
  ChatRequestSchema,
  TaskRequestSchema,
  TestRequestSchema,
} from './ai-request-schemas.js';
import {
  AI_MODE_DISABLED,
  AI_PROFILE_UNRESOLVED,
  type AiRouteDeps,
  AllowanceRevokeRequestSchema,
  type ApprovalRequest,
  ApprovalRequestSchema,
  ApprovalsListRequestSchema,
  ModeRequestSchema,
} from './ai-route-types.js';
import {
  AI_TASK_ROUTES,
  type PreparedTask,
  registerTaskRoutes,
  resumeMessageFor,
} from './ai-task-routes.js';
import { type RecordedTurn, recordedTurnOf, warnUnrecorded } from './ai-turn-record.js';
import { createBusyCounter } from './busy.js';
import type { ExecutorAuditEvent, ServeDeps } from './deps.js';
import { cancelOnMachine, type JobRouteHelpers } from './job-routes.js';
import type { SessionPrincipal } from './sessions.js';

export { UNRECORDED_CARD_ID } from './ai-turn-record.js';

/** The issue text when the schema names none. */
const UNNAMED_ISSUE = 'invalid';

/** Route paths; the account Worker's `AI_EXECUTOR_ROUTES` names the same two. */
export const AI_ROUTES = {
  mode: '/v1/ai/mode',
  approval: '/v1/ai/approval',
  approvals: '/v1/ai/approvals',
  allowanceRevoke: '/v1/ai/allowances/revoke',
  chat: PROXY_ROUTES.aiChat,
  ...AI_PROFILE_ROUTES,
  ...AI_TASK_ROUTES,
} as const;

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

/** The code of a revoke naming no allowance of the conversation. */
export const AI_ALLOWANCE_UNKNOWN = 'AI_ALLOWANCE_UNKNOWN';

export function registerAiRoutes(
  app: Hono,
  deps: ServeDeps,
  /** What server.ts lends these routes: the same helpers the job routes take. */
  helpers: JobRouteHelpers,
  ai: AiRouteDeps
): void {
  const chatBusy = createBusyCounter();
  const judgeTally = createJudgeTally();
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

  /** The config of the request's session, once the principal owns it (shared by every route, the transcription one included). */
  async function sessionOf(c: Context, principal: SessionPrincipal) {
    const configSessionId = helpers.configSession(c.req.header('x-config-session'));
    if (configSessionId) deps.sessions.sessionForExec(principal, configSessionId);
    return { config: await deps.loadConfig(principal, configSessionId), configSessionId };
  }

  function refusal(c: Context, error: unknown) {
    if (error instanceof BadAiRequest) return c.json({ error: error.message }, 400);
    const { status, message, code } = helpers.statusFor(error);
    return c.json({ error: message, ...(code ? { code } : {}) }, status);
  }

  app.post(AI_ROUTES.mode, async (c) => {
    try {
      const { principal, body, config } = await admit(c, ModeRequestSchema);
      const disabled = disabledModesFor(config, principal);
      if ((disabled as readonly string[]).includes(body.mode)) {
        await auditRefusal(deps.audit, { principal, destructive: false });
        return c.json(
          {
            error: `The ${body.mode} mode is disabled by your organization's policy (aiModesDisabled).`,
            code: AI_MODE_DISABLED,
            disabled,
          },
          403
        );
      }
      const previous = ai.modes.get(principal, body.conversationId);
      ai.modes.set(principal, body.conversationId, body.mode);
      if (previous !== body.mode) {
        try {
          await auditModeChange(deps.audit, { principal, destructive: false, mode: body.mode });
        } catch (error) {
          // No record, no change: the mode goes back to what the audit trail still says.
          ai.modes.set(principal, body.conversationId, previous);
          throw error;
        }
      }
      return c.json({ conversationId: body.conversationId, mode: body.mode });
    } catch (error) {
      return refusal(c, error);
    }
  });

  /**
   * List one approval for the panel, with the allowance it asked for when it may keep one: an
   * allowance only ever covers a caution command, so a grand or destructive one always asks.
   */
  function recordApproved(
    principal: SessionPrincipal,
    body: ApprovalRequest,
    judged: { grand: boolean; destructive: boolean; repo: string | null },
    remember: ApprovalRequest['remember']
  ): AiAllowance | undefined {
    if (body.decision !== 'approve') return undefined;
    const { pathKey } = body.command;
    const { repo } = judged;
    const kept = judged.grand || judged.destructive ? undefined : remember;
    const allowance = kept
      ? ai.modes.allow(principal, body.conversationId, { pathKey, repos: kept.repos })
      : undefined;
    ai.modes.recordApproved(principal, body.conversationId, {
      toolCallId: body.toolCallId,
      pathKey,
      repo,
      ...(allowance ? { allowanceId: allowance.id } : {}),
    });
    return allowance;
  }

  app.post(AI_ROUTES.approval, async (c) => {
    try {
      const { principal, body, config } = await admit(c, ApprovalRequestSchema);
      const judged = await judgeApproval(body, helpers.requestScopedConfig(config));
      if ('refusal' in judged) {
        await recordRefusal(deps.audit, principal, body, judged.refusal);
        return c.json(judged.refusal, 403);
      }
      const { grand, destructive } = judged;

      const { remember, ...answer } = body;
      const verdict = await ai.approvals.submit({ ...answer, principal, destructive, grand });
      if (!verdict.ok) {
        return c.json({ error: verdict.message, code: verdict.code }, verdict.status);
      }
      await recordApproval(deps.audit, ai.approvals, principal, body, judged);
      const allowance = recordApproved(principal, body, judged, remember);
      await tasks.answer(principal, body);
      return c.json(
        {
          conversationId: body.conversationId,
          toolCallId: body.toolCallId,
          decision: body.decision,
          stepUpMethod: body.stepUpMethod,
          // The account keeps it with the conversation and hands it to every later turn.
          ...(allowance ? { allowance } : {}),
        },
        200,
        { 'Cache-Control': 'no-store' }
      );
    } catch (error) {
      return refusal(c, error);
    }
  });

  /** The panel's list of one conversation's approved commands and standing allowances. */
  app.post(AI_ROUTES.approvals, async (c) => {
    try {
      const { principal, body } = await admit(c, ApprovalsListRequestSchema);
      return c.json(ai.modes.approvals(principal, body.conversationId), 200, {
        'Cache-Control': 'no-store',
      });
    } catch (error) {
      return refusal(c, error);
    }
  });

  /** Revoke one allowance from the panel; the next call it covered is held again. */
  app.post(AI_ROUTES.allowanceRevoke, async (c) => {
    try {
      const { principal, body } = await admit(c, AllowanceRevokeRequestSchema);
      if (!ai.modes.revoke(principal, body.conversationId, body.allowanceId)) {
        return c.json(
          { error: 'No such allowance in this conversation.', code: AI_ALLOWANCE_UNKNOWN },
          404
        );
      }
      return c.json(ai.modes.approvals(principal, body.conversationId), 200, {
        'Cache-Control': 'no-store',
      });
    } catch (error) {
      return refusal(c, error);
    }
  });

  /** The chat's session: the grant's when the body names one, else the caller's own config. */
  async function openChat(
    principal: SessionPrincipal,
    config: RdcConfig,
    grant: ChatRequest['grant'],
    configSessionId: string | undefined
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
    return { session: { handle, sources, ...(configSessionId ? { configSessionId } : {}) } };
  }

  async function profileSources(
    principal: SessionPrincipal,
    config: RdcConfig,
    configSessionId: string | undefined
  ): Promise<AiConfigs> {
    return (await ai.chat?.aiConfigs?.(principal, config, configSessionId)) ?? { team: config.ai };
  }

  /** The ids a Rediacc tier call is billed under: the authenticated person and a conversation (the smoke route names the fixed `smoke-test`). */
  const rediaccOf = (
    principal: SessionPrincipal,
    conversationId: string
  ): ProviderModelOptions => ({
    rediacc: { userId: principal.userId, conversationId },
  });

  const modelOf = (profile: Profile, options: ProviderModelOptions): LanguageModel =>
    (ai.chat?.createModel ?? createProviderModel)(profile, options);

  /** The Auto-mode judge: the seam when given, else the profile's judge model. */
  const judgeOf = (profile: Profile, options: ProviderModelOptions) => (input: JudgeInput) => {
    if (ai.chat?.judge) return ai.chat.judge(profile, input);
    // The same builder as the chat's, so a Rediacc tier judge is billed to the caller's ids too.
    try {
      return runJudge(profile, input, {
        model: modelOf({ ...profile, model: judgeModelOf(profile) }, options),
      });
    } catch (error) {
      const detail = error instanceof Error ? error.message : String(error);
      return Promise.resolve<JudgeVerdict>({
        verdict: 'block',
        reason: `The judge could not be asked: ${detail}`.slice(0, 2000),
      });
    }
  };

  /** The Auto-mode judge's verdict on one call the policy allowed; true for an allow. */
  async function judged(
    principal: SessionPrincipal,
    profile: Profile,
    body: ChatRequest,
    call: AiGateCall
  ): Promise<boolean> {
    const input = buildJudgeInput(messagesOf(body), {
      pathKey: call.command.pathKey,
      argv: judgeArgvOf(call.command),
      target: {
        ...(call.target.machine ? { machine: call.target.machine } : {}),
        ...(call.target.repo ? { repo: call.target.repo } : {}),
      },
      severity: call.entry.severity,
      decision: { allowed: true },
    });
    const judgment = await judgeInAutoMode({
      conversationId: `${principal.orgId}\u0000${principal.userId}\u0000${body.conversationId}`,
      input,
      judge: judgeOf(profile, rediaccOf(principal, body.conversationId)),
      tally: judgeTally,
      setAskMode: () => ai.modes.set(principal, body.conversationId, 'ask'),
    });
    const requestId = toolRequestId(body.conversationId, call.toolCallId);
    try {
      await auditJudgment(deps.audit, { principal, requestId, call, judgment });
    } catch (error) {
      // The judge already fell back to Ask, so the mode record is shipped on its own: the call still fails, the mode change is not left unrecorded.
      if (judgment.fallback) {
        await auditModeChange(deps.audit, {
          principal,
          requestId,
          destructive: call.entry.severity === 'destructive',
          mode: 'ask',
        }).catch((modeError: unknown) => {
          // Both records are lost and the mode is already Ask in memory: the judge failure is what the call answers, so the second loss is warned instead of dropped.
          const why = modeError instanceof Error ? modeError.message : String(modeError);
          outputService.warn(
            `AI judge fell back to Ask in conversation ${body.conversationId}, and the mode record could not be delivered: ${why}`
          );
        });
      }
      throw error;
    }
    return judgment.verdict.verdict === 'allow';
  }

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
      hold: (call) =>
        autonomyHold({
          mode: effectiveMode(ai.modes.get(principal, conversationId), disabled),
          risk: call.risk,
          pathKey: call.command.pathKey,
          allowed: ai.modes.allows(principal, conversationId, {
            pathKey: call.command.pathKey,
            repo: call.target.repo?.name ?? null,
          }),
          judge: () => judged(principal, profile, body, call),
        }),
    };
  }

  /**
   * `renet job cancel` of one job an aborted chat started, as the cancel route runs it: authorized
   * for the session's principal, recorded as `started` before it runs (and skipped when that record
   * cannot be delivered), then recorded with its outcome.
   */
  async function cancelAudited(handle: AgentGrantHandle, job: StartedJob): Promise<void> {
    const { principal, config, overrides } = handle;
    const commandPath = 'job cancel';
    deps.authorize({
      principal,
      commandPath,
      config,
      machineName: job.machine,
      agentGrant: overrides,
    });
    const startedAt = Date.now();
    const event = (success: boolean, outcome?: 'started'): ExecutorAuditEvent => ({
      principal,
      commandPath,
      machineName: job.machine,
      params: { id: job.jobId },
      success,
      exitCode: success ? 0 : 1,
      durationMs: outcome ? 0 : Date.now() - startedAt,
      destructive: getCommand(commandPath)?.destructive ?? true,
      ...(outcome ? { outcome } : {}),
    });
    await deps.audit?.(event(true, 'started'));
    const cancel = ai.chat?.cancelJob ?? cancelOnMachine;
    const ok = await helpers
      .withRequestConfig(helpers.requestScopedConfig(config), () => cancel(job.machine, job.jobId))
      .then(
        () => true,
        () => false
      );
    await deps.audit?.(event(ok));
  }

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
      followJob: (jobId, machine) => followJob(principal, session.configSessionId, jobId, machine),
    };
  };

  const chatHost = (
    session: ChatSession,
    conversationId: string,
    forward: ChatToolHost['forward'],
    gate: AiToolGate,
    forensicsTicket?: string,
    runLog?: ToolRunLog
  ): ChatToolHost => ({
    ...(runLog ? { runLog } : {}),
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

  /** One turn of a chat or a task: recorded, gated and run, its events handed to `emit`. */
  async function runTurn(
    turn: RecordedTurn,
    io: {
      signal: AbortSignal;
      emit: (event: AiEvent) => void;
      forward: (line: StreamLine) => void;
      /** The user message of a turn that resumes after an approval. */
      resume?: string;
    }
  ): Promise<void> {
    const { built, session, body, record } = turn;
    const { model, profile } = built;
    const maxOutputTokens = profile.maxOutputTokens ?? ai.chat?.maxOutputTokens;
    // Before the model runs, so a page that reloads mid-turn finds the question stored.
    if (!io.resume) await record.opening();
    warnUnrecorded(turn, io.emit);
    const reply = replyFold(body.conversationId);
    const messages = messagesOf(body);
    if (io.resume) messages.push({ role: 'user', content: io.resume });
    const usage = turnUsage(built.name, profile, body.conversationId);
    const runLog = new ToolRunLog();
    restoreAllowances(session, body);
    const stored = chatResultsOf(session, body.conversationId).list();
    const tools = chatTools(
      chatHost(
        session,
        body.conversationId,
        io.forward,
        chatGate(session, profile, body),
        body.forensicsTicket,
        runLog
      )
    );
    const emit = (event: AiEvent): void => {
      reply.take(event);
      io.emit(event);
    };
    // The approved calls run first, each on its own grant, so the model reads their results.
    if (body.resume) {
      messages.push(
        ...(await runResumedCalls(body.resume.calls, {
          tools,
          emit,
          commandLineOf,
          abortSignal: io.signal,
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
      }),
      messages,
      context: ledgerOf(stored),
      factGuard: {
        priorEvidence: stored.length > 0 || historyRanCommands(body),
        names: resourceNamesOf(session.handle.config),
      },
      commandLineOf,
      ...turnEffortOf(body, profile),
      ...(maxOutputTokens ? { maxOutputTokens } : {}),
      abortSignal: io.signal,
      emit,
      issueApproval: ({ toolCallId, command }) =>
        ai.approvals.issue(session.handle.principal, body.conversationId, toolCallId, command),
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
      });
    });
  }

  /** The model of the profile a request resolves to, or the refusal that answers it. */
  function buildModel(
    sources: AiConfigs,
    name: string | undefined,
    options: ProviderModelOptions,
    modelId?: string
  ): BuiltModel | { refusal: { error: string; code: string }; status: 404 | 422 } {
    const resolved = resolveProfile(sources, name);
    if (!resolved.ok) {
      return { status: 404, refusal: { error: resolved.message, code: AI_PROFILE_UNRESOLVED } };
    }
    // The turn's model choice replaces the profile's model for this turn only; the judge stays on the profile's own.
    const profile: Profile = modelId
      ? { ...resolved.profile, model: modelId, judgeModel: judgeModelOf(resolved.profile) }
      : resolved.profile;
    try {
      return { model: modelOf(profile, options), profile, name: resolved.name };
    } catch (error) {
      if (!(error instanceof ProviderProfileError)) throw error;
      return { status: 422, refusal: { error: error.message, code: AI_PROFILE_UNRESOLVED } };
    }
  }

  app.post(AI_ROUTES.chat, async (c) => {
    try {
      const { principal, body, config, configSessionId } = await admit(c, ChatRequestSchema);
      const opened = await openChat(principal, config, body.grant, configSessionId);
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
        ...recordedTurnOf(ai.chat?.recording, principal, config, body, configSessionId),
      });
    } catch (error) {
      return refusal(c, error);
    }
  });

  /** The turn a task starts from the request body, or the refusal that answers it. */
  async function prepareTask(c: Context): Promise<PreparedTask | Response> {
    const { principal, body, config, configSessionId } = await admit(c, TaskRequestSchema);
    const opened = await openChat(principal, config, body.grant, configSessionId);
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
      ...recordedTurnOf(ai.chat?.recording, principal, config, body, configSessionId),
    };
    return {
      principal,
      conversationId: body.conversationId,
      configSessionId,
      ...(body.taskId ? { runId: body.taskId } : {}),
      step: ({ signal, emit, resumed, held }) =>
        runTurn(turn, {
          signal,
          emit,
          forward: () => undefined,
          ...(resumed ? { resume: resumeMessageFor(held) } : {}),
        }),
    };
  }

  const tasks = registerTaskRoutes(app, { deps, helpers, refusal, prepare: prepareTask });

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
