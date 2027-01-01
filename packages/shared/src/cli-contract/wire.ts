/**
 * The proxy wire protocol.
 *
 * ONE request shape and one event stream, spoken by three parties:
 *   - `rdc --proxy` (the thin client in services/executor/proxy-client.ts)
 *   - the web console
 *   - `rdc serve` (the executor, container or customer daemon)
 *
 * A request names a COMMAND ("repo fork") and its options. It does not name a
 * renet function. It cannot: the command-to-function mapping lives inside each
 * Commander action body and exists nowhere else, so only something holding the
 * CLI can perform it. The executor holds the CLI and does it server-side.
 *
 * There WAS a second, function-level request (/v1/exec, plus a hand-kept map of
 * the 25 functions anyone had bothered to name). It is gone. It failed closed on
 * every unmapped command, and worse, `rdc --proxy` could not actually reach it:
 * a command's action body reads and writes local config on its way to the
 * executor seam, so a client with no config died before it got there. One wire,
 * one policy anchor (the command path), no map to drift.
 *
 * DESIGN RULE, and the reason the proxy is enforcing rather than advisory:
 * a request carries COMMAND INTENT ONLY. It carries no SSH key, no machine IP,
 * no storage credential, no master password, and no decrypted config of any
 * kind. The executor holds all of that and resolves it server-side. If a field
 * here ever needs a config value to fill in, that field is in the wrong place.
 *
 * Responses are NDJSON: one JSON object per line, renet's own event format
 * forwarded verbatim, terminated by a single `result` line carrying the
 * execution envelope and whatever the command printed. Plain fetch + a line
 * splitter reads it, so no SSE or WebSocket machinery is needed on either end.
 */

import { z } from 'zod';
import { AiApprovalCardSchema } from '../ai/approval-card.js';
import { AiChangeListSchema } from '../ai/change-list.js';
import { AiFormLayoutSchema, AskFormInputSchema } from '../ai/form.js';
import { AiQuestionsSchema } from '../ai/question.js';
import { AiSuggestionsSchema } from '../ai/suggestion.js';
import { FEEDBACK_LIMITS } from '../feedback/schema.js';
import { isSensitiveKey } from '../telemetry/utils.js';
import { MASKED } from './mask.js';
import {
  MAX_LEFT_BEHIND_CLEANUP_CHARS,
  MAX_LEFT_BEHIND_ITEMS,
  MAX_LEFT_BEHIND_MACHINE_CHARS,
  MAX_LEFT_BEHIND_OBJECT_CHARS,
  MAX_LEFT_BEHIND_STATE_CHARS,
  MAX_RUN_DATA_EVENT_VALUE_CHARS,
  MAX_RUN_ERROR_CODE_CHARS,
  MAX_RUN_ID_CHARS,
  MAX_RUN_STEP_NAME_CHARS,
  MAX_RUN_STEPS,
  RUN_PLACES,
  RunDataKeySchema,
} from './wire-run.js';

export * from './wire-run.js';

/** Header carrying the CLI version, so an executor can reject an incompatible client. */
export const CLI_VERSION_HEADER = 'x-rdc-cli-version';
/** Header carrying the contract version the client generated its request from. */
export const CONTRACT_VERSION_HEADER = 'x-rdc-contract-version';

/**
 * A request: the operator's intent, in the operator's own words.
 *
 * The client sends the command PATH and nothing else of substance. The executor
 * runs its own Commander tree to resolve the command, the renet function and its
 * params exactly as a local `rdc` would, and policy is evaluated on that path.
 *
 * A client that sent both a path AND a function could make them disagree, and
 * then the policy check would be guarding a label while something else ran.
 * Sending only the path removes that possibility by construction: what was
 * authorized is what executes, because the executor derived one from the other.
 *
 * `params` are keyed by the command's LONG FLAG ("parent", "tag", "machine").
 * `positionals` are keyed by the command's POSITIONAL name ("ref", "job-id").
 * The executor rejects any key that is not a declared option or positional of
 * that command, so a caller cannot smuggle argv through either bag.
 */
