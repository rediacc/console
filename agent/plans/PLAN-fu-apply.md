# PLAN: Apply: short stop, strategy ladder, standing approvals, outside effects, fix-flow wiring (F3, D2, F17, F9'/F19', F22, F23, F7)

Status: approved -- ASKED:2026-12-07T13:24Z (operator rulings F1-F42, D1-D6 and intake rulings I1-I8 in agent/programs/fork-upgrades/02-decisions.md)
Owner: 164e0358
First-Seen: 2026-12-07
Program: agent/programs/fork-upgrades/
Depends-On: no-dep -- edges sit on boxes (I8); each box names its program and external prerequisites
Priority: P2 -- the production apply is the program's payoff, and the fix flow it takes over has no production caller today
Concurrency: parallel -- FA1, FA5 and FAC1 start at once. private/renet/pkg/apply/**: FA1 first, then FA2, FA3, FA4 and FA7 in separate files. ai-routes.ts: PLAN-sma-security-first SC3, PLAN-sma-executor-cost EC1, then FA5. fix-prompt.ts: SC2, then FA5. console-events.ts: FK3, FD16, then FA7. signed-envelope.ts: FD14, then FA3. advisories.json: FA6 (en), FA9, then PLAN-fu-surfaces UX1 and UX8. GEN: FA8 holds it for this plan.
Owns: agent/plans/PLAN-fu-apply.md, private/renet/pkg/apply/run.go, private/renet/pkg/apply/journal.go, private/renet/pkg/apply/strategy/**, private/renet/pkg/apply/standing.go, private/renet/pkg/apply/egresswindow.go, private/renet/pkg/apply/report.go, private/renet/pkg/apply/*_test.go, private/renet/pkg/registrytags/**, private/renet/cmd/renet/repository_apply.go, private/renet/cmd/renet/repository_apply_test.go, packages/shared/src/advisory/strategies.ts, packages/shared/src/policy/signed-envelope.ts, packages/shared/src/audit/console-events.ts, packages/cli/src/services/ai/fix-prompt.ts, packages/cli/src/services/serve/ai-approval-routes.ts, packages/cli/src/services/serve/ai-request-schemas.ts, packages/cli/src/services/serve/ai-routes.ts, private/account/web/src/pages/advisories/CaseDetail.tsx, packages/cli/src/commands/repo-apply.ts, packages/cli/src/commands/repo.ts, packages/shared/src/cli-contract/data/contract.generated.ts, packages/cli/src/config/command-docs.ts, packages/cli/src/i18n/locales/*/cli.json, private/account/web/src/i18n/locales/*/advisories.json
Live-Proof: hostinger, bench -- the renet apply verb and CLI remote paths on hostinger (renet-live); the account web and executor routes on bench (account-smoke)

## Rulings

F3 (diff-proven recipe applied under a short stop; any failure restores the rollback point), D1 (the recipe carries only text files on config paths under a size cap), D2 (compare the apply's diff with the rehearsal's prediction before production reopens), F17 (ladder recipe, S-A, S-E, S-D, S-H; S-E only for apps without a database, by exact file comparison; S-B only as a check; no S-C, S-F, S-G), F9' and F19' (the standing approval an org admin signs once; no model runs at apply time; margin and hard limit), F22 (an unknown host during an unattended apply refuses and restores), F23 (outside effects listed before approval), F7 and I2 (this program owns the fix-flow wiring; PLAN-sma-chat-loop.md CL14 is superseded by FA5).

## Context

Every line below was re-read in /home/developer/console on 2026-12-07.

- `composeFixPrompt` (packages/cli/src/services/ai/fix-prompt.ts:158) has no production caller; a grep of packages/cli/src outside tests finds only its definition.
- The `fix` context is declared at packages/cli/src/services/serve/ai-request-schemas.ts:212 and refused from the page by `ACCOUNT_ATTESTED_FIELDS.fix: 'refuse'` at :262.
- "Fix with AI" sends a plain chat sentence: `fixWithAi` (private/account/web/src/pages/advisories/CaseDetail.tsx:157-165) asks `detail.fixQuestion` with the advisory id, title and case id only.
- `FIX_STRATEGIES` (packages/shared/src/advisory/strategies.ts:53-183) is data only, ids S1 to S8; the F17 ladder names (S-A, S-E, S-D, S-H, S-B) are not in it yet.
- A grand repo's egress is always open: `Effective` (private/renet/pkg/egress/policy.go:253-258) returns `Open()` for any non-fork, so F22 needs a window policy for the apply.
- private/renet/pkg/apply/, private/renet/pkg/registrytags/ and private/renet/cmd/renet/repository_apply.go do not exist yet; packages/shared/src/policy/signed-envelope.ts is created by PLAN-fu-foundation.md FD14.

## Boxes
### Phase 1: the boxes

Wire: none -- each box lands with its own accept command and is live on merge; no separate switch-on step

- [x] FAC1 [lead] I2: add the correction line "replaced by PLAN-fu-apply.md#FA5" under PLAN-sma-chat-loop.md CL14 and file a worklist item to that plan's owner.
  Depends on: none.
  Owns: the correction line and the worklist item. Accept: `grep -n 'PLAN-fu-apply.md#FA5' agent/plans/PLAN-sma-chat-loop.md` rc 0, with the item id in the tick evidence
    (ticked) 2026-12-19T13:51:16Z by d778be9d: Item #<id> ticked with commit:82cc44cc39; the correction line stands at agent/plans/PLAN-sma-chat-loop.md:112 under CL14 ('replaced by PLAN-fu-apply.md#FA5'). Items filed: #31f9b496.
- [ ] FA1 [writer] Short-stop apply with a journal: commit the rollback point, write config, start, run the commands, loopback health, compare the diff with the rehearsal's prediction, lossless restore on any failure; new private/renet/pkg/apply/run.go and journal.go, verb in new private/renet/cmd/renet/repository_apply.go.
  Depends on: PLAN-fu-rehearsal.md#RH4, PLAN-fu-approvals.md#AK4, PLAN-fu-foundation.md#FD5, PLAN-fu-foundation.md#FD13.
  Owns: run.go, journal.go, repository_apply.go and their tests. Tests first: a planted failing health check leaves production open. Accept: `cd private/renet && go test ./pkg/apply/... && go test ./cmd/renet/ -run 'Apply'` rc 0
- [ ] FA2 [writer] The ladder: recipe, S-A, S-E (exact file comparison, no database), S-D, S-H; S-B as a check that the vendor's preparation finished; the ladder ids join packages/shared/src/advisory/strategies.ts:53-183.
  Depends on: FA1.
  Owns: new private/renet/pkg/apply/strategy/**, packages/shared/src/advisory/strategies.ts. Tests first: S-E is offered for a repo with a database. Accept: `(cd private/renet && go test ./pkg/apply/...) && (cd packages/shared && npx vitest run src/advisory)` rc 0
- [ ] FA3 [writer] The standing-approval evaluator: same image name, same major line, minimum image age, window, measured pause times margin, hard limit; a registry tag lister; no model at apply time; the rule read from the signed envelope.
  Depends on: FA1, PLAN-fu-foundation.md#FD14.
  Owns: new private/renet/pkg/apply/standing.go, new private/renet/pkg/registrytags/**, packages/shared/src/policy/signed-envelope.ts. Tests first: an unparsable tag is applied unattended. Accept: `cd private/renet && go test ./pkg/apply/... ./pkg/registrytags/...` rc 0
- [ ] FA4 [writer] The outside-effect list shown before approval; an unknown host reached in the apply window refuses the step and restores the rollback point, closing the always-open grand egress of private/renet/pkg/egress/policy.go:250-258 for the window.
  Depends on: FA1, PLAN-fu-foundation.md#FD8, PLAN-fu-rehearsal.md#RH7.
  Owns: new private/renet/pkg/apply/egresswindow.go and its test. Tests first: an unknown host is only logged. Accept: `cd private/renet && sudo go test ./pkg/apply/...` rc 0
- [ ] FA5 [writer] Fix-flow takeover: a production caller for `composeFixPrompt` (fix-prompt.ts:158), the `fix` context accepted from the account (packages/cli/src/services/serve/ai-request-schemas.ts:212,262), the executor fix-approval route.
    (corrected 2026-12-20, d778be9d) fix-prompt.ts:158 now at packages/cli/src/services/ai/fix-prompt.ts:158
  Depends on: PLAN-sma-security-first.md#SC2, PLAN-sma-security-first.md#SC3, PLAN-sma-executor-cost.md#EC1. File order only.
  Owns: ai-approval-routes.ts, ai-request-schemas.ts, ai-routes.ts, fix-prompt.ts. Tests first: a `fix` turn is refused. Accept: `cd packages/cli && npx vitest run src/services/serve src/services/ai` rc 0
    (corrected 2026-12-19, lead d778be9d, PLAN-sma-chat-loop.md#2a829b46 CL14) FA5 also carries FINDINGS J5: the plan hash in packages/shared/src/advisory/fix-plan.ts covers the strategy, the sorted repos and the keyed step digests and omits each step's `dataLoss` and the plan's `coverage`, and packages/cli/src/services/ai/autonomy.ts never reads `coverage`; both files join this box's Owns when it is leased.
- [ ] FA6 [writer] "Fix with AI" sends the case context instead of the plain sentence of CaseDetail.tsx:157-165; English keys in en/advisories.json.
    (corrected 2026-12-20, d778be9d) CaseDetail.tsx:157-165 now at private/account/web/src/pages/advisories/CaseDetail.tsx:157-165
  Depends on: FA5, PLAN-fu-approvals.md#AK5.
  Owns: CaseDetail.tsx, private/account/web/src/i18n/locales/en/advisories.json. Tests first: the plain chat sentence is sent. Accept: `cd private/account/web && npx vitest run src/pages/advisories` rc 0
- [ ] FA7 [writer] Apply evidence events: policy version, digests, window, pause and rollback, with no clear repo name.
  Depends on: FA1, PLAN-fu-foundation.md#FD16.
  Owns: packages/shared/src/audit/console-events.ts, new private/renet/pkg/apply/report.go. Tests first: an event carries a clear repo name. Accept: `(cd packages/shared && npx vitest run src/audit) && (cd private/renet && go test ./pkg/apply/...)` rc 0
- [ ] FA8 [writer] `rdc repo apply`, the approvals list and revoke, registered from repo.ts, plus the GEN edit of contract.generated.ts, command-docs.ts and cli.json in 13 locales.
  Depends on: FA1.
  Owns: new packages/cli/src/commands/repo-apply.ts, packages/cli/src/commands/repo.ts, the three GEN files. Tests first: the contract drift check fails on the new verb. Accept: `npm run check:cli-docs && the retired i18n aggregate check rc 0
- [ ] FA9 [writer] The 12 non-English locales of advisories.json for FA6's keys.
  Depends on: FA6.
  Owns: private/account/web/src/i18n/locales/*/advisories.json except en. Tests first: the completeness gate fails on the missing keys. Accept: the retired i18n aggregate check rc 0
