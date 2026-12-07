/**
 * State-bound approvals (GR25 of PLAN-sma-guardrails, Design 12): an approval covers the target as
 * it was when the card was asked. The guard records a digest of the resolved target's state when a
 * call is first seen, before policy and before any hold (the sighting, through the turn ledger's
 * `onCallSighted`), and at execution, after the mode's hold and its grant, it reads the state again.
 * When the digest moved, the call does not run: it is held with the new facts, so the user is asked
 * again on a fresh card, and the new state becomes the one the next approval covers.
 *
 * The digest covers what the config says of the target: whether it exists, its GUID (a repo deleted
 * and created again under the same name is another repo), original or fork, and its machine; for a
 * machine target, whether the machine is still in the config. Whether a repo runs is read through a
 * {@link RunStateReader}; the registered guard has no live source for it yet and reads `unknown`.
 *
 * A sighting is bound like the grant it guards: to the principal and the hash of the exact argv
 * (approvals.ts `argvHashOf`), not to the tool call id, so a model that asks again under a new id
 * after the approval still meets the state the approval saw. The first sighting since the last run
 * of that argv is the one compared; a sighting that is missing (expired, or dropped at the bound)
 * holds the call with the current facts rather than letting it through. RAM only.
 */

import { createHash } from 'node:crypto';
import { machineOfPlacement } from '@rediacc/shared/config-schema';
import { grandTagsOf, resolveRepoKey } from '../../config/config-resources-resolve.js';
import { flattenRepositories } from '../../config/resource-state.js';
import { APPROVAL_TTL_MS, argvHashOf } from '../approvals.js';
import { changesState, onCallSighted } from './ledger.js';
import type { GuardCall, GuardModule, GuardStop } from './pipeline.js';

/** The code of a call whose target changed since its approval was asked; nothing ran. */
export const AI_STATE_MOVED = 'AI_STATE_MOVED';

/** How long a sighting waits: a pending approval's life plus its grant's. */
export const SIGHTING_TTL_MS = 2 * APPROVAL_TTL_MS;

/** Sightings kept at once; the oldest is dropped first. */
const SIGHTINGS_MAX = 10_000;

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
  const fork = !!record.grandGuid && record.grandGuid !== record.repositoryGuid;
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

interface Sighting {
  digest: string;
  state: TargetState;
  expiresAtMs: number;
}

/** Every guard instance's sightings, so a test can start from none. */
const stores = new Set<Map<string, Sighting>>();

/** Forget every sighting (tests). */
export function clearStateSightings(): void {
  for (const store of stores) store.clear();
}

/**
 * The `state-digest` slot for a run-state reader, with its own sighting store: it records each
 * state-changing call's first sighting and compares at execution.
 */
export function stateDigestGuard(readRun: RunStateReader = UNKNOWN_RUN_STATE): GuardModule {
  const sightings = new Map<string, Sighting>();
  stores.add(sightings);
  const keyOf = (call: GuardCall): string =>
    [call.principal.orgId, call.principal.userId, argvHashOf(call.command)].join('\u0000');
  const live = (call: GuardCall): Sighting | undefined => {
    const key = keyOf(call);
    const found = sightings.get(key);
    if (found && found.expiresAtMs <= call.facts.now()) {
      sightings.delete(key);
      return undefined;
    }
    return found;
  };
  const record = (call: GuardCall, state: TargetState): void => {
    const key = keyOf(call);
    sightings.delete(key);
    sightings.set(key, {
      digest: stateDigestOf(state),
      state,
      expiresAtMs: call.facts.now() + SIGHTING_TTL_MS,
    });
    for (const oldest of sightings.keys()) {
      if (sightings.size <= SIGHTINGS_MAX) break;
      sightings.delete(oldest);
    }
  };

  onCallSighted(async (call) => {
    if (!changesState(call) || live(call)) return;
    const state = await targetStateOf(call, readRun);
    if (state) record(call, state);
  });

  return {
    slot: 'state-digest',
    async check(call): Promise<GuardStop | null> {
      if (!changesState(call)) return null;
      const now = await targetStateOf(call, readRun);
      if (now === null) return null;
      const seen = live(call);
      if (seen && seen.digest === stateDigestOf(now)) {
        sightings.delete(keyOf(call));
        return null;
      }
      record(call, now);
      const before = seen
        ? `When the approval was asked, ${told(seen.state)}.`
        : 'The executor holds no record of the state the approval saw.';
      return {
        verdict: 'held',
        code: AI_STATE_MOVED,
        reason: `The target changed since this call was approved, so it did not run. ${before} Now ${told(now)}. The user approves again with these facts.`,
      };
    },
  };
}

/** The `state-digest` slot (Design 1) as registry.ts places it. */
export const stateDigest: GuardModule = stateDigestGuard();
