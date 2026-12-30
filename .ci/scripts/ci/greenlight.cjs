#!/usr/bin/env node
// CROSS-PR GREENLIGHT: skip test-renet / account E2E when the exact inputs they consume were already executed green by some OTHER run, on ANY branch.
//
// The scope engine answers a narrower question. It skips a job when the delta against a LINEAGE-LOCAL baseline does not touch that job's surface, so a PR that rebases, or a second PR bumping the same submodule pointer, pays for the same 90-minute renet suite again. This engine answers the wider one: has this exact input closure ever been green anywhere.
//
// THE ONE HARD RULE: NO STORED MEMO. scope-engine.cjs:177 states the doctrine ("NOBODY WRITES `reconciled`, the READER derives it... SELF-DECLARATION IS DELETED, NOT BLACKLISTED"): a run that writes its own trust token mints a claim later readers cannot check, and a durable memo store would need write powers inside a PR-triggered job whose code comes from the PR itself, which is
// the exact bypass .github/actions/app-token/action.yml:13-34 exists to remove. So nothing is written. The greenlight is DERIVED FRESH at Initialize time from facts nobody had to be trusted to record:
//
// - the per-JOB conclusion from the Actions API. Run-level "CI Complete" cannot serve here: assert-ci-complete.sh puts TESTS in SOFT_REQUIRED where `skipped` passes identically to `success`, so a green check cannot distinguish an executed job from a scope-skipped one. The job object can, and that difference is the whole evidence base. - the candidate's submodule gitlink, read from
//     GET /repos/{repo}/contents/<path>?ref=<head_sha>, which returns
//     type "submodule" and its sha. Derived from the commit, not from
// anything the candidate run said about itself. - the candidate's console-side closure, read the same way.
//
// INTENT IS NOT OUTCOME. A candidate that was itself a REDUCED run is a perfectly good witness, because rule 1 asks whether the job RAN, not what the plan intended. A skipped job is refused precisely so evidence cannot chain across runs that skipped their way to green.
//
// FAIL-OPEN IS THE CONTRACT, identical to the scope engine's own. This engine may only ever cause a job to be SKIPPED that would otherwise RUN; it has no
// path that turns a skip back into a run, because it emits `run_<key>=false`
// and nothing else. Any error, any timeout, any absence of a match yields no emit line at all, which changes nothing, which is a full round.
//
// Usage: greenlight.cjs --key <name> [--key ...] [--repo owner/name] [--limit N] [--budget SECONDS] [--debug] Run with --help for the current key list, which is CLOSURES' own key order.
//
// On stdout, ONLY on a greenlight, one pair of lines per greenlit key:
//   run_<key>=false
//   evidence_<key>=<candidate-run-id>
// Everything else (the candidate table, every refusal reason) goes to stderr, so a caller reads stdout as instructions and never has to parse prose. Exit status is 0 on every path including failure: like the scope engine, this decides what runs and must never be the thing that fails.

'use strict';

// Destructured, not `const crypto = require('crypto')`: `crypto` is a Node
// global now, and rebinding it shadows the builtin.
const { createHash } = require('node:crypto');

// --------------------------------------------------------------------------- THE CLOSURE TABLE. Hand-derived by walking each job's steps in its DEFINING workflow and one level into every script it invokes, then re-verified against the live tree. A path here is either a file (blob sha) or a directory (tree sha); both come back from the same contents listing.
//
// OVER-INCLUSION IS SAFE AND UNDER-INCLUSION IS NOT. Every extra path can only make a greenlight rarer (more full rounds); a missing one would let a PR that edits a real input inherit somebody else's green. When in doubt the path is listed.
//
// SHAPE. Each entry is { jobNames: [...], submodules: [...], paths: [...] }.
// - `jobNames` is a LIST because a matrix job is several API jobs. Every name must match exactly one job and every one of them must be `success`: a five-leg matrix with four green legs and one skipped leg proves nothing about the fifth, so partial evidence is refused outright. - `submodules` may be EMPTY, which is legal and means rule 2 is vacuous. `Unit` and `Linux Packages`
// check out with no submodules at all, so there is no pointer for them to be pinned to.
//
// KEY ORDER IS COST-DESCENDING and load-bearing, not cosmetic. The scope engine derives its pending list from Object.keys(CLOSURES) (a JS insertion-order guarantee for string keys) and passes it through in that order, so if the walk budget runs out mid-list the keys that go unasked are the cheap ones. test_gate_greenlight.py pins the two ends of that order.
// ---------------------------------------------------------------------------

// The eight VM/E2E legs share ONE closure. They check out with `submodules: true`, run the same setup-workspace + build-cli + build-renet chain, and differ only in env and playwright config that live inside ct-tests.yml and packages/e2e-tests, both of which are in the closure. scope-map.cjs:243-264 already treats them as a single surface for the same reason. Sharing the list also
// makes the candidate walk cheap: one parent listing answers all eight keys, cached per ref.
const VM_E2E_SUBMODULES = [
  // `submodules: true` (ct-tests.yml:259 and the seven siblings) pulls every gitlink in .gitmodules, so all five are checked out and all five are pinned. private/elite, private/homebrew-tap and private/ai-lab are not READ by these suites; they are listed because a moved pointer changes the tree the job ran against, and the safe direction is to refuse.
  'private/renet',
  'private/account',
  'private/elite',
  'private/homebrew-tap',
  'private/ai-lab',
];

