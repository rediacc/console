/**
 * The one decision function (agent/plans/PLAN-rmcp-decide.md, decisions D18-D24).
 *
 * Every path that runs an `rdc` command (the CLI, the local MCP server, the remote MCP Worker,
 * `rdc --proxy`, the web console) builds a `DecisionContext` and asks `decide` for one answer.
 * The function is pure: no I/O, no clock, no environment. Resolving the target repo, reading the
 * policy record and proving that an override was set by a human all happen in the caller's
 * adapters, which hand the results in as plain data.
 *
 * Rules, in order (the first refusal wins):
 *
 * 1. The policy decides the command itself (`commands` allow/deny, machine and repo scopes,
 *    mutation scopes). A `null` policy falls back to `MISSING_POLICY_DEFAULT` by org role.
 *    A command that sends its repo to another machine (`DESTINATION_OPTIONS`) is asked about
 *    twice, the second time with that machine; a caller that does not say where it goes is
 *    refused wherever the policy limits the machines, and so is a repo whose machine nobody knows.
 * 2. An agent may never run an `agentBlocked` command outside the cluster family.
 * 3. An agent may not run a `forkBlocked` command on a fork.
 * 4. A cluster or datastore lifecycle operation needs the policy's `allowClusterOps`, and an agent
 *    additionally needs a cluster opt-in naming the subject (D22: opt-in AND ceiling), unless every
 *    machine it reaches is a VM of the development-only ops fleet: then the ceiling alone decides.
 * 5. A `grandGuard` command on a grand target needs the policy's `allowGrandRepos`, and an agent
 *    additionally needs a grand-repo opt-in naming the repo. An unresolved or absent repo counts
 *    as grand (fail closed); `repo promote` always lands on the grand. An ops-VM placement skips
 *    this rule, and only this rule. For the product AI (an opt-in from an agent grant row) the
 *    opt-in must name the repo: a `*` opt-in is refused (operator ruling ASKED:2026-12-18T20:49Z);
 *    a human-set environment `*` still covers every repo for a CLI agent.
 * 6. An agent cleared by rule 5 meets the command's approval tier on a grand (`grandApproval`, from
 *    the signed reversibility table): the opt-in is a pre-approval that stands in for a `click`, and
 *    never for a `tap`, which answers `needs_confirmation` until the caller retries with
 *    `confirmation.tapped`. A command with no tier keeps the older rule: a destructive one answers
 *    `needs_confirmation` until the caller retries with `confirmation.granted`.
 * 7. A `createsGrand` command (`repo create`) makes a new grand repo under the name the target
 *    carries. An agent needs the policy's `allowGrandRepos` and a grand-repo opt-in naming that
 *    repo (a product-AI `*` opt-in is refused, as in rule 5); a human is not bound, since a new repo changes
 *    nothing that exists. An ops-VM placement skips this rule, and nothing destroys data, so no
 *    confirmation step follows.
 *
 * Dispatchability (whether the command exists and may be dispatched at all) stays the caller's
 * first check and never reaches this function.
 */

import { POLICY_DEFAULTS } from '../config/defaults.js';
import { parseRef, RefGrammarError } from '../ref/index.js';
import type { DecisionCode, DecisionVerdict } from './decision-codes.js';
import type { PolicyContext } from './evaluate.js';
import type { EffectivePolicy } from './merge.js';
import { evaluateEffectivePolicy } from './merge.js';
import { type RepoLineageRecord, repoLineageOf } from './repo-lineage.js';
import type { MutationScope, PolicyOrgRole } from './schema.js';

/** Who asks. An agent is any caller acting without a human at the keyboard. */
export interface DecisionPrincipal {
  kind: 'human' | 'agent';
  userEmail: string;
  orgRole: PolicyOrgRole;
  /** The team the caller acts under, used to pick the team tier of the policy. */
  teamSlug?: string;
}

