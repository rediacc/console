/** The config that a request runs against, and a read of a job that a run handed back, which goes on the same config. */

import type { RdcConfig } from '@rediacc/shared/config-schema';
import {
  createOutputState,
  createRequestConfigScope,
  runInRequestContext,
} from '../core/request-context.js';
import type { AuthVerifier } from './auth.js';
import type { ServeDeps } from './deps.js';
import { pollJobStatus } from './job-routes.js';
import type { JobFollow } from './run-index.js';
import { currentRunConfig, sliceRecorderOf } from './sliced-config.js';

/**
 * The config a command must run against in place of the disk, if any.
 *
 * The container tier's config exists only as the plaintext it decrypted for
 * the session, so the dispatched command must be handed it. A daemon's loader
 * reads its enrolled config file, which the dispatched command reads too, and
 * whose writes must land on disk, so it gets none.
 */
export function requestScopedConfig(deps: ServeDeps, config: RdcConfig): RdcConfig | undefined {
  return deps.mode === 'container' ? config : undefined;
}

/**
 * Run `fn` under a request-scoped config when there is one. The scope carries
 * the writeback bound to the loader's config (createRequestConfigScope), so a
 * job route's settle steps (a failed create's rollback, an identity refresh)
 * push their config writes exactly as a dispatched command does.
 */
export function withRequestConfig<T>(
  config: RdcConfig | undefined,
  fn: () => Promise<T>
): Promise<T> {
  if (!config) return fn();
  return runInRequestContext(
    {
      output: createOutputState(),
      stdout: [],
      stderr: [],
      config: createRequestConfigScope(config),
    },
    fn
  );
}

/**
 * One read of a handed-back job for the run index (run-index.ts JobFollow). A run on a slice reads
 * on its own document (`runConfig`, the slice it was sealed); any other run loads the session config.
 */
export async function followHandedBackJob(
  deps: ServeDeps,
  principal: Awaited<ReturnType<AuthVerifier['verify']>>,
  configSessionId: string | undefined,
  jobId: string,
  machine: string | undefined,
  runConfig?: RdcConfig
): Promise<JobFollow> {
  if (!machine) return 'unfollowable';
  const config = await followConfig(deps, principal, configSessionId, runConfig).catch(
    () => undefined
  );
  if (!config) return 'unfollowable';
  const { state, exitCode } = await withRequestConfig(requestScopedConfig(deps, config), () =>
    pollJobStatus(machine, jobId)
  );
  if (state === 'succeeded' || state === 'failed' || state === 'cancelled') {
    return { state, ...(exitCode === undefined ? {} : { exitCode }) };
  }
  return { state: 'running' };
}

/** The config such a read goes on; undefined, or an error, where there is none that it can use. */
async function followConfig(
  deps: ServeDeps,
  principal: Parameters<typeof followHandedBackJob>[1],
  configSessionId: string | undefined,
  runConfig: RdcConfig | undefined
): Promise<RdcConfig | undefined> {
  if (configSessionId) deps.sessions.sessionForExec(principal, configSessionId);
  if (runConfig && sliceRecorderOf(runConfig)) return currentRunConfig(runConfig);
  if (deps.loadSlicedConfig && deps.sessions.isSealed(configSessionId)) return undefined;
  return await deps.loadConfig(principal, configSessionId);
}