const VM_E2E_PATHS = [
  // A step flipped from a script to its Python port runs `python3 -m rediacc_ci...`, so the module and everything it imports belong to the closure; the package root is declared whole because the imports are not derivable from workflow text.
  '.ci/rediacc_ci',
  // The shadow-run step every VM E2E leg now carries: it `uses:` this local composite, which resolves from the WORKSPACE, so every key sharing this list must hold it or a change to the action does not re-run these legs.
  '.github/actions/bws-secrets',
  // and the compare step beside it, extracted from 62 inline bodies on 2026-09-03 (check:ci-workflows caps inline logic at 8 lines). Built and installed globally by every leg: build-cli.sh:32 runs `npm run build:cli`, rediacc_ci.setup.install_cli_global packs and installs it. packages/locales rides along as a workspace dependency of the CLI (packages/cli/package.json:53-55).
  'packages/cli',
  'packages/shared',
  'packages/provisioning',
  'packages/locales',
  'packages/json',
  // The suites themselves, plus their playwright configs and .env target.
  'packages/e2e-tests',
  // Step scripts, in workflow order. Each one is self-contained, verified by sweep.
  '.ci/rediacc_ci/setup/install_cli_global.py',
  '.ci/rediacc_ci/infra/docker_prepull.py',
  '.ci/rediacc_ci/infra/build_renet.py',
  '.ci/rediacc_ci/infra/wait_for_vm_ssh.py',
  '.ci/rediacc_ci/env/create_e2e_env.py',
  '.ci/rediacc_ci/ci_signal/create_complete.py',
  // The e2e runner and the account starter are `python3 -m rediacc_ci.testrun.e2e` and `rediacc_ci.testrun.start_account` since 27055771d, so the `.ci/rediacc_ci` entry above carries them; their bash twins run-e2e.sh and start-account-for-e2e.sh are no longer invoked by any leg.
  // Used by ONE leg each and carried by all eight: the two private scripts by fork_isolation. Over-wide for the other seven, which is the safe direction and costs nothing extra: they are in the same listing. The concurrent-fork isolation test is `python3 -m rediacc_ci.private.concurrent_fork_isolation_test`, carried by the `.ci/rediacc_ci` entry above; its bash twin was retired under PLAN-retire-bash-oracles B3.
  '.ci/rediacc_ci/private/compose_healthcheck_smoke_test.py',
  // Added 4b5a52d9f (spec W T2.1-T2.3, T2.6): every VM/E2E leg now `uses:` this local composite before its build steps, which resolves from the WORKSPACE exactly like bws-secrets above, so a change to the action does not re-run these legs unless it is in the closure. Found by test_gate_greenlight_closure_trace.py.
  '.github/actions/free-disk-space',
  '.github/actions/setup-workspace',
  '.github/actions/app-token',
  // Added 25f90b7ac (2026-10-22): every 'Setup KVM Host' and 'Install clang' step is preceded by this composite, which, on GitHub-hosted runners only, rewrites the runner's apt sources to archive.ubuntu.com (actions/runner-images#14823). Found by test_gate_greenlight_closure_trace.py.
  '.github/actions/apt-mirror',
  // Added 2fc16b442 and f39c7fbda (PLAN-free-license F2, PLAN-scope-bws-signing-key-to-consuming-step): every leg installs the run's shared renet through renet-test-binary and blanks its step-scoped signing key through bws-scrub, both local composites that resolve from the WORKSPACE. The binary itself is the renet-test-linux-amd64-<sha> artifact ci-build-renet.yml builds, so that recipe is an input to what the legs test. Found by test_gate_greenlight_closure_trace.py.
  '.github/actions/renet-test-binary',
  '.github/actions/bws-scrub',
  '.github/workflows/ci-build-renet.yml',
  // `npm ci` resolves the lockfile and reads .npmrc (which turns off lifecycle scripts repo-wide, so it changes what gets installed).
  'package.json',
  'package-lock.json',
  '.npmrc',
  // The whole workflow file, not the single job block. Hashing one block means tracking its line range, and the range moves whenever anything above it grows. Over-invalidating on unrelated ct-tests edits is the accepted cost of a key that cannot silently drift off its subject.
  '.github/workflows/ct-tests.yml',
];

