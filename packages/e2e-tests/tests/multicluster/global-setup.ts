import { memoryRefusal, readMemAvailableMiB } from './support';

/**
 * Global setup of the local-only multi-cluster suite (agent/plans/PLAN-multicluster-local-suite.md D2, box M1).
 *
 * Two refusals, both RED rather than skips: the suite runs only when `MULTICLUSTER_SUITE=1` says the
 * operator chose a run that holds about 24 GiB of VMs, and a phase never starts when it would leave
 * under 3 GiB of `MemAvailable`. Phase F (fork, isolation, rehearse) is judged here; phase X
 * (cross-site migrate) is judged again by its own file, after phase F's clusters are gone.
 */
export default function globalSetup(): void {
  if (process.env.MULTICLUSTER_SUITE !== '1') {
    throw new Error(
      'playwright.multicluster.config.ts is a local-only suite that boots three KVM clusters (about 24 GiB). ' +
        'Set MULTICLUSTER_SUITE=1 to run it; it is selected by no CI workflow (README "Deliberately not in CI").'
    );
  }
  const refusal = memoryRefusal('F', readMemAvailableMiB());
  if (refusal) throw new Error(refusal);
}
