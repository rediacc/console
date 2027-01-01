/**
 * The CLI's command policy: the typed command paths, the one enforcement point the root hook
 * calls (`enforceRootCommand`), the named commands whose action judges its own resolved target
 * (`enforceResolvedTarget`), and the agent check of a `--proxy` run. Every decision is
 * `decide`'s (packages/shared/src/policy/decide.ts), asked through `enforce`
 * (services/policy/enforce.ts); the command flags (grandGuard, forkBlocked, agentBlocked) come
 * from the CLI contract, generated from command-metadata.ts.
 */
import { hostname } from 'node:os';
import path from 'node:path';
import type { StepKey } from '@rediacc/shared/advisory';
import {
  type GatedEntry,
  type GatedRun,
  type GateReason,
  gateReasons,
} from '@rediacc/shared/approval';
import { approvalTierOf } from '@rediacc/shared/auth';
import { CLI_CONTRACT, type ContractCommand, getCommand } from '@rediacc/shared/cli-contract';
import {
  type DecisionCommand,
  type DecisionPrincipal,
  type EffectivePolicy,
  findStaleCommandGlobs,
  isClusterLifecycleCommand,
  staleDenyRefusal,
} from '@rediacc/shared/policy';
import { parseRef } from '@rediacc/shared/ref';
import type { Command } from 'commander';
import { configFileStorage } from '../adapters/config-file-storage.js';
import type {
  RemoteConfigAdapter,
  RemotePolicyContext,
} from '../adapters/remote-config-adapter.js';
import { findUnreachable, RemoteAuthError } from '../adapters/remote-config-errors.js';
import { ACCOUNT_ASKS_PASSKEY } from '../config/command-safety.js';
import { t } from '../i18n/index.js';
import { accountActionRequestServer } from '../services/approval/action-request-client.js';
import {
  deviceHalfOf,
  isDeviceHalfSlot,
  loadStepKey,
  storeStepKey,
} from '../services/approval/device-half-store.js';
import {
  newTapPrfSeal,
  requestTap,
  type TapDeps,
  type TapReceipt,
} from '../services/approval/tap.js';
import { configService } from '../services/config/config-resources.js';
import { RemoteTokenRefreshError } from '../services/config/device-token-refresh.js';
import { localPolicyCeiling } from '../services/config/policy-record.js';
import { currentRequestContext, writeStderr } from '../services/core/request-context.js';
import type { ProxyGate } from '../services/executor/proxy-client-options.js';
import { paramsFromCommand, positionalsFromCommand } from '../services/executor/proxy-command.js';
import { sliceStepKey } from '../services/executor/proxy-slice.js';
import { activeSliceStore, openActiveRemote } from '../services/executor/proxy-slice-store.js';
import { actsOnAccount } from '../services/policy/account-effect.js';
import { DecisionError, enforce } from '../services/policy/enforce.js';
import { readEnvOverrides } from '../services/policy/overrides-env.js';
import { destinationOf, resolveTarget, type TargetRef } from '../services/policy/target.js';
import { ERROR_CODES } from '../types/errors.js';
import type { RemoteConfig } from '../types/index.js';
import { isAgentEnvironment } from './agent-guard.js';
import { CliExitError } from './cli-exit-error.js';
import { ACTION_RESOLVED_TARGETS } from './command-policy-commands.js';
import {
  auditClusterOverride,
  type CreatedNameBinding,
  decisionCommandOf,
  refusalFor,
} from './command-policy-refusal.js';
import { type SessionRecovery, sessionRecoveryOf } from './command-policy-session.js';
import { getSecureStorage } from './secure-storage.js';

export { ACTION_RESOLVED_TARGETS, CMD, COMMAND_POLICIES } from './command-policy-commands.js';
export { CONFIRM_GRAND_FLAG } from './command-policy-refusal.js';

import { ValidationError } from './errors.js';

/** The `--confirm-grand` value of this invocation (set by the root hook), or undefined. */
let confirmGrandValue: string | undefined;

