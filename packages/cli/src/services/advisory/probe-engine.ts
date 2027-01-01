/**
 * The CLI's door to the deterministic exposure check (PLAN-ai-security-fixes-mobile Design F8). The
 * engine itself lives in @rediacc/shared/advisory (probe-engine.ts) so the account server's root draft
 * preview judges with the same code; here `checkRepository` takes only a `VerifiedAdvisory`, so no
 * probe spec runs on a machine without a signature check first (trust.ts).
 */
import {
  type ContainerRuntime,
  type ContainerVerdict,
  checkRepository as checkRepositoryWith,
} from '@rediacc/shared/advisory';
import type { VerifiedAdvisory } from './trust.js';

export {
  ABSENT_MARKER,
  type ContainerDetails,
  type ContainerRuntime,
  type ContainerSummary,
  type ContainerVerdict,
  type ExecOutcome,
  PACKAGE_MARKER,
  type PublishedPort,
  probeCommand,
} from '@rediacc/shared/advisory';

/** Every running container of one repository against one advisory. */
export function checkRepository(
  advisory: VerifiedAdvisory,
  repo: string,
  runtime: ContainerRuntime
): Promise<ContainerVerdict[]> {
  return checkRepositoryWith(advisory, repo, runtime);
}
