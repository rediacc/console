# PLAN: Run animations -- adopt the run-animations package design: per-command animation specs as contract-generated data plus a hand-written overlay, a sequenced run-event contract emitted by renet and relayed by the CLI, a pure reducer drawing 12 family renderers and a StepList, and a ratcheted coverage gate; it replaces the step-keyed scenes of PLAN-console-animations.md

Status: approved -- ASKED:2026-12-03T14:29Z (operator ruling "Adopt the package's design", chosen over extending the step-keyed animations narrowly and over UI only). It supersedes ruling C29 (agent/programs/console-rework/02-decisions.md:53, "nothing new from renet") and PLAN-console-animations.md D1 ("scenes keyed by step id ... with no command table").
Owner: d778be9d
First-Seen: 2026-12-03
Updated: 2026-12-03
Priority: P2 -- a running block shows raw step names and one of six scenes; progress, retry, cancel, "left behind" and real result values never reach the browser.
Depends-On: PLAN-console-run-index.md, PLAN-console-animations.md#AN1
Concurrency: parallel -- P0 runs RA1, then RA2, RA3 and RA4 at once (disjoint overlay globs); P1 runs RA6 first, then RA7, RA8 and RA9 at once (renet, cli and account are separate trees); P2 runs RA10 and RA11 at once, then RA12, then RA13, RA14 and RA15; P3 RA16 can start after RA1; P4 RA17 waits for RA12 and RA16; P5 last.
Owns: agent/plans/PLAN-run-animations.md, agent/plans/PLAN-console-animations.md, agent/programs/console-rework/02-decisions.md, packages/shared/src/cli-contract/animation-spec.ts, packages/shared/src/cli-contract/animations/**, packages/shared/src/cli-contract/data/animations.generated.json, packages/shared/src/cli-contract/wire.ts, packages/shared/src/cli-contract/__tests__/animation-spec.test.ts, packages/shared/src/cli-contract/__tests__/wire-events.test.ts, scripts/gen/gen-animation-specs.ts, private/renet/pkg/output/**, private/renet/pkg/jobs/steps.go, private/renet/cmd/renet/repository_fork.go, private/renet/cmd/renet/backup_push.go, private/renet/cmd/renet/backup_pull.go, private/renet/cmd/renet/repository_migrate.go, packages/cli/src/services/serve/server.ts, packages/cli/src/services/serve/mcp-call-dispatch.ts, packages/cli/src/services/serve/run-index.ts, packages/cli/src/services/serve/job-routes.ts, packages/cli/src/utils/timeline.ts, private/account/src/services/console-run.service.ts, private/account/web/src/lib/run-timeline/**, private/account/web/src/components/console/animations/**, private/account/web/src/components/console/StepList.tsx, private/account/web/src/components/console/StepTimeline.tsx, private/account/web/src/components/console/runs/RunBlock.tsx, private/account/web/src/pages/console/{JobDetail,CommandPage}.tsx, private/account/web/src/components/ai/timeline/CommandRow.tsx, private/account/web/src/components/ai/chat/SessionRunsPanel.tsx, private/account/web/src/lib/run-phases.{ts,json}, private/account/web/src/lib/contract-context.ts, private/account/web/src/i18n/locales/*/console.json, private/account/e2e/tests/27-console/27-04-run-animations.test.ts, .ci/rediacc_ci/quality/run_animation_coverage.py, .ci/rediacc_ci/quality/step_phase_coverage.py, .ci/rediacc_ci/tests/gates/test_gate_run_animation_coverage.py, .ci/rediacc_ci/tests/gates/test_gate_step_phase_coverage.py, .ci/config/run-animation-coverage-baseline.json, scripts/ci-runner/gates.lock.json, .github/workflows/ci-quality.yml, private/account, private/renet
Live-Proof: bench, hostinger -- the account Worker and console on the eu bench draw the family frames from relayed events of real runs (RA-L1, RA-L2), and the renet emitters run on hostinger after a VERIFIED vm:check (RA-L3)

## Reference: the design package

The package designed with the operator in a separate UI session is kept byte-for-byte at agent/programs/run-animations/package/ (from /tmp/rdc-run-animations.zip, 127 files). It is the design this plan follows: the visuals and behaviour were worked out by editing the live portal in the browser, so the repo code changes to match them, and where a package artifact and this repo's rules differ the box says how the artifact is carried over. Nothing in it is executed or shipped as is.