/** Record the root `--confirm-grand <name>` value the confirmation retry of a decision reads. */
export function setConfirmGrand(value: string | undefined): void {
  confirmGrandValue = value;
}

/** The principal and policy a local run is judged with. */
interface LocalJudgement {
  principal: DecisionPrincipal;
  policy: EffectivePolicy | null;
  /**
   * Set when the account server asks this device for an approval tap on a gated command (the session's
   * `approvalTap`, PLAN-cli-approval-tap D4): the requester id the request is raised under, the device's key id.
   */
  tap?: { requesterId: string };
}

/**
 * A recovery run (`SessionRecovery` `any`) left unjudged because its session could not be opened. No policy judged
 * it, and whether the account server asks this device for approval taps is known only from the device's record of
 * its last opened session (`tapOwed`). A gated run with a tap owed is refused, since the tap's request cannot be
 * raised without the session (`enforceTap`).
 */
interface UnjudgedRun {
  unjudged: true;
  adapter: RemoteConfigAdapter | null;
  error: unknown;
}

/** Whether the last opened session asked this device for taps; true too when no record says (fail closed). */
async function tapOwed(run: UnjudgedRun): Promise<boolean> {
  const kept = run.adapter
    ? await run.adapter.cachedPolicyContext().catch(() => undefined)
    : undefined;
  return kept === undefined || kept.approvalTap === true;
}

function isUnjudged(judgement: LocalJudgement | UnjudgedRun | null): judgement is UnjudgedRun {
  return judgement !== null && 'unjudged' in judgement;
}

/** One session per adapter per process: a command judged twice (variadic refs) asks once. */
const remoteJudgements = new WeakMap<RemoteConfigAdapter, Promise<RemotePolicyContext>>();

/**
 * The principal and policy of a local run, or null when the run is left unjudged.
 *
 * An agent environment (agent-guard.ts) makes the principal an agent, else a human.
 *
 * A LOCAL-file config is owned by the person at the keyboard, so the role is `owner`, and its own
 * `policy` field is the ceiling (D24), refused when malformed or when a deny rule names a command
 * that does not exist, as the executor refuses it. No field, or no config file yet, is no policy.
 *
 * A REMOTE config is judged as the account server names its token's member: the org role and
 * email from `/configs/session` and the effective policy from the policy record
 * (RemoteConfigAdapter.policyContext). A member is never judged as an owner: when the session
 * cannot be opened the run is refused with that error, save for a recovery run and a
 * session-optional run judged with the recorded member policy (`sessionRecoveryOf`).
 *
 * A run that creates a config (`createsConfig`) is judged by the active config too: under a remote
 * one the member policy applies to it (an org deny rule for `config init` covers the named form),
 * judged from the recorded member policy when the session cannot be opened, and refused when none
 * was recorded. Otherwise it is judged as the owner of the new config, which has no policy yet.
 */
async function localJudgement(
  recovery: SessionRecovery,
  commandPath: string
): Promise<LocalJudgement | UnjudgedRun | null> {
  const kind = isAgentEnvironment() ? 'agent' : 'human';
  const owner: DecisionPrincipal = { kind, userEmail: '', orgRole: 'owner' };
  const name = configService.getCurrentName();
  if (!(await configFileStorage.exists(name))) return { principal: owner, policy: null };
  const config = await configFileStorage.load(name);
  if (config.remote !== undefined) {
    return remoteOrOwner(kind, recovery, { commandPath, configName: name, remote: config.remote });
  }
  if (recovery === 'creates-config') return { principal: owner, policy: null };
  if (config.policy === undefined) return { principal: owner, policy: null };
  const effective = localPolicyCeiling(config);
  for (const document of [effective.org, effective.team]) {
    if (!document) continue;
    const stale = findStaleCommandGlobs(document, LIVE_COMMANDS);
    if (stale.deny.length > 0) throw new ValidationError(staleDenyRefusal(stale.deny));
  }
  return { principal: owner, policy: effective };
}

