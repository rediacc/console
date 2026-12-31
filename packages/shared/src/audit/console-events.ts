/**
 * Console audit events: every action taken through the console (command runs
 * and their results, config-editor saves, policy saves, step-ups, reveals, AI
 * approvals, feedback sends), each with who, what and the target, and never a
 * secret parameter.
 *
 * One event is one object in the audit bucket. The envelope is the same for
 * every type; `data` is a strict object per type, so a field that is not
 * named here (a parameter value, a secret) fails validation instead of being
 * stored.
 */

import { z } from 'zod';
import { changeResultSchema } from '../advisory/change-result.js';
import { STEP_UP_METHODS } from '../auth/step-up.js';
import type { ContractCommand } from '../cli-contract/types.js';
import { type CommandRequest, MAX_RUN_ID_CHARS } from '../cli-contract/wire.js';
import { SecretKeySchema } from '../config-schema/secrets-schema.js';
import { FEEDBACK_LIMITS, SHARE_FEEDBACK_FINDINGS } from '../feedback/schema.js';

export const CONSOLE_AUDIT_TYPES = [
  'console.command.run',
  'console.command.result',
  'console.config.saved',
  'console.policy.saved',
  'console.stepup',
  'console.reveal',
  // Emitted by the AI assistant plans, not by the console exec path.
  'console.ai.approval',
  'console.ai.mode',
  // Who was given access to a chat, to read it or to reply too, and that it ended.
  'console.ai.shared',
  'console.ai.share_ended',
  // A recipe whose steps one passkey tap allowed; a grant takes no other method.
  'console.recipe_grant',
  'console.feedback.sent',
  'console.feedback.declined',
  // Forensics investigation (PLAN-forensics-investigation D3, D4).
  'console.forensics.open',
  'console.forensics.view',
  'console.forensics.grant',
  'console.incident.declared',
  'console.incident.contained',
  'console.incident.closed',
  // One change of one repo secret key (PLAN-fu-secrets FK3, ruling F11).
  'console.secret.changed',
  // One machine-made change result, codes and hashes only (PLAN-fu-foundation FD16).
  'console.machine.report',
] as const;

export const consoleAuditTypeEnum = z.enum(CONSOLE_AUDIT_TYPES);
type ConsoleAuditType = z.infer<typeof consoleAuditTypeEnum>;

export type { ConsoleAuditType };

/**
 * Identifying values of the command a run acted on: positionals and the
 * options that name a resource. A value is a string or a list of strings.
 */
export const consoleTargetSchema = z.record(z.string(), z.union([z.string(), z.array(z.string())]));
type ConsoleTarget = z.infer<typeof consoleTargetSchema>;

export type { ConsoleTarget };

const stepUpMethod = z.enum(STEP_UP_METHODS);
const requestId = z.string().regex(/^[A-Za-z0-9][A-Za-z0-9._:@-]{0,199}$/);
const digest = z.string().regex(/^[0-9a-f]{64}$/);
const severity = z.enum(['none', 'caution', 'destructive']);

const actorSchema = z.strictObject({
  userId: z.string().min(1).max(200),
  kind: z.enum(['human', 'agent', 'support']),
});

const envelope = {
  v: z.literal(1),
  id: z.string().min(1).max(100),
  ts: z.iso.datetime(),
  orgId: z.string().min(1).max(200),
  /** Null for an event that belongs to the org and no team. */
  teamId: z.string().min(1).max(200).nullable(),
  actor: actorSchema,
  target: consoleTargetSchema,
};

const commandRun = z.strictObject({
  ...envelope,
  type: z.literal('console.command.run'),
  data: z.strictObject({
    requestId,
    pathKey: z.string().min(1).max(200),
    severity,
    /** The step-up method of the elevation that admitted the run, when it needed one. */
    method: stepUpMethod.nullable(),
  }),
});

const commandResult = z.strictObject({
  ...envelope,
  type: z.literal('console.command.result'),
  data: z.strictObject({
    requestId,
    exitCode: z.number().int(),
    success: z.boolean(),
    jobId: z.string().min(1).max(100).optional(),
  }),
});