/** The fields of a CLI contract entry the decision reads. */
export interface DecisionCommand {
  /** Space-separated command path, e.g. "repo up". */
  pathKey: string;
  destructive?: boolean;
  /** The command changes the repo it names, so a grand target needs an opt-in. */
  grandGuard?: boolean;
  /**
   * The command makes a new grand repo under the name the target carries (rule 7), so an agent
   * needs a grand-repo opt-in naming it.
   */
  createsGrand?: boolean;
  /** The command does not apply to a fork. */
  forkBlocked?: boolean;
  /** The command is withheld from agents (the cluster family can be opted into). */
  agentBlocked?: boolean;
  /** Mutation class the command performs, for the policy's `mutationScopes`. */
  mutationScope?: MutationScope;
  /**
   * The approval tier the command needs on a grand repo, from the signed reversibility table
   * (packages/cli/src/config/command-reversibility.ts), with any run-time condition already applied
   * by the caller. Rule 6 reads it; absent, rule 6 falls back to `destructive`.
   */
  grandApproval?: 'none' | 'click' | 'tap';
}

/** Whether the named repo is a grand, a fork, or could not be identified. */
export type RepoState = 'grand' | 'fork' | 'unresolved';

/**
 * The state of a repo by its record (repoLineageOf). Its tag can only make it a grand, never a fork. Only a record `rdc repo fork` made is
 * a fork here. One that merely carries another repository's lineage can be a real app that was restored, so it is
 * protected as a grand, and so is one with no record (`unresolved`): fail closed.
 */
export function repoStateOfRecord(record: RepoLineageRecord | undefined): RepoState {
  if (record === undefined) return 'unresolved';
  return repoLineageOf(record) === 'fork' ? 'fork' : 'grand';
}

export interface DecisionTarget {
  machine?: string;
  /** The machine that the config records for the repo. It counts where the command names none. */
  recordedMachine?: string;
  /**
   * The other machine that a command in {@link DESTINATION_OPTIONS} sends the repo to. `null`: the caller has looked, and the call
   * names none. Absent: nobody has looked, which a policy that limits the machines refuses.
   */
  destination?: string | null;
  /**
   * The repo the command lands on. For a command in `MUTATES_GRAND_BY_DEFINITION` (`repo promote`)
   * that is the grand the fork replaces, so the caller names the grand here.
   */
  repo?: { name: string; state: RepoState };
  /**
   * The name a cluster opt-in must cover: the cluster name for `cluster <verb>`, the datastore
   * name for `datastore <verb>`. Absent when the command names none, which only a `*` opt-in covers.
   */
  subject?: string;
  /** The target sits on the development-only ops VM fleet, which the grand-repo rule never blocks. */
  isOpsVm: boolean;
  /** Every machine that a cluster or datastore command reaches is on that fleet; absent where nobody has looked. */
  onlyOpsVms?: boolean;
  /** The command acts on the account and not on the machine, so a policy that governs the config decides on an ops VM too. */
  onAccount?: boolean;
}

/**
 * A human-set session opt-in. Locally it comes from the ancestry-verified environment variables
 * (`source: 'env'`); remotely from the agent grant row (`source: 'grant'`). A list names repos or
 * subjects exactly (case-sensitive); `'*'` covers every one; `null` grants nothing.
 */
export interface DecisionOverrides {
  grandRepos: readonly string[] | '*' | null;
  clusterOps: readonly string[] | '*' | null;
  source: 'env' | 'grant' | 'none';
}

export interface DecisionContext {
  principal: DecisionPrincipal;
  command: DecisionCommand;
  target: DecisionTarget;
  /** The effective policy (merge.ts), or `null` when the org has none. */
  policy: EffectivePolicy | null;
  overrides: DecisionOverrides;
  /**
   * Set on the retry after a `needs_confirmation` answer was confirmed: `granted` by an Approve
   * click, `tapped` by a security-key tap on exactly this call (a tap also counts as a click).
   */
  confirmation: { granted: boolean; tapped?: boolean };
}