export const CommandRequestSchema = z.object({
  /** Contract version the client built this request from. Mismatch is a 409. */
  contractVersion: z.string().min(1),
  /** Space-separated contract path, e.g. "repo fork". Must exist in the contract. */
  pathKey: z.string().min(1),
  /** Option values keyed by long flag. Booleans are switches; arrays are variadic. */
  params: z.record(z.string(), z.unknown()).default({}),
  /**
   * Positional values keyed by positional name. A string, or a string[] for a
   * variadic positional. Kept SEPARATE from params: a positional is emitted bare
   * (before the flags), and mixing the two bags would lose that ordering.
   */
  positionals: z.record(z.string(), z.unknown()).default({}),
  /**
   * The invocation's idempotency key (agent/plans/PLAN-detached-jobs.md section
   * 17). A client retrying a request whose answer it lost sends the same id, and
   * the executor and renet attach the retry to the job the first request
   * started instead of starting a second one. The executor mints one when absent.
   */
  requestId: z
    .string()
    .regex(/^[A-Za-z0-9][A-Za-z0-9._:@-]{0,199}$/)
    .optional(),
  /**
   * `-b` / `--background`: the executor starts each machine job with a zero
   * attach window and answers with the job's ticket at once, so the client does
   * not follow it. Absent means the served window (the job is followed).
   */
  background: z.boolean().optional(),
  /** The client runs for an AI agent: a machine the command adds to the plan is the agent's own, not the person's. */
  agent: z.boolean().optional(),
  /**
   * The caller confirmed the command: `--yes`, an answered prompt, or the console's own confirm step.
   * Absent or false, a command that asks before it acts is refused at its question
   * (`confirmQuestion` on the result) and changes nothing.
   */
  confirmed: z.boolean().optional(),
  /**
   * The digest of the one question (shared approval `questionDigest`) that an approved run answers with yes. It counts only
   * beside the pass that was approved for it; the command is refused at any other question.
   */
  confirmedQuestion: z
    .string()
    .regex(/^[0-9a-f]{64}$/)
    .optional(),
});

type CommandRequest = z.infer<typeof CommandRequestSchema>;

export type { CommandRequest };

/**
 * Every event type on the wire. The first five are renet's original vocabulary; the rest are the
 * run event contract of PLAN-run-animations D3, which an older CLI or renet never sends.
 */
export const WIRE_EVENT_TYPES = [
  'log',
  'step_start',
  'step_done',
  'output',
  'result',
  'step_progress',
  'step_retry',
  'run_data',
  'left_behind',
  'run_planned',
  'run_cancellable',
] as const;

export type WireEventType = (typeof WIRE_EVENT_TYPES)[number];

/** The longest `step_retry` reason. */
export const MAX_RUN_RETRY_REASON_CHARS = 256;

/** One item a `left_behind` event names: where it is, what it is, its size and its state. */
const LeftBehindItemSchema = z.object({
  machine: z.string().max(MAX_LEFT_BEHIND_MACHINE_CHARS).optional(),
  object: z.string().min(1).max(MAX_LEFT_BEHIND_OBJECT_CHARS),
  size: z.number().int().nonnegative().optional(),
  state: z.string().max(MAX_LEFT_BEHIND_STATE_CHARS).optional(),
});

/** The fields each D3 event type cannot do without; the original five types require nothing new. */
const REQUIRED_FIELDS: Partial<Record<WireEventType, readonly string[]>> = {
  step_progress: ['name'],
  step_retry: ['name', 'attempt'],
  run_data: ['key', 'value'],
  left_behind: ['checked'],
  run_planned: ['steps'],
};

/**
 * A streamed renet event, forwarded verbatim from the machine.
 *
 * Structurally identical to the CLI's own RenetEvent, which is the point: the
 * client's existing render path (spinners, step timeline) consumes proxied
 * events without knowing they came over HTTP.
 *
 * The run event contract (PLAN-run-animations D3) extends it additively, one flat shape for every
 * type so each existing reader keeps working: `step_start` and `step_done` may name their `parent`
 * step, and a failed `step_done` its `error_code` and whether it is `resumable`; `step_progress`
 * carries real byte and item counts; `step_retry` an attempt; `run_data` one real value under a key
 * the overlay allowlists ({@link allowRunData}); `left_behind` what a failed or cancelled run left on
 * the machine, at most {@link MAX_LEFT_BEHIND_ITEMS} items, refused past that; `run_planned` the step
 * keys up front; `run_cancellable` that the run's job can be cancelled. The executor stamps `seq`,
 * monotonic per request, as it stamps `started_at_ms`.
 */