/** What a remote judgement names: the command judged and the active config it is judged under. */
interface RemoteRun {
  commandPath: string;
  configName: string;
  remote: RemoteConfig;
}

/**
 * A workstation-only command never opens the session (WORKSTATION_ONLY_COMMANDS): no token
 * renewal and no policy fetch, so it is judged as the local owner with no ceiling.
 */
function remoteOrOwner(
  kind: DecisionPrincipal['kind'],
  recovery: SessionRecovery,
  run: RemoteRun
): Promise<LocalJudgement | UnjudgedRun | null> {
  if (recovery === 'never-open') {
    return Promise.resolve({ principal: { kind, userEmail: '', orgRole: 'owner' }, policy: null });
  }
  // A run that creates a config meets the member policy like a session-optional one.
  return remoteJudgement(kind, recovery === 'creates-config' ? 'cached' : recovery, run);
}

/**
 * A session failure the recorded member policy may stand in for (`cached` recovery): the server
 * could not be reached, or the config token is dead or could not be renewed. A closed server path
 * (the account left the store, the store copy is gone) is never one, so a member the server no
 * longer admits is not judged with a policy it once granted.
 */
async function cachedMayStandIn(error: unknown, run: RemoteRun): Promise<boolean> {
  const unanswered =
    findUnreachable(error) !== undefined ||
    error instanceof RemoteAuthError ||
    error instanceof RemoteTokenRefreshError;
  if (!unanswered) return false;
  const { closedServerPath } = await import('../commands/config-remote-unlink.js');
  return closedServerPath(error, run.configName, run.remote) === undefined;
}

/** The session's principal and policy for a remote config (see `localJudgement`). */
async function remoteJudgement(
  kind: DecisionPrincipal['kind'],
  recovery: SessionRecovery,
  run: RemoteRun
): Promise<LocalJudgement | UnjudgedRun | null> {
  let adapter: RemoteConfigAdapter | null = null;
  try {
    adapter = await configService.getActiveRemoteAdapter();
    if (!adapter) throw new Error('The active config names a remote store but has no adapter.');
    let pending = remoteJudgements.get(adapter);
    if (!pending) {
      pending = adapter.policyContext();
      remoteJudgements.set(adapter, pending);
    }
    const { principal, policy, approvalTap } = await pending;
    return {
      principal: { kind, ...principal },
      policy,
      ...(approvalTap === true ? { tap: { requesterId: run.remote.storageKeyId } } : {}),
    };
  } catch (error) {
    return sessionFailure(kind, recovery, run, { adapter, error });
  }
}

/**
 * A session that could not be opened: unjudged, judged from the record, or the error rethrown. A closed server
 * path leaves the run unjudged with no tap owed: the server no longer governs the config, so there is no one to
 * tap for (`vault disable --local`, the way out of that state).
 */
async function sessionFailure(
  kind: DecisionPrincipal['kind'],
  recovery: SessionRecovery,
  run: RemoteRun,
  { adapter, error }: { adapter: RemoteConfigAdapter | null; error: unknown }
): Promise<LocalJudgement | UnjudgedRun | null> {
  if (recovery === 'any') return { unjudged: true, adapter, error };
  if (recovery === 'closed-server-path') {
    // Loaded only on this failure path; the unlink module owns the test of a closed server path.
    const { closedServerPath } = await import('../commands/config-remote-unlink.js');
    if (closedServerPath(error, run.configName, run.remote) !== undefined) return null;
  }
  if (recovery === 'cached' && adapter && (await cachedMayStandIn(error, run))) {
    return cachedJudgement(kind, adapter, run, error);
  }
  throw error;
}

/**
 * The judgement of a `cached` run whose session could not be opened: the member and policy the
 * last opened session recorded on this device, else a refusal naming the session error.
 */