export interface DecisionNext {
  /** A command that gets the caller past the refusal, e.g. forking the grand repo first. */
  run?: string;
  /** The argument and value a retry carries to confirm a `needs_confirmation` answer. */
  confirm?: { argument: 'confirm'; value: string };
  /** The confirmation must be a security-key tap; an Approve click or a pre-approval does not do. */
  tap?: true;
}

export interface Decision {
  verdict: DecisionVerdict;
  code: DecisionCode;
  /** English justification; surfaces translate by `code` and may show this as detail. */
  reason: string;
  next?: DecisionNext;
}

/** Commands whose effect lands on the grand repo whatever their ref names. */
export const MUTATES_GRAND_BY_DEFINITION: ReadonlySet<string> = new Set(['repo promote']);

/** Commands that can send a repo to another machine, with the options that name it. The policy judges that machine too. */
export const DESTINATION_OPTIONS: ReadonlyMap<string, readonly string[]> = new Map([
  ['repo fork', ['to']],
  ['repo migrate', ['to']],
  ['repo push', ['to', 'to-machine']],
]);

/** Command families whose `agentBlocked` verbs a cluster opt-in can unlock. */
const CLUSTER_FAMILIES: ReadonlySet<string> = new Set(['cluster', 'datastore', 'kube']);

/**
 * Whether a command is a cluster or datastore lifecycle operation: an agent-withheld verb of the
 * cluster, datastore or kube family. Reads in those families (`cluster status`) are not.
 */
export function isClusterLifecycleCommand(command: DecisionCommand): boolean {
  const head = command.pathKey.trim().split(/\s+/)[0] ?? '';
  return command.agentBlocked === true && CLUSTER_FAMILIES.has(head);
}

/** The effective policy of an org with no policy document: the missing-policy default rules. */
const noPolicy: EffectivePolicy = { locked: [], ignoredLocked: [] };

function overrideCovers(list: DecisionOverrides['grandRepos'], name: string | undefined): boolean {
  if (list === '*') return true;
  if (list === null || name === undefined) return false;
  return list.includes(name);
}

/**
 * Whether the opt-in came to the product AI (the guardrail path: `rdc serve`, the console and
 * local AI chat tools, a remote-MCP grant), whose opt-ins arrive as an agent grant row
 * (`source: 'grant'`). A lineage-verified environment opt-in a human set for a CLI agent
 * (`source: 'env'`) is not the product AI.
 */
const productAiOptIn = (ctx: DecisionContext): boolean =>
  ctx.principal.kind === 'agent' && ctx.overrides.source === 'grant';

/**
 * Whether a grand-repo opt-in covers `name` for this principal. For the product AI the opt-in must
 * name the repo: a `*` grants it nothing (operator ruling ASKED:2026-12-18T20:49Z). A human-set
 * `REDIACC_ALLOW_GRAND_REPO=*` still covers every repo for a CLI agent.
 */
function grandOptInCovers(ctx: DecisionContext, name: string | undefined): boolean {
  const list = ctx.overrides.grandRepos;
  if (list === '*' && productAiOptIn(ctx)) return false;
  return overrideCovers(list, name);
}

/** The words a grand-repo opt-in refusal adds when the opt-in was a wildcard. */
function wildcardNote(ctx: DecisionContext): string {
  return ctx.overrides.grandRepos === '*' && productAiOptIn(ctx)
    ? ' A "*" opt-in does not cover the AI; the opt-in must name the repo.'
    : '';
}

const deny = (code: DecisionCode, reason: string, next?: DecisionNext): Decision => ({
  verdict: 'deny',
  code,
  reason,
  ...(next ? { next } : {}),
});

/** Whether `name` is a repo reference the CLI parses, so it is safe to repeat in a command line. */
function parsesAsRef(name: string): boolean {
  try {
    parseRef(name);
    return true;
  } catch (error) {
    if (error instanceof RefGrammarError) return false;
    throw error;
  }
}

/**
 * The fork command a grand-repo refusal advises; a name that does not parse becomes the placeholder (K2).
 * None for a command that would make the repo (`backup restore --as <new>`): there is nothing to fork, and
 * an AI that followed the advice forked the live repo unasked.
 */