export const WireEventSchema = z
  .object({
    type: z.enum(WIRE_EVENT_TYPES),
    /** The executor's per-request event counter, strictly increasing (PLAN-run-animations D3). */
    seq: z.number().int().nonnegative().optional(),
    ts: z.string().optional(),
    name: z.string().optional(),
    msg: z.string().optional(),
    level: z.string().optional(),
    duration_ms: z.number().optional(),
    detail: z.string().optional(),
    data: z.unknown().optional(),
    /**
     * The step's start, in epoch milliseconds on the executor's clock: the executor stamps each
     * renet step as it relays it, and its own steps (config, SSH connect, the request legs) carry
     * their measured start, so every step of a run sits on one clock.
     */
    started_at_ms: z.number().optional(),
    /** Where the step spends its time; a renet step without one is the machine's. */
    place: z.enum(RUN_PLACES).optional(),
    /** The renet step this step runs inside, for nested timers. */
    parent: z.string().min(1).max(MAX_RUN_STEP_NAME_CHARS).optional(),
    /** A failed step's machine-readable error code. */
    error_code: z.string().min(1).max(MAX_RUN_ERROR_CODE_CHARS).optional(),
    /** Whether a failed step can be retried from where it stopped. */
    resumable: z.boolean().optional(),
    /** `step_progress`: real counts only; an absent one stays unknown. */
    bytes_done: z.number().nonnegative().optional(),
    bytes_total: z.number().nonnegative().optional(),
    items_done: z.number().nonnegative().optional(),
    items_total: z.number().nonnegative().optional(),
    rate_bps: z.number().nonnegative().optional(),
    /** `step_retry`: the attempt now starting (1-based), of how many, and why the last one failed. */
    attempt: z.number().int().min(1).optional(),
    max_attempts: z.number().int().min(1).optional(),
    reason: z.string().max(MAX_RUN_RETRY_REASON_CHARS).optional(),
    /** `run_data`: one real value of the run, under a key the overlay allowlists. */
    key: RunDataKeySchema.optional(),
    value: z
      .union([z.string().max(MAX_RUN_DATA_EVENT_VALUE_CHARS), z.number(), z.boolean()])
      .optional(),
    /** `left_behind`: whether the backend checked, what it found, and the command that cleans it up. */
    checked: z.boolean().optional(),
    items: z.array(LeftBehindItemSchema).max(MAX_LEFT_BEHIND_ITEMS).optional(),
    cleanup: z.string().max(MAX_LEFT_BEHIND_CLEANUP_CHARS).optional(),
    /** `run_planned`: every step key the run will report, in order. */
    steps: z.array(z.string().min(1).max(MAX_RUN_STEP_NAME_CHARS)).max(MAX_RUN_STEPS).optional(),
    /** `run_cancellable`: whether the run can be cancelled now, and the job `job cancel` takes. */
    cancellable: z.boolean().optional(),
    job_id: z.string().min(1).max(MAX_RUN_ID_CHARS).optional(),
  })
  .superRefine((event, ctx) => {
    for (const field of REQUIRED_FIELDS[event.type] ?? []) {
      if ((event as Record<string, unknown>)[field] === undefined) {
        ctx.addIssue({
          code: 'custom',
          path: [field],
          message: `A ${event.type} event needs ${field}`,
        });
      }
    }
  });

type WireEvent = z.infer<typeof WireEventSchema>;

export type { WireEvent };

/** Which `run_data` keys a command may report, and which of them the contract marks sensitive. */
export interface RunDataPolicy {
  /** The overlay's `data` keys with `from: event`; any other key is stripped. */
  allow: Iterable<string>;
  /** The keys whose value is masked; a key whose name looks sensitive is masked too. */
  sensitive?: Iterable<string>;
}

/**
 * A `run_data` event filtered by the command's allowlist (PLAN-run-animations D3, Risk 4): an
 * unknown key is stripped (nothing is returned), and a sensitive key keeps its key with the value
 * replaced by {@link MASKED}. Every other event passes through as it is.
 */
export function allowRunData(event: WireEvent, policy: RunDataPolicy): WireEvent | undefined {
  if (event.type !== 'run_data') return event;
  const key = event.key;
  if (key === undefined || !new Set(policy.allow).has(key)) return undefined;
  const sensitive = new Set(policy.sensitive ?? []).has(key) || isSensitiveKey(key);
  return sensitive ? { ...event, value: MASKED } : event;
}

/**
 * The command an AI approval covers, exactly as `/console/exec` would receive it. The executor binds
 * the approval token to the hash of this triple, so an answer naming any other argv is refused.
 */
export const AiApprovalCommandSchema = z.strictObject({
  pathKey: z.string().min(1).max(256),
  params: z.record(z.string(), z.unknown()),
  positionals: z.record(z.string(), z.unknown()),
});