const configSaved = z.strictObject({
  ...envelope,
  type: z.literal('console.config.saved'),
  data: z.strictObject({
    configId: z.string().min(1).max(200),
    action: z.enum(['push', 'restore']),
    version: z.number().int().min(0).optional(),
  }),
});

// Names the policy store, config and version that changed, never the policy content.
const policySaved = z.strictObject({
  ...envelope,
  type: z.literal('console.policy.saved'),
  data: z.strictObject({
    storeId: z.string().min(1).max(200),
    configId: z.string().min(1).max(200),
    version: z.number().int().min(0),
  }),
});

const stepUp = z.strictObject({
  ...envelope,
  type: z.literal('console.stepup'),
  data: z.strictObject({
    method: stepUpMethod,
  }),
});

// Two reveals: a command reveal names the command (`pathKey`), a config-editor
// reveal names the config and how many leaves it unmasked. Neither carries a value.
const commandReveal = z.strictObject({
  requestId: requestId.optional(),
  pathKey: z.string().min(1).max(200),
  method: stepUpMethod.nullable(),
});

const editorReveal = z.strictObject({
  configId: z.string().min(1).max(200),
  leafCount: z.number().int().min(0),
  revealUntil: z.iso.datetime(),
  method: stepUpMethod.nullable(),
});

const reveal = z.strictObject({
  ...envelope,
  type: z.literal('console.reveal'),
  data: z.union([commandReveal, editorReveal]),
});

const aiApproval = z.strictObject({
  ...envelope,
  type: z.literal('console.ai.approval'),
  data: z.strictObject({
    requestId: requestId.optional(),
    pathKey: z.string().min(1).max(200),
    decision: z.enum(['approved', 'rejected']),
  }),
});

// One mode change of an AI conversation: who (the actor), the command that forced it when the judge did (`pathKey`), the mode and the one before it, and the verification method of the person's step-up.
const aiMode = z.strictObject({
  ...envelope,
  type: z.literal('console.ai.mode'),
  data: z.strictObject({
    requestId: requestId.optional(),
    pathKey: z.string().min(1).max(200).optional(),
    mode: z.enum(['ask', 'auto', 'skip']),
    previous: z.enum(['ask', 'auto', 'skip']).optional(),
    source: z.enum(['user', 'judge']),
    method: stepUpMethod.nullable(),
  }),
});

const conversation = {
  conversationId: z.string().min(1).max(200),
  granteeUserId: z.string().min(1).max(200),
};

const aiShared = z.strictObject({
  ...envelope,
  type: z.literal('console.ai.shared'),
  data: z.strictObject({ ...conversation, access: z.enum(['read', 'reply']) }),
});

const aiShareEnded = z.strictObject({
  ...envelope,
  type: z.literal('console.ai.share_ended'),
  data: z.strictObject({
    ...conversation,
    /** The owner of the chat took it back, an owner or admin of the organization did, or the member left it. */
    by: z.enum(['owner', 'admin', 'self']),
  }),
});

/** The most steps one grant of a recipe covers; a grant that lists more is not a recipe. */
export const MAX_RECIPE_GRANT_STEPS = 100;

const recipeGrant = z.strictObject({
  ...envelope,
  type: z.literal('console.recipe_grant'),
  data: z
    .strictObject({
      recipeHash: digest,
      stepCount: z.number().int().min(1),
      /** The command of each step, in order. */
      pathKeys: z.array(z.string().min(1).max(200)).max(MAX_RECIPE_GRANT_STEPS),
      expiresAt: z.iso.datetime(),
      method: z.literal('passkey'),
    })
    .refine((data) => data.pathKeys.length === data.stepCount, 'one command for each step'),
});

/** An AI context note's shape in an audit object (PLAN-ai-context-feedback Design 11): never its text. */
const aiContextNoteShape = {
  category: z.enum(['docs', 'commands', 'tools', 'errors', 'other']),
  citeCount: z.number().int().min(0).max(8),
};

