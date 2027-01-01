# PLAN: owed proof runs start by themselves, and each cycle costs less

Status: approved -- operator order 2026-12-22 (worklist #1b687786), answers ASKED:2026-12-22T09:07Z, 09:17Z and 09:54Z
Depends-On: no-dep -- builds on the proof tree and its cycle, both landed
Priority: P1 -- proofs are the slowest part of finishing a plan, and the machine stood quiet for 18.9 of 104.5 hours while proofs were owed
Concurrency: exclusive -- the lead writes every box inline, with no writer agent (operator order)
Owns: agent/plans/PLAN-proof-auto.md, .ci/rediacc_ci/dev/proof_auto.py, .ci/rediacc_ci/dev/proof_cycle.py, .ci/rediacc_ci/setup/proof_auto_timer.py, .ci/rediacc_ci/proof/**, .ci/rediacc_ci/ops/live_proof.py, .ci/config/proof-tiers.json, scripts/dev/proof_stats.py, .claude/hooks/stop/wl_effort.py, .claude/config/effort.json, packages/cli/src/commands/machine/restart-services.ts, private/renet/cmd/renet/daemons_upgrade.go
Live-Proof: hostinger -- the overlapped restart round, after its VM proof, first inside 02:00-06:00
Owner: d778be9d
Updated: 2026-12-22
First-Seen: 2026-12-22

## Context

Measured 2026-12-18 to 2026-12-22 with `scripts/dev/proof_stats.py`: 16 cycles, 9 of them red, 18.6 minutes per cycle, 14 steps proven by a cycle at 2.82 per cycle hour, 18.9 quiet hours with no proof running. A hostinger restart round took 2,014 seconds, 1,785 of them waiting for containers to become healthy one repository after another. The full findings and the consultant's order are in `.ci/cache/proof-auto/findings.md`, a local file; what the boxes rest on is restated here.

## Rulings

- R1 (ASKED:2026-12-22T09:54Z) A third effort level, `proof`, sits between `on` and `off`. At `proof` owed proof runs start by themselves and the hook asks for no writer, runner, survey or backlog work; the FLOOR still blocks except its staffing checks. It replaces the two-level ruling and the separate switch of 09:07Z.
  (corrected 2026-12-23T18:23Z, operator order in chat: "plan should be directly implemented") The hand-run checks of open plan steps are asked for at `proof` too, through `/r-drill`: they prove landed work, no proof run collects them, and they start no writer, survey or worktree.
- R2 (operator order) `/pause` in any checkout stops proofs, a running one included. No automatic run starts a writer, a new worktree or a survey, wipes production or hostinger data, or loosens a check.
- R3 (ASKED:2026-12-22T09:07Z) A VM proof is reused when the engine's source identity and the Go toolchain are unchanged.
- R4 (ASKED:2026-12-22T09:07Z) Unattended ticks wait for the next landing batch or session.
- R5 (ASKED:2026-12-22T09:17Z) An engine change that only reaches commands is proven by a separate check with no restart: the new engine is installed and a command works on one repository. `renet-live` stays as it is.
- R6 (ASKED:2026-12-22T09:17Z) A full restart round may touch every repository between 02:00 and 06:00, and at any other time every repository outside an exclude list: `cloud`, and `mail` since ASKED:2026-12-22T11:06Z. No check or drill uses either one at any hour. Both may restart in the night window, and the machine-wide licence renewal that a repository create or delete triggers may include them (ASKED:2026-12-22T11:20Z).
- R7 (ASKED:2026-12-22T09:17Z) The restart round overlaps the settling of at most two repositories and stops at the first failure.
- R8 (ASKED:2026-12-22T12:38Z) The bench portal driver (PA14) is built before the automatic start (PA8).
- R9 (ASKED:2026-12-22T15:26Z) The night window of R6 is German time, and a full restart starts by 05:15 so that a round of about 34 minutes ends before 06:00. The tool enforces the list and the window for its own runs; hand-typed commands keep the written rule only.

## Boxes

### Phase 1: runs start by themselves

- [x] PA1 [lead] The numbers command. Accept: `scripts/dev/proof_stats.py` prints the baseline above in under a minute; pytest test_dev_proof_stats.py rc 0.
    (ticked) 2026-12-22T11:49:26Z by d778be9d: commit:e3becb63ec scripts/dev/proof_stats.py prints the baseline; pytest test_dev_proof_stats.py rc=0
- [x] PA2 [lead] The `proof` effort level (R1). Accept: pytest test_wl_effort.py, test_wl_starve.py, test_wl_queue_settings.py and test_wl_wake.py rc 0, and QUEUE.md set to `proof`.
    (ticked) 2026-12-22T11:49:31Z by d778be9d: commit:e3becb63ec the level, commit:4537baa70d QUEUE.md at effort proof; the level suites rc=0 (297 passed on the branch)
- [x] PA3 [lead] The start decision: load, memory, disk, core tokens, locks and the pause marker, each refusing alone and when unreadable. Accept: pytest test_dev_proof_auto.py rc 0.
    (ticked) 2026-12-22T11:49:36Z by d778be9d: commit:e3becb63ec and commit:a1f197fade the start decision; pytest test_dev_proof_auto.py rc=0
- [ ] PA4 [lead] The overlapped restart round in the engine (R7). Accept: go test ./cmd/renet rc 0 in private/renet, then a VERIFIED VM proof.
- [x] PA5 [lead] A box is owed only when a dry tick would accept its proof, so proven steps are not proven again. Accept: a red-first test in test_dev_proof_cycle.py, rc 0.
    (ticked) 2026-12-22T11:54:48Z by d778be9d: commit:2c01283dd9; pytest test_dev_proof_cycle.py rc=0 (215 passed), each rule's test fails with the rule off
- [ ] PA6 [lead] A pause stops a running cycle cleanly: the marker is read again after the proof lock and before each box, and VM teardown gets time to finish. Accept: a test with a slow teardown child, rc 0, and no process left.
  Depends on: PA3.
- [ ] PA7 [lead] Unattended ticks are written as pending rows that the next landing batch or session applies (R4). Accept: a red-first test, rc 0.
  Depends on: PA5.
- [ ] PA8 [lead, wire] The timer, the start after a landing batch and the brief of at most 8 lines. Accept: tests prove an owed run starts with no prompt, and none starts under high load or during a pause; rc 0.
  Depends on: PA2, PA3, PA5, PA6, PA7.

### Phase 2: each cycle costs less

Wire: none -- every box changes the running cycle or its checks and is live once landed

- [ ] PA9 [lead] Access checks run first and are reported at once. Accept: a red-first test with a planted 403, rc 0.
- [ ] PA10 [lead] The VM proof is keyed on the engine's source identity (R3). Accept: a test-only engine commit reuses the proof and a code change does not, rc 0.
- [ ] PA11 [lead] The no-restart check and its guard (R5), falling back to `renet-live` on any doubt. Accept: red-first tests for a daemon change, an unlisted file and a failed package listing, rc 0.
- [ ] PA12 [lead] The exclude list, a repeatable `--repo` and the night window (R6). Accept: a day round leaves `cloud` alone and says so, a night round restarts it; tests rc 0.
  - (partial 2026-12-22) The list and the night window are in the proof tool (`.ci/rediacc_ci/proof/protected.py`): a step naming `cloud` or `mail` is refused at any hour, and an engine update or full restart outside 02:00 to 05:15 German time is held. Left: the repeatable `--repo`, so a day round can restart the other repositories.
  (corrected ASKED:2026-12-22T11:06Z) The list holds `cloud` and `mail`, and the accept covers both.
  Depends on: PA4.
- [ ] PA13 [lead] Registrations of the hand drills whose check already exists, and the website deploy in the cycle. Accept: `collect_boxes` returns them; tests rc 0.
- [ ] PA14 [lead] The bench portal driver, then the proxied-command driver. Accept: each driver settles its first box with a VERIFIED row.
- [ ] PA15 [lead] After each run the dearest cost is named, and one that tops three runs becomes a worklist item. Accept: a planted cost is named; the before and after numbers are in the report.
  Depends on: PA8.
- [ ] PA-L1 [live] hostinger: the first overlapped round, inside 02:00-06:00, leaves every repository healthy, and its time is recorded beside 2,014 seconds.
  Depends on: PA4.
- [ ] LP-hostinger [live] Fresh hostinger receipt through worklist.py --live-proof, after PA-L1.
  Accept: live-proof hostinger renet-live machine=hostinger
  Depends on: PA-L1.
