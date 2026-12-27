/**
 * The form card's submit route and its resume (agent/plans/PLAN-ai-ask-form.md D5, D6 and D8).
 *
 * `POST /v1/ai/form` takes the user's answer to one `form` event, sealed by the page and relayed by
 * the account (`POST /console/ai/conversations/:id/forms`), which ran one passkey tap per held
 * section and names each command's step-up method in the `stepUpMethod` array claim. The relay
 * check (ai-sealed-relay.ts) took the `secrets` list out of the opened body before anything read it;
 * the route reads it back once ({@link formSecretsOf}). The route redeems the single-use form
 * token, then judges each command on its own, in form order:
 *
 *   - a skipped section, or a command still missing a mandatory field, is `not_run` (R2: nothing in
 *     the form blocks Submit, the command simply cannot run without the value);
 *   - the registry-hidden `--yes` and `--debug` are refused, prefilled or typed;
 *   - the D2 checks run again on the final values (`checkAskForm`: the contract, the config names,
 *     `authorize()` as the agent), so a user edit that makes a command refused is reported, not run;
 *   - a destructive (non-preview) command or a grand-repo target needs a step-up method for THAT
 *     command (`judgeApproval`, the approval route's own reading); one tap never approves another;
 *   - every other command is approved: one grant bound to its MASKED argv hash, as an approval
 *     leaves (approvals.ts), audited as one, and each secret the user typed for it becomes a
 *     single-use handle bound to that masked argv (form-ledger.ts).
 *
 * The page then resumes the asking reply with the `ask_form` call. ai-chat-resume.ts `runFormResume` runs the
 * approved commands in form order through the chat's own tool path (decide(), the gate, the grant,
 * the audited dispatch), each secret taken from its handle into the in-process input for that one
 * dispatch, and stops at the first command that does not succeed. Every output, event and error is
 * scrubbed of each secret (raw, base64 and URL-encoded) before the page or the model reads it, a
 * secret-bearing run keeps no stored result, and the model reads one `ask_form` result: each
 * command's masked values (a secret only as `provided` or `empty`), the fields the user edited and
 * how the command ended (shared form.ts `formToolResult`).
 */

import {
  AI_FORM_ANSWERED,
  type AiFormAnswerRecord,
  type AiFormCommandRun,
  AiFormOpenSchema,
  AiFormSubmitSchema,
  type AskFormInput,
  formAnswerRecord,
  isSecretField,
  maskedFormCommand,
} from '@rediacc/shared/ai/form';
import {
  bringsSecretAnswer,
  isStepUpMethod,
  STEP_UP_METHODS,
  type StepUpMethod,
} from '@rediacc/shared/auth';
import type { ContractCommand } from '@rediacc/shared/cli-contract';
import type { AiApprovalCommand } from '@rediacc/shared/cli-contract/wire';
import type { RdcConfig } from '@rediacc/shared/config-schema';
import type { Context, Hono } from 'hono';
import { z } from 'zod';
import { APPROVAL_TTL_MS, type ApprovalState } from '../ai/approvals.js';
import { type AiForms, FORM_ANSWERED } from '../ai/form-ledger.js';
import { checkAskForm } from '../ai/form-tool.js';
import { NO_CONVERSATION_FACTS } from '../ai/guards/pipeline.js';
import { stateDigest } from '../ai/guards/state.js';
import type { RequestProof } from '../core/request-context.js';
import { judgeApproval, recordApproval, recordRefusal } from './ai-approval.js';
import { formSubCallId } from './ai-chat-history-runs.js';
import { filledCommandOf } from './ai-chat-resume.js';
import { chatRedactorOf, NO_GRANT_OVERRIDES } from './ai-chat-tools.js';
import type { SessionRedactor } from './ai-redactor.js';
import { AI_FIELD_NOT_ATTESTED } from './ai-request-schemas.js';
import type { AiRouteDeps, ApprovalRequest } from './ai-route-types.js';
import { formSecretsOf } from './ai-sealed-relay.js';
import type { ServeDeps } from './deps.js';
import { commandToRun, entriesOfForm, installRefusal } from './form-install.js';
import type { JobRouteHelpers } from './job-routes.js';
import { sealedContextOf } from './sealed-channel.js';
import type { SessionPrincipal } from './sessions.js';
import { currentRunConfig } from './sliced-config.js';

/** The state shown for a settled approval that records no outcome. */
const DEFAULT_OUTCOME = 'approved';

