# vm:check and live-proof speed-up investigation (1121-1, 2026-12-03)

Written by a Plan agent (opus, read-only) for the operator's question of 2026-12-03 ("Can't we have another branch for that bench and vm checks? So, we can continue for writers instead of holding them?"); saved by the lead.

## Verified facts

- Receipts since 2026-11-25: 47 vm:check receipts, 13 VERIFIED, 19 FAILED, 15 NOT_VERIFIED. Today 3 runs FAILED, every one at a local A1 account suite (A1.1, A1.1+A1.2, A2.2+A1.2). The last VERIFIED receipt is head c3fbe2c9 (04:48Z), 457 commits behind HEAD; since then `private/account` moved 46 times, `packages/shared/src` 48, `packages/cli/src` 38, `private/renet` 4.
- A. Admission is whole-tier: a VM receipt admits a tree on a tree match or an `inputs` digest match (`.ci/rediacc_ci/proof/vm_tier.py:572-580`); with `surfaces=None` the digest covers renet, cli-remote and account plus the instruments as one sha256 (`.ci/rediacc_ci/proof/surfaces.py:720-736, 817-826`); the account surface includes `packages/shared/src/**` (`.ci/config/proof-tiers.json:36-41`), so any shared commit voids every phase. The ladder passes the needed phases but the whole-tier digest (`.ci/rediacc_ci/ops/live_proof.py:703-705`); `vmcheck_admits` charges no side (`.claude/hooks/stop/wl_boxready.py:189-208`); the chain rescues only `phase-missing`, never `other-inputs` (`vm_tier.py:691-701`).
- Bench identity: `_cache_record` needs `record.head == HEAD` exactly (`live_proof.py:485-486`; `.ci/rediacc_ci/proof/receipt.py:229-234`; `live_tier.py:590`), although the deploy record already carries a bench-surface `inputs` digest (`.ci/rediacc_ci/ops/deploy_bench.py:478-483`); the readiness probe `bench_at_branch` is looser (`wl_boxready.py:138-166`), so the hook marks boxes ready that the recorder refuses.
- LP5 tick rule (`.ci/scripts/quality/check_plan_live_proof.py:583-610`): a row's head need only be an ancestor of the ticking commit, but its surface digest must equal the digest at that commit, so an account row goes stale within minutes at today's churn.
- B. Pinned runs exist: `vm:check --commit <sha>` runs from the kept ci:quick clone and files the receipt into the main checkout (`.ci/rediacc_ci/drills/vm_check.py:1728, 1858, 4837-4855`), but `--commit` refuses `--changed` (`vm_check.py:1789`); a pinned run does not hold landings, an unpinned one does (`.claude/hooks/stop/wl_checks.py:2989-3005, 3804-3808`). `live_proof record` and vm:check refuse only `.claude/worktrees` leases (`live_proof.py:942-952`; `vm_check.py:4810-4821`), so a sibling tree like `console-landing` is allowed; `block_second_branch` means a proof tree must be a detached HEAD. The option of live runners bound to a sha was rejected by the operator on 2026-11-18 (`agent/plans/PLAN-push-decoupling.md:22-24`), and two-tree ruling 4 has the landing tree finish live boxes before merge (`agent/plans/PLAN-simple-two-tree-loop.md:19`).
- C. CPU: A1 runs 4 account suites beside P0-P3 and A2 (`vm_check.py:18, 800-806`); A1.1 and A1.2 are already ci:quick gates (`scripts/ci-runner/gates.lock.json:20344, 21611`, p90 324 s and 77 s) run under `VITEST_MAX_WORKERS`, while vm:check runs them bare (`vm_check.py:3436-3438`); the account vitest config sets no `maxWorkers` and a 60 s `testTimeout` (`private/account/vitest.config.ts:16`), matching today's timeout at load 46; the fleet is local KVM on the same 24 CPUs; cgroup v2 delegates the cpu controller to `user@1000.service`, so `systemd-run --user -p CPUWeight=` works.
- D. Hard-link seeding (`cp -al`, `scripts/ci-runner/quick-clone.ts:14, 522-560`) makes a lease or clone immune to another session's `npm ci`; the ENOENT `.vitest-cache` failure hits only runs rooted in the main checkout.
- E. PLAN-vmcheck-incremental V1 and V2 are done, V3 open; no per-leg reuse exists.