- [ ] FAV1 [live] renet and account vm:check on the landed tree.
  Depends on: FA1, FA2, FA3, FA4, FA5, FA6, FA7, FA8.
  Owns: none. Accept: `npm run vm:check -- --changed` rc 0 with a VERIFIED receipt
- [ ] FAL1 [live] Bench: a tapped apply end to end; a planted failure restores the rollback point; a standing rule in a dry window. No check id exists.
  Depends on: FAV1.
  Owns: none. Accept: the evidence recorded in the tick: the apply journal entry, the restored rollback point, and the dry-window verdict
- [x] LP-hostinger [live] The built renet runs on hostinger with the apply verb present.
  Depends on: FAV1.
  Accept: live-proof hostinger renet-live
    (ticked) 2026-12-14T22:49:22Z by d778be9d: tick-proven: live-proof lp-462147bcba1e hostinger renet-live rc=0 v=renet@sha256:25d963cac0ef76c7c7879a85520b30cf5516b2fcc46c4edd3d098ff78843b7b0
- [ ] LP-bench [live] The bench account Worker serves the branch: "Fix with AI" opens a fix turn with the case context.
  Depends on: FAV1.
  Accept: live-proof bench account-smoke
  (corrected 2026-12-28) Opened again. The proof lp-97878bdfa9bd of 2026-12-09 ran two calls to the account server alone, and not what this step names.

## Risks

- **Three plans write the fix-flow files.** PLAN-sma-security-first SC2 and SC3 and PLAN-sma-executor-cost EC1 edit ai-routes.ts and fix-prompt.ts first; FA5's edge on them is file order, not a design dependency.
- **The grand egress window is new behaviour.** FA4 closes egress on a grand repo for the apply window only; a fault that leaves it closed after the window is a production outage, so FA4's test covers the reopen path.