const CLOSURES = {
  // ct-tests.yml:195 `test-e2e-workers`. FIVE matrix legs, one per distro (:203-207), each of them a 90-minute ceiling: the single most expensive key in the table, hence first.
  e2e_workers: {
    jobNames: [
      // PLAN-ci-time-budget T2.12 shards each distro leg nine ways since operator ruling #d7502b7d (ct-tests.yml `E2E Workers (<os>, <i>/9)`).
      'E2E Workers (ubuntu-24.04, 1/9)',
      'E2E Workers (ubuntu-24.04, 2/9)',
      'E2E Workers (ubuntu-24.04, 3/9)',
      'E2E Workers (ubuntu-24.04, 4/9)',
      'E2E Workers (ubuntu-24.04, 5/9)',
      'E2E Workers (ubuntu-24.04, 6/9)',
      'E2E Workers (ubuntu-24.04, 7/9)',
      'E2E Workers (ubuntu-24.04, 8/9)',
      'E2E Workers (ubuntu-24.04, 9/9)',
      'E2E Workers (debian-13, 1/9)',
      'E2E Workers (debian-13, 2/9)',
      'E2E Workers (debian-13, 3/9)',
      'E2E Workers (debian-13, 4/9)',
      'E2E Workers (debian-13, 5/9)',
      'E2E Workers (debian-13, 6/9)',
      'E2E Workers (debian-13, 7/9)',
      'E2E Workers (debian-13, 8/9)',
      'E2E Workers (debian-13, 9/9)',
      'E2E Workers (fedora-43, 1/9)',
      'E2E Workers (fedora-43, 2/9)',
      'E2E Workers (fedora-43, 3/9)',
      'E2E Workers (fedora-43, 4/9)',
      'E2E Workers (fedora-43, 5/9)',
      'E2E Workers (fedora-43, 6/9)',
      'E2E Workers (fedora-43, 7/9)',
      'E2E Workers (fedora-43, 8/9)',
      'E2E Workers (fedora-43, 9/9)',
      'E2E Workers (opensuse-16.0, 1/9)',
      'E2E Workers (opensuse-16.0, 2/9)',
      'E2E Workers (opensuse-16.0, 3/9)',
      'E2E Workers (opensuse-16.0, 4/9)',
      'E2E Workers (opensuse-16.0, 5/9)',
      'E2E Workers (opensuse-16.0, 6/9)',
      'E2E Workers (opensuse-16.0, 7/9)',
      'E2E Workers (opensuse-16.0, 8/9)',
      'E2E Workers (opensuse-16.0, 9/9)',
      'E2E Workers (oracle-10, 1/9)',
      'E2E Workers (oracle-10, 2/9)',
      'E2E Workers (oracle-10, 3/9)',
      'E2E Workers (oracle-10, 4/9)',
      'E2E Workers (oracle-10, 5/9)',
      'E2E Workers (oracle-10, 6/9)',
      'E2E Workers (oracle-10, 7/9)',
      'E2E Workers (oracle-10, 8/9)',
      'E2E Workers (oracle-10, 9/9)',
      // test-e2e-full-integration (operator ruling #12755b25): the suites that rode leg 1's --also, on the same closure, as legs of their own; ubuntu is five legs (23a, 23b, 23c, 23d and 23f each on its own, "Split 23, no cap"). The names follow ct-tests.yml's matrix `part:` values, which read 1/3 to 3/3 while this list still named 1/2 and 2/2, so no run could greenlight this key.
      'E2E Full Integration (ubuntu-24.04, 1/5)',
      'E2E Full Integration (ubuntu-24.04, 2/5)',
      'E2E Full Integration (ubuntu-24.04, 3/5)',
      'E2E Full Integration (ubuntu-24.04, 4/5)',
      'E2E Full Integration (ubuntu-24.04, 5/5)',
      'E2E Full Integration (fedora-43, 1/1)',
    ],
    submodules: VM_E2E_SUBMODULES,
    // 348e25fcb (spec W T2.12) shards this leg nine ways per distro (eight until #d7502b7d) off this manifest (ct-tests.yml:430); the other seven VM/E2E keys have no shard manifest of their own, so it is added on top of the shared list rather than into it. Found by test_gate_greenlight_closure_trace.py.
    paths: [...VM_E2E_PATHS, '.ci/config/shards/test-e2e-workers.json'],
  },
  // ct-tests.yml:943.
  e2e_k8s_multinode: {
    jobNames: ['E2E K8s Multinode'],
    submodules: VM_E2E_SUBMODULES,
    paths: VM_E2E_PATHS,
  },
  // ct-tests.yml:525.
  e2e_ceph_workers: {
    jobNames: ['E2E Ceph Workers'],
    submodules: VM_E2E_SUBMODULES,
    paths: VM_E2E_PATHS,
  },
  // ct-tests.yml:802.
  e2e_k8s_ceph: {
    jobNames: ['E2E K8s Ceph'],
    submodules: VM_E2E_SUBMODULES,
    paths: VM_E2E_PATHS,
  },
  // ct-tests.yml:667.
  e2e_k8s: {
    jobNames: ['E2E K8s'],
    submodules: VM_E2E_SUBMODULES,
    paths: VM_E2E_PATHS,
  },
  // ct-tests.yml:1142.
  e2e_migrate: {
    jobNames: ['E2E Migrate'],
    submodules: VM_E2E_SUBMODULES,
    paths: VM_E2E_PATHS,
  },
  // ct-tests.yml `test-e2e-backup-browse-at`, suite 27 under playwright.backup-browse-at.config.ts. Its own lane so a scope decision about K8s Multinode cannot skip it. Over-inclusive on purpose: VM_E2E_PATHS already names .ci/rediacc_ci (start_backup_plane.py, start_account.py, account_lifecycle.py), packages/e2e-tests (the suite, the config, src/utils/backup) and the renet/cli build chain.
  // The job is gated on `(inputs.full_suite == 'true' && inputs.run_e2e_backup_browse_at != 'false') || inputs.backup_changed == 'true'`
  // (J6: a push or PR that changes a backup path runs it too, and the weekly full suite runs it). The closure is unchanged: a run where it was skipped
  // under the scope engine still has no evidence for it, and one where backup_changed ran it has.
  e2e_backup_browse_at: {
    jobNames: ['E2E Backup Browse-At'],
    submodules: VM_E2E_SUBMODULES,
    paths: VM_E2E_PATHS,
  },
  // ct-tests.yml:392. The leaf is matched exactly, so "E2E Ceph" cannot be satisfied by "E2E Ceph Workers" and vice versa.
  e2e_ceph: {
    jobNames: ['E2E Ceph'],
    submodules: VM_E2E_SUBMODULES,
    paths: VM_E2E_PATHS,
  },
  // ct-tests.yml:1305 `test-fork-isolation`.
  fork_isolation: {
    jobNames: ['Concurrent Fork Isolation'],
    submodules: VM_E2E_SUBMODULES,
    paths: VM_E2E_PATHS,
  },
  // ct-tests.yml `test-renet-go` / `test-renet-integration`, gated on
  // `(inputs.full_suite == 'true' && inputs.run_renet != 'false') || inputs.renet_changed == 'true'`
  // (J9: a push that moves the private/renet pointer runs them too).
  renet: {
    // The API job name is the CALLER's job name plus the callee's, joined by " / ": a live run shows "Tests + Infra / Renet (go, 1/3)". Matching is on the last segment, which is the only part ct-tests.yml controls. Exactness matters here: the same run also carries "Build (Renet) / Renet (cached)" and "Build (Docker Fast) / Renet Docker", and a prefix or substring match would accept either as evidence for a suite neither of them runs.
    //
    // SIX LEGS, NOT ONE (PLAN-ci-time-budget T2.14 split `test-renet` into `test-renet-go` (3 legs) and `test-renet-integration` (3 legs), ct-tests.yml's own comment on that job names this file as needing the update). Every name below must match exactly one job and every one of them must be `success` -- a five-leg matrix with four green legs and one skipped leg proves nothing about the fifth, same as every other multi-leg closure here.
    jobNames: [
      'Renet (go, 1/3)',
      'Renet (go, 2/3)',
      'Renet (go, 3/3)',
      'Renet (integration, 1/3)',
      'Renet (integration, 2/3)',
      'Renet (integration, 3/3)',
    ],
    submodules: ['private/renet'],
    // Steps at ct-tests.yml:1516 / :1544 / :1550 / :1556 / :1560, and renet's own private/renet/.ci/scripts/test/run-tests.sh:15-26 used to source the CONSOLE-side infra/ci-env.sh. That file was deleted in W7P5-c (its port is rediacc_ci.infra.ci_env, under '.ci/rediacc_ci' below), and run-tests.sh guards the source with `-f`, so it no longer reads anything console-side; the job is still not submodule-only because of the console-side runner and shard manifests listed here.
    paths: [
      '.ci/rediacc_ci',
      // The shadow-run step this job now carries: it `uses:` this local composite, which resolves from the WORKSPACE, so the closure must hold it or a change to the action does not re-run this key.
      // The split renet legs (spec W T2.14) carry the profiler step; the composite resolves from the WORKSPACE, so an edit to it must re-run these legs.
      '.github/actions/profiler',
      '.github/actions/bws-secrets',
      '.ci/rediacc_ci/private/run_renet.py',
      // T2.14's own shard manifests: each leg's `--shard-manifest`/`jq` argument picks its file list straight from these, so a manifest edit that moves work between legs is exactly the kind of console-side input rule 3 exists to catch.
      '.ci/config/shards/test-renet-go.json',
      '.ci/config/shards/test-renet-integration.json',
      // ADDED 2026-08-08, and it was a real hole rather than a tidy-up: this job mints its submodule-capable token through the composite action (ct-tests.yml:1473) exactly as account_e2e does, but only account_e2e declared it. An edit to the action would not have withdrawn a renet greenlight. Found by test_gate_greenlight_closure_trace.py on its first run, which is the case
      // that gate
      // exists for.
      '.github/actions/app-token',
      // Added f39c7fbda: the step-scoped signing-key fetch is followed by this composite. And the legs now start with setup-workspace, whose `npm ci` reads the root manifest, the lockfile and .npmrc. Found by test_gate_greenlight_closure_trace.py.
      '.github/actions/bws-scrub',
      '.github/actions/setup-workspace',
      // The integration legs install the run's key-gated renet through this composite (PR 602: licensing is enforced in every lane), so an edit to it must re-run them.
      '.github/actions/renet-test-binary',
      'package.json',
      'package-lock.json',
      '.npmrc',
      '.github/workflows/ct-tests.yml',
    ],
  },
  // ci-ops-test.yml, called from ci.yml:864. EIGHT leaf jobs across two job blocks (ops-vm-provision's five linux shards, ops-platform-check's three platforms; the macos-intel qemu job was dropped 2026-09-29 by operator ruling); the rendered names are disjoint, verified against ci-ops-test.yml:16 + :31-34, :329 + :344-347, :467 + :482-493.
  ops: {
    jobNames: [
      // PLAN-ci-time-budget T2.16 shards the linux leg; five ways since 2026-09-30 (no 4-leg split fit under 12 min). Each shard is its own check name.
      'OPS Provision (linux-amd64, 1/5)',
      'OPS Provision (linux-amd64, 2/5)',
      'OPS Provision (linux-amd64, 3/5)',
      'OPS Provision (linux-amd64, 4/5)',
      'OPS Provision (linux-amd64, 5/5)',
      'OPS Check (linux-arm64)',
      'OPS Check (macos-arm64)',
      'OPS Check (windows-amd64)',
    ],
    // Only ops-vm-provision checks out submodules (`recursive`, ci-ops-test.yml:55-59); the qemu and platform-check legs consume a prebuilt renet artifact instead. renet and account are pinned because the provision leg builds renet from source and runs the account-backed tutorial sequence. elite and homebrew-tap are NOT pinned: nothing in this workflow reads them, and pinning them
    // would cost greenlights on every elite pointer bump for no coverage gain.
    submodules: ['private/renet', 'private/account'],
    paths: [
      '.ci/rediacc_ci',
      // The shadow-run step this job now carries: it `uses:` this local composite, which resolves from the WORKSPACE, so the closure must hold it or a change to the action does not re-run this key.
      '.github/actions/bws-secrets',
      // Every leg of ci-ops-test.yml starts with this local composite (check:ci-profiler-coverage); it resolves from the WORKSPACE, so an edit to it must re-run this key.
      '.github/actions/profiler',
      'packages/cli',
      'packages/shared',
      'packages/provisioning',
      'packages/locales',
      'packages/json',
      // run-sequence.sh:31,37 globs packages/www/src/content/docs/en/ tutorial-*.mdx and derives the tutorial list AND its order from their `order:` frontmatter, then requires a 1:1 match against .ci/tutorials/tutorial-<slug>.sh (:57-70). Both sides are inputs. The `en` tree is the narrowest entry that self-maintains as tutorials come and go; the other locales are not read.
      'packages/www/src/content/docs/en',
      '.ci/tutorials',
      '.ci/rediacc_ci/infra/build_renet.py',
      '.ci/rediacc_ci/infra/verify_ssh.py',
      '.github/actions/setup-workspace',
      '.github/actions/app-token',
      // Before its 'Setup KVM Host' (25f90b7ac): on GitHub-hosted runners only, rewrites the runner's apt sources to archive.ubuntu.com.
      '.github/actions/apt-mirror',
      // Added 2fc16b442 and f39c7fbda: the shared renet install and the step-scoped signing-key blanking, both local composites. Found by test_gate_greenlight_closure_trace.py.
      '.github/actions/renet-test-binary',
      '.github/actions/bws-scrub',
      'package.json',
      'package-lock.json',
      '.npmrc',
      '.github/workflows/ci-ops-test.yml',
      // The two non-provision legs run the binaries from the `renet-binaries` artifact (ci-ops-test.yml:357-361, :503-507), which ci-build-renet.yml produces, so its recipe is an input to what they test.
      '.github/workflows/ci-build-renet.yml',
    ],
  },
  // ct-install-methods.yml, called from ci.yml:1246. Six platform legs plus a STRICT aggregator, and the aggregator alone is sufficient evidence: "Install Methods Complete" runs `if: always() && !cancelled()` (ct-install-methods.yml:218) and `assert_install_methods_complete` fails on anything that is not the literal `success`, `skipped` included. Aggregator green therefore
  // means all six legs executed green, which is exactly what six separate jobNames would have asserted.
  install_methods: {
    jobNames: ['Install Methods Complete'],
    // No leg checks out submodules. The pointers are pinned anyway because the artifacts under test are built from them: the SEA embeds renet, and the brew leg installs from the tap.
    submodules: ['private/renet', 'private/homebrew-tap'],
    paths: [
      '.ci/rediacc_ci',
      // ct-install-methods.yml's aggregator job widened its sparse-checkout to the whole cone on 2026-09-21 (`.ci/rediacc_ci, because a cone that stops at .ci/scripts does not put that package on disk at all`), which made `.ci/scripts` itself an input and not only the narrower entries below it. Found by test_gate_greenlight_closure_trace.py.
      '.ci/scripts',
      'packages/cli',
      'packages/shared',
      'packages/provisioning',
      'packages/locales',
      'packages/json',
      // install.sh is the script under test for the quick-install method.
      'packages/www/public/install.sh',
      // The whole producer script dir: this job tests the fully-built product, so every step of the build and staging pipeline is an input to it. Directory entries self-maintain as scripts are added.
      '.ci/scripts/build',
      '.ci/scripts/deploy',
      '.ci/rediacc_ci/ci/assert_install_methods_complete.py',
      // test-install-methods.sh:33 sources it for RELEASES_BASE_URL and the
      // package names the apt/dnf/apk/pacman legs install.
      '.ci/config/constants.sh',
      '.ci/config/nfpm.yaml',
      // The docker leg pulls the image this file builds.
      'Dockerfile',
      '.github/actions/setup-workspace',
      'package.json',
      'package-lock.json',
      '.npmrc',
      '.github/workflows/ct-install-methods.yml',
      '.github/workflows/cd-stage.yml',
      '.github/workflows/ci-build-cli.yml',
      '.github/workflows/ci-build-docker.yml',
      '.github/workflows/ci-build-renet.yml',
    ],
  },
  // ct-tests.yml:1636 `test-account-e2e`, gate at :1638.
  account_e2e: {
    // Live run shows "Tests + Infra / Account E2E".
    // PLAN-ci-time-budget T2.13: ct-tests.yml runs `Account E2E (<leg>/5)`, five shards and one leg for each portal crawl. test_account_crawl_lane.py holds this list to that matrix.
    jobNames: [
      'Account E2E (1/5)',
      'Account E2E (2/5)',
      'Account E2E (3/5)',
      'Account E2E (4/5)',
      'Account E2E (5/5)',
      'Account E2E (crawl-customer/5)',
      'Account E2E (crawl-admin/5)',
      'Account E2E (crawl-partner/5)',
    ],
    submodules: ['private/account'],
    // Steps: setup-workspace with account: 'true', `npm run build:packages`, and `python3 -m rediacc_ci.testrun.account_e2e` (the port of run-account-e2e.sh, which no job invokes any more).
    //
    // NOT in this list, and the absence is derived rather than overlooked: rediacc_ci.setup.build_packages. setup-workspace only runs it when its `build-packages` input is 'true' (action.yml:91-93) and this job leaves that input unset, calling `npm run build:packages` directly instead. The script is therefore not an input to this job.
    paths: [
      // The shadow-run step this job now carries: it `uses:` this local composite, which resolves from the WORKSPACE, so the closure must hold it or a change to the action does not re-run this key.
      '.github/actions/bws-secrets',
      // The runner, `python3 -m rediacc_ci.testrun.account_e2e`, and everything it imports. The package is declared whole because its imports are not derivable from workflow text.
      '.ci/rediacc_ci',
      // 348e25fcb (spec W T2.13) shards this job off this manifest (ct-tests.yml:1965). Found by test_gate_greenlight_closure_trace.py.
      '.ci/config/shards/test-account-e2e.json',
      // The composite action that restores node_modules and runs rediacc_ci.setup.install_deps (the Python port of the retired install-deps.sh).
      '.github/actions/setup-workspace',
      // Both jobs mint a submodule-capable token through it before checkout.
      '.github/actions/app-token',
      // Added f39c7fbda: blanks the step-scoped signing key after its one consuming step. Found by test_gate_greenlight_closure_trace.py.
      '.github/actions/bws-scrub',
      // Added with the apt hardening: the Account E2E legs run this composite before their apt installs, rewriting the runner's apt sources to archive.ubuntu.com on hosted runners. A local composite resolves from the WORKSPACE, so a change to it must re-run this key. Found by test_gate_greenlight_closure_trace.py.
      '.github/actions/apt-mirror',
      // package.json defines build:packages (package.json:21); the lockfile is
      // what `npm ci` resolves and what keys the node_modules cache.
      'package.json',
      'package-lock.json',
      '.npmrc',
      // scope-map.cjs:274 declares the surface as ['account', 'shared'], the console half of it being packages/shared, wired in by the `file:` dependency at private/account/package.json. provisioning rides along because build:packages builds it in the same step, so a break there fails this job too.
      'packages/shared',
      'packages/provisioning',
      '.github/workflows/ct-tests.yml',
    ],
  },
  // ct-tests.yml:1728 `test-drills`. Drives `./run.sh drill universe` and `drill transfer` against a real `./run.sh account dev` gateway.
  drills: {
    jobNames: ['Drills'],
    // `submodules: true` at ct-tests.yml:1743 checks out all four, but only two are consumed: rdc.sh builds renet unconditionally (rdc.sh:188) and the drills log in against the account gateway. Pinning the two that are read matches scope-map.cjs:290 (['cli', 'shared', 'account'] plus the renet build).
    submodules: ['private/renet', 'private/account'],
    paths: [
      '.ci/rediacc_ci',
      // The shadow-run step every ct-tests job now carries: it `uses:` this local composite, which resolves from the WORKSPACE, so the job's closure has to hold it or a change to the action does not re-run this key.
      '.github/actions/bws-secrets',
      'packages/cli',
      'packages/shared',
      'packages/provisioning',
      'packages/locales',
      // The entry points that reach the drills, whose own source sits inside the `.ci/rediacc_ci` entry above. `./run.sh drill` routes to `python3 -m rediacc_ci` (the VERBS table in .ci/rediacc_ci/__main__.py, entry functions in core/run_verbs.py, drills in rediacc_ci/drills/), all inside the `.ci/rediacc_ci` entry above; .ci/legacy/run-legacy.sh, the bash dispatcher that used to sit between them, is deleted.
      // run.sh is listed because a change to the router can change which drill runs. Naming the files rather than their line numbers is what stops this going stale again.
      'run.sh',
      'rdc.sh',
      '.ci/config/constants.sh',
      '.ci/rediacc_ci/diagnostics/collect_drill_diagnostics.py',
      '.github/actions/setup-workspace',
      '.github/actions/app-token',
      'package.json',
      'package-lock.json',
      '.npmrc',
      // packages/www is DELIBERATELY ABSENT even though `./run.sh account dev` starts the Astro dev server. Same question, same answer and the same accepted cost as the documented scope decision at scope-map.cjs:284: a www change cannot change what these drills ASSERT, only whether the harness comes up, and carrying it would refuse a greenlight on the single most common change
      // shape in this repo.
      '.github/workflows/ct-tests.yml',
    ],
  },
  // ci.yml:876 `elite-run-test`, gate at :884.
  elite_run: {
    jobNames: ['Elite Run'],
    submodules: ['private/elite', 'private/renet', 'private/account'],
    paths: [
      '.ci/rediacc_ci',
      // The shadow-run step every ct-tests job now carries: it `uses:` this local composite, which resolves from the WORKSPACE, so the job's closure has to hold it or a change to the action does not re-run this key.
      '.github/actions/bws-secrets',
      // The images this job pulls are content-tagged builds of the console tree: derive-image-tag.sh turns the tree into the tag, so a change anywhere in the image's inputs pulls a DIFFERENT image and the evidence would be about something else. Dockerfile:93 copies ./www-assets/ and :95 the account SPA, and ci-build-docker.yml:214-225 builds both from packages/www, packages/shared
      // and private/account.
      'packages/www',
      'packages/shared',
      'packages/provisioning',
      'packages/cli',
      'packages/locales',
      'Dockerfile',
      '.ci/docker',
      '.ci/rediacc_ci/build/buildx_push_web.py',
      // set_image_tags and the derive_image_tag it calls in-process both live under '.ci/rediacc_ci', already the first entry of this list, so their two retired bash twins are no longer named here.
      '.ci/scripts/infra/ci-pull-images.sh',
      '.ci/scripts/infra/ci-start-elite.sh',
      '.ci/scripts/infra/ci-stop-elite.sh',
      '.github/actions/app-token',
      'package.json',
      'package-lock.json',
      '.npmrc',
      // ci.yml in the closure means any pipeline edit blocks this greenlight
      // for one round. That is the same trade the renet key already accepts
      // for ct-tests.yml, and for the same reason.
      '.github/workflows/ci.yml',
      '.github/workflows/ci-build-docker.yml',
      '.github/workflows/ci-build-renet.yml',
    ],
  },
  // ct-tests.yml:1596 `test-license-enforcement`. Checkout plus Go plus one script: no npm, no setup-workspace, no packages/.
  license_enforcement: {
    jobNames: ['License Enforcement'],
    // `submodules: true` at ct-tests.yml:1611 checks out all four; only renet is read. license-e2e.sh:186 `go build`s ./cmd/renet out of private/renet and mints its own throwaway key, so private/account is not consumed (the reference at license-e2e.sh:179-180 is a comment explaining why the account key path is deliberately NOT taken).
    submodules: ['private/renet'],
    paths: [
      // The shadow-run step every ct-tests job now carries: it `uses:` this local composite, which resolves from the WORKSPACE, so the job's closure has to hold it or a change to the action does not re-run this key.
      '.github/actions/bws-secrets',
      // The battery is `python3 -m rediacc_ci.private.license_e2e` since 797d99c05; the package is declared whole because its imports are not derivable from workflow text.
      '.ci/rediacc_ci',
      // rediacc_ci.private.license_e2e points MINT_SRC at it and `go build`s it; the job also caches on its go.sum (ct-tests.yml:1626).
      '.ci/scripts/private/license-mint',
      // license-e2e.sh:55 sources it.
      '.github/actions/app-token',
      '.github/workflows/ct-tests.yml',
    ],
  },
  // ct-update-flow.yml, called from ci.yml:692.
  update_flow: {
    jobNames: ['Update flow (Linux x64)'],
    // The job itself checks out with no submodules (ct-update-flow.yml:39). private/renet is pinned all the same because the binary under test is the SEA from the `build-cli-linux-x64` artifact (:41-45), and the SEA embeds renet.
    submodules: ['private/renet'],
    paths: [
      'packages/cli',
      'packages/shared',
      'packages/provisioning',
      'packages/locales',
      'packages/json',
      // Driven directly as the installer under test by rediacc_ci.testrun.rdc_update.
      'packages/www/public/install.sh',
      // The artifact producer's whole script dir plus the version injector it calls (ci-build-cli.yml:102,107,118).
      '.ci/scripts/build',
      // The runner, `python3 -m rediacc_ci.testrun.rdc_update` (the port of test-rdc-update.sh, which no job invokes any more), and everything it imports.
      '.ci/rediacc_ci',
      '.github/actions/setup-workspace',
      'package.json',
      'package-lock.json',
      '.npmrc',
      '.github/workflows/ct-update-flow.yml',
      '.github/workflows/ci-build-cli.yml',
      '.github/workflows/ci-build-renet.yml',
    ],
  },
  // ci.yml:702 `package-tests`, gate at :707. The rendered name already carries a "Tests + Infra / " prefix written into `name:` by hand (ci.yml:703); only the leaf is matched, so that spelling is irrelevant.
  package_tests: {
    jobNames: ['Linux Packages'],
    // EMPTY, and the emptiness is derived: ci.yml:709 is a bare checkout with no `with:` block at all, so no submodule is present and rule 2 has nothing to compare. The binary under test is a dummy shell script the harness synthesises in-job (test-linux-packages.sh:122-131), which is also why no packages/ tree is listed.
    submodules: [],
    paths: [
      '.ci/rediacc_ci',
      // Sourced by the build modules' bash bridges. It carries the nfpm version and its checksum, which rediacc_ci.build.ensure_nfpm is now the only reader of.
      '.ci/config/constants.sh',
      // rediacc_ci.build.build_linux_pkg renders packages from it.
      '.ci/config/nfpm.yaml',
      // rediacc_ci.build.build_pkg_repo signs the repo metadata against it.
      '.ci/keys/gpg-public.asc',
      '.github/workflows/ci.yml',
    ],
  },
  // ct-tests.yml:183 `test-unit`. Last: at 14 minutes on ubuntu-slim it is the cheapest key in the table, so it is the one to starve if the budget dies.
  unit: {
    // Two legs since operator ruling #12755b25 ("Shard into 2"), each running every suite with vitest --shard=<i>/2.
    jobNames: ['Unit (1/2)', 'Unit (2/2)'],
    // NO LONGER EMPTY. The job took a bare checkout until the suite failed with ENOENT on private/renet/pkg/prune/datastore.go: datastore-prune-parser asserts the CLI's prune fixtures cover every kind renet reports, by parsing that Go source, and throws rather than skipping when it is absent. renet is therefore a HARD dependency of this key -- a change to
    // DatastorePrunableResources must re-run these tests, or the fixtures drift and nothing says so.
    //
    // account is listed for the softer reason: crypto.test.ts verifies cross-language fixtures from private/account and degrades with describe.skipIf(!existsSync(...)), so a fixture change there silently changes what this key proves rather than failing it.
    submodules: ['private/renet', 'private/account'],
    paths: [
      // The shadow-run step every ct-tests job now carries: it `uses:` this local composite, which resolves from the WORKSPACE, so the job's closure has to hold it or a change to the action does not re-run this key.
      '.github/actions/bws-secrets',
      // The app-token step the submodule checkout needs to authenticate.
      '.github/actions/app-token',
      // rediacc_ci.testrun.unit (the port of run-unit.sh) runs the workspace suites. scope-map.cjs:266 additionally names www and workers, both of which the coverage config reaches.
      'packages/shared',
      'packages/cli',
      'packages/provisioning',
      'packages/e2e-tests',
      'packages/www',
      'packages/json',
      'packages/locales',
      'workers',
      // The runner, `python3 -m rediacc_ci.testrun.unit`, and everything it imports.
      '.ci/rediacc_ci',
      '.github/actions/setup-workspace',
      'package.json',
      'package-lock.json',
      '.npmrc',
      '.github/workflows/ct-tests.yml',
    ],
  },
};