## Ranked proposals

1. P1, A1 out of vm:check: the account suites become a receipt leg judged against the ci:quick receipt for the same tree or gate-input hashes (as the backup leg is); where a suite must run, it runs with `VITEST_MAX_WORKERS`. Files: `vm_check.py`, `vm_tier.py`, `proof-tiers.json`, tests. Effort S-M, risk low. Removes 280-360 s of host CPU per run and the cause of all 3 FAILED runs today. Docs: writers-now section 8, CLAUDE.md rule 1, ci-gates.md.
2. P2, per-phase admission digests: receipts record `inputsBy{renet,account}`, and the judge, the ladder, `vmcheck_admits` and the push guard compare only the charged phases; bench and proxy deploy records are admitted by ancestor plus surface digest, one rule shared by probe and recorder. Files: `surfaces.py`, `vm_tier.py`, `receipt.py`, `live_proof.py`, `live_tier.py`, `wl_boxready.py`, `block_vm_unverified_push.py`, tests. Effort M, risk medium (push-guard admission, needs planted controls).
3. P3, proof tree: `./run.sh worktree proof [--at <sha>]` makes a detached sibling tree `/home/developer/console-proof` (reusing `landing.py` and the hard-link seed) with its own node_modules, gateway record and `.ci/cache`; vm:check `--commit` gains `--changed`; `deploy_bench`/`deploy_proxy` run there; `live_proof record --ledger-root <main>` appends to the main ledger; LP5 accepts a row whose head contains every commit carrying the box's Plan-Box trailers, with a `STALE-BY n` advisory and a whole-branch re-proof owed in the landing tree at handover. Effort L, risk high: it reopens the 2026-11-18 rejected remedy and weakens LP5 unless the handover re-proof is enforced. Docs: CLAUDE.md (a third sanctioned tree), writers-now sections 5-8, PLAN-simple-two-tree-loop, plan-records.md.
4. P4, writers at low CPU weight instead of banned: lease commands run under `systemd-run --user --scope -p CPUWeight=20` with `VITEST_MAX_WORKERS=4`; vm:check and the fleet keep weight 100. Effort S, risk low. Writers keep working beside a fleet run. Docs: writers-now section 6.
5. P5, always pinned vm:check: sections 5 and 8 call `vm:check --commit <sha> --changed` (needs the pair allowed) with the clone lock held. Effort S, risk low. No landing hold and no ENOENT flakes.
6. P6, per-leg reuse keyed on the renet sha256 and the CLI-remote digest. Effort M, risk medium. Saves 10-60 min when only account code moved.

## Recommendation

P1, P4 and P5 now (small, low risk, no ruling needed), then P2, then P3 only after an operator ruling reopens the proof-tree option and the LP5 snapshot rule; P6 later. P1 plus P2 alone would have kept the 04:48Z receipt admitting renet-phase boxes for most of the day.

## Draft boxes for PLAN-proof-tree.md

- PT1 [writer] vm:check judges A1 as a ci:quick receipt leg; suites run only with `VITEST_MAX_WORKERS` (P1).
- PT2 [writer] `--commit` combines with `--changed`; a pinned run holds the clone lock; writers-now sections 5 and 8 call the pinned form (P5).
- PT3 [writer] lease writers run at `CPUWeight=20` with `VITEST_MAX_WORKERS=4`; writers-now section 6 reworded (P4).
- PT4 [writer] per-phase `inputsBy` in the receipt, used by the judge, the ladder, `vmcheck_admits` and the push guard, with planted controls (P2).
- PT5 [writer] bench and proxy deploy records admitted by ancestor plus surface digest, one rule for probe and recorder (P2).
- PT6 [operator] reopen the proof-tree option and the LP5 snapshot-with-handover-re-proof rule.
- PT7 [writer] `./run.sh worktree proof`: detached sibling tree, hard-link seed, own gateway and cache, gc (P3, after PT6).
- PT8 [writer] `live_proof record --ledger-root` and the LP5 snapshot rule with a `STALE-BY` advisory (after PT6).
- PT9 [writer] landing-tree handover re-proof gate for stale-by rows; CLAUDE.md, writers-now and PLAN-simple-two-tree-loop aligned.
- PT10 [live] one cycle: proof tree at a snapshot, vm:check VERIFIED, bench deploy, 3 LP rows ticked on dev while writers land.