async function cachedJudgement(
  kind: DecisionPrincipal['kind'],
  adapter: RemoteConfigAdapter,
  run: RemoteRun,
  error: unknown
): Promise<LocalJudgement> {
  const kept = await adapter.cachedPolicyContext();
  if (kept) {
    return {
      principal: { kind, ...kept.principal },
      policy: kept.policy,
      ...(kept.approvalTap === true ? { tap: { requesterId: run.remote.storageKeyId } } : {}),
    };
  }
  throw new CliExitError(
    ERROR_CODES.VALIDATION_ERROR,
    t('errors.agent.policyUnjudged', {
      command: run.commandPath,
      name: run.configName,
      error: error instanceof Error ? error.message : String(error),
    }),
    { details: ['POLICY_UNJUDGED'] }
  );
}

const LIVE_COMMANDS: readonly string[] = CLI_CONTRACT.commands.map((c) => c.pathKey);

interface JudgeArgs {
  principal: DecisionPrincipal;
  command: DecisionCommand;
  target: TargetRef;
  policy: EffectivePolicy | null;
}

/**
 * Ask `enforce` once; a `needs_confirmation` answer whose value the root `--confirm-grand` option
 * repeats is asked again as confirmed. Any refusal becomes the CLI error.
 */
async function judge({ principal, command, target, policy }: JudgeArgs): Promise<void> {
  const overrides = readEnvOverrides();
  const args = { principal, command, target, policy, overrides };
  try {
    await enforce(args);
  } catch (error) {
    if (!(error instanceof DecisionError)) throw error;
    const { decision } = error;
    const confirmed =
      decision.verdict === 'needs_confirmation' &&
      confirmGrandValue !== undefined &&
      confirmGrandValue === decision.next?.confirm?.value;
    if (!confirmed) throw await refusalFor(decision, command, await resolveTarget(target));
    await enforce({ ...args, confirmation: { granted: true } }).catch(async (retry: unknown) => {
      if (!(retry instanceof DecisionError)) throw retry;
      throw await refusalFor(retry.decision, command, await resolveTarget(target));
    });
  }
  if (principal.kind === 'agent' && isClusterLifecycleCommand(command)) {
    auditClusterOverride(command.pathKey, target.subject);
  }
}

/**
 * Judge a local run of `commandPath` on `target` against the local policy and the agent rules.
 *
 * Inside an executor request the executor has already judged the command with the caller's real
 * principal and policy (services/serve/policy.ts), so nothing is judged twice. A human owner of a
 * local-file config with no policy is not asked: with no policy document an owner may run every command
 * (`MISSING_POLICY_DEFAULT`), so the answer is `allow` without resolving the target.
 */
async function enforceLocal(
  commandPath: string,
  entry: ContractCommand | undefined,
  target: TargetRef,
  params: Record<string, unknown> | undefined,
  recovery: SessionRecovery = 'none'
): Promise<LocalJudgement | UnjudgedRun | null> {
  if (currentRequestContext() !== undefined) return null;
  const judgement = await localJudgement(recovery, commandPath);
  if (judgement === null || isUnjudged(judgement)) return judgement;
  const { principal, policy } = judgement;
  if (principal.kind === 'human' && policy === null) return judgement;
  const command = decisionCommandOf(commandPath, entry, params);
  await judge({ principal, command, target, policy });
  return judgement;
}

// ─── The approval tap (PLAN-cli-approval-tap D3, D4) ─────────────────────────

/**
 * The tap verdict of a run the policy already allowed: `needs_tap` when the account server asks this device for
 * approval taps and the run is gated (a destructive, delete, secret-reveal, key-change or
 * machine-secret run that is not a preview), `allow` otherwise.
 */
export type TapVerdict = { verdict: 'allow' } | { verdict: 'needs_tap'; reasons: GateReason[] };

export function tapVerdict(entry: GatedEntry, run: GatedRun, tapRequired: boolean): TapVerdict {
  if (!tapRequired) return { verdict: 'allow' };
  const reasons = gateReasons(entry, run);
  return reasons.length === 0 ? { verdict: 'allow' } : { verdict: 'needs_tap', reasons };
}

/** The receipt this invocation's tap redeemed, which a sealed run carries as its approval; null before one. */
let tapReceipt: TapReceipt | null = null;

