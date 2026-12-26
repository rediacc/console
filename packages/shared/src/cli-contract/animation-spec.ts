/**
 * The run-animation spec of a command (D2 of agent/plans/PLAN-run-animations.md).
 *
 * Two halves merge into one spec. The STATIC half is generated from the contract by
 * scripts/gen/gen-animation-specs.ts into data/animations.generated.json: per proxy-capable leaf the
 * command path, `destructive`, the resource bindings and the sensitive argument names. The OVERLAY half
 * is hand-written per command under animations/overlay/<group>.<leaf>.json: the family, the steps with
 * the real step keys each one claims, the data sources, the end states, the backend gaps and the source
 * lines it was verified against.
 *
 * The contract wins every field it owns: an overlay that sets `destructive` is refused, not merged.
 * Overlays carry i18n keys, never English, so an English `title`, `detail` or `summary` is refused and a
 * key field holding prose fails the key pattern. The design package's JSON schema
 * (agent/programs/run-animations/package/schema/command-animation.schema.json) was only an input here.
 */
import { z } from 'zod';
import { isSensitiveParam } from './mask.js';
import type { CliContract, ContractCommand } from './types.js';

/** The 12 families a renderer draws (agent/programs/run-animations/package/specs/families.json). */
export const ANIMATION_FAMILIES = [
  'cow-clone',
  'transfer',
  'history',
  'lifecycle',
  'traffic',
  'storage',
  'backup-vault',
  'machine-lifecycle',
  'health-check',
  'access',
  'destructive',
  'inspect',
] as const;

export type AnimationFamily = (typeof ANIMATION_FAMILIES)[number];

/** A dotted i18n key such as `console.animations.steps.reflink.title`: no spaces, so prose cannot pass. */
const I18N_KEY = /^[a-z][A-Za-z0-9]*(\.[A-Za-z0-9_-]+)+$/;
const i18nKey = z.string().regex(I18N_KEY, 'an i18n key (dotted, no spaces), never English text');

/**
 * A command template: one to three lowercase command words, then only flags and `{placeholder}`
 * arguments (`repo up {fork}@{machine}`, `repo delete {fork} -m {machine}`). A capital, a comma, a
 * trailing period or more than three bare words fails. The shape cannot tell a command path from
 * up to three lowercase prose words with no punctuation (`stop now please` passes): the shape
 * refuses only sentences of four or more bare words, or with a capital or punctuation, and the
 * words themselves are the overlay author's responsibility.
 */
const COMMAND_TEMPLATE =
  /^[a-z][a-z-]*( [a-z][a-z-]*){0,2}( (-{1,2}[a-z][a-z-]*|(?=\S*\{)(?:[^\s{}]|\{[a-z][A-Za-z0-9]*\})+))*(?<![.,;:!?])$/;
const commandTemplate = z
  .string()
  .regex(COMMAND_TEMPLATE, 'a command template such as `repo up {fork}@{machine}`, never prose');

/** `path:line` of an emitter, e.g. `private/renet/pkg/jobs/steps.go:42`. */
const SOURCE_LINE = /^[^\s:]+:\d+$/;

/** Fields the overlay may not carry: the contract owns `destructive`, and English text has no place. */
const FORBIDDEN_OVERLAY_FIELDS: Record<string, string> = {
  destructive: '`destructive` is owned by the contract; an overlay may not set it',
  title: 'English `title` is refused; an overlay carries `titleKey`',
  detail: 'English `detail` is refused; an overlay carries `detailKey`',
  summary: 'English `summary` is refused; an overlay carries `summaryKey`',
  badge: 'English `badge` is refused; an overlay carries `badgeKey`',
};

/** Reports each forbidden field by its own message before the strict object reports it as unknown. */
function refuseForbidden(value: unknown, ctx: z.RefinementCtx, path: (string | number)[]): void {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) return;
  for (const [key, message] of Object.entries(FORBIDDEN_OVERLAY_FIELDS)) {
    if (Object.hasOwn(value, key)) ctx.addIssue({ code: 'custom', message, path: [...path, key] });
  }
}

const StepSchema = z.strictObject({
  id: z.string().regex(/^[a-z][a-z0-9-]*$/),
  titleKey: i18nKey,
  detailKey: i18nKey.optional(),
  /** Real renet or CLI step keys this step claims (D7 rule R3 checks each one exists). */
  emits: z.array(z.string().min(1)),
  /** Executor-leg labels grouped under this step. */
  internal: z.array(z.string().min(1)),
  beats: z.array(i18nKey).optional(),
  progress: z.enum(['none', 'bytes', 'items']).optional(),
});

const DataSourceSchema = z.strictObject({
  from: z.enum(['args', 'output', 'event', 'machine-state', 'config']),
  path: z.string().optional(),
  required: z.boolean().optional(),
});

const SucceededSchema = z.strictObject({
  badgeKey: i18nKey.optional(),
  summaryKey: i18nKey.optional(),
  /** A command template such as `repo up {fork}@{machine}`, not prose. */
  next: commandTemplate.optional(),
});

const FailedSchema = z.strictObject({
  summaryKey: i18nKey.optional(),
  leftBehind: z.enum(['backend-check', 'none']).optional(),
  /** A command template such as `repo delete {fork} -m {machine}`, not prose. */
  cleanup: commandTemplate.optional(),
});

const CancelledSchema = z.strictObject({
  summaryKey: i18nKey.optional(),
  leftBehind: z.enum(['backend-check', 'none']).optional(),
});