// A sent bug report: the console send path (PLAN-console-ai-feedback D6) or the CLI-token path, which carries only the id.
const bugReportSent = z.strictObject({
  feedbackId: z.string().min(1).max(100),
  runId: z.string().min(1).max(MAX_RUN_ID_CHARS).optional(),
  pathKey: z.string().min(1).max(200).optional(),
  fingerprint: z.string().min(1).max(128).optional(),
  messageLength: z.number().int().min(0).optional(),
  digest: digest.optional(),
});

// A named AI context note: the row it filed, its digest and its shape.
const namedNoteSent = z.strictObject({
  source: z.literal('ai-context'),
  feedbackId: z.string().min(1).max(100),
  fingerprint: z.string().min(1).max(128),
  digest,
  ...aiContextNoteShape,
});

// An anonymous AI context note: the actor (the envelope) and the note's shape only, never an id or digest that would join the actor to the row.
const anonymousNoteSent = z.strictObject({
  source: z.literal('ai-context'),
  anonymous: z.literal(true),
  ...aiContextNoteShape,
});

// A report shared from the composer (PLAN-ai-security-fixes-mobile Design I3): the row, its digest, the `feedback` finding that prompted it, and the text's length, never the text.
const sharedReportSent = z.strictObject({
  source: z.literal('share'),
  feedbackId: z.string().min(1).max(100),
  fingerprint: z.string().min(1).max(128),
  digest,
  finding: z.enum(SHARE_FEEDBACK_FINDINGS).nullable(),
  messageLength: z.number().int().min(0).max(FEEDBACK_LIMITS.message),
});

const feedbackSent = z.strictObject({
  ...envelope,
  type: z.literal('console.feedback.sent'),
  data: z.union([bugReportSent, namedNoteSent, anonymousNoteSent, sharedReportSent]),
});

// A declined offer: who, and which run for a bug report or `source: 'ai-context'` for a note; a decline carries no draft, so there is no text to leave out.
const feedbackDeclined = z.strictObject({
  ...envelope,
  type: z.literal('console.feedback.declined'),
  data: z.union([
    z.strictObject({
      runId: z.string().min(1).max(MAX_RUN_ID_CHARS),
      pathKey: z.string().min(1).max(200),
    }),
    z.strictObject({ source: z.literal('ai-context') }),
  ]),
});

const isoWindow = {
  from: z.iso.datetime(),
  to: z.iso.datetime(),
};
const scopeKind = z.enum(['repo', 'machine']);
const rowKind = z.enum(['audit', 'run', 'flow', 'open', 'anomaly', 'gap', 'incident']);

// Opening an investigation: which scope and how long the 60 minute window holds.
const forensicsOpen = z.strictObject({
  ...envelope,
  type: z.literal('console.forensics.open'),
  data: z.strictObject({
    investigationId: z.string().min(1).max(100),
    scopeKind,
    expiresAt: z.iso.datetime(),
    method: stepUpMethod.nullable(),
  }),
});

// One per read: the scope, the window and the row kinds returned, never a row's content.
const forensicsView = z.strictObject({
  ...envelope,
  type: z.literal('console.forensics.view'),
  data: z
    .strictObject({
      investigationId: z.string().min(1).max(100).nullable(),
      grantId: z.string().min(1).max(100).optional(),
      scopeKind,
      ...isoWindow,
      kinds: z.array(rowKind).max(7),
    })
    .refine((d) => d.investigationId !== null || d.grantId !== undefined, {
      message: 'a forensics read names an investigation or a support grant',
    }),
});

const forensicsGrant = z.strictObject({
  ...envelope,
  type: z.literal('console.forensics.grant'),
  data: z.strictObject({
    grantId: z.string().min(1).max(100),
    action: z.enum(['issued', 'revoked']),
    scopeKind,
    expiresAt: z.iso.datetime(),
  }),
});

const incidentData = {
  incidentId: z.string().min(1).max(100),
  scopeKind,
};