function forkHint(ctx: DecisionContext): DecisionNext | undefined {
  const repoName = ctx.target.repo?.name;
  if (ctx.command.createsGrand && ctx.target.repo?.state === 'unresolved') return undefined;
  const name =
    repoName !== undefined && parsesAsRef(repoName)
      ? repoName
      : POLICY_DEFAULTS.REPO_NAME_PLACEHOLDER;
  return { run: `rdc repo fork ${name} --tag <tag>` };
}

/** Whether the placement on an ops VM lifts the grand-repo rule. */
function liftedByVm({ target, policy }: DecisionContext): boolean {
  const governed = policy?.org !== undefined || policy?.team !== undefined;
  return target.isOpsVm && !(target.onAccount && governed);
}

/** Whether rule 5 (the grand-repo rule) applies to this command and target. */
function targetsGrand(ctx: DecisionContext): boolean {
  return !liftedByVm(ctx) && changesOriginal(ctx);
}

/** Whether a command would change an original. A repo that is not named or not known counts as one. */
function changesOriginal({
  command,
  target,
}: Pick<DecisionContext, 'command' | 'target'>): boolean {
  if (!command.grandGuard) return false;
  return MUTATES_GRAND_BY_DEFINITION.has(command.pathKey) || target.repo?.state !== 'fork';
}

/** `free`: this rule has no say. `passkey`: it runs with an approval by passkey for exactly this run. */
export type OriginalWithoutPolicy = 'free' | 'passkey' | 'refused';

/**
 * The one deviation of the command service from `decide` (operator ruling 2026-12-29, "Passkey per action"): with NO policy
 * document an owner or admin changes an original only with their passkey, and nobody else changes one at all. The row
 * null-human-owner-grand trusts the kind of the caller, and the service cannot tell an agent from a human that calls it with
 * a token; a passkey is a proof of the person. A repo that the settings do not know stays refused, unless the command makes
 * it. The portal asks the same question, so that it asks for the passkey before the run.
 */
export function originalWithoutPolicy(
  ctx: Pick<DecisionContext, 'principal' | 'command' | 'target' | 'policy'>
): OriginalWithoutPolicy {
  const { principal, command, target, policy } = ctx;
  const hasPolicy = policy?.org !== undefined || policy?.team !== undefined;
  if (hasPolicy || target.isOpsVm || !changesOriginal(ctx)) return 'free';
  const isUnknown = target.repo?.state === 'unresolved' && !command.createsGrand;
  const isManager = principal.kind === 'human' && principal.orgRole !== 'member';
  return isManager && !isUnknown ? 'passkey' : 'refused';
}

function clusterRule(ctx: DecisionContext, policyCtx: PolicyContext): Decision | null {
  const ceiling = evaluateEffectivePolicy(ctx.policy ?? noPolicy, {
    ...policyCtx,
    isClusterOp: true,
  });
  if (!ceiling.allowed) return deny('CLUSTER_OPS_DENIED', ceiling.reason);
  if (
    ctx.principal.kind === 'agent' &&
    ctx.target.onlyOpsVms !== true &&
    !overrideCovers(ctx.overrides.clusterOps, ctx.target.subject)
  ) {
    return deny(
      'AGENT_OPT_IN_MISSING',
      `"rdc ${ctx.command.pathKey}" is a cluster operation, and no cluster opt-in set by a human covers "${ctx.target.subject ?? POLICY_DEFAULTS.ANY_SUBJECT}".`
    );
  }
  return null;
}

/**
 * What a grand-repo refusal says the command would do. A repo the config does not name is refused
 * like a grand (it never counts as a fork), but calling it one would be false: it was not found.
 */