const OverlayObjectSchema = z.strictObject({
  $schema: z.string().optional(),
  /** The contract `pathKey`, e.g. `repo fork`. */
  command: z.string().min(1),
  family: z.enum(ANIMATION_FAMILIES),
  status: z.enum(['verified', 'implemented', 'gap']),
  preview: z.enum(['none', 'destructive', 'cross-machine']).optional(),
  cancel: z.enum(['none', 'backend-abort']).optional(),
  retry: z.enum(['whole-command', 'resume', 'none']).optional(),
  steps: z.array(StepSchema),
  data: z.record(z.string(), DataSourceSchema).optional(),
  endStates: z
    .strictObject({
      succeeded: SucceededSchema.nullable().optional(),
      failed: FailedSchema.nullable().optional(),
      cancelled: CancelledSchema.nullable().optional(),
    })
    .optional(),
  /** Developer notes on events or data the backend does not provide yet; never rendered. */
  backendGaps: z.array(z.string()).optional(),
  source: z.strictObject({
    files: z.array(z.string().regex(SOURCE_LINE, '`path:line` of an emitter')),
  }),
});

/** The hand-written overlay of one command. */
export const AnimationOverlaySchema = z
  .unknown()
  .superRefine((value, ctx) => {
    refuseForbidden(value, ctx, []);
    const steps = (value as { steps?: unknown } | null)?.steps;
    if (Array.isArray(steps)) steps.forEach((s, i) => refuseForbidden(s, ctx, ['steps', i]));
    const ends = (value as { endStates?: unknown } | null)?.endStates;
    if (ends !== null && typeof ends === 'object') {
      for (const [state, end] of Object.entries(ends))
        refuseForbidden(end, ctx, ['endStates', state]);
    }
  })
  .pipe(OverlayObjectSchema);

type AnimationOverlay = z.infer<typeof OverlayObjectSchema>;

export type { AnimationOverlay };

/** The static fields of one proxy-capable leaf, generated from the contract. */
export const AnimationStaticsSchema = z.strictObject({
  command: z.string().min(1),
  path: z.array(z.string().min(1)).min(1),
  /** The contract `severity` (packages/cli/src/config/command-safety.ts), which covers every command. */
  severity: z.enum(['none', 'caution', 'destructive']),
  /**
   * `severity === 'destructive'`: deletes or overwrites state that is not trivially undone. Not the contract's
   * optional `destructive` field, which is the MCP `destructiveHint`: absent on many leaves, and `true` on
   * `repo fork`, `repo create` and `repo up`.
   */
  destructive: z.boolean(),
  bindings: z.strictObject({
    machineOption: z.string().nullable(),
    repoOption: z.string().nullable(),
    machinePositional: z.string().nullable(),
    repoPositional: z.string().nullable(),
  }),
  /** Option longs and positional names whose value is masked (the contract `sensitive` rule). */
  sensitive: z.array(z.string()),
});

type AnimationStatics = z.infer<typeof AnimationStaticsSchema>;

export type { AnimationStatics };

/** The whole generated file, data/animations.generated.json. */
export const AnimationStaticsFileSchema = z.strictObject({
  $comment: z.string(),
  commands: z.array(AnimationStaticsSchema),
});

type AnimationStaticsFile = z.infer<typeof AnimationStaticsFileSchema>;

export type { AnimationStaticsFile };

/** The merged spec a renderer reads. */
export type AnimationSpec = AnimationOverlay & AnimationStatics;

/** A command that gets an animation spec: proxy-capable and a leaf. */
export function isAnimationLeaf(command: ContractCommand): boolean {
  return command.proxyCapable && !command.hasSubcommands;
}

const GENERATED_COMMENT =
  'Generated by scripts/gen/gen-animation-specs.ts from contract.json (PLAN-run-animations.md D2); do not hand-edit.';

/** Code-unit order, so the generated file does not depend on the host locale. */
function byCommand(a: AnimationStatics, b: AnimationStatics): number {
  if (a.command < b.command) return -1;
  if (a.command > b.command) return 1;
  return 0;
}

function byCodeUnit(a: string, b: string): number {
  if (a < b) return -1;
  if (a > b) return 1;
  return 0;
}

/** The static half of every animation spec, sorted by command. */
export function deriveAnimationStatics(contract: CliContract): AnimationStaticsFile {
  const commands = contract.commands
    .filter(isAnimationLeaf)
    .map(
      (c): AnimationStatics => ({
        command: c.pathKey,
        path: [...c.path],
        severity: c.severity,
        destructive: c.severity === 'destructive',
        bindings: {
          machineOption: c.machineOption,
          repoOption: c.repoOption,
          machinePositional: c.machinePositional,
          repoPositional: c.repoPositional,
        },
        sensitive: [...c.options.map((o) => o.long), ...c.positionals.map((p) => p.name)]
          .filter((name) => isSensitiveParam(c, name))
          .sort(byCodeUnit),
      })
    )
    .sort(byCommand);
  return { $comment: GENERATED_COMMENT, commands };
}

/** The bytes the generator writes. */
export function renderAnimationStatics(file: AnimationStaticsFile): string {
  return `${JSON.stringify(file, null, 2)}\n`;
}

/** One spec from its generated statics and its overlay; throws on an overlay that is not keys-only or names another command. */
export function mergeAnimationSpec(statics: AnimationStatics, overlay: unknown): AnimationSpec {
  const parsed = AnimationOverlaySchema.safeParse(overlay);
  if (!parsed.success) {
    const issues = parsed.error.issues.map((i) => `${i.path.join('.') || '(root)'}: ${i.message}`);
    throw new Error(`overlay for \`${statics.command}\` refused: ${issues.join('; ')}`);
  }
  if (parsed.data.command !== statics.command) {
    throw new Error(
      `overlay names \`${parsed.data.command}\` but is merged onto \`${statics.command}\``
    );
  }
  return { ...parsed.data, ...statics };
}