/** The form route's path; AI_ROUTES spreads it. */
export const AI_FORM_ROUTES = { form: '/v1/ai/form', formOpen: '/v1/ai/form/open' } as const;

/** The code of a form that was asked and may not be put to the person any more, by the config and the rights of now. */
export const AI_FORM_STALE = 'AI_FORM_STALE';

/** The code of a submit whose commands are not the ones the form asked. */
export const AI_FORM_MISMATCH = 'AI_FORM_MISMATCH';
/** The options the MCP registry hides from the model; a form may not set them either (AF2's open question). */
const HIDDEN_FIELDS = ['yes', 'debug'] as const;

/** Answered forms kept at once; the oldest is dropped beyond this. */
const MAX_ANSWERED = 10_000;

/** The submit as the route reads it: the shared submit, plus the account's per-command step-up claim. */
const FormRequestSchema = z
  .looseObject({
    stepUpMethod: z.array(z.enum(STEP_UP_METHODS).nullable()).max(12).optional(),
  })
  .transform((raw, ctx) => {
    const { stepUpMethod, ...rest } = raw;
    const parsed = AiFormSubmitSchema.safeParse(rest);
    if (!parsed.success) {
      for (const issue of parsed.error.issues) {
        ctx.addIssue({ code: 'custom', message: issue.message, path: issue.path });
      }
      return z.NEVER;
    }
    return { ...parsed.data, stepUpMethod: stepUpMethod ?? [] };
  });

type FormRequest = z.infer<typeof FormRequestSchema>;
type FormSecret = NonNullable<FormRequest['secrets']>[number];

const SecretsSchema = AiFormSubmitSchema.shape.secrets;

/** One command of an answered form as the resume runs it. */
export interface PlannedCommand {
  /** The masked command its grant and handles are bound to; absent when it does not run. */
  masked?: AiApprovalCommand;
  /** The handle of each secret field the user filled. */
  secrets: { field: string; handle: string }[];
  /** What the submit proved about this command: whether its secrets came sealed, and whether a person stepped up for it. */
  proof?: RequestProof;
  /** The outcome decided at submit: skipped, missing a value, or refused. */
  settled?: AiFormCommandRun;
}

interface AnsweredForm {
  asked: AskFormInput;
  record: AiFormAnswerRecord;
  plan: PlannedCommand[];
  expiresAtMs: number;
}

const answerKeyOf = (principal: SessionPrincipal, conversationId: string, toolCallId: string) =>
  [principal.orgId, principal.userId, conversationId, toolCallId].join('\u0000');

/**
 * The answered forms waiting for their resume, RAM only with the approval TTL: the resume takes one
 * once, under the principal, conversation and tool call that answered it.
 */
export class AiFormAnswers {
  private readonly answered = new Map<string, AnsweredForm>();

  constructor(private readonly now: () => number = Date.now) {}

  put(
    principal: SessionPrincipal,
    conversationId: string,
    toolCallId: string,
    form: Omit<AnsweredForm, 'expiresAtMs'>
  ): void {
    const now = this.now();
    for (const [key, entry] of this.answered)
      if (entry.expiresAtMs <= now) this.answered.delete(key);
    if (this.answered.size >= MAX_ANSWERED) {
      const oldest = this.answered.keys().next().value;
      if (oldest !== undefined) this.answered.delete(oldest);
    }
    this.answered.set(answerKeyOf(principal, conversationId, toolCallId), {
      ...form,
      expiresAtMs: now + APPROVAL_TTL_MS,
    });
  }

  take(
    principal: SessionPrincipal,
    conversationId: string,
    toolCallId: string
  ): Omit<AnsweredForm, 'expiresAtMs'> | undefined {
    const key = answerKeyOf(principal, conversationId, toolCallId);
    const entry = this.answered.get(key);
    this.answered.delete(key);
    return entry && entry.expiresAtMs > this.now() ? entry : undefined;
  }
}

// ─── Submit ──────────────────────────────────────────────────────────────────

const isEmpty = (value: unknown): boolean =>
  value === undefined ||
  value === null ||
  value === '' ||
  (Array.isArray(value) && value.length === 0);

/** A bag without its empty values and without the fields `drop` names. */
function kept<V>(bag: Record<string, V>, drop: (field: string) => boolean): Record<string, V> {
  return Object.fromEntries(Object.entries(bag).filter(([k, v]) => !isEmpty(v) && !drop(k)));
}

