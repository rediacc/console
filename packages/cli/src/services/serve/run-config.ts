/**
 * The config a request runs against (PLAN-config-unlock-security Design E4), shared by the command,
 * job and AI routes so they cannot disagree on when a slice is required.
 */

import type { ContractCommand } from '@rediacc/shared/cli-contract';
import type { CommandRequest } from '@rediacc/shared/cli-contract/wire';
import type { RdcConfig } from '@rediacc/shared/config-schema';
import { missingSlicePointers } from '@rediacc/shared/config-slices';
import type { ServeDeps } from './deps.js';
import { sealedContextOf } from './sealed-channel.js';
import { type SessionPrincipal, SliceRequiredError } from './sessions.js';
import { attachSharedConfig, SliceMissingLeafError, sliceRecorderOf } from './sliced-config.js';

const SLICE_NO_SESSION =
  'A request that carries a config slice names its session in X-Config-Session; none was sent.';

/**
 * The config a command runs against: cut to the slice the client sealed beside it
 * (PLAN-config-unlock-security E4, E12), else the session config. A sealed session holds no key, so
 * a request on one that carries no slice is refused (SliceRequiredError), and a slice that does not
 * carry a resource the request names is refused naming it (SliceMissingLeafError), before anything
 * runs (container tier; a daemon reads its enrolled config file). An agent grant's principal always
 * runs on its own grant config.
 */
export async function runConfig(
  deps: ServeDeps,
  request: Request,
  principal: SessionPrincipal,
  configSessionId: string | undefined,
  run?: { entry: ContractCommand; request: CommandRequest }
): Promise<RdcConfig> {
  if (principal.agentGrantId) return deps.loadConfig(principal, configSessionId);
  const slice = sealedContextOf(request)?.slice;
  // A slice with no session to open it under must not fall through to the session config: the run
  // would get the whole document and its writes would push, which a sliced run never does.
  if (slice && deps.loadSlicedConfig && !configSessionId)
    throw new SliceRequiredError(SLICE_NO_SESSION);
  if (slice && configSessionId && deps.loadSlicedConfig) {
    const config = await deps.loadSlicedConfig(principal, configSessionId, slice);
    if (run) assertSliceCovers(config, run);
    return config;
  }
  // The container tier opens slices; a daemon reads its enrolled config file whatever the session.
  if (deps.loadSlicedConfig && deps.sessions.isSealed(configSessionId)) {
    throw new SliceRequiredError();
  }
  return deps.loadConfig(principal, configSessionId);
}

/** Refuse a sliced run whose slice does not carry a resource its request names. */
function assertSliceCovers(
  config: RdcConfig,
  run: { entry: ContractCommand; request: CommandRequest }
): void {
  const carried = sliceRecorderOf(config)?.pointers;
  if (!carried) return;
  const missing = missingSlicePointers(run.entry, run.request, carried);
  if (missing.length > 0) throw new SliceMissingLeafError(run.request.pathKey, missing);
}

/**
 * The `ai` profiles of the org's shared config beside a team config's run, as the client sealed
 * them (`sharedSlice`), or undefined when the request carries none.
 */
export function sharedSliceConfig(
  deps: ServeDeps,
  request: Request,
  principal: SessionPrincipal,
  configSessionId: string | undefined
): Promise<RdcConfig> | undefined {
  const shared = sealedContextOf(request)?.sharedSlice;
  if (!shared || !configSessionId || !deps.loadSlicedConfig || principal.agentGrantId) {
    return undefined;
  }
  return deps.loadSlicedConfig({ ...principal, teamId: null }, configSessionId, shared);
}

/** The config an AI request runs on: its run config, with the shared config's AI profiles sealed beside it attached. */
export async function aiConfig(
  deps: ServeDeps,
  request: Request,
  principal: SessionPrincipal,
  configSessionId: string | undefined
): Promise<RdcConfig> {
  const config = await runConfig(deps, request, principal, configSessionId);
  const shared = sharedSliceConfig(deps, request, principal, configSessionId);
  if (shared !== undefined) attachSharedConfig(config, await shared);
  return config;
}