type AiApprovalCommand = z.infer<typeof AiApprovalCommandSchema>;

export type { AiApprovalCommand };

/**
 * How an approval is shown (PLAN-console-ai-assistant D2): `safe` and `caution` requests group into
 * one batch card, `destructive` and `grand` each take a popup of their own.
 */
export const AI_APPROVAL_RISKS = ['safe', 'caution', 'destructive', 'grand'] as const;

export type AiApprovalRisk = (typeof AI_APPROVAL_RISKS)[number];

/** One step of the model's `plan` tool. */
const AiPlanStepSchema = z.strictObject({ title: z.string().min(1).max(500) });

/** One structured answer of the model's `present` tool: a table, a status line, or choice chips. */
export const AiPresentCardSchema = z.discriminatedUnion('type', [
  z.strictObject({
    type: z.literal('table'),
    columns: z.array(z.string().max(200)).min(1).max(20),
    rows: z.array(z.array(z.string().max(2000)).max(20)).max(200),
    /**
     * The run whose result the table is, set by the executor from the handle the model named: the page shows it on that
     * run's card. `filled`: the executor took the cells from the stored result; without it the model wrote them.
     * `nameColumn`: the column that holds the name of each record, when the table shows it.
     * A field this page does not know is left out: a tab that was open before an update still shows the table.
     */
    run: z
      .object({
        toolCallId: z.string().min(1).max(200),
        handle: z.string().min(1).max(200).optional(),
        filled: z.literal(true).optional(),
        nameColumn: z.number().int().min(0).max(19).optional(),
      })
      .optional(),
  }),
  z.strictObject({
    type: z.literal('status'),
    tone: z.enum(['ok', 'warn', 'error', 'info']),
    title: z.string().max(200).optional(),
    text: z.string().min(1).max(4000),
  }),
  z.strictObject({
    type: z.literal('choices'),
    choices: z
      .array(z.strictObject({ label: z.string().min(1).max(200), value: z.string().max(2000) }))
      .min(1)
      .max(12),
  }),
]);

type AiPresentCard = z.infer<typeof AiPresentCardSchema>;

export type { AiPresentCard };

/**
 * One event of an AI chat turn (agent/plans/PLAN-console-ai-providers.md D8), carried by the
 * `kind: 'ai'` stream line. Kept apart from WireEventSchema, which stays renet-shaped so every
 * renet reader is untouched. A tool's own renet events travel as `event` lines tagged with the
 * tool call id.
 *
 * `approval_required` carries the executor's single-use `approvalToken`, bound to the verified
 * principal, the conversation, the tool call and the hash of `command`; the page posts the token
 * and the command back unchanged, and the executor refuses any other pairing.
 */