export function currentTapReceipt(): TapReceipt | null {
  return tapReceipt;
}

/**
 * The step key of the active config: its newest content key, unwrapped under this device's enrolled CEK. A split
 * enrollment (D8) opens that key only with the PRF half a tap delivers, so its step key is cached beside the device
 * half (services/approval/device-half-store.ts) and read first, at the content-key version the store names now; a
 * cache for another version is no cache, and the key is opened, which fails closed with RemotePrfRequiredError when
 * no half is held. Each opening of a split enrollment's key writes the step key it derived back to the cache.
 */
async function activeStepKey(): Promise<StepKey> {
  const { remote, adapter } = await openActiveRemote();
  const storage = getSecureStorage();
  const device = deviceHalfOf(await storage.get(remote.storageKeyId));
  try {
    if (device) {
      const version = await adapter.configKeyVersion();
      const cached =
        version === undefined
          ? undefined
          : await loadStepKey(storage, remote.storageKeyId, device, {
              configId: remote.configId,
              configKeyVersion: version,
            });
      if (cached) return cached;
    }
    const store = await activeSliceStore();
    const stepKey = await sliceStepKey(store, await adapter.unwrapCek());
    if (device) await storeStepKey(storage, remote.storageKeyId, device, stepKey);
    return stepKey;
  } finally {
    device?.fill(0);
  }
}

/**
 * The tap seam of a run under the enrollment `storageKeyId`. A split enrollment (its slot a tagged device half)
 * also gets a fresh PRF seal, so the approve page can send its PRF half back with the receipt.
 */
export async function defaultTapDeps(storageKeyId: string): Promise<TapDeps> {
  const slot = await getSecureStorage().get(storageKeyId);
  return {
    server: accountActionRequestServer(),
    write: (line) => writeStderr(`${line}\n`),
    sleep: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
    now: () => Date.now(),
    // AP17: the fingerprint key derives from the content key of the config this device holds in config storage,
    // unwrapped under its enrolled CEK; a device without one cannot raise, so the tap fails closed.
    stepKey: activeStepKey,
    ...(isDeviceHalfSlot(slot) ? { prfSeal: await newTapPrfSeal(storageKeyId) } : {}),
  };
}

/** The seam the tap flow runs through; tests replace it. */
let tapDeps: (storageKeyId: string) => TapDeps | Promise<TapDeps> = defaultTapDeps;

/** Replace the tap seam (tests); answers the previous one. */
export function setTapDeps(
  next: (storageKeyId: string) => TapDeps | Promise<TapDeps>
): (storageKeyId: string) => TapDeps | Promise<TapDeps> {
  const previous = tapDeps;
  tapDeps = next;
  return previous;
}

/** Whether somebody can read the link of an approval (utils/relayed-ask.ts asks it too). */
export const isPersonAtTerminal = (): boolean => personAtTerminal();

/** Whether somebody can read the link: one of the two streams a person looks at or types into is a terminal. */
let personAtTerminal = (): boolean => process.stdin.isTTY === true || process.stderr.isTTY === true;

/** Replace the look at the terminal (tests); answers the previous one. */
export function setPersonAtTerminal(next: () => boolean): () => boolean {
  const previous = personAtTerminal;
  personAtTerminal = next;
  return previous;
}

/** An unjudged recovery run passes when it is not gated or no tap is owed; otherwise it is refused (fail closed). */
async function refuseOwedTap(
  judgement: UnjudgedRun,
  entry: ContractCommand | undefined,
  run: GatedRun
): Promise<null> {
  if (!entry || gateReasons(entry, run).length === 0 || !(await tapOwed(judgement))) return null;
  const error = judgement.error;
  throw new CliExitError(
    ERROR_CODES.PERMISSION_DENIED,
    t('errors.approval.tapUnavailable', {
      command: entry.pathKey,
      error: error instanceof Error ? error.message : String(error),
    }),
    { details: ['APPROVAL_TAP_UNAVAILABLE'] }
  );
}

