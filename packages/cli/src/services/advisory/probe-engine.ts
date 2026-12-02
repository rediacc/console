/**
 * The CLI's door to the deterministic exposure check (PLAN-ai-security-fixes-mobile Design F8). The
 * engine itself lives in @rediacc/shared/advisory (probe-engine.ts) so the account server's root draft
 * preview judges with the same code; here `checkContainer` and `checkRepository` take only a
 * `VerifiedAdvisory`, so no probe spec runs on a machine without a signature check first (trust.ts).
 * The re-exported `judgeComponent` and `judgeContainer` are the engine's own and take any judged
 * advisory: they read observations already made, and run no probe on a machine.
 */
import {
  type ContainerRuntime,
  type ContainerSummary,
  type ContainerVerdict,
  checkContainer as checkContainerWith,
  checkRepository as checkRepositoryWith,
} from '@rediacc/shared/advisory';
import type { VerifiedAdvisory } from './trust.js';

export {
  ABSENT_MARKER,
  CONFIG_READ_LIMIT,
  type ComponentState,
  type ContainerDetails,
  type ContainerRuntime,
  type ContainerSummary,
  type ContainerVerdict,
  type ExecOutcome,
  judgeComponent,
  judgeContainer,
  PACKAGE_MARKER,
  type ProbeObservation,
  type PublishedPort,
  probeCommand,
  runProbe,
} from '@rediacc/shared/advisory';

/** Probes one container and judges it. */
export function checkContainer(
  advisory: VerifiedAdvisory,
  repo: string,
  container: ContainerSummary,
  runtime: ContainerRuntime
): Promise<ContainerVerdict> {
  return checkContainerWith(advisory, repo, container, runtime);
}

/** Every running container of one repository against one advisory. */
export function checkRepository(
  advisory: VerifiedAdvisory,
  repo: string,
  runtime: ContainerRuntime
): Promise<ContainerVerdict[]> {
  return checkRepositoryWith(advisory, repo, runtime);
}