/** The command as submitted, with each secret field holding the mask when the user filled it. */
function maskedCommandOf(
  entry: ContractCommand,
  submitted: FormRequest['commands'][number],
  typed: ReadonlyMap<string, string>
): AiApprovalCommand {
  const secret = (field: string) => isSecretField(entry, field);
  const fill = (bag: Record<string, unknown>) => {
    const out = kept(bag, secret);
    for (const field of Object.keys(bag)) if (secret(field) && typed.has(field)) out[field] = '';
    return out;
  };
  const positionalNames = new Set(entry.positionals.map((p) => p.name));
  const params = fill(submitted.params);
  const positionals = fill(submitted.positionals);
  // A typed secret whose field the page left out of the command still fills that field.
  for (const field of typed.keys()) {
    if (params[field] === undefined && positionals[field] === undefined) {
      (positionalNames.has(field) ? positionals : params)[field] = '';
    }
  }
  return {
    pathKey: entry.pathKey,
    ...maskedFormCommand(entry, { params, positionals }),
  };
}

/** The mandatory options and required positionals a command still lacks. */
function missingFields(entry: ContractCommand, command: AiApprovalCommand): string[] {
  return [
    ...entry.positionals.filter((p) => p.required && command.positionals[p.name] === undefined),
    ...entry.options
      .filter((o) => o.mandatory && command.params[o.long] === undefined)
      .map((o) => ({ name: o.long })),
  ].map((field) => field.name);
}

/** The hidden option a command's prefill or submit sets, or undefined. */
function hiddenField(
  asked: AskFormInput['commands'][number] | undefined,
  submitted: FormRequest['commands'][number]
): string | undefined {
  const sets = (value: unknown) => !isEmpty(value) && value !== false;
  return HIDDEN_FIELDS.find(
    (field) => sets(asked?.values?.[field]) || sets(submitted.params[field])
  );
}

/** The D2 recheck of the final values: every problem, by the command it names, and the form-wide ones. */
async function recheck(
  ctx: Parameters<typeof checkAskForm>[0],
  asked: AskFormInput,
  body: FormRequest
): Promise<{ of: (index: number) => string[]; formWide: string[] }> {
  const entryOf = entriesOfForm(asked);
  const input: AskFormInput = {
    title: asked.title,
    commands: body.commands.map((command) => {
      const entry = entryOf(command.pathKey);
      const plain = (bag: (typeof command)['params']) =>
        kept(bag, (field) => isSecretField(entry, field));
      return {
        pathKey: command.pathKey,
        values: { ...plain(command.params), ...plain(command.positionals) },
      };
    }),
    ...(asked.links ? { links: asked.links } : {}),
  };
  const problems = await checkAskForm(ctx, input);
  const of = (index: number) =>
    problems.filter(
      (p) => p.startsWith(`command ${index + 1} `) || p.startsWith(`commands.${index}.`)
    );
  const formWide = problems.filter((p) => !/^command(s\.\d+\.| \d+ )/.test(p));
  return { of, formWide };
}

/** What the route lends one submit. */
interface SubmitContext {
  deps: ServeDeps;
  ai: AiRouteDeps;
  forms: AiForms;
  principal: SessionPrincipal;
  config: RdcConfig;
  body: FormRequest;
  secrets: readonly FormSecret[];
  /** The submit came over the sealed channel. */
  sealed: boolean;
  /**
   * The session's one redactor (ai-redactor.ts, PLAN-sma-security-first SC3), built as a chat
   * session builds it (ai-chat-tools.ts `chatRedactorOf`) and taught the submit's typed values:
   * every refusal reason passes it, so a config secret and a form value are masked alike.
   */
  redactor: SessionRedactor;
}

const refused = (why: string): PlannedCommand => ({
  secrets: [],
  settled: { outcome: 'refused', why },
});
const notRun = (why: string): PlannedCommand => ({
  secrets: [],
  settled: { outcome: 'not_run', why },
});

/**
 * The state of the target a form command changes as the submit finds it, read by the state guard's
 * own `held` step (GR25), so the token records it as a chat card's does. A command that changes
 * nothing, or a read that throws, leaves none.
 */