/** Whether the account server asks for this command itself, bound to the request it gets (services/account/delete-approval.ts). */
async function isAskedByAccount(entry: ContractCommand): Promise<boolean> {
  if (!ACCOUNT_ASKS_PASSKEY.has(entry.pathKey)) return false;
  const { accountAsksForDeletes } = await import('../services/account/delete-approval.js');
  return accountAsksForDeletes();
}

/**
 * Turn a `needs_tap` verdict into the tap: raise, print the approve URL and match code, poll, and keep the
 * checked receipt for the run. A decline, an expiry or a receipt for another command throws before the action
 * runs; a run that is not gated, or a device the server asks no tap of, raises nothing. A gated recovery run whose
 * session failed while a tap may be owed is refused (fail closed): its request could not be raised.
 */
export async function enforceTap(
  judgement: LocalJudgement | UnjudgedRun | null,
  entry: ContractCommand | undefined,
  run: GatedRun
): Promise<TapReceipt | null> {
  const owed = await owedTapOf(judgement, entry, run);
  return owed ? owed.ask() : null;
}

/** An approval that the account server wants before a run. */
interface OwedTap {
  ask: () => Promise<TapReceipt | null>;
  /** The device gets a part of its key back with this approval, so nothing can be sent before it. */
  bringsKey: boolean;
}

/** The approval that {@link enforceTap} asks for, without asking yet; null where none is owed, and a refusal where none can be given. */
async function owedTapOf(
  judgement: LocalJudgement | UnjudgedRun | null,
  entry: ContractCommand | undefined,
  run: GatedRun
): Promise<OwedTap | null> {
  if (!entry || tapVerdict(entry, run, true).verdict === 'allow') return null;
  if (isUnjudged(judgement)) {
    return (await isAskedByAccount(entry)) ? null : refuseOwedTap(judgement, entry, run);
  }
  if (!judgement?.tap || (await isAskedByAccount(entry))) return null;
  // A script has nobody to answer: it is told at once, and not after the ten minutes that a request stands open.
  if (!personAtTerminal()) {
    throw new CliExitError(
      ERROR_CODES.PERMISSION_DENIED,
      t('errors.approval.noTerminal', { command: entry.pathKey }),
      { details: ['APPROVAL_NO_TERMINAL'] }
    );
  }
  const deviceLabel = hostname();
  const id = judgement.tap.requesterId;
  const deps = await tapDeps(id);
  const requester = { kind: 'cli' as const, id, label: deviceLabel, deviceLabel };
  const ask = async () => {
    tapReceipt = await requestTap({ entry, run, requester }, deps);
    return tapReceipt;
  };
  return { ask, bringsKey: deps.prfSeal !== undefined };
}

/** A positional or flag value as the name it carries, or undefined. */
function refValue(value: unknown): string | undefined {
  return typeof value === 'string' && value.length > 0 ? value : undefined;
}

/** The bound value of a positional or option named by the contract, or undefined. */
function boundValue(bag: Record<string, unknown>, name: string | null): string | undefined {
  return name ? refValue(bag[name]) : undefined;
}

/**
 * The repo a creating command makes: the `nameOption` value when the command has one and it is set
 * (`backup restore --as`), else the name inside the `namePositional` value, which is a plain name
 * for `repo create` and an artifact ref (`repo[:tag][@place]`) for `backup restore`. An
 * unparseable ref stays whole, so the verdict still sees a named target, and an unbound command
 * returns undefined, which `decide` counts as grand (fail closed). The one rule for the CLI
 * refusal path; the AI tool path (`callTargetRef`) carries its own copy to be pointed here.
 */
export function createdNameOf(
  createsGrand: CreatedNameBinding,
  positionals: Record<string, unknown>,
  params: Record<string, unknown>
): string | undefined {
  const renamed = boundValue(params, createsGrand.nameOption ?? null);
  if (renamed) return renamed;
  const named = boundValue(positionals, createsGrand.namePositional);
  if (named === undefined || createsGrand.nameOption === undefined) return named;
  try {
    return parseRef(named).name;
  } catch {
    return named;
  }
}

