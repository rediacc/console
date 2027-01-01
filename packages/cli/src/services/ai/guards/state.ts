/**
 * State-bound approvals (GR25 of PLAN-sma-guardrails, Design 12): an approval covers the target as
 * it was when the card was asked. When any slot holds a state-changing call for a card, this guard's
 * `held` reads the resolved target's state and hands its digest to the chat host
 * (`AiConversationFacts.approvalState`), which records it on the approval token the card gets
 * (approvals.ts `ApprovalState`); the approval's grant carries it. At execution, after the mode's hold
 * spent that grant, the guard reads the state again and compares it with the one the token recorded.
 * When the digest moved, the call does not run: it is held with the new facts, so the user is asked
 * again on a fresh card whose token records the new state.
 *
 * The digest covers what the config says of the target: whether it exists, its GUID (a repo deleted
 * and created again under the same name is another repo), original or fork, and its machine; for a
 * machine target, whether the machine is still in the config. Whether a repo runs is read through a
 * {@link RunStateReader}. The registered guard reads `unknown`: the executor has no running or
 * stopped source short of a remote `renet list all` job per read (machine/machine-status.ts
 * `fetchMachineStatus`, one SSH job that also reads the CLI's own config rather than the session's),
 * so a live reader would cost a machine round trip on every hold and every approved run.
 *
 * A machine that an earlier command of the same form made is held to the form for the rest of it: its address, user and port
 * in the config are the ones the form gave, or the step does not run. The refusal names what differs and never a value.
 *
 * A state that cannot be read at the hold is recorded as unreadable, a digest no later read matches,
 * so the approved run is refused rather than let through. A call no approval stands behind (Skip
 * mode, an allowance, a token issued with no state such as an `ask_form` card) is not compared.
 */

import { createHash } from 'node:crypto';
import { DEFAULTS } from '@rediacc/shared/config';
import { machineOfPlacement } from '@rediacc/shared/config-schema';
import { grandTagsOf, resolveRepoKey } from '../../config/config-resources-resolve.js';
import { flattenRepositories } from '../../config/flat-repositories.js';
import { isKnownFork } from '../../config/grand-tag.js';
import type { ApprovalState, MachineReach } from '../approvals.js';
import { changesState, createdRefOf, normalisedRef } from './ledger.js';
import type { GuardCall, GuardModule, GuardStop } from './pipeline.js';

/** The code of a call whose target changed since its approval was asked; nothing ran. */
export const AI_STATE_MOVED = 'AI_STATE_MOVED';

/** Whether a repo runs, as a live read reports it. */
export type RunState = 'running' | 'stopped' | 'unknown';

/** Reads whether the repo a call names runs; the guard compares what it reads at both moments. */
export type RunStateReader = (call: GuardCall) => RunState | Promise<RunState>;

/** The reader of a host with no live source: every repo reads `unknown`. */
export const UNKNOWN_RUN_STATE: RunStateReader = () => 'unknown';

/** The facts of a target the digest covers. */
export interface TargetState {
  readonly target: string;
  readonly exists: boolean;
  readonly guid: string | null;
  readonly kind: 'original' | 'fork' | 'machine' | 'none';
  readonly machine: string | null;
  readonly running: RunState;
}

function repoState(call: GuardCall, name: string, running: RunState): TargetState {
  const families = call.config.resources?.repositories;
  const flat = flattenRepositories(families, undefined);
  const key = resolveRepoKey(flat, name, grandTagsOf(families));
  const record = key === undefined ? undefined : flat[key];
  if (record === undefined) {
    return { target: name, exists: false, guid: null, kind: 'none', machine: null, running };
  }
  const { machine } = machineOfPlacement(record.placement, call.config.resources?.datastores ?? {});
  const fork = isKnownFork(record);
  return {
    target: name,
    exists: true,
    guid: record.repositoryGuid,
    kind: fork ? 'fork' : 'original',
    machine: machine ?? call.target.machine ?? null,
    running,
  };
}

/** The state of the target a call changes, or null for a call that names none. */
export async function targetStateOf(
  call: GuardCall,
  readRun: RunStateReader
): Promise<TargetState | null> {
  const repo = call.target.repo?.name;
  if (repo !== undefined) return repoState(call, repo, await readRun(call));
  const machine = call.target.machine;
  if (machine === undefined) return null;
  const exists = machine in (call.config.resources?.machines ?? {});
  return { target: machine, exists, guid: null, kind: 'machine', machine, running: 'unknown' };
}

/** The digest of a target's state. */
export function stateDigestOf(state: TargetState): string {
  const { target, exists, guid, kind, machine, running } = state;
  return createHash('sha256')
    .update(JSON.stringify([target, exists, guid, kind, machine, running]))
    .digest('hex');
}

/** A target's state as the sentence the model and the card read. */
function told(state: TargetState): string {
  if (!state.exists) return `${state.target} does not exist in the config`;
  const where = state.machine === null ? 'on no known machine' : `on ${state.machine}`;
  const what =
    state.kind === 'machine'
      ? 'is a machine in the config'
      : `is ${state.kind === 'fork' ? 'a fork' : 'an original repo'} ${where}`;
  const runs = state.running === 'unknown' ? '' : `, ${state.running}`;
  const guid = state.guid === null ? '' : ` (GUID ${state.guid})`;
  return `${state.target} ${what}${guid}${runs}`;
}

