import path from 'node:path';
import * as test from '@playwright/test';
import dotenv from 'dotenv';
import { landlockGrepInvert } from './src/utils/landlockSelection';
import { subdirectoryIgnores } from './src/utils/suiteDirs';

dotenv.config({ path: path.resolve(__dirname, '.env'), quiet: true });

/**
 * Playwright configuration for bridge/renet tests.
 * These tests don't require a browser - they test CLI and SSH operations.
 *
 * Infrastructure is auto-provisioned via globalSetup if not already running.
 * Test outputs are saved to reports/ folder (gitignored).
 *
 * CI Mode:
 * - Extracts renet binary from Docker image (RENET_DOCKER_IMAGE)
 * - Uses pre-extracted binary path (RENET_BINARY_PATH)
 * - Longer timeouts and more retries for stability
 */
export default test.defineConfig({
  testDir: './tests',
  /* Topology-specific suites live in subdirs and each has its own config that
   * scopes to it (ceph -> playwright.ceph.config.ts, kube -> playwright.k8s*.
   * config.ts, migrate -> playwright.migrate.config.ts). The projects below
   * match `NN-*.test.ts` recursively, so without these ignores this base
   * (worker-topology) run COLLECTS the kube/migrate suites and then skips
   * every one of them at runtime for lack of a cluster/second-group — 38
   * dishonest "skipped" lines that look like coverage but run elsewhere. Only
   * ceph was excluded originally; kube/ and migrate/ were added later and the
   * ignore list was never updated, and multicluster/ was missed again on
   * 2026-12-03, so its local-only 01-03 files matched the test-01..03 projects.
   * The list is now every subdirectory of tests/. subdirectoryIgnores throws
   * when one has no playwright.<suite>.config.ts testDir and is not named in
   * UNOWNED_SUITE_DIRS (ops-lifecycle, run by hand), so a new suite directory
   * cannot drop out of every run silently. */
  testIgnore: subdirectoryIgnores(__dirname),
  /* Suites tagged @landlock need a Rediaccfile up()/down(), which renet refuses where Landlock is inactive by default
   * (oracle-10). They are left out of that leg here, by topology, because the zero-skip gate rejects collect-then-skip. */
  grepInvert: landlockGrepInvert(process.env.VM_IMAGE),
  /* Global setup ensures infrastructure is running */
  globalSetup: require.resolve('./src/base/bridge-global-setup'),
  globalTeardown: require.resolve('./src/base/bridge-global-teardown'),
  /* Run tests in files sequentially to preserve ordering in reports */
  fullyParallel: false,
  /* Fail the build on CI if you accidentally left test.only in the source code. */
  forbidOnly: !!process.env.CI,
  /* One retry in CI (with --max-failures=3, this is enough to distinguish flaky from broken) */
  retries: process.env.CI ? 1 : 1,
  /* Single worker for bridge tests to avoid conflicts */
  workers: 1,
  /* Longer timeout in CI (10 min vs 5 min locally) */
  timeout: process.env.CI ? 600000 : 300000,
  /* Reporters: HTML report + text file output for each test, plus a JSON
   * reporter for T1.6 (PLAN-ci-time-budget): per-test durations that
   * budget_report.py --refresh (T3.2) will read to compute lane-duration
   * estimates. Written under reports/bridge-logs/, which the E2E Workers
   * job's upload step already ships whole (ct-tests.yml, `if: always()`),
   * so no workflow edit is needed to get it off the runner.
   *
   * The output path is overridable per invocation
   * (E2E_JSON_REPORT_FILE). run-e2e.sh's --shard-manifest branch runs ONE
   * `npx playwright test` per leg (plain files and describe-group buckets
   * under a single --grep), because every invocation's globalSetup repeats
   * the full VM reset; so the default outputFile holds the whole leg.
   */
  reporter: [
    ['html', { outputFolder: 'reports/bridge' }],
    ['./src/reporters/TextFileReporter.ts', { outputDir: 'reports/bridge-logs' }],
    [
      'json',
      {
        outputFile: process.env.E2E_JSON_REPORT_FILE || 'reports/bridge-logs/unit-durations.json',
      },
    ],
  ],
  /* No browser needed for bridge tests */
  use: {
    /* No baseURL needed */
  },
  /* Projects for numeric execution order (01 → 02 → ... → 22)
   * Order maintained by: workers:1 + fullyParallel:false + alphanumeric file naming
   * No dependencies = tests continue even when some fail
   *
   * Deliberately-local suites (test-20 image-build, the FULL_INTEGRATION legs,
   * CLI_SUITE) and the reasons they are not on every CI leg are documented in
   * packages/e2e-tests/README.md ("Deliberately not in CI").
   */
  projects: [
    { name: 'test-01', testMatch: '01-*.test.ts' },
    { name: 'test-02', testMatch: '02-*.test.ts' },
    { name: 'test-03', testMatch: '03-*.test.ts' },
    { name: 'test-04', testMatch: '04-*.test.ts' },
    { name: 'test-05', testMatch: '05-*.test.ts' },
    { name: 'test-06', testMatch: '06-*.test.ts' },
    { name: 'test-07', testMatch: '07-*.test.ts' },
    // test-08 and test-09 (Ceph) moved to tests/ceph/ - use playwright.ceph.config.ts
    { name: 'test-10', testMatch: '10-*.test.ts' },
    { name: 'test-11', testMatch: '11-*.test.ts' },
    // Full-integration composition suites (12a/12b/12d): they re-compose the per-primitive suites 01-11 into longer workflows. Composition logic is distro-agnostic, so on CI they run only on the FULL_INTEGRATION legs (ct-tests.yml matrix include: one apt-family + one rpm-family leg). Locally (no CI) they always run, so they can never go dark on a dev box. 12c is Ceph-only and
    // lives in playwright.ceph.config.ts (ceph-12c).
    ...(process.env.CI && process.env.FULL_INTEGRATION !== '1'
      ? []
      : [{ name: 'test-12', testMatch: ['12a-*.test.ts', '12b-*.test.ts', '12d-*.test.ts'] }]),
    { name: 'test-13', testMatch: '13-*.test.ts' },
    // 13b (live fork of a running repository, console#440; a fork with the memory of the app is refused in this version) rides the FULL_INTEGRATION
    // legs only. On those legs CRIU_EXPECTED=1 also asks that `renet setup` has
    // installed CRIU (prove-the-instrument); the suite itself never skips.
    ...(process.env.CI && process.env.FULL_INTEGRATION !== '1'
      ? []
      : [{ name: 'test-13b', testMatch: '13b-*.test.ts' }]),
    { name: 'test-14', testMatch: '14-*.test.ts' },
    { name: 'test-15', testMatch: '15-*.test.ts' },
    { name: 'test-16', testMatch: '16-*.test.ts' },
    { name: 'test-17', testMatch: '17-*.test.ts' },
    { name: 'test-18', testMatch: '18-*.test.ts' },
    { name: 'test-19', testMatch: '19-*.test.ts' },
    // test-20 (image-build) disabled on CI - use playwright.image.config.ts locally
    ...(process.env.CI ? [] : [{ name: 'test-20', testMatch: '20-*.test.ts' }]),
    { name: 'test-21', testMatch: '21-*.test.ts' },
    { name: 'test-22', testMatch: '22-*.test.ts' },
    // CLI-migrate routing, ordering and family moves, a deleted app that is kept, a move that broke off and what the engine does for one app (suites 23a to 23g) — rdc-driven e2e (CliRunner). Two workers, no ceph; distro-agnostic logic, so CI runs them only with CLI_SUITE=1 (ct-tests.yml test-e2e-full-integration, each on its own ubuntu-24.04 leg). Always runs locally and in the vm:check cli-migrate-23 leg, where one invocation takes all of them on one fleet; workers: 1 and fullyParallel: false (above) run them one at a time, 23a to 23g by file name, never concurrently.
    ...(process.env.CI && process.env.CLI_SUITE !== '1'
      ? []
      : [
          {
            name: 'test-23',
            testMatch: [
              '23a-*.test.ts',
              '23b-*.test.ts',
              '23c-*.test.ts',
              '23d-*.test.ts',
              '23e-*.test.ts',
              '23f-*.test.ts',
              '23g-*.test.ts',
            ],
          },
        ]),
    // Chunk-store backup, machine tier (suite 25). Unconditional: it needs only a worker VM, which every E2E Workers leg has, and it carries the live coverage of the `backup_verify` verb (check:ci-e2e-coverage counts a verb dark unless a suite a LIVE config selects exercises it). It never skips where a worker exists, which is what `--fail-on-skip` requires.
    { name: 'test-25', testMatch: '25-*.test.ts' },
    // Suite 26 (control plane + upload engine) needs an account server and a renet that registers the chunk-store run verb — neither exists on the E2E Workers legs, and a skip there is a job failure. Gated, so CI collects nothing rather than skipping. Locally it always runs and fails closed on its own prerequisites.
    ...(process.env.CI && process.env.BACKUP_STORAGE_SUITE !== '1'
      ? []
      : [{ name: 'test-26', testMatch: '26-*.test.ts' }]),
    // Suite 27 (backup browse-at) needs an account server whose gateway carries the backup plane (S3 presign) and a backup:read token, which E2E Workers does not provide, and it must not run after this config's globalSetup, which resets the fleet (see playwright.backup-browse-at.config.ts). So this config collects it only under BACKUP_BROWSE_AT_SUITE=1, locally as in CI; the ct-tests.yml job test-e2e-backup-browse-at and a local run both use playwright.backup-browse-at.config.ts.
    ...(process.env.BACKUP_BROWSE_AT_SUITE === '1'
      ? [{ name: 'test-27', testMatch: '27-*.test.ts' }]
      : []),
    // Docker API privilege gate (suite 28): the per-repo socket proxy refuses privileged, host-namespace and cross-repo binds (PLAN-dockerd-api-privilege-gate). Unconditional: it needs a worker VM, which every E2E Workers leg has, a renet build that serves the per-repo gate (the pre-fix renet makes the attacks exit 0 and fail), and registry pulls of alpine:3.20 and docker:28-cli.
    { name: 'test-28', testMatch: '28-*.test.ts' },
    // rdc --proxy through a local executor (suite 29, PLAN-cloudflare-proxy box B4): `rdc serve --mode daemon` on loopback, with the account server's introspect and audit routes stood in by an in-test stub, drives repo status, up and down on a fork. Unconditional: it needs only a worker VM, which every E2E Workers leg has.
    { name: 'test-29', testMatch: '29-*.test.ts' },
    // GPU device grants (suite 30, PLAN-gpu-device-grants): machine_gpu_list and repository_gpu_grant|revoke against a fake CDI spec on a worker VM with no GPU. Unconditional: it needs only a worker VM, which every E2E Workers leg has.
    { name: 'test-30', testMatch: '30-*.test.ts' },
    // Suite 31 (backup large-repo, box K10): a 50 GiB seed on a 100 GB worker disk. Only the standalone nightly ct-backup-perf.yml runs it, through playwright.backup-large-repo.config.ts; gated so the sharded E2E Workers legs and local runs collect nothing.
    ...(process.env.BACKUP_LARGE_REPO_SUITE === '1'
      ? [{ name: 'test-31', testMatch: '31-*.test.ts' }]
      : []),
    // Detached jobs on a worker (suite 32, PLAN-jobs-backup-real-machine-tests E1): two concurrent `renet job start/claim` processes against one spool, asserted on machine state. Unconditional: it needs only a worker VM, which every E2E Workers leg has.
    { name: 'test-32', testMatch: '32-*.test.ts' },
    // Forensics level (suite 33, PLAN-forensics-investigation FI14): the forensics_level verb writes the repo's capture level under /etc/rediacc/forensics. Unconditional: it needs only a worker VM, which every E2E Workers leg has.
    { name: 'test-33', testMatch: '33-*.test.ts' },
    // Browser VS Code behind the route server's portal-token gate (PLAN-vscode-browser-exposure V5): expose, admit a fresh token once, refuse a spent one, unexpose, and the idle reaper after its real 15 minute window. Unconditional: it needs a worker VM and the account server every E2E Workers leg starts (its TEST_MODE seams seed the suite's own console user).
    { name: 'test-34', testMatch: '34-*.test.ts' },
    // Write freeze and route switch (suite 35, PLAN-ai-security-fixes-mobile RV3, RV4): repository_freeze, repository_thaw, repository_route_switch and repository_route_reset on a grand and its fork running the nginx fixture. Unconditional: it needs only a worker VM, which every E2E Workers leg has, and the nginx:alpine pull suite 28 already makes.
    { name: 'test-35', testMatch: '35-*.test.ts' },
  ],
});
