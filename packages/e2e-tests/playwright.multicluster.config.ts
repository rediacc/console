import path from 'node:path';
import * as test from '@playwright/test';
import dotenv from 'dotenv';

dotenv.config({ path: path.resolve(__dirname, '.env'), quiet: true });

// `rdc cluster create`, fork, rehearse and the cross-site migrate run for minutes, and a Ceph bring-up for several; the generic bridge bound would truncate them.
if (Number(process.env.BRIDGE_TIMEOUT ?? 0) < 600_000) {
  process.env.BRIDGE_TIMEOUT = '600000';
}

/**
 * Playwright configuration for the LOCAL-ONLY multi-cluster suite (agent/plans/PLAN-multicluster-local-suite.md).
 *
 * Drives the `rdc cluster` verbs across clusters that exist at once: a concurrent `cluster fork`
 * (the parent never stops), `cluster rehearse`, and a cross-site `cluster migrate` between two
 * independent Ceph clusters. Two such clusters do not fit a 16 GB GitHub runner, so no workflow
 * selects this config and the files are named in `PRODUCTION_DARK_SUITES`
 * (scripts/gates/check-e2e-coverage.ts); README "Deliberately not in CI" carries the reason and the
 * trigger to revisit.
 *
 * It does NOT use the shared ops fleet's bridge setup: it creates its own clusters (`mc-a`, `mc-d`,
 * `mc-b`) on their own libvirt networks (`renet13`, `renet14`) and its `globalSetup` refuses a run
 * that would leave the host under 3 GiB of available memory.
 *
 * Run with:
 *   MULTICLUSTER_SUITE=1 REDIACC_ALLOW_CLUSTER_OPS=mc-a,mc-d,mc-b \
 *     PYTHONPATH=.ci python3 -m rediacc_ci.testrun.e2e --workers 1 --config playwright.multicluster.config.ts
 */
export default test.defineConfig({
  testDir: './tests/multicluster',
  globalSetup: require.resolve('./tests/multicluster/global-setup'),
  globalTeardown: require.resolve('./tests/multicluster/global-teardown'),
  fullyParallel: false,
  forbidOnly: !!process.env.CI,
  retries: 0,
  maxFailures: 1,
  workers: 1,
  timeout: 1_800_000,
  reporter: [
    ['html', { outputFolder: 'reports/multicluster' }],
    ['./src/reporters/TextFileReporter.ts', { outputDir: 'reports/multicluster-logs' }],
  ],
  use: {
    trace: 'retain-on-failure',
  },
  projects: [{ name: 'multicluster', testMatch: '[0-9][0-9]-*.test.ts' }],
});