// --------------------------------------------------------------------------- PURE CORE. No network, no git, no clock. Everything below the io line feeds this; the unit gate (.ci/rediacc_ci/tests/gates/test_gate_greenlight.py) drives it directly with fixtures. ---------------------------------------------------------------------------

// The leaf of a reusable-workflow job name. See CLOSURES.renet.jobNames.
function jobLeafName(name) {
  const parts = String(name ?? '').split(' / ');
  return parts[parts.length - 1].trim();
}

// Resolve a candidate field that may be a value or a zero-argument function. The function form is what makes cheap-first ordering real rather than stylistic, exactly as in scope-engine.cjs's attestPlan: a candidate refused on its job conclusion never pays for the gitlink call, and one refused on its gitlink never pays for the closure listing, which is the expensive one.
function pull(field) {
  return typeof field === 'function' ? field() : field;
}

function errText(e) {
  return e?.message ? e.message : String(e);
}

// One candidate, one verdict. NEVER throws: a throw from any lazy fetch becomes a named refusal, because an unreadable candidate and an unusable one have the same consequence (no greenlight from this candidate) and only the reason string should differ.
function evaluateCandidate(candidate, { jobNames, wantGitlinks, wantClosureHash }) {
  if (!candidate || typeof candidate !== 'object') {
    return { usable: false, reason: 'no-candidate' };
  }

  // RULE ORDER IS COST ORDER, NOT PRECEDENCE. All three rules are ANDed, so reordering cannot change a verdict, only which refusal reason the trail records. Rule 2 goes first because it is answered from a `private` directory listing that is cached across every key and every candidate, where rule 1 costs a paginated jobs read (1-2s) per candidate. On pointer-bump-heavy history
  // `pointer-differs` is the dominant refusal, so asking it first is what keeps a walk over 25 candidates inside the budget. The anti-chaining property lives in rule 1 itself, not in its position.

  // Rule 2: every pinned submodule points at the same commit. An empty `wantGitlinks` is legal and makes this vacuous, which is the honest answer for a job that checks out no submodules at all.
  let gitlinks;
  try {
    gitlinks = pull(candidate.gitlinks);
  } catch (e) {
    return { usable: false, reason: `gitlink-unreadable:${errText(e)}` };
  }
  if (!gitlinks || typeof gitlinks !== 'object') {
    return { usable: false, reason: 'gitlink-unreadable:not-a-map' };
  }
  for (const path of Object.keys(wantGitlinks)) {
    if (!gitlinks[path] || gitlinks[path] !== wantGitlinks[path]) {
      return { usable: false, reason: 'pointer-differs' };
    }
  }

  // Rule 1: the job RAN and SUCCEEDED. This is the rule that stops evidence chaining across reduced runs, so it refuses loudest.
  //
  // EVERY name in `jobNames` must clear it. A matrix key whose five legs are one job short, or four green and one skipped, proves nothing about the missing leg, and accepting partial evidence would let exactly the leg a PR breaks be the one that never ran.
  let jobs;
  try {
    jobs = pull(candidate.jobs);
  } catch (e) {
    return { usable: false, reason: `jobs-unreadable:${errText(e)}` };
  }
  if (!Array.isArray(jobs)) {
    return { usable: false, reason: 'jobs-unreadable:not-a-list' };
  }
  // Only a multi-leg key tags its refusal with the leg that caused it; a single-name key keeps the bare reason, which is what the trail table and every existing assertion read.
  const tag = (name) => (jobNames.length > 1 ? `@${name}` : '');
  for (const jobName of jobNames) {
    const matches = jobs.filter((j) => j && jobLeafName(j.name) === jobName);
    if (matches.length === 0) {
      return { usable: false, reason: `job-not-run${tag(jobName)}` };
    }
    if (matches.length > 1) {
      // Two jobs answering to one name means the name no longer identifies the
      // suite, so no reading of it is evidence. Refusing costs a full round;
      // guessing would spend somebody else's green on an unknown job.
      return { usable: false, reason: `job-ambiguous${tag(jobName)}` };
    }
    const conclusion = matches[0].conclusion;
    if (conclusion === 'skipped') {
      // The intent-versus-outcome case. A scope-skipped job reports exactly this and is indistinguishable from a green one at run level, which is why greenlight evidence is always the job conclusion.
      return { usable: false, reason: `job-not-run${tag(jobName)}` };
    }
    if (conclusion !== 'success') {
      const c = conclusion ?? 'null';
      return { usable: false, reason: `job-failed:${c}${tag(jobName)}` };
    }
  }

  // Rule 3: the console-side inputs are byte-identical.
  let closureHash;
  try {
    closureHash = pull(candidate.closureHash);
  } catch (e) {
    return { usable: false, reason: `closure-unreadable:${errText(e)}` };
  }
  if (!closureHash || closureHash !== wantClosureHash) {
    return { usable: false, reason: 'closure-differs' };
  }

  return { usable: true, reason: 'job-green-same-inputs' };
}

