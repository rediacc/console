/**
 * The fix plan an approval covers (PLAN-ai-security-fixes-mobile Design G2, H4-H5): the strategy,
 * the repos and the ordered steps, and its `planHash`, the SHA-256 that binds an approval, a
 * passkey challenge and a resumed run to exactly this plan.
 *
 * A step's digest is the keyed step digest (PLAN-cli-approval-tap AP17, approval/request.ts `runStepDigest`), the
 * one form the action requests, recipe grants and per-action challenges use too, so one step has one digest
 * everywhere. A holder of the config's step key (the CLI, the executor, the browser) computes it from the raw plan
 * ({@link fixStepDigest}, {@link planHash}) and sends the plan hashed ({@link hashFixPlan}); the account server,
 * which never holds the key, recomputes the same hash from the hashed plan ({@link hashedPlanHash}). The plan hash
 * is the SHA-256 of the canonical `{strategy, repos, steps}` where repos are sorted and deduplicated and steps are
 * the ordered digest list: repo order does not change the hash, step order does.
 */
import { z } from 'zod';
import { hashedRaiseStep, runStepDigest } from '../approval/request.js';
import { canonicalize } from '../incident/canonical.js';
import { advisoryIdSchema } from './schema.js';
import {
  HASHED_VALUE_KEY,
  hashedStepDigest,
  PLAIN_VALUE_KEY,
  RawStepValueError,
  type StepKey,
  type StepKeyRef,
} from './step-digest.js';
import { DATA_LOSS_LEVELS, STRATEGY_IDS } from './strategies.js';

/** What one approval covers (Design G2). */
export const FIX_COVERAGES = ['step', 'strategy-repo', 'strategy-team', 'standing'] as const;
export type FixCoverage = (typeof FIX_COVERAGES)[number];

const rawValueSchema = z.union([
  z.string().max(1024),
  z.number().int(),
  z.boolean(),
  z.null(),
  z.array(z.string().max(1024)).max(64),
]);

/**
 * A step value: raw (the plan a key holder works from), keyed hashed `{"$sha256": <hex>}`, or the tagged plain value
 * of a readable slot `{"$plain": <value>}` (the plan on the wire, AP17).
 */
const paramValueSchema = z.union([
  rawValueSchema,
  z.strictObject({ [HASHED_VALUE_KEY]: z.string().regex(/^[0-9a-f]{64}$/) }),
  z.strictObject({ [PLAIN_VALUE_KEY]: rawValueSchema }),
]);

const keyRefSchema = z.strictObject({
  configId: z.string().min(1).max(128),
  configKeyVersion: z.number().int().min(0),
});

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
  /** Set on a hashed step: the config and content-key version its values were hashed under (AP17). */
  keyRef: keyRefSchema.optional(),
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

/** The keyed digest of one raw step under the config's step key: the shared `runStepDigest`. */
export function fixStepDigest(
  step: Pick<FixStep, 'pathKey' | 'params' | 'positionals'>,
  stepKey: StepKey
): Promise<string> {
  return runStepDigest(
    { pathKey: step.pathKey, params: step.params, positionals: step.positionals },
    stepKey
  );
}

/** Code-unit order, the order `Array.prototype.sort` uses without a comparator. */
function byCodeUnit(a: string, b: string): number {
  if (a === b) return 0;
  return a < b ? -1 : 1;
}

function hashOf(plan: Pick<FixPlan, 'strategy' | 'repos'>, steps: string[]): Promise<string> {
  const repos = [...new Set(plan.repos)].sort(byCodeUnit);
  return sha256Hex(canonicalize({ strategy: plan.strategy, repos, steps }));
}

/**
 * The plan hash of a raw plan, for a holder of the step key: lowercase hex SHA-256 of the strategy, the sorted repo
 * set and the keyed step digests. Equal to {@link hashedPlanHash} of the plan {@link hashFixPlan} sends.
 */
export async function planHash(
  plan: Pick<FixPlan, 'strategy' | 'repos' | 'steps'>,
  stepKey: StepKey
): Promise<string> {
  return hashOf(plan, await Promise.all(plan.steps.map((s) => fixStepDigest(s, stepKey))));
}

/**
 * The plan sent on the wire (AP17): every step value in its keyed hashed form, a readable slot as its tagged plain
 * value, each step naming the config key it was hashed under; the repo and data-loss level stay readable.
 */
export async function hashFixPlan<P extends Pick<FixPlan, 'steps'>>(
  plan: P,
  stepKey: StepKey
): Promise<P> {
  const steps = await Promise.all(
    plan.steps.map(async (step) => {
      const hashed = await hashedRaiseStep(
        { pathKey: step.pathKey, params: step.params, positionals: step.positionals },
        stepKey
      );
      return {
        pathKey: step.pathKey,
        params: (hashed.params ?? {}) as FixStep['params'],
        positionals: (hashed.positionals ?? {}) as FixStep['positionals'],
        repo: step.repo,
        dataLoss: step.dataLoss,
        ...(hashed.keyRef ? { keyRef: hashed.keyRef } : {}),
      };
    })
  );
  return { ...plan, steps };
}

/**
 * The plan hash of a hashed plan, for the account server: every step must be fully hashed and name the same config
 * key (one plan, one config), or a {@link RawStepValueError} is thrown; never hashed unkeyed.
 */
export async function hashedPlanHash(
  plan: Pick<FixPlan, 'strategy' | 'repos' | 'steps'>
): Promise<string> {
  const refs = plan.steps.map((s) => s.keyRef);
  const first: StepKeyRef | undefined = refs[0];
  const shared =
    first !== undefined &&
    refs.every(
      (r) =>
        r !== undefined &&
        r.configId === first.configId &&
        r.configKeyVersion === first.configKeyVersion
    );
  if (!shared) throw new RawStepValueError('keyRef', 'keyRef');
  return hashOf(plan, await Promise.all(plan.steps.map((s) => hashedStepDigest(s))));
}

/** The steps of a plan that no approval may cover in advance (Design G3). */
export function dataLossSteps(plan: Pick<FixPlan, 'steps'>): readonly FixStep[] {
  return plan.steps.filter((s) => s.dataLoss !== 'none');
}