async function targetStateOf(
  sc: SubmitContext,
  toolCallId: string,
  masked: AiApprovalCommand,
  judged: Extract<Awaited<ReturnType<typeof judgeApproval>>, { entry: unknown }>
): Promise<ApprovalState | undefined> {
  let state: ApprovalState | undefined;
  try {
    await stateDigest.held?.({
      toolCallId,
      command: masked,
      entry: judged.entry,
      target: judged.target,
      // The state guard reads no risk; the judged flags already decided the step-up.
      risk: 'caution',
      principal: sc.principal,
      config: currentRunConfig(sc.config),
      facts: {
        ...NO_CONVERSATION_FACTS,
        approvalState: {
          held: (_id, held) => {
            state = held;
          },
          approved: () => undefined,
        },
      },
    });
  } catch {
    // The token records no state, as a chat card's does when its read throws.
  }
  return state;
}

/** One approved command: its grant (bound to the masked argv, audited) and the handle of each secret. */
async function approve(
  sc: SubmitContext,
  index: number,
  masked: AiApprovalCommand,
  judged: Extract<Awaited<ReturnType<typeof judgeApproval>>, { entry: unknown }>,
  typed: ReadonlyMap<string, string>
): Promise<PlannedCommand> {
  const { principal, body } = sc;
  const toolCallId = formSubCallId(body.toolCallId, index);
  const stepUpMethod = (body.stepUpMethod[index] ?? null) as StepUpMethod | null;
  const state = await targetStateOf(sc, toolCallId, masked, judged);
  const approvalToken = sc.ai.approvals.issue(
    principal,
    body.conversationId,
    toolCallId,
    masked,
    state
  );
  const answer = {
    conversationId: body.conversationId,
    toolCallId,
    approvalToken,
    decision: 'approve' as const,
    command: masked,
    stepUpMethod,
  };
  const verdict = await sc.ai.approvals.submit({ ...answer, principal, ...judged });
  if (!verdict.ok) return refused(sc.redactor.redact(verdict.message));
  await recordApproval(sc.deps.audit, sc.ai.approvals, principal, answer, judged);
  const secrets = [...typed].map(([field, value]) => ({
    field,
    handle: sc.forms.putSecret(
      {
        principal,
        conversationId: body.conversationId,
        toolCallId: body.toolCallId,
        command: index,
        field,
        argv: masked,
      },
      value
    ),
  }));
  return { masked, secrets, proof: { sealed: sc.sealed, approved: isStepUpMethod(stepUpMethod) } };
}

/** Why a field has no place in the command: a hidden option, or a secret the command does not take. */
function foreignField(
  entry: ContractCommand,
  asked: AskFormInput['commands'][number] | undefined,
  submitted: FormRequest['commands'][number],
  typed: ReadonlyMap<string, string>
): string | undefined {
  const hidden = hiddenField(asked, submitted);
  if (hidden) return `a form never sets --${hidden}`;
  const stray = [...typed.keys()].find((field) => !isSecretField(entry, field));
  return stray && `${stray} is not a secret field of "rdc ${entry.pathKey}"`;
}

/**
 * Why a command that brings the answer to a secret question of an app cannot go on without the passkey. The command that
 * runs carries no secret field any more, so its own judgement could not tell.
 */
function passkeyMissing(
  { body }: SubmitContext,
  index: number,
  { params }: AiApprovalCommand
): string | undefined {
  if (!bringsSecretAnswer(params) || isStepUpMethod(body.stepUpMethod[index])) return undefined;
  return 'the answer to a secret question of an app needs the passkey';
}

/** How one submitted command is answered: settled now, or approved for the resume. */
async function planCommand(
  sc: SubmitContext,
  asked: AskFormInput,
  index: number,
  problems: readonly string[]
): Promise<PlannedCommand> {
  const submitted = sc.body.commands[index] as FormRequest['commands'][number];
  const entry = entriesOfForm(asked)(submitted.pathKey);
  const refuse = (why: string) => refused(sc.redactor.redact(why));
  if (submitted.skipped) return notRun('skipped by the user');
  if (!entry) return refuse(`"rdc ${submitted.pathKey}" is not a command of the CLI`);
  const typed = new Map(
    sc.secrets.filter((s) => s.command === index).map((s) => [s.field, s.value] as const)
  );
  const foreign = foreignField(entry, asked.commands[index], submitted, typed);
  if (foreign) return refuse(foreign);
  const masked = maskedCommandOf(entry, submitted, typed);
  const missing = missingFields(entry, masked);
  if (missing.length > 0)
    return notRun(`needs ${missing.join(', ')} to run; the field was left empty`);
  const why =
    problems.join('; ') ||
    installRefusal(asked, masked, typed) ||
    passkeyMissing(sc, index, masked);
  if (why) return refuse(why);
  // From here on the command is the one that runs: judged, approved and hashed without the fields of an app's questions.
  const run = commandToRun(masked);
  try {
    const judged = await judgeApproval(
      { ...approvalLike(sc.body, index, run), command: filledCommandOf(run, typed) },
      currentRunConfig(sc.config)
    );
    if ('refusal' in judged) {
      await recordRefusal(
        sc.deps.audit,
        sc.principal,
        approvalLike(sc.body, index, run),
        judged.refusal
      );
      return refuse(String(judged.refusal.error));
    }
    return await approve(sc, index, run, judged, typed);
  } catch (error) {
    return refuse(error instanceof Error ? error.message : String(error));
  }
}