// The whole decision for one key. Returns the first usable candidate; the caller orders candidates newest-first, so "first" means "most recent proof".
//
// `trail` records every candidate examined with its refusal reason. It is the only thing that makes a non-greenlight diagnosable: without it, "no match" and "the API returned nothing" read identically in the job log, which is the unreadable-instrument failure the scope engine was written to fix.
function evaluateGreenlight({ key, wantGitlinks, wantClosureHash, candidates }) {
  const trail = [];
  const closure = CLOSURES[key];
  if (!closure) {
    return { greenlit: false, reason: `unknown-key:${key}`, trail };
  }
  const want = wantGitlinks || {};
  // A key that DECLARES submodules must have read every one of them. An unreadable pointer is a stale table or a broken checkout, not a free pass: proceeding would compare an empty set and greenlight on rule 3 alone. A key that declares none is unaffected, which is why the guard is over the declared list rather than over `want` being non-empty.
  for (const path of closure.submodules) {
    if (!want[path]) {
      return { greenlit: false, reason: 'no-local-gitlink', trail };
    }
  }
  if (!wantClosureHash) {
    return { greenlit: false, reason: 'no-local-closure', trail };
  }
  const list = Array.isArray(candidates) ? candidates : [];
  if (list.length === 0) {
    return { greenlit: false, reason: 'no-candidates', trail };
  }
  for (const candidate of list) {
    const verdict = evaluateCandidate(candidate, {
      jobNames: closure.jobNames,
      wantGitlinks: want,
      wantClosureHash,
    });
    trail.push({ run_id: candidate?.runId ?? null, ...verdict });
    if (verdict.usable) {
      return { greenlit: true, runId: candidate.runId, reason: verdict.reason, trail };
    }
  }
  return { greenlit: false, reason: 'no-usable-candidate', trail };
}