const incidentDeclared = z.strictObject({
  ...envelope,
  type: z.literal('console.incident.declared'),
  data: z.strictObject({
    ...incidentData,
    ...isoWindow,
    awareAt: z.iso.datetime(),
  }),
});

const incidentContained = z.strictObject({
  ...envelope,
  type: z.literal('console.incident.contained'),
  data: z.strictObject(incidentData),
});

const incidentClosed = z.strictObject({
  ...envelope,
  type: z.literal('console.incident.closed'),
  data: z.strictObject({
    ...incidentData,
    releaseAt: z.iso.datetime(),
  }),
});

/** The changes a repo secret key takes: a write that met its precondition, a rotation that skipped it, a delete. */
export const CONSOLE_SECRET_CHANGE_ACTIONS = ['set', 'rotate', 'unset'] as const;

/**
 * One change of one repo secret key (ruling F11, reconciled in review r3): the repo, the tag, the key name, the action,
 * the delivery mode (null on unset) and the key's change counter, 1 for its first write. Never the value, a digest or
 * a fingerprint: the object is strict, so any such field fails validation instead of being stored.
 */
export const consoleSecretChangedData = z.strictObject({
  repository: z.string().min(1).max(200),
  tag: z.string().min(1).max(200),
  key: SecretKeySchema,
  action: z.enum(CONSOLE_SECRET_CHANGE_ACTIONS),
  mode: z.enum(['env', 'file']).nullable(),
  change: z.number().int().min(1),
});
type ConsoleSecretChangedData = z.infer<typeof consoleSecretChangedData>;

export type { ConsoleSecretChangedData };

const secretChanged = z.strictObject({
  ...envelope,
  type: z.literal('console.secret.changed'),
  data: consoleSecretChangedData,
});

/** One machine change result: the wire shape of `changeResultSchema`, strict, codes and hashes only. */
export const consoleMachineReportData = changeResultSchema;

const machineReport = z.strictObject({
  ...envelope,
  type: z.literal('console.machine.report'),
  data: consoleMachineReportData,
});

export const ConsoleAuditEventSchema = z.discriminatedUnion('type', [
  commandRun,
  commandResult,
  configSaved,
  policySaved,
  stepUp,
  reveal,
  aiApproval,
  aiMode,
  aiShared,
  aiShareEnded,
  recipeGrant,
  feedbackSent,
  feedbackDeclined,
  forensicsOpen,
  forensicsView,
  forensicsGrant,
  incidentDeclared,
  incidentContained,
  incidentClosed,
  secretChanged,
  machineReport,
]);
type ConsoleAuditEvent = z.infer<typeof ConsoleAuditEventSchema>;

export type { ConsoleAuditEvent };

/**
 * The target of a console run: its positionals that name something (a
 * `plain` positional is free text, such as `config set <key> <value>`, so it
 * is dropped), and the options whose contract entry names a resource
 * (`kinds`) and is not `sensitive`. Every other param is dropped, so a secret passed through a mislabelled or
 * unlabelled option never reaches an audit object.
 */
export function consoleTargetOf(
  entry: Pick<ContractCommand, 'positionals' | 'options'>,
  request: Pick<CommandRequest, 'params' | 'positionals'>
): ConsoleTarget {
  const target: ConsoleTarget = {};
  const keep = (key: string, raw: unknown): void => {
    const value = asTargetValue(raw);
    if (value !== undefined) target[key] = value;
  };
  for (const positional of entry.positionals) {
    if (positional.kind !== 'plain') keep(positional.name, request.positionals[positional.name]);
  }
  for (const option of entry.options) {
    if (option.sensitive !== true && (option.kinds?.length ?? 0) > 0) {
      keep(option.long, request.params[option.long]);
    }
  }
  return target;
}

function asTargetValue(value: unknown): string | string[] | undefined {
  if (typeof value === 'string') return value;
  if (Array.isArray(value) && value.every((item): item is string => typeof item === 'string')) {
    return value;
  }
  return undefined;
}