export const AiEventSchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('text_delta'), text: z.string() }),
  z.object({
    type: z.literal('tool_call'),
    toolCallId: z.string().min(1),
    name: z.string().min(1),
    input: z.unknown().optional(),
    /** The command line the call runs (`rdc machine status hostinger --repositories`), for the page's card. */
    commandLine: z.string().max(4000).optional(),
  }),
  z.object({
    type: z.literal('tool_result'),
    toolCallId: z.string().min(1),
    ok: z.boolean(),
    /** The run exited non-zero only because its result reports warnings (cli-contract/run-outcome.ts). */
    warnings: z.boolean().optional(),
    /** The call answered while its job goes on: neither a success nor a failure (`ok` is false). */
    running: z.boolean().optional(),
    output: z.unknown().optional(),
  }),
  z.object({
    type: z.literal('approval_required'),
    toolCallId: z.string().min(1),
    name: z.string().min(1),
    input: z.unknown().optional(),
    approvalToken: z.string().min(1).max(4096),
    command: AiApprovalCommandSchema,
    risk: z.enum(AI_APPROVAL_RISKS),
    /** Why the command waits: the policy's confirmation, or the conversation's mode. */
    reason: z.string().max(2000).optional(),
    /**
     * The hold's code (`AI_HOLD_ASK`, `AI_HOLD_GRAND`, ...). `AI_HOLD_TEAM_ADMIN` and
     * `AI_HOLD_DATA_LOSS` are fix holds an approval never releases (PLAN-ai-security-fixes-mobile FX1).
     */
    code: z.string().max(64).optional(),
    /** What the approval card shows; absent from an executor that does not send it yet. */
    card: AiApprovalCardSchema.optional(),
  }),
  z.object({
    type: z.literal('plan'),
    toolCallId: z.string().min(1),
    steps: z.array(AiPlanStepSchema).min(1).max(30),
  }),
  z.object({
    type: z.literal('present'),
    toolCallId: z.string().min(1),
    card: AiPresentCardSchema,
  }),
  /**
   * The next commands the reply offers (the model's `suggest` tool), each checked against the
   * contract by the executor; the page renders a Run button and an "Open in console" link per one.
   */
  z.object({
    type: z.literal('suggest'),
    toolCallId: z.string().min(1),
    suggestions: AiSuggestionsSchema,
  }),
  /**
   * The questions the model's `ask_user` tool puts to the user (ai/question.ts). The turn ends after
   * the step that asked; the page shows the card above the composer and sends the answers as the
   * next turn's user message.
   */
  z.object({
    type: z.literal('question'),
    toolCallId: z.string().min(1),
    questions: AiQuestionsSchema,
  }),
  /**
   * The form the model's `ask_form` tool puts to the user (ai/form.ts), checked against the contract,
   * the config and the policy before it shows. It carries the validated input, the layout the
   * executor computed and a single-use `formToken` bound to the principal, the conversation and the
   * tool call; the turn ends after the step that asked, and the page posts the submit or cancel
   * with the token to the sealed form route. It never carries a secret: the model cannot prefill one.
   */
  z.object({
    type: z.literal('form'),
    toolCallId: z.string().min(1),
    formToken: z.string().min(1).max(4096),
    form: AskFormInputSchema,
    layout: AiFormLayoutSchema,
    /** What the check of a list of changes found (ai/change-list.ts); only beside a form of that kind. */
    list: AiChangeListSchema.optional(),
  }),
  /**
   * The turn's tokens. `inputTokens` counts every input token; the prompt cache reads and writes
   * among them are reported when the provider reported them.
   */
  z.object({
    type: z.literal('usage'),
    inputTokens: z.number().int().nonnegative(),
    outputTokens: z.number().int().nonnegative(),
    cacheReadTokens: z.number().int().nonnegative().optional(),
    cacheWriteTokens: z.number().int().nonnegative().optional(),
  }),
  /**
   * A drafted bug report the page previews and the user sends, edits or declines
   * (agent/plans/PLAN-console-ai-feedback.md D1, D2). The draft is already scrubbed; the account
   * worker rebuilds the exact body from the run row on preview and send.
   */
  z.object({
    type: z.literal('feedback_offer'),
    runId: z.string().min(1),
    draft: z.object({
      message: z.string().max(FEEDBACK_LIMITS.message).optional(),
      stderrTail: z.string().max(FEEDBACK_LIMITS.stderrTail).optional(),
      env: z.object({
        cliVersion: z.string().max(FEEDBACK_LIMITS.cliVersion),
        os: z.string().max(FEEDBACK_LIMITS.os),
        arch: z.string().max(FEEDBACK_LIMITS.arch),
      }),
    }),
  }),
  z.object({ type: z.literal('finish'), reason: z.string() }),
  z.object({
    type: z.literal('error'),
    message: z.string(),
    code: z.string().optional(),
    /** With a refused key: the provider profile it belongs to, by the name the customer gave it. */
    provider: z.string().optional(),
    /** With a refusal for too few AI credits: what the call wanted to hold, and what is left for it. */
    credits: z
      .object({ needed: z.number().int().nonnegative(), balance: z.number().int().nonnegative() })
      .optional(),
  }),
]);

type AiEvent = z.infer<typeof AiEventSchema>;

export type { AiEvent };

/** A job's lifecycle state, as renet's status file records it. */
export const JobStateSchema = z.enum(['running', 'succeeded', 'failed', 'cancelled']);

type JobState = z.infer<typeof JobStateSchema>;

export type { JobState };

/**
 * Another live job (or an active scheduled backup unit) a job start met
 * (agent/plans/PLAN-detached-jobs.md section 19). `action` says whether the
 * start went ahead past it (`warn`) or was refused (`refuse`), and `attach` is
 * the exact command that shows the other job.
 *
 * An entry names its job (`jobId`); a scheduled unit, which has no job id,
 * names its `unit` instead. An entry naming neither is refused, because a
 * warning that cannot say what it overlaps cannot be acted on.
 */