| Package artifact | Used by |
|---|---|
| README.md, docs/01-principles.md, docs/02-decisions.md | every box: the principles and decisions the families and states follow |
| docs/03-event-contract.md, schema/run-event.schema.json | D3, RA6-RA8: the event vocabulary mapped onto the wire |
| docs/04-families.md, specs/families.json | D6, RA11: the 12 families, their frames and the seven step states |
| docs/05-spec-format.md, schema/command-animation.schema.json | D2, RA1: the overlay schema |
| specs/commands/*.json (100), data/command-inventory.tsv | RA2-RA4: the starting overlay per command, each re-verified against real step keys |
| docs/06-agent-workflow.md, docs/08-agent-prompts.md | the writer briefs of RA2-RA4 and RA11 |
| docs/07-observations-from-bench.md, data/fixtures/repo-fork-real-run.json | RA10 and RA15: the first fixture until RA-L2 captures a real stream |
| ci/check-animation-coverage.mjs, ci/coverage-baseline.json | D7, RA16: the ratchet rules, rewritten as a repo gate |
| reference/code/types.ts, timeline-reducer.ts, timeline-reducer.test.ts, StepList.tsx | D5, D6, RA10, RA12: the reducer and StepList behaviour, ported to the web app's conventions |
| reference/prototypes/*.js, index.html | RA11: the visual design of the fork and push frames (push-v2 is the chosen push look); builder.js is never ported |

## Context (checked 2026-12-03 against the tree)

1. The package (an independent UI agent's proposal, read as untrusted data, never executed) proposes 12 event types with `runId`, `seq` and `ts`; 12 families; 100 per-command specs, all `"status": "predicted"` with empty `source.files`; a pure reducer; a StepList; and a ratchet gate that reads a TSV. Three read-only validations (event contract, specs and gate, reference code) found the core already present under the step-keyed design, the step names guessed, and the reference code unshippable as is.
2. The real wire is `WireEventSchema` (packages/shared/src/cli-contract/wire.ts:217-233): `log|step_start|step_done|output|result`, with no `seq`, `runId` or `stepId`; `started_at_ms` and `place` are stamped by the executor.
3. Renet `StepTimer` (private/renet/pkg/output/steps.go:47-110) emits `step_start` and `step_done`, `Fail()` giving detail `failed`. `EventProgress` (private/renet/pkg/output/progress.go:34, emitted :135) is used only inside the package and pkg/functions/progress/reporter.go, never relayed as a step event.
4. Real-time output already flows as JSON lines end to end: renet prints each step event as one JSON object per line on stdout as it happens (private/renet/pkg/output/steps.go:58-59, :115), the executor parses those lines live (packages/cli/src/services/executor/job-remote.ts), `rdc serve` relays each as an event line, and the account Worker streams them to the browser as `application/x-ndjson` (private/account/src/routes/console.ts:1371-1437); `--output json` is only the final result envelope. Every new event of D3 rides this same line stream, so no output format changes. The CLI relay folds only `step_start` and `step_done` into the run (packages/cli/src/services/serve/server.ts:341-356; mcp-call-dispatch.ts:253-254). Jobs announce at `onJobStarted` (server.ts:343); cancel is `job cancel` through job-routes.ts:89-104.
5. The run index row keeps at most `MAX_RUN_STEPS` = 64 steps of name, duration, detail flag, start offset and place (wire.ts:52-94), and by design no events and no output text (PLAN-console-run-index.md D2 and D3, a sealed 8 KiB tail only).
6. The per-tenant D1 budget is 100 KB and 500 writes a day for a typical tenant (private/account/CLAUDE.md, *Schema: per-tenant budget*).
7. The console rule: no `.tsx` file names a specific command; command mapping lives in private/account/web/src/lib/contract-context.ts (private/account/CLAUDE.md, *Web Console*).
8. packages/shared/src/cli-contract/data/contract.json has 259 commands, 160 with `"proxyCapable": true` and 111 machine-plane leaves among them; 45 of those leaves have no package spec (cluster 10, datastore 10, job 7, repo 6, vscode 4, plan 2, six single ones), and 16 package specs contradict the contract's `destructive`.
9. Real step labels are in packages/cli/src/utils/timeline.ts:40-70 and renet step keys in private/renet/pkg/jobs/steps.go; the package fixture's "internal steps" are executor and request-leg labels (private/account/web/src/components/console/step-labels.ts:14-25), not renet nesting.
10. Landed from PLAN-console-animations.md (AN1-AN7): tw-animate-css, lib/run-phases.{ts,json}, animations/RunAnimation.tsx and animations.css, the RunBlock mount, console.json captions in 13 locales, the gate `check:ci-step-phase-coverage` (.ci/rediacc_ci/quality/step_phase_coverage.py) and e2e 27-04. Open: LP-bench and AN-L1.
11. A Python gate takes its id from its `---- gate ----` header, and `npm run gen:gates` writes it into scripts/ci-runner/gates.lock.json and the ci-quality.yml step; step_phase_coverage has no package.json script.
12. StepTimeline.tsx is used by JobDetail, CommandPage, CommandRow, SessionRunsPanel, RunBlock and useJobStream; StepBreakdown and StepTimingPanel are the timing view by place, not animation.
13. The package's reference code cannot ship: builder.js sets markup attributes unfiltered (an `on*` attribute becomes a live handler, against Trusted Types); the reducer clones the whole frame per event and drops late events by `seq`; its tests use node:test; imports carry `.ts` extensions; StepList hard-codes English.

## Rulings

- R1 (operator, ASKED:2026-12-03T14:29Z): adopt the package's design. C29 and PLAN-console-animations D1 and D2 are superseded, and renet changes are in scope.
- R2 (repo rules, not reopened): i18next in 13 locales; no command named in `.tsx`; DataTable and `deadlineFetch` for lists; gates carry a header, a lock-file entry, a workflow step, a control and a gate contract; npm and no `continue-on-error`; the renet-dev rules (licence-key build, contract regen, vm:check); bench proof for account changes; the D1 budget; Trusted Types (no `innerHTML`); clean break with no dual code paths.

## Design

D1. Supersession and migration. One renderer path replaces the step-keyed scenes. AN1 (tw-animate-css) is kept; AN2 (run-phases) is retired and its step-id knowledge moves into overlay `steps[].emits`; AN3's SVG machine-card art is reused inside the `cow-clone`, `transfer` and `lifecycle` family renderers; AN4's mount slot hosts the new `RunAnimation` host; AN5's caption keys are replaced by family keys; AN6's gate is retired and its Go step-id scanner moves into the new gate as rule R3; AN7's e2e is rewritten; LP-bench and AN-L1 close as superseded by RA-L1 and RA-L2. PLAN-console-animations.md gets `Status: superseded by PLAN-run-animations.md (ASKED:2026-12-03T14:29Z)`, and C29 a superseded line in 02-decisions.md.

D2. Specs are data: generated static fields plus a hand overlay. `scripts/gen/gen-animation-specs.ts` writes `packages/shared/src/cli-contract/data/animations.generated.json` from contract.json: per proxy-capable leaf the command path, `destructive`, the resource bindings and the sensitive argument names. Hand-written overlays live in `packages/shared/src/cli-contract/animations/overlay/<group>.<leaf>.json` with the family, `steps[]` (id, `emits` naming real renet or CLI step keys, `internal` naming executor-leg labels), `data` sources, `endStates`, `backendGaps`, `status` (`verified` or `gap`) and `source.files` (`path:line` of each emitter). An overlay may not set `destructive`, so the contract wins all 16 contradictions. Overlays hold i18n keys, never English. `animation-spec.ts` (zod) merges the two; the web reads only the merged module through a new `animationSpecFor(entry)` in contract-context.ts, so no `.tsx` names a command and the family renderers name families. The package's JSON schemas are only an input to the zod schema.

D3. Event contract: an additive extension of the existing wire, in the package's vocabulary. `step.started` and `step.ended` are `step_start` and `step_done`; `step.failed` is `step_done` with `detail: failed` plus new `error_code` and `resumable`; `step.internal` is an optional `parent` on step events for renet nesting, with executor legs grouped through the overlay `internal`; `step.progress` is a new `step_progress` with `bytes_done`, `bytes_total`, `items_done`, `items_total` and `rate_bps`; `step.retry` is a new `step_retry` with `attempt`, `max_attempts` and `reason`; `run.data` is a new `run_data` with `key` and `value`, keys limited to the overlay's `data` keys with `from: event` and masked by the contract `sensitive` rule; `run.leftBehind` is a new `left_behind` with `checked`, at most 16 `items` and `cleanup`; `run.planned` is a new `run_planned` with the step keys from pkg/jobs/steps.go, else the CLI's fallback from the overlay; `run.cancellable` is a new `run_cancellable` the CLI emits at `onJobStarted` (the job model is the cancel path, there is no second one); `run.cancelled` and `run.finished` are `result` plus the job's terminal state. The executor stamps `seq` per request, monotonic, as it stamps `started_at_ms`; `runId` is the existing requestId. An older CLI or renet sends none of the new types and the reducer draws indeterminate: that is absent data, not a second path.

D4. Storage: no event store. The package's "store events with the job" is declined, because PLAN-console-run-index D2 and D3 keep no events, because of the D1 budget, and because a detached job already replays from its job logs on the machine. `RunStepSchema` gains optional `errorCode` (at most 64 characters), `retries` (at most 16) and `bytesTotal`; the row gains `data` (at most 16 allowlisted keys, values at most 128 characters) and `leftBehind` (`checked` plus at most 16 items). They are written only on the existing `progress` and `end` posts, so the write count does not change, and a size report proves the bytes per row. A reload draws the final frame from the row; a live or job-backed run replays from the stream or `job logs`.

D5. Reducer. `private/account/web/src/lib/run-timeline/reducer.ts` is pure: a duplicate `seq` is a no-op; an out-of-order event is inserted by `seq` and the frame refolded, not dropped; state updates are immutable without a clone per event; tests are vitest without `.ts` import extensions; without `step_progress` the frame stays indeterminate, never invented.

D6. Renderers. `animations/RunAnimation.tsx` becomes a host choosing one of 12 family components (`animations/families/*.tsx`) by `spec.family`, with a `destructive` modifier, sharing a machine box, repo card, progress bar and one-line result. Everything is inline SVG and React elements with CSS keyframes; there is no `innerHTML` and builder.js is not ported. Under `useReducedMotion()` every frame renders as its static end frame. `StepList.tsx` replaces StepTimeline at every use, with the seven step states of the package's family document, and an `aria-live="polite"` announcer reads step transitions throttled to one message per 2 s. StepBreakdown and StepTimingPanel stay as the timing view and read the same reducer output.

D7. Gate `check:ci-run-animation-coverage` (.ci/rediacc_ci/quality/run_animation_coverage.py, lane quality-code, needs submodules, selftest). It reads contract.json, the generated file, the overlays, renet's step ids and en/console.json. R1: every proxy-capable leaf has an overlay with status `verified` (ratcheted). R2: no overlay names a non-command. R3: every `emits` id is a step id renet or the CLI emits, and every emitted id is claimed by an overlay or a `plain` list (AN6's rules carried over). R4: `verified` needs `source.files` lines that contain the id. R5: every i18n key exists in the English console.json. R6: no overlay sets `destructive`. The baseline .ci/config/run-animation-coverage-baseline.json only shrinks, and a stale entry fails. Controls plant an unclaimed renet id, an overlay for a removed command, a missing key and a baseline entry that is no longer a gap. The workflow step is generated and uses the repo's setup action.

## Boxes

### P0: verify the specs against real code

- [ ] RA1 [writer] Spec schema and generator per D2 in animation-spec.ts, gen-animation-specs.ts, animations.generated.json and animation-spec.test.ts; tests first: the merge rejects an overlay carrying `destructive` or an English `title`, and every generated entry is a contract leaf; control: one leaf deleted from a contract copy changes the generator output and fails `check:ci-generated-artifacts`. Accept: `npm test -w packages/shared -- animation-spec && npm run check:ci-generated-artifacts` rc 0.
- [ ] RA2 [writer] Overlays for repo and backup (`overlay/repo.*.json`, `overlay/backup.*.json`), turning the package specs into verified data: guessed step ids replaced by real keys from timeline.ts and pkg/jobs/steps.go with `source.files` as `path:line`, English moved into keys, the 6 missing repo leaves added; control: an overlay whose `emits` holds the package's guess `flush` fails RA16's R3. Accept: `PYTHONPATH=.ci python3 -m rediacc_ci.quality.run_animation_coverage --only 'repo|backup'` rc 0.
  Depends on: RA1.
- [ ] RA3 [writer] Overlays for machine, cluster (10), datastore (10), infra and the storage-plane groups (`overlay/{machine,cluster,datastore,infra}.*.json`) under RA2's rules. Accept: `PYTHONPATH=.ci python3 -m rediacc_ci.quality.run_animation_coverage --only 'machine|cluster|datastore|infra'` rc 0.
  Depends on: RA1.
- [ ] RA4 [writer] Overlays for the remaining leaves (job 7, vscode 4, plan 2, the rest); a machine-plane leaf without a fitting family takes `inspect` or carries status `gap` with its `backendGaps`. Accept: `PYTHONPATH=.ci python3 -m rediacc_ci.quality.run_animation_coverage` rc 0 with 0 missing overlays.
  Depends on: RA1.

### P1: event contract

- [ ] RA6 [writer] `WireEventSchema` and the run index schemas extended per D3 and D4 in wire.ts; tests first in wire-events.test.ts: each new type parses, an unknown `run_data` key is stripped, the `left_behind` cap holds at 16; control: a 17-item `left_behind` is refused. Accept: `npm test -w packages/shared -- wire-events && npm run check:ci-cli-contract` rc 0.
- [ ] RA7 [writer] Renet emitters under the renet-dev rules (licence-key build, renet contract regen): `StepTimer.Progress` bridging `EventProgress` into `step_progress` for transfer, preseed and verify (backup_push.go, backup_pull.go); `Retry(attempt, max, reason)` at the existing retry loops; `FailWith(code, resumable)`; `parent` on nested timers; `run_data` `networkId`, `ipRange` and `routeUrl` in repository_fork.go; a `left_behind` check after a failed fork or push; `run_planned` from pkg/jobs/steps.go; Go tests first in pkg/output; control: a `FailWith` call with an empty code fails the test. Accept: `PYTHONPATH=.ci python3 -m rediacc_ci.private.run_renet quality` rc 0.
  Depends on: RA6.
- [ ] RA8 [writer] CLI relay in server.ts, mcp-call-dispatch.ts, job-routes.ts, run-index.ts and timeline.ts: `seq` stamping, `run_cancellable` at `onJobStarted`, the overlay-based `run_planned` fallback when renet sends none, the new types relayed and folded into the run index within bounds, labels and progress rendered in the terminal; tests first: a relayed stream keeps `seq` strictly increasing across a job poll resume; control: dropping the stamp fails that test. Accept: `npm test -w packages/cli -- serve/run-index serve/server` rc 0.
  Depends on: RA6.
- [ ] RA9 [writer] Account storage in console-run.service.ts: the new step fields, `data` and `leftBehind` stored on the existing posts; tests first: an over-cap row is cut, not refused, and a size report shows the per-row bytes with tenant writes unchanged; control: a 20-key `data` map is cut to 16. Accept: `npm test -w private/account -- console-run` rc 0.
  Depends on: RA6.

### P2: UI

- [ ] RA10 [writer] Reducer per D5 in lib/run-timeline/**; vitest tests first: the same events in any order give the same frame, a duplicate `seq` is a no-op, no progress stays indeterminate, failed with `resumable` gives a "retry from here" frame, cancel marks the later steps `not run`; control: reverting to drop-late fails the order test. Accept: `npx vitest run --root private/account/web src/lib/run-timeline` rc 0.
  Depends on: RA6.
- [ ] RA11 [writer] Family renderers and host per D6 in components/console/animations/**: 12 families plus the destructive modifier, a static frame under reduced motion, no `innerHTML`; tests first: each family renders the fixture frames for pending, active, failed and cancelled; control: a family that reads `spec.command` is caught by contract-coverage.test.tsx. Accept: `npx vitest run --root private/account/web src/components/console/animations` rc 0.
  Depends on: RA1, RA10.
- [ ] RA12 [writer] `StepList.tsx` (seven states, aria-live announcer) replaces StepTimeline in RunBlock, JobDetail, CommandPage, CommandRow, SessionRunsPanel and useJobStream, and StepTimeline.tsx with its test is deleted; tests first: the announcer emits one throttled message per transition; control: `grep -rn StepTimeline private/account/web/src` prints nothing. Accept: `npx vitest run --root private/account/web src/components/console src/components/ai` rc 0.
  Depends on: RA10, RA11.
- [ ] RA13 [writer] English keys in en/console.json for the families, step states, step ids, data labels and end states. Accept: `npm run check:ci-i18n-completeness` rc 0 for the account-web English keys.
  Depends on: RA11, RA12.
- [ ] RA14 [writer] The new keys translated into the 12 other locales per docs/i18n/CONVENTIONS.md by Sonnet writers. Accept: `npm run check:ci-i18n-completeness` rc 0 and `npm run check:ci-i18n-placeholders` rc 0.
  Depends on: RA13.
- [ ] RA15 [writer] e2e 27-04 rewritten with routed NDJSON from a real captured stream: fork draws the cow-clone frame then a done StepList, push a progress bar with real bytes, a failed push the left-behind frame, a cancel the cancelled frame, and `reducedMotion: 'reduce'` a static frame. Accept: `./run.sh account test e2e --grep 27-04` rc 0.
  Depends on: RA12, RA13.

### P3: coverage gate

- [ ] RA16 [writer] Gate run_animation_coverage.py per D7 with test_gate_run_animation_coverage.py, the baseline seeded from today's gaps in .ci/config/run-animation-coverage-baseline.json, `npm run gen:gates` writing the lock entry and the ci-quality.yml step, and the gate contract passing; control: the planted gap fails it. Accept: `PYTHONPATH=.ci python3 -m rediacc_ci.quality.run_animation_coverage --selftest && npm run check:ci-gate-contract && npm run check:ci-gen-gates` rc 0.
  Depends on: RA1.

### P4: retire the superseded code and plan boxes

- [ ] RA17 [writer] Delete lib/run-phases.{ts,json} with its test, the scene code of animations.css, step_phase_coverage.py with its gate test (then `npm run gen:gates` drops its lock and workflow entries) and the AN caption keys in 13 locales; mark PLAN-console-animations.md superseded with LP-bench and AN-L1 pointing at RA-L1 and RA-L2, and add a superseded line under C29 in 02-decisions.md; control: `git grep -n "run-phases\|step_phase_coverage" -- ':!agent/'` prints nothing. Accept: `npm run check:ci-gen-gates && npm run check:ci-gate-contract` rc 0.
  Depends on: RA12, RA16.

### P5: live proof

- [ ] RA-L1 [live] The branch account Worker and CLI executor deployed to the eu bench with `PYTHONPATH=.ci python3 -m rediacc_ci.ops.deploy_bench --region eu`, and the console's run blocks answer.
  Accept: live-proof bench account-smoke
  Depends on: RA9, RA12, RA17.
- [ ] RA-L2 [live] On the eu bench console: `repo fork` draws the cow-clone frame with the real networkId and ipRange; `repo push` shows a byte progress bar; a push killed mid-transfer shows the checked left-behind frame and its cleanup command; a `job cancel` shows the cancelled frame; a reload redraws the final frames from the run index row; the captured stream replaces the package fixture as the e2e fixture.
  Accept: live-proof bench account-smoke
  Depends on: RA-L1.
- [ ] RA-L3 [live] After a VERIFIED `npm run vm:check -- --changed` covering the RA7 renet, the branch renet on hostinger emits `step_progress` on a `repo push` and `run_data` on a `repo fork` of a throwaway fork, which is deleted afterwards; hostinger repos are compared by `repo list` before and after.
  Accept: live-proof hostinger renet-live
  Depends on: RA7, RA8.

## Risks

1. Spec drift as renet step ids change: RA16's R3 runs in both directions on every change.
2. Mixed-version CLI or renet: the new types are optional and the reducer draws only what arrives.
3. D1 budget: the new row fields grow per-tenant bytes; RA6 caps them and RA9's size report proves them; a breach needs docs/d1-scaling-review.md.
4. Secrets in `run_data`: an overlay allowlist plus contract `sensitive` masking, tested in RA6.
5. Overlay volume (111 leaves): RA2-RA4 run in parallel, and `gap` status with the ratchet keeps P2 unblocked.
6. Contract contradictions: the contract wins and the overlay cannot override it (RA1, R6).
7. Untrusted package code: nothing from its reference folder is copied unreviewed; builder.js and the prototypes are never shipped or executed.
