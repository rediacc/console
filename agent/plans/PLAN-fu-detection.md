# PLAN: Detection: signed vulndb on data.rediacc.com, machine inventory, offline matcher, daily scan, advisory producer, change cases, image_findings (F2, F25, F32, F33, F7)

Status: approved -- ASKED:2026-12-07T13:24Z (operator rulings F1-F42, D1-D6 and intake rulings I1-I8 in agent/programs/fork-upgrades/02-decisions.md)
Owner: 164e0358
First-Seen: 2026-12-07
Program: agent/programs/fork-upgrades/
Depends-On: no-dep -- edges sit on boxes; the signed-feed boxes DT2, DT3 and DT4 wait for PLAN-post-quantum.md#PQ2 (I6)
Priority: P2 -- detection is the input every rehearsal and apply reads, and F40 runs it beside the foundation; nothing here closes a live security gap, so it ranks below the security and foundation plans
Concurrency: parallel -- DT1, DT5, DT9 and DT10 start at once; DT2 and DT3 when PQ2 is ticked. One lease at a time per file: private/renet/pkg/vulndb/** and .ci/rediacc_ci/ops/publish_vulndb.py DT2, DT3, DT6, DT7, then PLAN-fu-rehearsal RH8; private/renet/pkg/inventory/** DT5, DT8, then PLAN-fu-foundation-cluster FC1 (kube.go only); packages/cli/src/services/ai/tools.ts after the sma plans (GR1, CK15, CK11, GR19, CL7, CL13), then DT11, then PLAN-fu-rehearsal RH11; GEN DT13 in its turn with the other GEN boxes of the program. Migration 0216 is DT10's; PLAN-fu-approvals AK1 takes 0217; both re-number at landing if main moved.
Owns: agent/plans/PLAN-fu-detection.md, packages/cli/src/services/server/bundle/models.ts, packages/cli/src/services/server/bundle/vulndb.ts (new), packages/cli/src/services/server/__tests__/bundle-origin.test.ts (new), packages/cli/src/services/server/__tests__/bundle-vulndb.test.ts (new), private/renet/pkg/vulndb/** (new, except malware.go), private/renet/pkg/inventory/** (new, except kube.go), private/renet/pkg/models/keys/keys.go, private/renet/cmd/renet/repository_inventory.go (new), private/renet/cmd/renet/repository_scan.go (new), private/renet/cmd/renet/repository_scan_test.go (new), private/renet/cmd/renet/job_command_kinds.go, .ci/rediacc_ci/ops/publish_vulndb.py (new), .ci/rediacc_ci/tests/test_ops_publish_vulndb.py (new), packages/shared/src/findings/babysit.ts, packages/cli/src/services/babysit/collect.ts, packages/shared/src/advisory/case.ts, packages/shared/src/advisory/schema.ts, private/account/src/services/fix-case.service.ts, private/account/src/db/schema.ts (the change-case kind column only), private/account/drizzle/0216_*.sql (new), private/account/src/routes/on-premise-index.ts, packages/cli/src/services/ai/tools/image-findings.ts (new), packages/cli/src/services/ai/tools.ts (the image_findings registration and search kinds only), packages/cli/src/commands/repo-scan.ts (new), packages/shared/src/cli-contract/data/contract.generated.ts, packages/cli/src/config/command-docs.ts, packages/cli/src/i18n/locales/*/cli.json
Live-Proof: hostinger, bench -- the renet scan verb is renet served code (renet-live on hostinger); the change-case schema and the on-prem /vulndb/ route are account code (account-smoke on bench)

## Rulings

Every ruling lives in agent/programs/fork-upgrades/package/DECISIONS.md (later rows supersede earlier ones); this plan references them and does not restate them.

- F2: storage on data.rediacc.com under vulndb/, the pkg/models signing scheme with its own key, per-OS-release shards, the last good copy cached, on-prem /vulndb/ and the offline-bundle snapshot; BM25 search kind and a structured tool, no vectors (DT1, DT2, DT3, DT11, DT12).
- F25: public catalogue data signed, not encrypted (DT2, DT3).
- F26: no automatic cross-customer sharing; the feed is Rediacc's own (DT3).
- F32: all four coverage classes: Debian, Ubuntu and Alpine; the RHEL family; language packages report-only; end-of-life bases from the signed catalog (DT3, DT5, DT7, DT8).
- F33: the daily detection scan runs on the machine after the signed feed updates (DT6).
- F7: advisory cases generalise into change cases (upgrade, security fix, maintenance) (DT10).
- F40: detection runs in the foundation wave, beside PLAN-fu-foundation.md, not behind it.
- I6: new signatures wait for PLAN-post-quantum PQ2; DT2, DT3 and DT4 are those boxes.
- I8: the header carries no-dep; every edge sits on a box.