/** A cluster or datastore command with its arguments, so that the machines it reaches can be looked up. */
function clusterOpOf(
  entry: ContractCommand,
  params: Record<string, unknown>,
  positionals: Record<string, unknown>
): Pick<TargetRef, 'clusterOp'> {
  const { pathKey } = entry;
  return isClusterLifecycleCommand(decisionCommandOf(pathKey, entry, params))
    ? { clusterOp: { pathKey, params, positionals } }
    : {};
}

/** Positional kinds that name the subject a cluster opt-in must cover. */
const SUBJECT_KINDS: ReadonlySet<string> = new Set(['cluster', 'datastore-ref']);

/**
 * The repo ref, machine and cluster subject an action names, through the contract's positional or
 * flag bindings. A command that makes a new repo (`createsGrand`) names it by its own positional,
 * and its `--datastore` value carries the ops-VM test when no machine is named. A command that
 * names no repo leaves the ref absent, and `decide` counts an absent repo as grand (fail closed).
 */
function targetOf(entry: ContractCommand, actionCommand: Command): TargetRef {
  const params = paramsFromCommand(entry, actionCommand);
  const positionals = positionalsFromCommand(entry, actionCommand);
  const ref =
    boundValue(positionals, entry.repoPositional) ??
    boundValue(params, entry.repoOption) ??
    (entry.createsGrand ? createdNameOf(entry.createsGrand, positionals, params) : undefined);
  const machine =
    boundValue(positionals, entry.machinePositional) ?? boundValue(params, entry.machineOption);
  const subjectPositional = entry.positionals.find((p) => SUBJECT_KINDS.has(p.kind));
  const subject = subjectPositional ? refValue(positionals[subjectPositional.name]) : undefined;
  const datastore = entry.createsGrand ? boundValue(params, 'datastore') : undefined;
  return {
    ...(ref ? { ref } : {}),
    ...(machine ? { machine } : {}),
    // Read from the command line itself: a contract that does not know the option yet would answer that there is none.
    ...destinationOf(entry.pathKey, actionCommand.opts()),
    ...(subject ? { subject } : {}),
    ...(datastore ? { datastore } : {}),
    ...clusterOpOf(entry, params, positionals),
    ...(actsOnAccount(entry.pathKey, params) ? { onAccount: true } : {}),
  };
}

/**
 * The CLI's one enforcement point (agent/plans/PLAN-rmcp-decide.md Design 3), called by the root
 * `preAction` hook for every command before its action runs. The target is read off the parsed
 * arguments through the contract bindings; a command on `ACTION_RESOLVED_TARGETS` is left to its
 * action, which calls `enforceResolvedTarget` once it holds the target.
 *
 * @throws CliExitError carrying the decision code for any verdict but `allow`
 */
export async function enforceRootCommand(
  commandPath: string,
  entry: ContractCommand | undefined,
  actionCommand: Command
): Promise<void> {
  const recovery = sessionRecoveryOf(commandPath, actionCommand);
  const target = entry ? targetOf(entry, actionCommand) : {};
  const run = entry
    ? {
        params: paramsFromCommand(entry, actionCommand),
        positionals: positionalsFromCommand(entry, actionCommand),
      }
    : { params: {} };
  if (ACTION_RESOLVED_TARGETS.has(commandPath)) {
    // The action judges its own target; the tap is asked here, while the parsed arguments are in hand.
    if (currentRequestContext() !== undefined || !entry || gateReasons(entry, run).length === 0) {
      return;
    }
    await enforceTap(await localJudgement(recovery, commandPath), entry, run);
    return;
  }
  const judgement = await enforceLocal(commandPath, entry, target, entry && run.params, recovery);
  await enforceTap(judgement, entry, run);
}

/**
 * The decision for a command on `ACTION_RESOLVED_TARGETS`, called by its action with the target it
 * resolved. Any other command is judged by the root hook, so a call for one is a programming error.
 *
 * @throws CliExitError carrying the decision code for any verdict but `allow`
 */
