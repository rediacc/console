/**
 * The fix plan an approval covers (PLAN-ai-security-fixes-mobile Design G2, H4-H5): the strategy,
 * the repos and the ordered steps, and its `planHash`, the SHA-256 that binds an approval, a
 * passkey challenge and a resumed run to exactly this plan.
 *
 * A step's digest is the SHA-256 of the canonical `{pathKey, params, positionals}`, the same form
 * the account's recipe grants digest (console-stepup.ts `stepDigest`), so one step has one digest
 * everywhere. The plan hash is the SHA-256 of the canonical `{strategy, repos, steps}` where repos
 * are sorted and deduplicated and steps are the ordered digest list: repo order does not change the
 * hash, step order does.
 */
import { z } from 'zod';
import { type CanonicalValue, canonicalize } from '../incident/canonical.js';
import { advisoryIdSchema } from './schema.js';
import { DATA_LOSS_LEVELS, STRATEGY_IDS } from './strategies.js';

/** What one approval covers (Design G2). */
export const FIX_COVERAGES = ['step', 'strategy-repo', 'strategy-team', 'standing'] as const;
export type FixCoverage = (typeof FIX_COVERAGES)[number];

const paramValueSchema = z.union([
  z.string().max(1024),
  z.number().int(),
  z.boolean(),
  z.null(),
  z.array(z.string().max(1024)).max(64),
]);

export const fixStepSchema = z.strictObject({
  /** The contract path key of the verb (`repo fork`). */
  pathKey: z.string().regex(/^[a-z][a-z0-9-]*(?: [a-z][a-z0-9-]*){0,3}$/),
  params: z.record(z.string().regex(/^[a-zA-Z][a-zA-Z0-9-]*$/), paramValueSchema),
  /**
   * The positionals by their contract names (`{ ref: 'shop' }`), the form an AI tool call's
   * approval command and a recipe grant's step binding carry, so a plan step and the call that
   * runs it have one digest.
   */
  positionals: z.record(z.string().regex(/^[a-zA-Z][a-zA-Z0-9_-]*$/), paramValueSchema),
  /** The repo the step acts on. */
  repo: z.string().min(1).max(256),
  dataLoss: z.enum(DATA_LOSS_LEVELS),
});
type FixStep = z.infer<typeof fixStepSchema>;

export type { FixStep };

export const fixPlanSchema = z.strictObject({
  advisoryId: advisoryIdSchema.nullable(),
  /** The curated advisory revision the conversation started from, or null for a health finding. */
  revision: z.number().int().min(1).nullable(),
  strategy: z.enum(STRATEGY_IDS),
  repos: z.array(z.string().min(1).max(256)).min(1).max(64),
  steps: z.array(fixStepSchema).min(1).max(64),
  coverage: z.enum(FIX_COVERAGES),
});
type FixPlan = z.infer<typeof fixPlanSchema>;

export type { FixPlan };

function hex(buffer: ArrayBuffer): string {
  return Array.from(new Uint8Array(buffer), (b) => b.toString(16).padStart(2, '0')).join('');
}

async function sha256Hex(text: string): Promise<string> {
  const bytes = new TextEncoder().encode(text);
  return hex(await crypto.subtle.digest('SHA-256', bytes as Uint8Array<ArrayBuffer>));
}

/** The digest of one step, equal to the account's recipe-grant step digest for the same step. */
export function fixStepDigest(
  step: Pick<FixStep, 'pathKey' | 'params' | 'positionals'>
): Promise<string> {
  return sha256Hex(
    canonicalize({
      pathKey: step.pathKey,
      params: step.params as CanonicalValue,
      positionals: step.positionals as CanonicalValue,
    })
  );
}

/** Code-unit order, the order `Array.prototype.sort` uses without a comparator. */
function byCodeUnit(a: string, b: string): number {
  if (a === b) return 0;
  return a < b ? -1 : 1;
}

/** The plan hash: lowercase hex SHA-256 of the strategy, the sorted repo set and the step digests. */
export async function planHash(
  plan: Pick<FixPlan, 'strategy' | 'repos' | 'steps'>
): Promise<string> {
  const repos = [...new Set(plan.repos)].sort(byCodeUnit);
  const steps = await Promise.all(plan.steps.map((s) => fixStepDigest(s)));
  return sha256Hex(canonicalize({ strategy: plan.strategy, repos, steps }));
}

/** The steps of a plan that no approval may cover in advance (Design G3). */
export function dataLossSteps(plan: Pick<FixPlan, 'steps'>): readonly FixStep[] {
  return plan.steps.filter((s) => s.dataLoss !== 'none');
}