export const JobOverlapSchema = z
  .object({
    jobId: z.string().min(1).optional(),
    function: z.string().optional(),
    command: z.string().optional(),
    verb: z.string().optional(),
    repoGuid: z.string().optional(),
    repo: z.string().optional(),
    machine: z.string().optional(),
    lockClass: z.string().optional(),
    state: z.string().optional(),
    startedAt: z.string().optional(),
    origin: z
      .object({
        client: z.string().optional(),
        version: z.string().optional(),
        sshUser: z.string().optional(),
        config: z.object({ name: z.string().optional(), id: z.string().optional() }).optional(),
        actor: z.string().optional(),
      })
      .optional(),
    unit: z.string().min(1).optional(),
    action: z.enum(['warn', 'refuse']),
    attach: z.string(),
  })
  .refine((o) => o.jobId !== undefined || o.unit !== undefined, {
    message: 'an overlap names its jobId (or, for a scheduled unit, its unit)',
    path: ['jobId'],
  });

type JobOverlap = z.infer<typeof JobOverlapSchema>;

export type { JobOverlap };

/**
 * What `--background -o json` prints and what an MCP tool returns when a job
 * outlives its attach window: the ticket, never the plain hint text
 * (agent/plans/PLAN-detached-jobs.md Design 2, section 26). One schema, shared
 * by the CLI and MCP, so a script or a model parses one shape.
 */
export const BackgroundEnvelopeSchema = z.object({
  jobId: z.string().min(1),
  machine: z.string().min(1),
  verb: z.string(),
  repo: z.string().optional(),
  state: JobStateSchema,
  /** The command that resumes following: `rdc job wait <id>`. */
  follow: z.string(),
  overlaps: z.array(JobOverlapSchema).default([]),
});

type BackgroundEnvelope = z.infer<typeof BackgroundEnvelopeSchema>;

export type { BackgroundEnvelope };

/** The execution envelope, mirroring the CLI's ExecuteResult. */
export const WireResultSchema = z.object({
  success: z.boolean(),
  exitCode: z.number(),
  error: z.string().optional(),
  errorCode: z.string().optional(),
  errorGuidance: z.string().optional(),
  /** The question the command was refused at, because the request was not `confirmed`: a client with a terminal asks it and sends the command again. */
  confirmQuestion: z.string().optional(),
  licenseFailureReason: z.string().optional(),
  durationMs: z.number(),
  operationDurationMs: z.number().optional(),
  stdout: z.string().optional(),
  stderr: z.string().optional(),
  outputEchoed: z.boolean().optional(),
  steps: z
    .array(z.object({ name: z.string(), duration_ms: z.number(), detail: z.string().optional() }))
    .optional(),
  cliSteps: z
    .array(
      z.object({
        name: z.string(),
        duration_ms: z.number(),
        startedAtMs: z.number().optional(),
      })
    )
    .optional(),
  allSteps: z
    .array(z.object({ name: z.string(), duration_ms: z.number(), detail: z.string().optional() }))
    .optional(),
  /** The machine job the command ran as, when it ran as one. */
  jobId: z.string().optional(),
  /**
   * The job's state when the result was written. `running` means the job
   * outlived the attach window: the request ended with the ticket, and the
   * client follows with polls. A terminal state means the job finished inside
   * the window and this result is its answer.
   */
  state: JobStateSchema.optional(),
  /** True when the job finished inside the attach window (one round trip). */
  attached: z.boolean().optional(),
  /** The overlapping jobs the start met (section 19). */
  overlaps: z.array(JobOverlapSchema).optional(),
});

type WireResult = z.infer<typeof WireResultSchema>;

export type { WireResult };

/**
 * One line of the response stream.
 *
 * Exactly one `result` line is emitted, last. A stream that ends without it
 * means the executor died mid-operation, and the client must surface that as a
 * failure rather than as success with no output.
 */