export async function enforceResolvedTarget(commandPath: string, target: TargetRef): Promise<void> {
  const listed = ACTION_RESOLVED_TARGETS.get(commandPath);
  if (!listed) {
    throw new Error(
      `"rdc ${commandPath}" is judged by the root hook; only a command on ACTION_RESOLVED_TARGETS judges its own target.`
    );
  }
  const policyPath = listed.judgedAs ?? commandPath;
  // The action hands over its target and not its options, so the run is judged as one whose options nobody saw.
  await enforceLocal(policyPath, getCommand(policyPath), target, undefined);
}

/**
 * The client half of a command sent through `--proxy`: the agent rules and the approval tap, judged on this side of
 * the wire before the request leaves (agent/plans/PLAN-rmcp-decide.md D22, PLAN-cli-approval-tap D4).
 *
 * The executor sees the caller's account, never whether an agent typed the command, so it cannot
 * ask for the opt-in a human set; this step does, before the request leaves. The decision is
 * `decide`'s, through `enforce`, with the ceiling left open (no policy, owner): the executor
 * judges the real policy with the real principal, so this step adds only the agent rules. The
 * target resolves through the one resolver against the local config; a proxy client usually holds
 * none, so the ref is `unresolved` and counts as grand, and a command that names no repo is judged
 * as one that lands on a grand. A human caller skips the agent rules.
 *
 * Then, for a human or an agent alike, a gated run owes its tap exactly as a local run does (`owedTapOf`): the
 * session of the active remote config says whether the account server asks this device for taps. The tap of a person is left to
 * the client (proxy-approval.ts), so that one approval serves the account server's rule and the executor alike. An agent's
 * run is asked for here, since the executor redeems nothing for it, and so is one whose tap brings back a key. Only a gated run opens the session, so an ungated proxied run costs
 * nothing new; a gated run whose session cannot be opened is refused with the session error (fail closed).
 *
 * @throws CliExitError carrying the decision code for any verdict but `allow`, or a tap refusal
 */
export async function enforceProxiedAgentCommand(
  commandPath: string,
  entry: ContractCommand,
  actionCommand: Command
): Promise<ProxyGate | undefined> {
  const target = targetOf(entry, actionCommand);
  const run = {
    params: paramsFromCommand(entry, actionCommand),
    positionals: positionalsFromCommand(entry, actionCommand),
  };
  if (isAgentEnvironment()) {
    await judge({
      principal: { kind: 'agent', userEmail: '', orgRole: 'owner' },
      command: decisionCommandOf(commandPath, entry, run.params),
      target,
      policy: null,
    });
  }
  const reasons = gateReasons(entry, run);
  if (reasons.length === 0) return undefined;
  const recovery = sessionRecoveryOf(commandPath, actionCommand);
  const owed = await owedTapOf(await localJudgement(recovery, commandPath), entry, run);
  if (!owed) return undefined;
  if (isAgentEnvironment() || owed.bringsKey) {
    await owed.ask();
    return undefined;
  }
  const { takesApp } = await import('../services/serve/approval-watch.js');
  const needsPass = approvalTierOf(entry, run) === 'tap' && !takesApp(entry);
  // A command that asks a question is sent twice, and this approval is for both.
  let asked: ReturnType<OwedTap['ask']> | undefined;
  const askHere = () => {
    asked ??= owed.ask();
    return asked;
  };
  return { reasons, askHere, needsPass };
}

/**
 * Validate that a sync --remote path doesn't escape the repository boundary.
 * Rejects absolute paths and path traversal sequences.
 */
export function validateRemotePath(remotePath: string): void {
  if (remotePath.startsWith('/')) {
    throw new ValidationError(t('errors.sync.absolutePathBlocked'));
  }
  const normalized = path.posix.normalize(remotePath);
  if (normalized.startsWith('..')) {
    throw new ValidationError(t('errors.sync.pathTraversalBlocked'));
  }
}