This file is public: defect ids and file:line only, never trigger-level detail.

## Context

Every line below was re-read in /home/developer/console on 2026-12-07.

- Two origins for one bundle: the CLI derives the models root from the release channel's base URL without its `/cli` path (`modelsBase`, packages/cli/src/services/server/bundle/models.ts:58-60), while renet pins `DefaultOrigin = "https://data.rediacc.com/models/"` (private/renet/pkg/models/source_http.go:15). DT1 makes one origin and one pointer format before vulndb adds a second consumer.
- The signing scheme DT2 reuses: content-addressed `objects/<sha256>`, `manifests/<version>.json` and `channels/<channel>.json`, each with a detached base64 Ed25519 `.sig` (private/renet/pkg/models/bundle.go:6-13). Under I6 the vulndb key is built on the PQ2 scheme, not on Ed25519.
- One key today: `var ModelPublicKey string` (private/renet/pkg/models/keys/keys.go:12); DT2 adds a per-purpose vulndb key beside it.
- The account-side advisory source watches a fixed seed of 16 components (`ADVISORY_COMPONENT_SEED`, private/account/src/services/advisory/sources/components.ts:30-67): Debian and Alpine package names plus four Go modules. Nothing reads what a machine's images actually contain; DT5 and DT6 replace the guess with an inventory.
- The babysitter collects health, containers and backup streams only (`BabysitProducers`, packages/shared/src/findings/babysit.ts:400-409; `collectBabysitFindings` at :427); no producer emits an `advisory.*` finding (DT9).
- Advisory case rows carry states and verdicts (`ADVISORY_CASE_STATES`, packages/shared/src/advisory/case.ts:15; `ADVISORY_CASE_VERDICTS`, :29) and no kind, so a case cannot say upgrade or maintenance (DT10).
- The existing model publisher is `rediacc_ci.ops.publish_models` (.ci/rediacc_ci/ops/publish_models.py, tested by .ci/rediacc_ci/tests/test_ops_publish_models.py); the vulndb publisher sits beside it and reuses its sign and upload path.
- No `private/renet/pkg/vulndb`, `private/renet/pkg/inventory`, `repository_inventory.go` or `repository_scan.go` exists today. The highest drizzle migration is private/account/drizzle/0215_ai_runners.sql, so 0216 is free at write time.

## Boxes
### Phase 1: the boxes

Wire: none -- each box lands with its own accept command and is live on merge; no separate switch-on step

For every writer box the failing test and its fix land in one commit, with the red run quoted in the commit body; no red-only commit is pushed.

- [x] DT1 [writer] One origin and one pointer format for the data bundles: the CLI models root (packages/cli/src/services/server/bundle/models.ts:58-60) and renet's DefaultOrigin (private/renet/pkg/models/source_http.go:15) agree.
  Depends on: none.
  Owns: packages/cli/src/services/server/bundle/models.ts, packages/cli/src/services/server/__tests__/bundle-origin.test.ts (new). Tests first: an origin-equality test comparing the CLI root with the renet constant fails today. Accept: `cd packages/cli && npx vitest run src/services/server` rc 0
    (ticked) 2026-12-07T17:40:22Z by d778be9d: present (survey judge, round ecf12aa9): landed 9b797f8bbc, every clause found in the tree; packages/cli/src/services/server/bundle/models.ts:59
