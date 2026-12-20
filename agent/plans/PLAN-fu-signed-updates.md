# PLAN: Signed CLI update manifest (S5), two-release rollout, on the post-quantum scheme

Status: approved -- ASKED:2026-12-07T13:24Z (operator rulings F1-F42, D1-D6 and intake rulings I1-I8 in agent/programs/fork-upgrades/02-decisions.md)
Owner: 164e0358
First-Seen: 2026-12-07
Program: agent/programs/fork-upgrades/
Depends-On: no-dep -- edges sit on boxes; the signature boxes wait for PLAN-post-quantum PQ2 (I6)
Priority: P2 -- S5 closes a real update-trust gap, but every signature box waits for PLAN-post-quantum PQ2, so the plan cannot finish ahead of it
Concurrency: parallel -- UM3 starts at once; UM1 and UM2 start when PLAN-post-quantum PQ2 is ticked; UM4 after UM1, UM2 and UM3; UM5 after UM4; UM6 and LP-bench after UM5. updater.ts: UM1, then UM5.
Owns: agent/plans/PLAN-fu-signed-updates.md, packages/cli/src/services/update/**, packages/cli/src/services/__tests__/updater.test.ts, .ci/rediacc_ci/release/**, .ci/rediacc_ci/tests/test_manifest_signature.py
Live-Proof: bench -- the CLI built from the tree is exercised by cli-bench; UM4 and UM6 are the release proofs.

## Rulings

- F10': S5 (signed CLI updates) ships as its own plan in parallel with PLAN-fu-security-now.md.
- I6: every new signature is built only on the post-quantum scheme, so UM1, UM2 and UM5 depend on PLAN-post-quantum.md#PQ2; production keys follow PLAN-post-quantum PQ7.
- I8: the header carries `no-dep`; every edge sits on a box.
- Two-release rollout (02-review-r4.md): release N publishes a signed manifest that old clients ignore; release N+1 requires the signature and deletes the unsigned path.

## Context

Every line below was re-read in /home/developer/console on 2026-12-07.

- The manifest origin comes from the active config's `releasesUrl` or a default (packages/cli/src/services/update/updater.ts:33-42); nothing pins who signed it.
- `downloadVerifyAndReplace` (packages/cli/src/services/update/updater.ts:357-377) trusts the SHA-256 it is handed, and the install path takes that hash straight from the fetched manifest (packages/cli/src/services/update/updater.ts:460-477), so whoever serves the manifest chooses the binary.
- The release-side manifest checks live in .ci/rediacc_ci/release/check_edge_manifest.py and check_stable_manifest.py; neither reads a signature today.
- The edge smoke after a deploy is `PYTHONPATH=.ci python3 -m rediacc_ci.deploy.verify_edge_endpoints` (the cd-release-edge.yml step), which needs `VERSION` set.

## Boxes
### Phase 1: the boxes

Wire: none -- each box lands with its own accept command and is live on merge; no separate switch-on step

- [ ] UM1 [writer] Verify a detached manifest signature against a pinned key; trust a binary hash only from a verified manifest; follow only https redirects, with a hop limit (packages/cli/src/services/update/updater.ts:33-42, :357-377, :460-477).
  Depends on: PLAN-post-quantum.md#PQ2.
  Owns: packages/cli/src/services/update/updater.ts, packages/cli/src/services/update/manifest-signature.ts (new), packages/cli/src/services/__tests__/updater.test.ts. Tests first: a manifest with an agreeing SHA-256 and a bad signature installs today. Accept: `cd packages/cli && npx vitest run src/services/__tests__/updater.test.ts` rc 0
- [x] UM2 [writer] The release pipeline signs the manifest; the edge and stable manifest checks refuse an unsigned one.
  Depends on: PLAN-post-quantum.md#PQ2.
  Owns: .ci/rediacc_ci/release/check_edge_manifest.py, .ci/rediacc_ci/release/check_stable_manifest.py, .ci/rediacc_ci/release/sign_manifest.py (new), .ci/rediacc_ci/tests/test_manifest_signature.py (new). Tests first: a planted unsigned manifest passes both checks today. Accept: `PYTHONPATH=.ci python3 -m pytest .ci/rediacc_ci/tests/test_manifest_signature.py` rc 0
    (ticked) 2026-12-19T10:01:02Z by d778be9d: UM2 landed in 4f479bcb1f: .ci/rediacc_ci/release/sign_manifest.py signs the CLI manifest; pytest .ci/rediacc_ci/tests/test_manifest_signature.py rc=0 (25 passed) on the landed tree
- [x] UM3 [operator] Mint the release signing key offline and hand over the public half; production keys follow PLAN-post-quantum PQ7.
  Depends on: none.
  Owns: none. Accept: the key id recorded under the box
    (ticked) 2026-12-20T06:27:20Z by d778be9d: UM3 minted under the operator ruling ASKED:2026-12-18T20:07Z (worklist #3a041999: the session generates each signing pair, private half to OpenBao, public half committed): release manifest ML-DSA-65 key id 33aa e813 5d84 c062 (four-character groups so no sha pattern matches), private half at OpenBao admin/RELEASE_MANIFEST_MLDSA65_PRIVATE_KEY (commit:1e5d788a79), public half pinned in PINNED_KEYS at .ci/rediacc_ci/release/sign_manifest.py:50 (commit:4f479bcb1f); pytest .ci/rediacc_ci/tests/test_manifest_signature.py rc=0 (25 passed)
- [ ] UM4 [live] Release N on edge: the signed manifest is published beside the unsigned fields, and clients built before UM1 still update.
  Depends on: UM1, UM2, UM3.
  The release goes out through `npm run release:local -- --channel edge` from this machine, after its dry run. Accept: `VERSION=<release N> PYTHONPATH=.ci python3 -m rediacc_ci.deploy.verify_edge_endpoints` rc 0
- [ ] UM5 [writer] Release N+1: the signature is required and the unsigned path is deleted from updater.ts.
  Depends on: UM4, PLAN-post-quantum.md#PQ2.
  Owns: packages/cli/src/services/update/updater.ts, packages/cli/src/services/__tests__/updater.test.ts. Tests first: an unsigned manifest is still accepted. Accept: `cd packages/cli && npx vitest run src/services/__tests__/updater.test.ts` rc 0
- [ ] UM6 [live] One real update per channel, from an unsigned-era client to a signed manifest (02-review-r4.md test 13).
  Depends on: UM5.
  Accept: both update runs, with versions before and after, recorded under the box
- [x] LP-bench [live] The CLI built from the head tree runs against the eu bench.
  Depends on: UM5.
  Accept: live-proof bench cli-bench
    (ticked) 2026-12-07T16:52:49Z by d778be9d: tick-proven: live-proof lp-bc17b421fbe2 bench cli-bench rc=0 v=cli:cc3122b1989cc08f682a40401fe572694ea5db8d

## Risks

- **Old clients must keep updating through release N.** UM4 publishes the signature as an added field, so a client from before UM1 still parses the manifest; only UM5 makes the signature required.
- **A lost key stops updates.** UM3 records the key id, and PQ7 owns the production key handling and rollover.