/** The approval-shaped view of one form command, for the approval judgement and its audit. */
function approvalLike(
  body: FormRequest,
  index: number,
  masked: AiApprovalCommand
): ApprovalRequest {
  return {
    conversationId: body.conversationId,
    toolCallId: formSubCallId(body.toolCallId, index),
    approvalToken: body.formToken,
    decision: 'approve',
    command: masked,
    stepUpMethod: (body.stepUpMethod[index] ?? null) as StepUpMethod | null,
  };
}

/** What ai-routes.ts lends the form route. */
export interface FormRouteContext {
  deps: ServeDeps;
  helpers: JobRouteHelpers;
  ai: AiRouteDeps;
  forms: AiForms;
  answers: AiFormAnswers;
  admit: <T>(
    c: Context,
    schema: z.ZodType<T>
  ) => Promise<{ principal: SessionPrincipal; body: T; config: RdcConfig }>;
  refusal: (c: Context, error: unknown) => Response;
}

/** The secrets of a submit: the ones the relay check took out of a sealed body, else the clear body's. */
function secretsOf(c: Context, body: FormRequest): FormSecret[] | { error: string } {
  const sealed = formSecretsOf(c.req.raw);
  if (sealed === undefined) return body.secrets ?? [];
  const parsed = SecretsSchema.safeParse(sealed);
  return parsed.success ? (parsed.data ?? []) : { error: 'Malformed form secrets' };
}

/** The refusal of a step-up method named by a caller other than the account's own leg. */
const STEP_UP_NOT_ATTESTED = {
  error: 'Only the account server sets stepUpMethod; answer through the account',
  code: AI_FIELD_NOT_ATTESTED,
};

/** Whether a submit names exactly the commands the form asked, in order. */
function sameCommands(body: FormRequest, asked: AskFormInput): boolean {
  return (
    body.commands.length === asked.commands.length &&
    body.commands.every((command, i) => command.pathKey === asked.commands[i]?.pathKey)
  );
}

/** The route's answer: each command's state, never a value the form carried. */
function answerOf(body: FormRequest, plan: readonly PlannedCommand[], cancelled: boolean) {
  return {
    conversationId: body.conversationId,
    toolCallId: body.toolCallId,
    status: cancelled ? 'cancelled' : 'submitted',
    stepUpMethod: body.stepUpMethod,
    commands: plan.map((p) => ({
      state: p.settled?.outcome ?? DEFAULT_OUTCOME,
      ...(p.settled?.why ? { why: p.settled.why } : {}),
    })),
  };
}

/** What a form is checked against: the person's rights and the config as it stands now. */
const checkContext = (
  deps: ServeDeps,
  principal: SessionPrincipal,
  config: RdcConfig
): Parameters<typeof checkAskForm>[0] => ({
  principal,
  config: currentRunConfig(config),
  agentGrant: NO_GRANT_OVERRIDES,
  authorize: deps.authorize,
  // A form with questions was shown only to a page that draws them.
  knowsAsks: true,
  // The person submitted it: the step-up of each command is judged below, and the policy here.
  askForOriginals: true,
});

/** Every command of a submit, judged in form order against the D2 recheck of its final values. */
async function planForm(sc: SubmitContext, asked: AskFormInput): Promise<PlannedCommand[]> {
  const checked = await recheck(checkContext(sc.deps, sc.principal, sc.config), asked, sc.body);
  const plan: PlannedCommand[] = [];
  for (let index = 0; index < sc.body.commands.length; index++) {
    plan.push(await planCommand(sc, asked, index, [...checked.formWide, ...checked.of(index)]));
  }
  return plan;
}