function grandSubject(ctx: DecisionContext, grandWords: string): string {
  const label = ctx.target.repo?.name ?? POLICY_DEFAULTS.UNNAMED_REPO;
  // The name of a repo the command would create resolves to nothing either, which is no wrong name.
  if (ctx.command.createsGrand && ctx.target.repo?.state === 'unresolved') {
    return `would create ${label}, a new grand repo (not a fork)`;
  }
  return ctx.target.repo?.state === 'unresolved'
    ? `names ${label}, a repository that was not found in this config and is refused like a grand repo`
    : `would change ${label}, ${grandWords}`;
}

function grandRule(ctx: DecisionContext, policyCtx: PolicyContext): Decision | null {
  const repoName = ctx.target.repo?.name;
  const subject = grandSubject(ctx, 'a grand repo (not a fork)');
  const ceiling = evaluateEffectivePolicy(ctx.policy ?? noPolicy, {
    ...policyCtx,
    isGrandRepo: true,
  });
  if (!ceiling.allowed) {
    return deny(
      'GRAND_REPO_DENIED',
      `"rdc ${ctx.command.pathKey}" ${subject}. ${ceiling.reason}`,
      forkHint(ctx)
    );
  }
  if (ctx.principal.kind !== 'agent') return null;
  if (!grandOptInCovers(ctx, repoName)) {
    return deny(
      'AGENT_OPT_IN_MISSING',
      `"rdc ${ctx.command.pathKey}" ${subject}, and no grand-repo opt-in set by a human covers it.${wildcardNote(ctx)}`,
      forkHint(ctx)
    );
  }
  return approvalRule(ctx, repoName);
}

/**
 * Rule 6: the approval an agent cleared by rule 5 still needs on the grand. The opt-in is a
 * pre-approval: it stands in for a `click`, never for a `tap`.
 */
function approvalRule(ctx: DecisionContext, repoName: string | undefined): Decision | null {
  const subject = grandSubject(ctx, 'a grand repo');
  const tier = ctx.command.grandApproval;
  if (tier === 'tap') {
    if (ctx.confirmation.tapped) return null;
    return {
      verdict: 'needs_confirmation',
      code: 'CONFIRMATION_REQUIRED',
      reason: `"rdc ${ctx.command.pathKey}" ${subject}, and needs a security-key tap on this exact call; a pre-approval does not cover it.`,
      next: { confirm: { argument: 'confirm', value: repoName ?? ctx.command.pathKey }, tap: true },
    };
  }
  if (tier !== undefined) return null;
  if (ctx.command.destructive && !(ctx.confirmation.granted || ctx.confirmation.tapped)) {
    return {
      verdict: 'needs_confirmation',
      code: 'CONFIRMATION_REQUIRED',
      reason: `"rdc ${ctx.command.pathKey}" is destructive and ${subject}. Confirm to proceed.`,
      next: { confirm: { argument: 'confirm', value: repoName ?? ctx.command.pathKey } },
    };
  }
  return null;
}

/**
 * Rule 7: an agent making a new grand repo needs the policy's `allowGrandRepos` and a grand-repo
 * opt-in naming the new repo. A command that names no repo is covered only by a `*` opt-in.
 */
function createRule(ctx: DecisionContext, policyCtx: PolicyContext): Decision | null {
  if (!ctx.command.createsGrand || ctx.principal.kind !== 'agent' || ctx.target.isOpsVm) {
    return null;
  }
  const repoName = ctx.target.repo?.name;
  const label = repoName ?? POLICY_DEFAULTS.UNNAMED_REPO;
  const ceiling = evaluateEffectivePolicy(ctx.policy ?? noPolicy, {
    ...policyCtx,
    isGrandRepo: true,
  });
  if (!ceiling.allowed) {
    return deny(
      'GRAND_REPO_DENIED',
      `"rdc ${ctx.command.pathKey}" would create ${label}, a new grand repo (not a fork). ${ceiling.reason}`
    );
  }
  if (!grandOptInCovers(ctx, repoName)) {
    return deny(
      'AGENT_OPT_IN_MISSING',
      `"rdc ${ctx.command.pathKey}" would create ${label}, a new grand repo (not a fork), and no grand-repo opt-in set by a human covers it.${wildcardNote(ctx)}`
    );
  }
  return null;
}