// Hash a { path -> object-sha } map into one key. Sorted so the map's
// iteration order cannot change the answer, and NUL-delimited so no path can forge a different map's serialization by containing the delimiter.
function closureHashOf(shaByPath) {
  const h = createHash('sha256');
  for (const p of Object.keys(shaByPath).sort((a, b) => Number(a > b) - Number(a < b))) {
    h.update(p);
    h.update('\0');
    h.update(String(shaByPath[p]));
    h.update('\0');
  }
  return h.digest('hex');
}

// --------------------------------------------------------------------------- IO. git for the local side, gh for the candidate side. ---------------------------------------------------------------------------

function defaultRun(cmd, args, timeoutMs) {
  const { execFileSync } = require('node:child_process');
  return execFileSync(cmd, args, {
    encoding: 'utf8',
    maxBuffer: 64 * 1024 * 1024,
    timeout: Math.max(1000, timeoutMs),
  });
}

// Concatenated JSON objects, one per --paginate page. Borrowed verbatim in spirit from scope-engine.cjs:554: JSON.parse on the raw stream works for a single page and throws the moment a run outgrows per_page, which is the shape a growing pipeline drifts into silently.
function parseJsonStream(text) {
  const values = [];
  let depth = 0;
  let inStr = false;
  let esc = false;
  let start = -1;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (start === -1) {
      if (c !== '{' && c !== '[') continue;
      start = i;
      depth = 0;
    }
    if (inStr) {
      if (esc) esc = false;
      else if (c === '\\') esc = true;
      else if (c === '"') inStr = false;
      continue;
    }
    if (c === '"') inStr = true;
    else if (c === '{' || c === '[') depth++;
    else if (c === '}' || c === ']') {
      depth--;
      if (depth === 0) {
        values.push(JSON.parse(text.slice(start, i + 1)));
        start = -1;
      }
    }
  }
  return values;
}