const MISMATCH = {
  error: 'The submit names other commands than the form asked.',
  code: AI_FORM_MISMATCH,
};

type Refusal = { body: Record<string, unknown>; status: 400 | 403 | 404 | 409 | 422 };

/**
 * The asked form a submit answers and its secrets, or the refusal: a step-up named off the account
 * leg and malformed secrets before the token is spent, then the token itself, then a submit naming
 * other commands than the form asked.
 */
function openedSubmit(
  forms: AiForms,
  principal: SessionPrincipal,
  body: FormRequest,
  sealed: FormSecret[] | { error: string }
): { asked: AskFormInput; secrets: FormSecret[] } | Refusal {
  // A step-up names the account's passkey tap: only the account's own leg may name one.
  if (body.stepUpMethod.some((m) => m !== null) && principal.attested !== true) {
    return { body: STEP_UP_NOT_ATTESTED, status: 403 };
  }
  if ('error' in sealed) return { body: { error: sealed.error }, status: 400 };
  const redeemed = forms.redeemForm({ principal, ...body });
  if (!redeemed.ok) {
    return { body: { error: redeemed.message, code: redeemed.code }, status: redeemed.status };
  }
  if (body.cancelled !== true && !sameCommands(body, redeemed.form)) {
    return { body: MISMATCH, status: 422 };
  }
  return { asked: redeemed.form, secrets: sealed };
}

export function registerFormRoute(app: Hono, ctx: FormRouteContext): void {
  const { deps, helpers, ai, forms, answers, admit, refusal: refuse } = ctx;

  async function submit(c: Context): Promise<Response> {
    const { principal, body, config } = await admit(c, FormRequestSchema);
    const opened = openedSubmit(forms, principal, body, secretsOf(c, body));
    if ('status' in opened) return c.json(opened.body, opened.status);
    const { asked, secrets } = opened;
    const cancelled = body.cancelled === true;
    const scoped = helpers.requestScopedConfig(config) ?? config;
    const redactor = chatRedactorOf(scoped);
    redactor.learn(secrets.map((s) => ({ value: s.value, label: `form/${s.command}/${s.field}` })));
    const sc: SubmitContext = {
      deps,
      ai,
      forms,
      principal,
      config: scoped,
      body,
      secrets,
      sealed: sealedContextOf(c.req.raw) !== undefined,
      redactor,
    };
    const plan = cancelled ? [] : await planForm(sc, asked);
    answers.put(principal, body.conversationId, body.toolCallId, {
      asked,
      record: formAnswerRecord(
        { toolCallId: body.toolCallId, form: asked },
        { ...body, secrets },
        entriesOfForm(asked)
      ),
      plan,
    });
    return c.json(answerOf(body, plan, cancelled), 200, { 'Cache-Control': 'no-store' });
  }

  /**
   * A card asks for its form before the person confirms anything. A form that is held gets its whole time again. One
   * that this executor does not know (it expired, or another container showed it) is checked as when the model asked
   * for it, and gets a new token. The page names the form, which gives it no right: whatever it submits is judged on
   * its own, and the relay admits no form that was answered.
   */
  async function open(c: Context): Promise<Response> {
    const { principal, body, config } = await admit(c, AiFormOpenSchema);
    const { conversationId, toolCallId, formToken, form } = body;
    const answer = (token: string) =>
      c.json({ formToken: token }, 200, { 'Cache-Control': 'no-store' });
    const state = forms.renewForm({ principal, conversationId, toolCallId, formToken });
    if (state === 'held') return answer(formToken);
    if (state === 'answered') return c.json({ error: FORM_ANSWERED, code: AI_FORM_ANSWERED }, 409);
    const scoped = helpers.requestScopedConfig(config) ?? config;
    const problems = await checkAskForm(checkContext(deps, principal, scoped), form);
    if (problems.length > 0) {
      const why = chatRedactorOf(scoped).redact(problems.join('; '));
      return c.json({ error: why, code: AI_FORM_STALE }, 422);
    }
    return answer(forms.issueForm(principal, conversationId, toolCallId, form));
  }

  app.post(AI_FORM_ROUTES.formOpen, async (c) => {
    try {
      return await open(c);
    } catch (error) {
      return refuse(c, error);
    }
  });

  app.post(AI_FORM_ROUTES.form, async (c) => {
    try {
      return await submit(c);
    } catch (error) {
      return refuse(c, error);
    }
  });
}