export const StreamLineSchema = z.discriminatedUnion('kind', [
  z.object({
    kind: z.literal('event'),
    event: WireEventSchema,
    /**
     * The event's 1-based spool-line ordinal, present only on a detached job's
     * replayed stream. A re-attaching client dedupes on it, so a resume that
     * re-sends a boundary line renders it exactly once. Absent on a synchronous
     * stream, where there is no spool to resume from.
     */
    line: z.number().int().positive().optional(),
    /**
     * The AI tool call whose execution produced this event, set only inside an AI chat turn
     * (PLAN-console-ai-providers.md D8). A command stream never emits it; the schema leaves the
     * field optional on every event line and does not enforce that.
     */
    toolCallId: z.string().min(1).optional(),
  }),
  z.object({
    kind: z.literal('ai'),
    ai: AiEventSchema,
  }),
  // The last line of a chat turn: when it passed each station, in milliseconds from the account server's receipt.
  z.object({
    kind: z.literal('stations'),
    stations: z.array(z.tuple([z.string().max(40), z.number().int().nonnegative()])).max(100),
    /** What this process did while it waited for the first model call: a busy one notices the answer late. */
    first_call: z
      .object({
        /** Processor time it used. */
        cpu_ms: z.number().int().nonnegative(),
        /** The longest it could not react to anything. */
        blocked_ms: z.number().int().nonnegative(),
      })
      .optional(),
  }),
  z.object({
    kind: z.literal('result'),
    result: WireResultSchema,
    /**
     * What the COMMAND printed, which is not the same thing as `result.stdout`.
     *
     * `result.stdout` is renet's output, captured from the machine. This is what
     * the command itself rendered: its JSON envelope, its table, its warnings.
     * On a laptop it would have gone straight to the terminal. A proxy client
     * prints it verbatim, so `rdc --proxy repo status` shows exactly what
     * `rdc repo status` shows; without it the client would have nothing to say.
     */
    stdout: z.string().optional(),
    /**
     * The command's stdout as base64, sent in place of `stdout` when the command
     * wrote raw bytes (`repo cat` of a binary file). A client writes the decoded
     * bytes verbatim; carrying them as a JSON string would corrupt anything that
     * is not valid UTF-8.
     */
    stdoutBase64: z.string().optional(),
    stderr: z.string().optional(),
    /**
     * The run's config change, when it ran on a config slice and changed its document
     * (PLAN-config-unlock-security E4, E12): leaf-level write intents for the client to check against
     * the slice it cut, apply to its own copy and push. Parsed by the client with
     * `parseWriteIntents` (shared config-slices); the executor never pushes a sliced run's writes.
     */
    configIntents: z.unknown().optional(),
  }),
  z.object({
    kind: z.literal('job'),
    jobId: z.string(),
    /** The machine the job runs on, so a client polls it without re-deriving the target. */
    machine: z.string().min(1),
    /** The spool line the stream starts after: the highest ordinal the client already holds, so the polls resume past it. */
    sinceLine: z.number().int().nonnegative().default(0),
    /** The overlapping jobs the start met (section 19). */
    overlaps: z.array(JobOverlapSchema).optional(),
  }),
  /**
   * A config change a run on a slice made before its next machine call (PLAN-config-unlock-security
   * Design E4): the run waits, before that call starts, until the client has checked the intents
   * against the slice it cut, applied them to its own copy, pushed them with compare-and-swap and
   * answered `POST /v1/command/intents` with this `flushId` ({@link ConfigIntentsAckSchema}). A
   * change the client could not save fails the run before the machine is touched, so a stream lost
   * after the machine call never loses the change (a created repo's credential, say).
   */
  z.object({
    kind: z.literal('config-intents'),
    flushId: z.string().min(1).max(100),
    /** Leaf-level write intents, parsed by the client with `parseWriteIntents` (shared config-slices). */
    intents: z.unknown(),
  }),
  /**
   * Written every 10 s of a quiet attach window, so a mobile NAT mapping and
   * the client's idle timers stay alive while a job runs without output.
   */
  z.object({
    kind: z.literal('heartbeat'),
    ts: z.string().optional(),
  }),
]);

type StreamLine = z.infer<typeof StreamLineSchema>;

export type { StreamLine };

/**
 * What `GET /v1/jobs/:id/poll` returns: the new spool lines past `sinceLine`
 * and the job's status, in one answer (agent/plans/PLAN-detached-jobs.md
 * Design 4). `more: true` tells the client to poll again at once.
 */
export const JobPollResponseSchema = z.object({
  /** `line` is the event's 0-based index in the job's spool, so a first poll from `sinceLine` 0 may carry line 0. */
  events: z.array(z.object({ line: z.number().int().nonnegative(), event: WireEventSchema })),
  nextLine: z.number().int().nonnegative(),
  more: z.boolean(),
  status: z.object({
    state: JobStateSchema,
    exitCode: z.number().int().optional(),
    /** When the job started, from renet's status file: the terminal audit's duration is `finishedAt` minus this. */
    startedAt: z.string().optional(),
    finishedAt: z.string().optional(),
    function: z.string(),
  }),
  /**
   * The config change of the steps this poll settled (a handed-back job's success or failure
   * steps), when the poll ran on a config slice: write intents for the client to check against the
   * slice it sealed beside the poll, apply and push, as a command's result line carries them.
   */
  configIntents: z.unknown().optional(),
});

type JobPollResponse = z.infer<typeof JobPollResponseSchema>;