// The local half: what THIS checkout is asking to be greenlit for.
//
// It reads HEAD, which under a pull_request is the synthetic merge commit, and that is the correct subject: the merge commit's gitlink and closure are what the jobs would actually run against.
function createLocalReader({ repoRoot, run = defaultRun }) {
  const git = (...args) => run('git', ['-C', repoRoot, ...args], 15000);

  // `<mode> SP <type> SP <sha> TAB <path>`. Works uniformly for blobs, trees and gitlinks, which is why the closure table can mix files and directories without the caller caring which is which.
  const objectShaAt = (path) => {
    const line = git('ls-tree', 'HEAD', '--', path).split('\n')[0];
    if (!line) return null;
    const m = /^\d+ \w+ ([0-9a-f]{40})\t/.exec(line);
    return m ? m[1] : null;
  };

  return {
    // { path -> sha } for the declared submodule list. An unreadable pointer
    // is left OUT of the map rather than recorded as null, so the caller's completeness check is a plain key presence test.
    gitlinkShas: (paths) => {
      const shas = {};
      for (const p of paths) {
        const sha = objectShaAt(p);
        if (sha) shas[p] = sha;
      }
      return shas;
    },
    // Throws on a path the table declares but the tree does not have. That is a STALE TABLE, not a missing greenlight, and it must be loud: silently hashing an absent path as empty would keep matching other equally stale candidates forever. test_gate_greenlight.py asserts every declared path exists, so this throw is a backstop rather than the primary detector.
    closureHash: (paths) => {
      const shas = {};
      for (const p of paths) {
        const sha = objectShaAt(p);
        if (!sha) throw new Error(`closure path absent from HEAD: ${p}`);
        shas[p] = sha;
      }
      return closureHashOf(shas);
    },
  };
}

// The candidate half. Every method THROWS on anything unusable, and the throw is the interface: evaluateCandidate turns it into a named refusal. Returning a benign-looking empty value instead would read as positive evidence of absence, which is the one answer this must never fabricate.
function createCandidateReader({ repo, deadline, run = defaultRun }) {
  const remaining = () => deadline - Date.now();
  const gh = (...args) => {
    const left = remaining();
    if (left <= 0) throw new Error('budget exhausted');
    return run('gh', args, left);
  };

  // Caches are keyed by head_sha, not by run id: reruns and several PRs on one commit share every content answer, and the same candidate is examined once per key requested.
  const jobsCache = new Map();
  const contentsCache = new Map();

  const listRuns = (limit) => {
    const text = gh(
      'api',
      `repos/${repo}/actions/workflows/ci.yml/runs?status=completed&per_page=${limit}`
    );
    const pages = parseJsonStream(text);
    if (pages.length === 0) throw new Error('runs payload carried no JSON');
    return pages.flatMap((p) => (Array.isArray(p) ? p : p?.workflow_runs || []));
  };

  const jobsFor = (runId) => {
    if (!jobsCache.has(runId)) {
      const text = gh('api', `repos/${repo}/actions/runs/${runId}/jobs?per_page=100`, '--paginate');
      const pages = parseJsonStream(text);
      if (pages.length === 0) throw new Error('jobs payload carried no JSON');
      jobsCache.set(
        runId,
        pages.flatMap((p) => (Array.isArray(p) ? p : p?.jobs || []))
      );
    }
    return jobsCache.get(runId);
  };

  // One listing per PARENT directory rather than one call per path. The listing carries an object sha for every entry whatever its type (file, dir, submodule), so the eight-path renet closure costs four calls instead of eight and packages/shared is answerable at all: a contents call on a directory returns its entries, never its own tree sha.
  const listDir = (ref, dir) => {
    const cacheKey = `${ref}:${dir}`;
    if (!contentsCache.has(cacheKey)) {
      const suffix = dir ? `/${dir}` : '';
      const text = gh('api', `repos/${repo}/contents${suffix}?ref=${ref}`);
      const pages = parseJsonStream(text);
      const entries = pages.flatMap((p) => (Array.isArray(p) ? p : [p]));
      const byName = new Map();
      for (const e of entries) if (e?.name) byName.set(e.name, e.sha);
      contentsCache.set(cacheKey, byName);
    }
    return contentsCache.get(cacheKey);
  };

  const shaAt = (ref, path) => {
    const idx = path.lastIndexOf('/');
    const dir = idx === -1 ? '' : path.slice(0, idx);
    const name = idx === -1 ? path : path.slice(idx + 1);
    const entry = listDir(ref, dir).get(name);
    // Absent is a legitimate answer, not an error: the candidate commit simply did not carry that path, which makes its closure differ from ours.
    return entry || null;
  };

  return {
    listRuns,
    jobsFor,
    gitlinkShasAt: (ref, paths) => {
      const shas = {};
      for (const p of paths) {
        const sha = shaAt(ref, p);
        if (sha) shas[p] = sha;
      }
      return shas;
    },
    closureHashAt: (ref, paths) => {
      const shas = {};
      for (const p of paths) shas[p] = shaAt(ref, p) || '';
      return closureHashOf(shas);
    },
    remaining,
  };
}