/** The policy context of the command itself, with the grand and cluster switches left to rules 4-5. */
function policyContextOf({ principal, command, target }: DecisionContext): PolicyContext {
  return {
    userEmail: principal.userEmail,
    orgRole: principal.orgRole,
    commandPath: command.pathKey,
    destructive: command.destructive ?? false,
    isGrandRepo: false,
    isClusterOp: false,
    ...(principal.teamSlug ? { teamSlug: principal.teamSlug } : {}),
    ...(target.machine ? { machineName: target.machine } : {}),
    ...(target.repo ? { repoName: target.repo.name } : {}),
    ...(command.mutationScope ? { mutationScope: command.mutationScope } : {}),
  };
}

/** A name that no machine has, so that only a policy without a limit on machines admits it. */
const UNSAID_MACHINE = '\0';

/** Rule 1 for the other machine of a command that can send its repo to one. */
function destinationRule(ctx: DecisionContext, policyCtx: PolicyContext): Decision | null {
  const { command, target, policy } = ctx;
  if (!DESTINATION_OPTIONS.has(command.pathKey) || target.destination === null) return null;
  const said = target.destination === '' ? undefined : target.destination;
  const { allowed, reason } = evaluateEffectivePolicy(policy ?? noPolicy, {
    ...policyCtx,
    machineName: said ?? UNSAID_MACHINE,
  });
  if (allowed) return null;
  return deny(
    'POLICY_DENIED',
    said === undefined
      ? `The policy limits the machines, and this call of "rdc ${command.pathKey}" does not say whether it goes to another machine.`
      : reason
  );
}

/**
 * Rule 1 for a command that names its repo without a machine: it goes to the recorded one, and a policy that limits the machines
 * cannot admit one that nobody knows. The refusal names the repo alone, since not every caller may know where it is.
 */
function placeRule(ctx: DecisionContext, policyCtx: PolicyContext): Decision | null {
  const { target, policy } = ctx;
  if (!target.repo || target.machine) return null;
  const { allowed } = evaluateEffectivePolicy(policy ?? noPolicy, {
    ...policyCtx,
    machineName: target.recordedMachine ?? UNSAID_MACHINE,
  });
  if (allowed) return null;
  const { name } = target.repo;
  return deny(
    'POLICY_DENIED',
    target.recordedMachine
      ? `Policy does not allow the machine that "${name}" is on.`
      : `The policy limits the machines, and nothing says on which machine "${name}" is.`
  );
}

/** Rules 2-3: the agent-only command refusals that no policy or opt-in lifts. */
function agentCommandRule({ principal, command, target }: DecisionContext): Decision | null {
  if (principal.kind !== 'agent') return null;
  if (command.agentBlocked && !isClusterLifecycleCommand(command)) {
    return deny('AGENT_BLOCKED', `"rdc ${command.pathKey}" is not available to agents.`);
  }
  if (command.forkBlocked && target.repo?.state === 'fork') {
    return deny(
      'FORK_BLOCKED',
      `"rdc ${command.pathKey}" does not apply to a fork; "${target.repo.name}" is a fork.`
    );
  }
  return null;
}

/** Decide whether `ctx` may run. Pure: the same context always yields the same decision. */
export function decide(ctx: DecisionContext): Decision {
  const policyCtx = policyContextOf(ctx);
  const base = evaluateEffectivePolicy(ctx.policy ?? noPolicy, policyCtx);
  if (!base.allowed) return deny('POLICY_DENIED', base.reason);

  const refusal =
    placeRule(ctx, policyCtx) ??
    destinationRule(ctx, policyCtx) ??
    agentCommandRule(ctx) ??
    (isClusterLifecycleCommand(ctx.command) ? clusterRule(ctx, policyCtx) : null) ??
    (targetsGrand(ctx) ? grandRule(ctx, policyCtx) : null) ??
    createRule(ctx, policyCtx);
  if (refusal) return refusal;

  return { verdict: 'allow', code: 'ALLOWED', reason: base.reason };
}
