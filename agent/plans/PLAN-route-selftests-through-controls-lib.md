# PLAN: gate self-tests run through the shared controls library

Status: executing -- triage verdict PLAN+SUBAGENT on item #eeca0e01 (stop-gate judge, 2026-12-14: the hand-rolled control list reached a new copy)
Depends-On: no-dep -- the shared library scripts/lib/controls.ts already exists on the branch
Owner: d778be9d
First-Seen: 2026-12-14
Updated: 2026-12-14
Priority: P2
Concurrency: parallel -- RC1 to RC4 own disjoint gate files and start together
Owns: agent/plans/PLAN-route-selftests-through-controls-lib.md, scripts/gates/check-anchor-integrity.ts, scripts/gates/check-baseline-key-semantics.ts, scripts/gates/check-ceph-image-pin.ts, scripts/gates/check-changed-selection.ts, scripts/gates/check-cli-docs.ts, scripts/gates/check-client-bundle-budget.ts, scripts/gates/check-control-in-string.ts, scripts/gates/check-css-dom-refs.ts, scripts/gates/check-dead-css.ts, scripts/gates/check-dead-translation-keys.ts, scripts/gates/check-deps.ts, scripts/gates/check-docker-image-freshness.ts, scripts/gates/check-docs-structure-parity.ts, scripts/gates/check-domain-partition.ts, scripts/gates/check-em-dash-surfaces.ts, scripts/gates/check-fixture-event-timestamps.ts, scripts/gates/check-form-validation.ts, scripts/gates/check-gate-contract.ts, scripts/gates/check-gate-cwd-independence.ts, scripts/gates/check-hydration-clean.ts, scripts/gates/check-i18n-cross-locale.ts, scripts/gates/check-landmarks.ts, scripts/gates/check-layout-overflow.ts, scripts/gates/check-lint-rule-units.ts, scripts/gates/check-locale-config-divergence.ts, scripts/gates/check-locale-de-contamination.ts, scripts/gates/check-locale-only-edits.ts, scripts/gates/check-locale-sources.ts, scripts/gates/check-max-lines.ts, scripts/gates/check-naturalization-model-policy.ts, scripts/gates/check-override-ranges.ts, scripts/gates/check-paths-origin.ts, scripts/gates/check-player-css-scope.ts, scripts/gates/check-secret-scope.ts, scripts/gates/check-settings-ui-lint-exclusions.ts, scripts/gates/check-source-rules.ts, scripts/gates/check-terms-version.ts, scripts/gates/check-test-gate-wiring.ts, scripts/gates/check-tofu-schema.ts, scripts/gates/check-tracked-credentials.ts, scripts/gates/check-tutorial-commands.ts, scripts/gates/check-viewport-unit-mixing.ts, scripts/gates/check-workflow-orphan-step-keys.ts, scripts/gates/check-worklist-event-builders.ts, scripts/gates/check-worklist-path-resolution.ts

## Rulings

- The shared library `scripts/lib/controls.ts` is the one implementation: `runControls`, `summarizeControls`, `requireControls`, `dispatchSelftest`, `selftestThenControls` and `verdictRc`. No second helper is added.
- A gate whose self-test does not fit the `{name, ok}` list shape keeps its own code and gains a one-line comment naming the divergence, so the shape counter stops reading it as a copy.
- No gate changes what it checks. The port changes only how its controls are run and reported.

## Context

On 2026-12-14 the stop-gate judge counted a third new copy of one shape: a `selftest()` that builds a list of `{name, ok}` control cases and fails the gate when any `ok` is false. Of the 73 files under `scripts/gates/` that define `function selftest(`, 45 do not import `scripts/lib/controls.ts` (listing: `grep -rlE "function selftest\(" scripts/gates/*.ts | xargs grep -L "lib/controls"`). The newest are `check-tofu-schema.ts` and `check-settings-ui-lint-exclusions.ts` (added 2026-12-11). `runControls` (`scripts/lib/controls.ts:77`) already treats an empty case list as a failure, which most hand-rolled copies do not.

## Boxes

### Phase 1 -- port the self-tests
Wire: none -- gate self-test ports only, nothing goes live on merge

- [x] RC1 [writer] Port the self-tests of `check-anchor-integrity.ts`, `check-baseline-key-semantics.ts`, `check-ceph-image-pin.ts`, `check-changed-selection.ts`, `check-cli-docs.ts`, `check-client-bundle-budget.ts`, `check-control-in-string.ts`, `check-css-dom-refs.ts`, `check-dead-css.ts`, `check-dead-translation-keys.ts`, `check-deps.ts` and `check-docker-image-freshness.ts` (all under `scripts/gates/`) onto `scripts/lib/controls.ts`, or mark a divergent one with its reason. Red first: plant one failing case in each ported gate and see its `--selftest` exit 1, then remove it. Accept: each gate's `--selftest` exits 0 and `npx tsx scripts/ci-runner/verify-changed.ts --changed` exits 0.
    (ticked) 2026-12-17T16:36:32Z by d778be9d: landed commits a626564eae and 9f8029eb05; --selftest rc=0 on all 12 listed gates (check-deps 207 checks, run capped), 2026-12-17
- [ ] RC2 [writer] The same for `check-docs-structure-parity.ts`, `check-domain-partition.ts`, `check-em-dash-surfaces.ts`, `check-fixture-event-timestamps.ts`, `check-form-validation.ts`, `check-gate-contract.ts`, `check-gate-cwd-independence.ts`, `check-hydration-clean.ts`, `check-i18n-cross-locale.ts`, `check-landmarks.ts`, `check-layout-overflow.ts` and `check-lint-rule-units.ts`. Red first and Accept as RC1.
- [ ] RC3 [writer] The same for `check-locale-config-divergence.ts`, `check-locale-de-contamination.ts`, `check-locale-only-edits.ts`, `check-locale-sources.ts`, `check-max-lines.ts`, `check-naturalization-model-policy.ts`, `check-override-ranges.ts`, `check-paths-origin.ts`, `check-player-css-scope.ts`, `check-secret-scope.ts` and `check-settings-ui-lint-exclusions.ts`. Red first and Accept as RC1.
- [x] RC4 [writer] The same for `check-source-rules.ts`, `check-terms-version.ts`, `check-test-gate-wiring.ts`, `check-tofu-schema.ts`, `check-tracked-credentials.ts`, `check-tutorial-commands.ts`, `check-viewport-unit-mixing.ts`, `check-workflow-orphan-step-keys.ts`, `check-worklist-event-builders.ts` and `check-worklist-path-resolution.ts`. Red first and Accept as RC1.
    (ticked) 2026-12-19T04:36:02Z by d778be9d: commit:945114f907 (Plan-Box f50b0c6b, lease 1668) routes the ten self-tests through scripts/lib/controls.ts; rerun 2026-12-19 at 5ff51c11c6: all ten --selftest rc 0 (check-source-rules ... check-worklist-path-resolution, tracked-credentials now green too); red-first plant and verify-changed --changed rc 0 recorded in the commit body; scripts/gates/check-source-rules.ts:30
- [ ] RC5 [lead] After RC1 to RC4 land, rerun the listing in Context: every remaining file names its divergence in a comment. Accept: the listing minus the commented files is empty, and the shape-duplication check that counted the copies reports none of these files.