// --------------------------------------------------------------------------- CLI ---------------------------------------------------------------------------

function usage() {
  return [
    'usage: greenlight.cjs --key <key> [--key ...]',
    '                     [--repo owner/name] [--limit N] [--budget SECONDS] [--debug]',
    '',
    'Prints `run_<key>=false` and `evidence_<key>=<run-id>` on stdout for every',
    'key whose exact inputs were already executed green by another run.',
    'Prints nothing on stdout otherwise. Always exits 0.',
    '',
    // Generated from the table rather than restated beside it, so a key added to CLOSURES can never be missing from the help.
    `keys, most expensive first: ${Object.keys(CLOSURES).join(', ')}`,
  ].join('\n');
}

function main(argv) {
  const keys = [];
  let repo = process.env.GITHUB_REPOSITORY || '';
  let limit = 25;
  let budgetSeconds = 60;
  let debug = false;
  const repoRoot = require('node:path').resolve(__dirname, '../../..');

  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--key') keys.push(argv[++i]);
    else if (a === '--repo') repo = argv[++i];
    else if (a === '--limit') limit = Number(argv[++i]);
    else if (a === '--budget') budgetSeconds = Number(argv[++i]);
    else if (a === '--debug') debug = true;
    else if (a === '--help' || a === '-h') {
      process.stdout.write(`${usage()}\n`);
      return 0;
    } else {
      process.stderr.write(`greenlight: unknown argument ${a}\n${usage()}\n`);
      return 0;
    }
  }

  const note = (s) => process.stderr.write(`${s}\n`);

  if (keys.length === 0) {
    note('greenlight: no --key given, nothing to decide');
    return 0;
  }
  if (!repo) {
    note('greenlight: no --repo and no GITHUB_REPOSITORY, so no candidates are reachable');
    return 0;
  }
  for (const k of keys) {
    if (!CLOSURES[k]) {
      note(`greenlight: unknown key '${k}', refusing to decide anything`);
      return 0;
    }
  }

  // The budget covers the WHOLE invocation, all keys included, because it exists to bound `initialize`, which every other job waits on. Overrunning it stalls the pipeline; giving up early costs one full round.
  const deadline = Date.now() + Math.max(1, budgetSeconds) * 1000;
  const selfRunId = process.env.GITHUB_RUN_ID ? String(process.env.GITHUB_RUN_ID) : null;

  const local = createLocalReader({ repoRoot });
  const reader = createCandidateReader({ repo, deadline });

  let runs;
  try {
    runs = reader.listRuns(limit);
  } catch (e) {
    note(`greenlight: candidate listing failed (${errText(e)}), so nothing is greenlit`);
    return 0;
  }

  // Newest first is what the API already returns; the dedupe keeps that order so the first usable candidate is the most recent proof.
  const seen = new Set();
  const runRows = [];
  for (const r of runs) {
    if (!r?.id || !r.head_sha) continue;
    if (selfRunId && String(r.id) === selfRunId) continue;
    if (seen.has(r.head_sha)) continue;
    seen.add(r.head_sha);
    runRows.push({ runId: r.id, headSha: r.head_sha });
  }

  if (debug) {
    note(`greenlight: repo=${repo} candidates=${runRows.length} budget=${budgetSeconds}s`);
  }

  const emit = [];
  for (const key of keys) {
    const closure = CLOSURES[key];

    let wantGitlinks = {};
    let wantClosureHash = null;
    try {
      wantGitlinks = local.gitlinkShas(closure.submodules);
      wantClosureHash = local.closureHash(closure.paths);
    } catch (e) {
      note(`greenlight[${key}]: local inputs unreadable (${errText(e)}), nothing is greenlit`);
      continue;
    }

    const candidates = runRows.map((row) => ({
      runId: row.runId,
      headSha: row.headSha,
      jobs: () => reader.jobsFor(row.runId),
      gitlinks: () => reader.gitlinkShasAt(row.headSha, closure.submodules),
      closureHash: () => reader.closureHashAt(row.headSha, closure.paths),
    }));

    const verdict = evaluateGreenlight({ key, wantGitlinks, wantClosureHash, candidates });

    if (debug) {
      const pins = closure.submodules.map((p) => `${p}=${(wantGitlinks[p] || '').slice(0, 8)}`);
      note('');
      note(`greenlight[${key}] jobs='${closure.jobNames.join("', '")}'`);
      note(`greenlight[${key}] pins=${pins.length > 0 ? pins.join(' ') : '(none)'}`);
      note(`greenlight[${key}] closure=${wantClosureHash} (${closure.paths.length} paths)`);
      note(`  ${'run id'.padEnd(13)} ${'head'.padEnd(9)} verdict`);
      for (let i = 0; i < verdict.trail.length; i++) {
        const t = verdict.trail[i];
        const head = (runRows[i]?.headSha ? runRows[i].headSha : '').slice(0, 8);
        note(`  ${String(t.run_id).padEnd(13)} ${head.padEnd(9)} ${t.reason}`);
      }
      note(
        `greenlight[${key}] VERDICT: ${verdict.greenlit ? 'GREENLIT' : 'no'} (${verdict.reason})`
      );
    }

    if (verdict.greenlit) {
      // The ONLY thing this program ever puts on stdout, and the asymmetry is
      // the fail-open: `=false` is the single value that can shrink a round,
      // so it is the single value emitted. There is deliberately no `=true`
      // form to get wrong.
      emit.push(`run_${key}=false`);
      emit.push(`evidence_${key}=${verdict.runId}`);
      note(`greenlight[${key}]: GREENLIT by run ${verdict.runId}`);
    } else {
      note(`greenlight[${key}]: no greenlight (${verdict.reason})`);
    }
  }

  if (emit.length > 0) process.stdout.write(`${emit.join('\n')}\n`);
  return 0;
}

module.exports = {
  CLOSURES,
  closureHashOf,
  createCandidateReader,
  createLocalReader,
  evaluateCandidate,
  evaluateGreenlight,
  jobLeafName,
  parseJsonStream,
};

if (require.main === module) {
  // Nothing above may take the process down. A crash here would be a crash in `initialize`, which every job needs, so an engine defect would stop the pipeline rather than merely failing to shrink it.
  let code = 0;
  try {
    code = main(process.argv.slice(2));
  } catch (e) {
    process.stderr.write(`greenlight: unhandled ${errText(e)}, nothing is greenlit\n`);
    code = 0;
  }
  process.exit(code);
}