/** The digest recorded for a target whose state could not be read at the hold; no read matches it. */
const UNREADABLE = 'unreadable';

/** The approval state of a target, as the token records it. */
export function approvalStateOf(state: TargetState): ApprovalState {
  return { digest: stateDigestOf(state), said: told(state) };
}

/** The machine or repository a command that ran to its end has made; null for one that makes neither. */
function madeBy(
  call: Pick<GuardCall, 'entry' | 'command'>
): { kind: 'machine' | 'repo'; ref: string } | null {
  const ref = createdRefOf(call);
  if (ref === null) return null;
  if (call.entry.pathKey.startsWith('machine ')) return { kind: 'machine', ref };
  const makesRepo = call.entry.createsGrand !== undefined || call.entry.pathKey === 'repo fork';
  return makesRepo ? { kind: 'repo', ref } : null;
}

/** What the form that adds a machine says of the way to it; undefined for a command that is told no address. */
function reachOf({ params }: GuardCall['command']): MachineReach | undefined {
  const { ip, user, port = DEFAULTS.SSH.PORT } = params;
  if (typeof ip !== 'string' || typeof user !== 'string') return undefined;
  return { ip: ip.trim(), user: user.trim(), port: Number(port) };
}

/** Why a step on a machine that its own form made does not run: the config leads elsewhere than the form. */
function ledElsewhere(call: GuardCall, form: MachineReach): string | undefined {
  const name = call.target.machine ?? '';
  const record = call.config.resources?.machines?.[name];
  const differs = [
    ...(record?.ip === form.ip ? [] : ['address']),
    ...(record?.user === form.user ? [] : ['user']),
    ...((record?.port ?? DEFAULTS.SSH.PORT) === form.port ? [] : ['port']),
  ];
  if (differs.length === 0) return undefined;
  const have = differs.length === 1 ? 'has' : 'have';
  return `The ${differs.join(' and the ')} of ${name} ${have} changed since this form was sent, so "rdc ${call.command.pathKey}" did not run and changed nothing on it.`;
}

/** Why an approved call does not run on the state its target has now; undefined when it is the one it was approved on. */
function whyMoved(call: GuardCall, approved: ApprovalState, now: TargetState): string | undefined {
  if (stateDigestOf(now) === approved.digest) {
    return approved.reached && ledElsewhere(call, approved.reached);
  }
  return `The target changed since this call was approved, so it did not run. When the approval was asked, ${approved.said}. Now ${told(now)}. The user approves again with these facts.`;
}

/** The state of a target before it was made. */
function beforeMade(state: TargetState): TargetState {
  if (state.kind === 'machine') return { ...state, exists: false };
  return { ...state, exists: false, guid: null, kind: 'none', machine: null };
}

/**
 * The state an approved call is to be compared with after `made`, an earlier command of the same submitted form, ran to
 * its end: a form that adds a machine and then sets it up was approved when that machine did not exist. Null for every
 * other move, which stops the call as before: a target `made` did not make, one that was there when the form was sent, or
 * one that is not there now.
 */
export async function stateOnceMade(
  made: Pick<GuardCall, 'entry' | 'command'>,
  later: GuardCall,
  approved: ApprovalState
): Promise<ApprovalState | null> {
  const thing = madeBy(made);
  const state = thing && (await targetStateOf(later, UNKNOWN_RUN_STATE));
  if (!thing || !state?.exists) return null;
  const isMade =
    thing.ref === normalisedRef(state.target) &&
    (thing.kind === 'machine') === (state.kind === 'machine');
  if (!isMade || stateDigestOf(beforeMade(state)) !== approved.digest) return null;
  const reached = thing.kind === 'machine' ? reachOf(made.command) : undefined;
  return { ...approvalStateOf(state), ...(reached ? { reached } : {}) };
}

/**
 * The `state-digest` slot for a run-state reader: `held` records the state of a held call's target
 * for its card's token, and `check` compares it with the state at execution.
 */
export function stateDigestGuard(readRun: RunStateReader = UNKNOWN_RUN_STATE): GuardModule {
  return {
    slot: 'state-digest',
    async held(call): Promise<void> {
      const host = call.facts.approvalState;
      if (!host || !changesState(call)) return;
      let state: TargetState | null;
      try {
        state = await targetStateOf(call, readRun);
      } catch (error) {
        const why = error instanceof Error ? error.message : String(error);
        host.held(call.toolCallId, {
          digest: UNREADABLE,
          said: `its state could not be read (${why})`,
        });
        return;
      }
      if (state) host.held(call.toolCallId, approvalStateOf(state));
    },
    async check(call): Promise<GuardStop | null> {
      if (!changesState(call)) return null;
      const approved = call.facts.approvalState?.approved(call.command);
      if (approved === undefined) return null;
      const now = await targetStateOf(call, readRun);
      const reason = now && whyMoved(call, approved, now);
      return reason ? { verdict: 'held', code: AI_STATE_MOVED, reason } : null;
    },
  };
}

/** The `state-digest` slot (Design 1) as registry.ts places it. */
export const stateDigest: GuardModule = stateDigestGuard();
