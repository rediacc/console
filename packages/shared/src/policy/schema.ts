/**
 * Permission policy document.
 *
 * Describes what a user may do through the proxy (`rdc serve`): which commands,
 * against which machines and repos, with which mutation scopes. The document is
 * authored per organization and evaluated by `evaluatePolicy` (evaluate.ts),
 * which both the executor and the permissions UI call so a decision shown in the
 * console is the decision the executor actually makes.
 *
 * ## Command path format (canonical)
 *
 * A command path is the CLI invocation with its arguments stripped, segments
 * separated by SINGLE SPACES, exactly as the user types it:
 *
 *     "repo fork"      "machine status"      "cluster destroy"
 *
 * Not dotted ("repo.fork") and not hyphenated. One format, everywhere: the
 * executor derives it from the command it is about to run, and the policy author
 * writes the same string.
 *
 * ## Glob semantics
 *
 * Patterns match the WHOLE command path. `*` matches any run of characters,
 * spaces included, so it spans segments:
 *
 *     "*"           matches every command
 *     "repo *"      matches "repo fork" and "repo secret set"
 *     "repo"        matches only "repo" itself
 *     "* list"      matches "repo list" and "machine list"
 *
 * The same matcher applies to `machines` and `repos` entries, so "prod-*"
 * scopes a rule to every machine whose name starts with "prod-".
 */

import { z } from 'zod';

/** Mutation classes a rule can permit. Mirrors the CLI's mutation-gate scopes. */
export const MUTATION_SCOPES = ['config', 'infra', 'backup'] as const;
export type MutationScope = (typeof MUTATION_SCOPES)[number];

/** Org roles a policy decision can be made against. */
export const ORG_ROLES = ['owner', 'admin', 'member'] as const;
export type PolicyOrgRole = (typeof ORG_ROLES)[number];

/** AI assistant autonomy modes an org or team policy can disable. `ask` is always available. */
export const AI_DISABLEABLE_MODES = ['auto', 'skip'] as const;
export type AiDisableableMode = (typeof AI_DISABLEABLE_MODES)[number];

/**
 * One tier of permissions. Every field is optional: an omitted field means
 * "this tier says nothing about that dimension", which lets a user rule refine
 * a single dimension without restating the team's whole rule.
 */
export const PolicyRuleSchema = z.object({
  /**
   * Command allow/deny globs. Omitted entirely means commands are unrestricted
   * at this tier. When present, `allow` is a whitelist: a command must match at
   * least one entry. `deny` always outranks any allow, at any tier.
   */
  commands: z
    .object({
      allow: z.array(z.string().min(1)),
      deny: z.array(z.string().min(1)).optional(),
    })
    .optional(),
  /** Machine-name globs this rule is confined to. Omitted means every machine. */
  machines: z.array(z.string().min(1)).optional(),
  /** Repo-name globs this rule is confined to. Omitted means every repo. */
  repos: z.array(z.string().min(1)).optional(),
  /**
   * Permit operations targeting a grand (root) repo: `true` for every grand repo (the same as
   * `['*']`), or a list of repo-name globs matched with the `commands` matcher. Omitted or `false`
   * means no.
   */
  allowGrandRepos: z.union([z.boolean(), z.array(z.string().min(1))]).optional(),
  /** Permit cluster lifecycle operations. Omitted means no. */
  allowClusterOps: z.boolean().optional(),
  /** Mutation classes permitted. Omitted means mutations are unrestricted. */
  mutationScopes: z.array(z.enum(MUTATION_SCOPES)).optional(),
  /**
   * AI assistant autonomy modes this tier disables. Omitted means none. Across the org ceiling and a
   * team policy the lists union (`disabledAiModes` in merge.ts), so a team only disables more.
   */
  aiModesDisabled: z.array(z.enum(AI_DISABLEABLE_MODES)).optional(),
});
type PolicyRule = z.infer<typeof PolicyRuleSchema>;

export type { PolicyRule };

/** The keys of a rule, which an org policy may lock against team policies (`locked`). */
export const POLICY_RULE_KEYS = [
  'commands',
  'machines',
  'repos',
  'allowGrandRepos',
  'allowClusterOps',
  'mutationScopes',
  'aiModesDisabled',
] as const satisfies readonly (keyof PolicyRule)[];
export type PolicyRuleKey = (typeof POLICY_RULE_KEYS)[number];

/** One limit of the AI turn budget: a whole number from 0. */
const turnLimit = z.number().int().min(0).optional();

/**
 * The org's AI turn budget (PLAN-sma-guardrails Design 8, GR6): per user turn, the most
 * state-changing calls, distinct machines and repos changed, and read-write shell commands the
 * executor runs before it asks. An absent field keeps its default; the executor clamps a value above
 * four times its default to four times (cli guards/budget.ts), so no setting switches the guard off.
 */
export const AiTurnBudgetSchema = z.strictObject({
  stateChangingCalls: turnLimit,
  machinesChanged: turnLimit,
  reposChanged: turnLimit,
  readWriteShell: turnLimit,
});

/**
 * The whole policy for one organization.
 *
 * `defaults` is required so a document always has a floor to fall back to.
 * `teams` is keyed by team slug and `users` by user email; the more specific
 * tier wins per dimension (see evaluate.ts for precedence).
 */
export const PolicyDocumentSchema = z.object({
  version: z.literal(1),
  defaults: PolicyRuleSchema,
  teams: z.record(z.string().min(1), PolicyRuleSchema).optional(),
  users: z.record(z.string().min(1), PolicyRuleSchema).optional(),
  /**
   * Org policy only: rule keys a team policy may not set. A team policy that sets a locked key
   * keeps it in storage (so the editor can show it) and `mergePolicies` (merge.ts) ignores it and
   * reports it. A `locked` list inside a team policy is itself ignored and reported.
   */
  locked: z.array(z.enum(POLICY_RULE_KEYS)).optional(),
  /**
   * Org policy only: the AI turn budget beside the rules' `aiModesDisabled` ({@link AiTurnBudgetSchema}).
   * The executor reads the org policy's value; a team policy's is ignored.
   */
  aiTurnBudget: AiTurnBudgetSchema.optional(),
});
type PolicyDocument = z.infer<typeof PolicyDocumentSchema>;

export type { PolicyDocument };