export type { JobPollResponse };

/** Body of a 409 version-mismatch response. */
export const VersionMismatchSchema = z.object({
  error: z.literal('contract_version_mismatch'),
  clientContractVersion: z.string(),
  executorContractVersion: z.string(),
  executorCliVersion: z.string(),
});

/**
 * The client's answer to a `config-intents` line, posted to `POST /v1/command/intents` on the same
 * sealed session: saved (with the config version the push produced) or not (with the reason, which
 * fails the run before its machine call).
 */
export const ConfigIntentsAckSchema = z.discriminatedUnion('ok', [
  z.strictObject({
    flushId: z.string().min(1).max(100),
    ok: z.literal(true),
    version: z.number().int().nonnegative(),
  }),
  z.strictObject({
    flushId: z.string().min(1).max(100),
    ok: z.literal(false),
    message: z.string().max(2000),
  }),
]);

type ConfigIntentsAck = z.infer<typeof ConfigIntentsAckSchema>;

export type { ConfigIntentsAck };

type VersionMismatch = z.infer<typeof VersionMismatchSchema>;

export type { VersionMismatch };

/** What `GET /v1/server-info` returns. Lets a client check compatibility up front. */
export const ServerInfoSchema = z.object({
  cliVersion: z.string(),
  contractVersion: z.string(),
  mode: z.enum(['container', 'daemon']),
  /** Present when the executor is bound to one org and team. */
  scope: z.object({ orgId: z.string(), teamId: z.string() }).optional(),
});

type ServerInfo = z.infer<typeof ServerInfoSchema>;

export type { ServerInfo };

/** Route paths, shared so client and server cannot drift. */
export const PROXY_ROUTES = {
  /** Run a command. The only execution route: both clients speak it. */
  command: '/v1/command',
  /** The client's answer to a run's `config-intents` line, sealed on the run's session ({@link ConfigIntentsAckSchema}). */
  commandIntents: '/v1/command/intents',
  health: '/v1/health',
  serverInfo: '/v1/server-info',
  session: '/v1/session',
  sessionCek: (sessionId: string) => `/v1/session/${sessionId}/cek`,
  /** The same route as a server-side pattern, so the two cannot drift apart. */
  sessionCekPattern: '/v1/session/:id/cek',
  /** One short poll: `?machine=<m>&sinceLine=<n>&maxLines=<k>`, answered by JobPollResponseSchema. */
  jobPoll: (jobId: string) => `/v1/jobs/${jobId}/poll`,
  jobPollPattern: '/v1/jobs/:id/poll',
  /** Cancel a job: `POST ?machine=<m>`, authorized as `job cancel`. */
  jobCancel: (jobId: string) => `/v1/jobs/${jobId}/cancel`,
  jobCancelPattern: '/v1/jobs/:id/cancel',
  /** One AI chat turn, answered as an NDJSON stream with `ai` lines. */
  aiChat: '/v1/ai/chat',
  /** Test a provider profile with one short call. */
  aiTest: '/v1/ai/test',
  /** Draft an AI context note from a conversation's run rows and typed refusals (PLAN-ai-context-feedback.md Design 3), answered by `aiContextDraftResponseSchema`. */
  aiContextNote: '/v1/ai/context-note',
  /** How many dispatches the executor is running, `{ busy: n }`. Asked only by the proxy's OrgExecutor alarm from inside; the forward refuses it from outside. */
  busy: '/v1/busy',
  /** One hosted MCP `tools/call` under an agent grant, `{grantId, secret, tool, args, requestId, attachMs}`. Posted only by the proxy's OrgExecutor `mcpCall` from inside; the forward refuses it from outside. */
  mcpCall: '/v1/mcp/call',
  /** Hand an unattended window the slice its opener approved, `{windowId, sliceId, expiresAt, checkIntervalMs}` (PLAN-config-unlock-security Design E7); relayed by the account's `POST /portal/unattended/windows/:id/attach`. */
  unattendedWindow: '/v1/unattended/window',
  /** The executor's encryption key signed by its identity, `{statement}` (PLAN-config-unlock-security Design E6); relayed by the account's `GET /portal/executor-slices/recipient`. */
  identityEncryptionKey: '/v1/identity/encryption-key',
  /** One pushed grant revocation, `{grantId}`, answered `{dropped}`. Posted only by the proxy's OrgExecutor `revokeGrant` from inside; the forward refuses it from outside. */
  mcpRevoke: '/v1/mcp/revoke',
} as const;