- [x] DT2 [writer] vulndb verifier on the pkg/models layout with a per-purpose key, a signed date and a "detection data stale" state; the last good copy is kept.
  Depends on: PLAN-post-quantum.md#PQ2.
  Owns: private/renet/pkg/vulndb/** (new, except malware.go), private/renet/pkg/models/keys/keys.go. Tests first: a replayed older pointer is accepted. Accept: `cd private/renet && go test ./pkg/vulndb/...` rc 0
    (ticked) 2026-12-24T06:30:26Z by d778be9d: landed commit:aafb1c9fd2 (renet 2d3ac706 f4e872ab b6815b0a); go test ./pkg/vulndb/... rc=0, run again by the lead rc=0
- [x] DT3 [writer] Publisher: reduced OSV rows for Debian, Ubuntu and Alpine, plus KEV and the end-of-life catalog, sharded per OS release and signed.
  Depends on: PLAN-post-quantum.md#PQ2.
  Owns: .ci/rediacc_ci/ops/publish_vulndb.py (new), .ci/rediacc_ci/tests/test_ops_publish_vulndb.py (new). Tests first: two runs over the same input give different shard hashes. Accept: `PYTHONPATH=.ci python3 -m pytest .ci/rediacc_ci/tests/test_ops_publish_vulndb.py` rc 0
    (ticked) 2026-12-19T11:08:28Z by d778be9d: box judge tick: landed commit:c58cb27ad6d1 commit:a8fa2370f68c commit:baaf87e91ff2; 6/6 clause(s) met; accept: 1 command(s) rc 0
- [ ] DT4 [operator] Mint the vulndb signing key offline and run the first signed publish to data.rediacc.com.
  Depends on: DT3, PLAN-post-quantum.md#PQ2.
  Owns: none. Accept: `curl -fsS -o /dev/null https://data.rediacc.com/vulndb/channels/stable.json` rc 0; door:operator-only for the key ceremony
- [x] DT5 [writer] Machine inventory: each image resolved to its OS release and package database, read from the layers without running the image.
  Depends on: none.
  Owns: private/renet/pkg/inventory/** (new, except kube.go), private/renet/cmd/renet/repository_inventory.go (new). Tests first: a fixture layer tar yields no OS release today. Accept: `cd private/renet && go test ./pkg/inventory/...` rc 0
    (ticked) 2026-12-07T16:29:48Z by d778be9d: box judge tick: landed commit:51f98cf16932 commit:d41340b3711c commit:392889541e53; 4/4 clause(s) met; accept: 1 command(s) rc 0
- [ ] DT6 [writer] Offline matcher, and `renet repo scan` as a daily detached job after the feed updates.
  Depends on: DT2, DT5.
  Owns: private/renet/pkg/vulndb/match.go (new), private/renet/cmd/renet/repository_scan.go (new), private/renet/cmd/renet/repository_scan_test.go (new), private/renet/cmd/renet/job_command_kinds.go. Tests first: a package at the fixed version is still flagged. Accept: `cd private/renet && go test ./pkg/vulndb/... && go test ./cmd/renet/ -run 'Scan'` rc 0
- [ ] DT7 [writer] RHEL-family shards (Alma, Rocky, RHEL) and the rpm version compare.
  Depends on: DT6.
  Owns: private/renet/pkg/vulndb/rpm.go (new), .ci/rediacc_ci/ops/publish_vulndb.py. Tests first: rpm epoch ordering is wrong. Accept: `cd private/renet && go test ./pkg/vulndb/...` rc 0
- [ ] DT8 [writer] Language packages inside images (npm, PyPI, Composer, Maven, Go modules), report-only.
  Depends on: DT7.
  Owns: private/renet/pkg/inventory/lang/** (new). Tests first: lockfile fixtures yield no packages. Accept: `cd private/renet && go test ./pkg/inventory/...` rc 0
- [x] DT9 [writer] Babysitter advisory producer: `collectBabysitFindings` (packages/shared/src/findings/babysit.ts:427) gains an advisory source fed by the machine scan.
  Depends on: none.
  Owns: packages/shared/src/findings/babysit.ts, packages/cli/src/services/babysit/collect.ts. Tests first: no `advisory.*` code is ever emitted. Accept: `cd packages/shared && npx vitest run src/findings && cd ../cli && npx vitest run src/services/babysit` rc 0
    (ticked) 2026-12-07T17:40:25Z by d778be9d: present (survey judge, round ecf12aa9): landed 790d3aa06c, every clause found in the tree; packages/shared/src/findings/babysit.ts:355
- [x] DT10 [writer] Change cases (upgrade, security fix, maintenance) generalising advisory cases (packages/shared/src/advisory/case.ts:15-35).
  Depends on: none.
  Owns: packages/shared/src/advisory/case.ts, packages/shared/src/advisory/schema.ts, private/account/src/services/fix-case.service.ts, private/account/src/db/schema.ts (the kind column only), private/account/drizzle/0216_*.sql (new; numbered at write time after the highest on main). Tests first: a `kind` field is rejected by the schema. Accept: `cd packages/shared && npx vitest run src/advisory && cd ../../private/account && npx vitest run tests/integration/fix-cases.test.ts` rc 0
    (ticked) 2026-12-19T11:45:05Z by d778be9d: landed c7ed2b9bff (Plan-Box trailer clauses=all, on HEAD); accept rerun 2026-12-19 rc=0: `cd packages/shared && npx vitest run src/advisory && cd ../../private/account && npx vitest run tests/integration/fix-cases.test.ts` rc 0
- [ ] DT11 [writer] The `image_findings` tool and the search kinds `advisories` and `images`, English-only.
  Depends on: DT6, PLAN-sma-chat-loop.md#CL3, PLAN-sma-chat-loop.md#CL13.
  Owns: packages/cli/src/services/ai/tools/image-findings.ts (new), packages/cli/src/services/ai/tools.ts (registration only). Tests first: the tool is absent from the registry. Accept: `cd packages/cli && npx vitest run src/services/ai` rc 0
- [ ] DT12 [writer] On-prem `/vulndb/` route and the offline-bundle vulndb snapshot.
  Depends on: DT2, PLAN-sma-onprem-ai.md#OP8.
  Owns: private/account/src/routes/on-premise-index.ts, packages/cli/src/services/server/bundle/vulndb.ts (new), packages/cli/src/services/server/__tests__/bundle-vulndb.test.ts (new). Tests first: a bundle verify without vulndb passes. Accept: `cd private/account && npx vitest run tests/integration/on-premise-routes.test.ts && cd ../../packages/cli && npx vitest run src/services/server` rc 0
- [ ] DT13 [writer] `rdc repo scan` and one GEN.
  Depends on: DT6.
  Owns: packages/cli/src/commands/repo-scan.ts (new), packages/shared/src/cli-contract/data/contract.generated.ts, packages/cli/src/config/command-docs.ts, packages/cli/src/i18n/locales/*/cli.json (13 locales). Tests first: the contract drift check fails until GEN is applied. Accept: `npm run check:cli-docs && the retired i18n aggregate check rc 0
- [ ] DTV1 [live] renet and account vm:check.
  Depends on: DT1, DT2, DT3, DT5, DT6, DT7, DT8, DT9, DT10, DT11, DT12, DT13.
  Owns: none. Accept: `npm run vm:check -- --changed` rc 0 with a VERIFIED receipt
- [ ] DTL1 [live] Bench: a planted outdated image is found by the daily scan; a read-only scan runs on hostinger. No check id exists.
  Depends on: DTV1, DT4.
  Accept: evidence recorded on this box: the planted image, the scan job id and its finding, and the hostinger scan command with its rc
- [x] LP-hostinger [live] The built renet runs on hostinger.
  Depends on: DTV1.
  Accept: live-proof hostinger renet-live
    (ticked) 2026-12-14T22:49:18Z by d778be9d: tick-proven: live-proof lp-c81df2eafb25 hostinger renet-live rc=0 v=renet@sha256:25d963cac0ef76c7c7879a85520b30cf5516b2fcc46c4edd3d098ff78843b7b0
- [x] LP-bench [live] The bench account Worker serves the branch: the change-case schema and the on-prem /vulndb/ route.
  Depends on: DTV1.
  Accept: live-proof bench account-smoke
    (ticked) 2026-12-09T17:11:55Z by d778be9d: tick-proven: live-proof lp-2f7687d89c59 bench account-smoke rc=0 v=a9957850-d4fb-4dcd-8da0-29c906d65c8d

## Risks

- **Three boxes wait on PQ2.** DT2, DT3 and DT4 open only when PLAN-post-quantum PQ2 is ticked; DT6, DT7, DT12 and DTL1 wait through them, while DT1, DT5, DT9 and DT10 do not.
- **DT11 waits on two sma boxes.** PLAN-sma-chat-loop CL3 owns the search ranker and CL13 edits tools.ts first.
- **DTL1 has no live check id.** Its evidence is recorded on the box until a check id exists in .ci/config/proof-tiers.json.
