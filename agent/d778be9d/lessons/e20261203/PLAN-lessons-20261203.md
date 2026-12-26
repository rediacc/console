# PLAN: Weekly lessons 2026-12-03 -- pending hint proposals become fixes

Status: approved
Depends-On: no-dep -- no box waits on another plan
Priority: P2 -- 295 pending hint proposal(s) in 108 source family(ies)
Concurrency: parallel -- one box per cluster, each on its own files
Owns: .claude/hooks/stop/**, .claude/rediacc_hooks/**, docs/agent-reference/HINTS.md, docs/agent-reference/TRAPS.md
First-Seen: 2026-12-03
Owner: d778be9d
Updated: 2026-12-03

## Ask

PLAN-weekly-lessons.md D1: one box per cluster of 3 or more pending proposals, each a code change that makes the lesson unnecessary; a lesson something already enforces closes as resolved with that pointer instead.

## Cluster table

| Box | Family | Proposals |
|---|---|---|
| L1 | judge | 5f731bdc, 85bcceb1, 9b291a33, 6751d838, 9da68e30, 2b363e1d, 04a1fc13, ac3977ab, 909e295b, 669306ec, b343b79f, 8cc9dea7, b9e71676, 03c6da60, 82dcd6b7, bbf799e6, 4cd614ef, cafb517c, 5089fe14, 9d1b525d, b07ce4c9, c2b1aab5, afff205d, 02518c1f, e668f640, eaf820dd, 57b00085, 68c5b002, cc3397a5, 186dcfa6, d9a272b0, bd29538a, da8cd368, 533bfb90, 8ed821a7, a6d0391f, fc081a34, 95d52af8, 49b4d63f, 292486f3, 4c190e9c, 994e95a8, 46ac425e, 8fdf56d6, ec19bc0e, 751f1c93, e4c792eb |
| L2 | unlanded-lease | c09fb6c7, a71ea918, a89e513e, 76ea87ed, b6b81249, b4df1a7a, 744422ff, a039fb78, b1d63c2e, 0035de78, 013c0818, d8801daa, c940a611, c39f7017, bd4efbf1, 68b869a8, 635fedfb, 3fcf91f6 |
| L3 | writers-now-due | 16b58a78, 7b6f9d1c, ea7c37a9, b3d6be9d, 40d82409, e19370ad, 7d53c101, 3ba4729b, cb177503, 4c0861db, db1bc0cf, 79269cd4, d547a61d, afcb3a78, 4ae3cc79, 0eddf57a, 8d644ebd |
| L4 | review-findings | e5e36b3b, 3134a72a, a3272b0f, e6e31170, 91fe1b66, 655f5230, fa6fab5c, 73228560, ca5f3f6b, 156593ca, c45fe90f, 7a7552c2, af15b5c5, 2abb0953 |
| L5 | review-mark | 463dde83, ebbc40c6, e9429705, 7fa9e3ec, 76de0d36, 8a61abc2, 7ac4a300, 9ecfd369, d99820a0, fe1c033e, 1cc954cd, 5f563a95 |
| L6 | roster | 8f1529ad, 5fdfc640, bb5eb776, 505b3dd2, e21acccf, 747d492d, e6b9557a, a0fd01da, 11d545a3 |
| L7 | worktree-unlanded | d1a4e3d5, 32745cc1, 0ea9e8d0, c218107b, a1748507, 1b527fcb, 4c3ecd1e, 65021ff4, 4dba6a8d |
| L8 | wake-timer | 102c4920, c8afbd80, c1c00c9f, d921ca89, 98caf123, 44a05b6a, 22917f92 |
| L9 | commit-review | 682aa4c5, d23f0e50, e6f5f010, 5ccf3ccb, 6bc593b4, f83de4b2 |
| L10 | unread-reports | 93f95926, 531af9f8, 854505be, ed6adcc0, c1e26bca, d2ebc83b |
| L11 | unsourced | 2f3a1c83, c105ffc5, b8ae082c, 6cf2f040, 4557399b, b2e75e0f |
| L12 | plan-tick | 2b2b2521, 975a59c4, a75f4622, 48e764eb, 58a46d5a |
| L13 | tick-evidence | cd78b2b7, 41711141, 41c670c9, 79e5695d, 5f1b50db |
| L14 | ci-red | ec06609e, bd3b7186, ab90835c, a791fc1b |
| L15 | plan-concurrency | b686ebad, 9547f614, f91be10e, c426bb85 |
| L16 | plan-investigate | c591cc19, 6779d6f7, b33179e8, 9c28b989 |
| L17 | unleased-writer | 5cceb757, ffd140b6, 13589755, d4d3d1ca |
| L18 | vm-check | 9c40e7f2, 001bb471, 1d934bac, bacf5a57 |
| L19 | bg-orphan | e5fdcbe5, b7fb3a39, 55f46baa |
| L20 | ci-red-unwatched | 67ca1073, bf303ab7, 0c61f5b1 |
| L21 | dead-lease | 5609a7fb, 09ceb377, 359c7183 |
| L22 | landing | 6a354c33, 79392fe7, 86d70f3f |
| L23 | own-mistake | 245a3746, 2f13bd96, a1afbcbf |
| L24 | pr-plan-open | b2878d29, 158943e8, 875dd013 |
| SINGLES | families under 3 | 35b6f212, 19c1a24e, 66b8b715, 1bb56616, 5163cf0d, 0d148f60, 950bc878, 3025ea5a, 3fc95755, c03195b2, 47e1c2f4, cd210bc2, 9738d1b6, 48c34032, e20ad8be, 7c689eba, 4aa28beb, 2b7a602d, f7a6555a, 80a12a22, 12a92019, f73ede83, 902df8cb, e22649f7, 4997a488, 31cd0bc6, 0fa60d3d, 7e545b9f, e746824f, dcc29ad2, f7b5ef5b, 86d872d6, 69a54b2f, d218ebf3, 0d67c545, 3523e5c9, bf0dd6a2, 911e056d, 634b9b33, a51c97c5, 24477ec3, 5aa062ea, 39501ada, 38d166d2, 5cd2bfba, 87d77b7d, 146ce5d4, a9da0b15, 551761d4, 99149db0, 3afd31b2, 327cae5b, afcd5d9c, 6f2ca7e7, 04a47414, a9ae4521, 05de9adb, 5c5e49ee, 0d30fe17, 1b302258, 0fe60572, 34bdbe49, bc4ae6eb, 04b2924c, e9fe29be, 216099cd, ed7f300e, 7ba2610d, 6b56e332, 443c8ba7, 40000b89, 3813acb2, df9c0f54, 21288897, 7d5221dd, ca4ff5ca, c29de710, c6e3c13e, edd9bc9c, b16a0ede, 918db183, 9ae7b966, 35fcb208, bc20d7c2, c3011cd8, 1630f48f, ae963f5b, 80a39227, eb929ac1, 7033cdf9, ad072370, d23cd8b6, 248c4c46, f0cf7043, 44173c83, 79b7294d |

## Tasks

- [ ] L1 [writer] The `judge` family (47 pending proposals, first: The stop-gate judge's class-sweep/proof check fires on a transform that is still IN FLIGHT in a leas): a guard, gate, check or tool fix that makes the lesson unnecessary
    Owns: <the curator names the files>
    Depends on: none.
    Needs: none
    Accept: <the curator names the command, its control that fires and the one that stays silent>
- [ ] L2 [writer] The `unlanded-lease` family (18 pending proposals, first: A lease tree whose dirty files were superseded by landed commits cannot be collected by gc, which ke): a guard, gate, check or tool fix that makes the lesson unnecessary
    Owns: <the curator names the files>
    Depends on: none.
    Needs: none
    Accept: <the curator names the command, its control that fires and the one that stays silent>
- [ ] L3 [writer] The `writers-now-due` family (17 pending proposals, first: A new Stop-hook check is only half wired until wl_standdown says where it stands: PR_LOOP and LANDIN): a guard, gate, check or tool fix that makes the lesson unnecessary
    Owns: <the curator names the files>
    Depends on: none.
    Needs: none
    Accept: <the curator names the command, its control that fires and the one that stays silent>
- [ ] L4 [writer] The `review-findings` family (14 pending proposals, first: The open-high-findings check blocks every stop even when each finding is already leased to a live wr): a guard, gate, check or tool fix that makes the lesson unnecessary
    Owns: <the curator names the files>
    Depends on: none.
    Needs: none
    Accept: <the curator names the command, its control that fires and the one that stays silent>
- [ ] L5 [writer] The `review-mark` family (12 pending proposals, first: --review-mark fixed refuses a fix commit that does not touch the finding's anchored file even when t): a guard, gate, check or tool fix that makes the lesson unnecessary
    Owns: <the curator names the files>
    Depends on: none.
    Needs: none
    Accept: <the curator names the command, its control that fires and the one that stays silent>
- [ ] L6 [writer] The `roster` family (9 pending proposals, first: A triaged PLAN+SUBAGENT item carries the slug the judge chose; write the plan under exactly that pat): a guard, gate, check or tool fix that makes the lesson unnecessary
    Owns: <the curator names the files>
    Depends on: none.
    Needs: none
    Accept: <the curator names the command, its control that fires and the one that stays silent>
- [ ] L7 [writer] The `worktree-unlanded` family (9 pending proposals, first: worktree-unlanded fired at 21:0xZ while npm run ci:quick (bg bjrlpz787) was building the push receip): a guard, gate, check or tool fix that makes the lesson unnecessary
    Owns: <the curator names the files>
    Depends on: none.
    Needs: none
    Accept: <the curator names the command, its control that fires and the one that stays silent>
- [ ] L8 [writer] The `wake-timer` family (7 pending proposals, first: Arm wl_wake.py only as a Bash run_in_background call with timeout 2400000, never with a trailing & o): a guard, gate, check or tool fix that makes the lesson unnecessary
    Owns: <the curator names the files>
    Depends on: none.
    Needs: none
    Accept: <the curator names the command, its control that fires and the one that stays silent>
- [ ] L9 [writer] The `commit-review` family (6 pending proposals, first: A writer's report of 'tests pass' does not cover lint and types: before committing writer output, ru): a guard, gate, check or tool fix that makes the lesson unnecessary
    Owns: <the curator names the files>
    Depends on: none.
    Needs: none
    Accept: <the curator names the command, its control that fires and the one that stays silent>
- [ ] L10 [writer] The `unread-reports` family (6 pending proposals, first: An interim SubagentStop from an agent that is still waiting on its own background task (text like 'w): a guard, gate, check or tool fix that makes the lesson unnecessary
    Owns: <the curator names the files>
    Depends on: none.
    Needs: none
    Accept: <the curator names the command, its control that fires and the one that stays silent>
- [ ] L11 [writer] The `unsourced` family (6 pending proposals, first: Never run a --lease loop with a stand-in worker id (worker:PLACEHOLDER) even with output suppressed:): a guard, gate, check or tool fix that makes the lesson unnecessary
    Owns: <the curator names the files>
    Depends on: none.
    Needs: none
    Accept: <the curator names the command, its control that fires and the one that stays silent>
- [ ] L12 [writer] The `plan-tick` family (5 pending proposals, first: Never chain --plan-tick or --review-mark after git commit in one command: the git-level commit-polic): a guard, gate, check or tool fix that makes the lesson unnecessary
    Owns: <the curator names the files>
    Depends on: none.
    Needs: none
    Accept: <the curator names the command, its control that fires and the one that stays silent>
- [ ] L13 [writer] The `tick-evidence` family (5 pending proposals, first: The tick evidence check refuses a sha from a sibling (non-submodule) repo such as private/generative): a guard, gate, check or tool fix that makes the lesson unnecessary
    Owns: <the curator names the files>
    Depends on: none.
    Needs: none
    Accept: <the curator names the command, its control that fires and the one that stays silent>
- [ ] L14 [writer] The `ci-red` family (4 pending proposals, first: After the watchdog cancels a run, do not 'gh run rerun --job <id>' one failed job: the carried-over ): a guard, gate, check or tool fix that makes the lesson unnecessary
    Owns: <the curator names the files>
    Depends on: none.
    Needs: none
    Accept: <the curator names the command, its control that fires and the one that stays silent>
- [ ] L15 [writer] The `plan-concurrency` family (4 pending proposals, first: plan-concurrency judges a live agent by its plan header Owns, so a live-proof agent whose brief edit): a guard, gate, check or tool fix that makes the lesson unnecessary
    Owns: <the curator names the files>
    Depends on: none.
    Needs: none
    Accept: <the curator names the command, its control that fires and the one that stays silent>
- [ ] L16 [writer] The `plan-investigate` family (4 pending proposals, first: a --plan-investigate fileline pointer names the changed line (from git diff), never :1, and a submod): a guard, gate, check or tool fix that makes the lesson unnecessary
    Owns: <the curator names the files>
    Depends on: none.
    Needs: none
    Accept: <the curator names the command, its control that fires and the one that stays silent>
- [ ] L17 [writer] The `unleased-writer` family (4 pending proposals, first: A read-only investigation spawned as general-purpose counts as a writer for the roster; spawn read-o): a guard, gate, check or tool fix that makes the lesson unnecessary
    Owns: <the curator names the files>
    Depends on: none.
    Needs: none
    Accept: <the curator names the command, its control that fires and the one that stays silent>
- [ ] L18 [writer] The `vm-check` family (4 pending proposals, first: Never edit private/renet while vm:check runs: rdc.sh deploys the build of the moving tree and V1.1 t): a guard, gate, check or tool fix that makes the lesson unnecessary
    Owns: <the curator names the files>
    Depends on: none.
    Needs: none
    Accept: <the curator names the command, its control that fires and the one that stays silent>
- [ ] L19 [writer] The `bg-orphan` family (3 pending proposals, first: bg-orphan flags a server a finished sub-agent launched (here ./run.sh account dev on :4800) even whe): a guard, gate, check or tool fix that makes the lesson unnecessary
    Owns: <the curator names the files>
    Depends on: none.
    Needs: none
    Accept: <the curator names the command, its control that fires and the one that stays silent>
- [ ] L20 [writer] The `ci-red-unwatched` family (3 pending proposals, first: ci-red-unwatched fires on the old head while its fixes are committed locally and the pre-push receip): a guard, gate, check or tool fix that makes the lesson unnecessary
    Owns: <the curator names the files>
    Depends on: none.
    Needs: none
    Accept: <the curator names the command, its control that fires and the one that stays silent>
- [ ] L21 [writer] The `dead-lease` family (3 pending proposals, first: A read-only agent prompt that merely names other item ids (#5f43e8c8 #cba857c9 #0e0e8021 as context)): a guard, gate, check or tool fix that makes the lesson unnecessary
    Owns: <the curator names the files>
    Depends on: none.
    Needs: none
    Accept: <the curator names the command, its control that fires and the one that stays silent>
- [ ] L22 [writer] The `landing` family (3 pending proposals, first: Landing lease commits that add CLI verbs or options leaves three generated artifacts that lease writ): a guard, gate, check or tool fix that makes the lesson unnecessary
    Owns: <the curator names the files>
    Depends on: none.
    Needs: none
    Accept: <the curator names the command, its control that fires and the one that stays silent>
- [ ] L23 [writer] The `own-mistake` family (3 pending proposals, first: Before `cat > path` for a new file, test that the path does not exist: on 2026-11-06 a "new" non-Lin): a guard, gate, check or tool fix that makes the lesson unnecessary
    Owns: <the curator names the files>
    Depends on: none.
    Needs: none
    Accept: <the curator names the command, its control that fires and the one that stays silent>
- [ ] L24 [writer] The `pr-plan-open` family (3 pending proposals, first: the PR-plan block holds a stop on a box whose acceptance is a post-merge event (R1: a green schedule): a guard, gate, check or tool fix that makes the lesson unnecessary
    Owns: <the curator names the files>
    Depends on: none.
    Needs: none
    Accept: <the curator names the command, its control that fires and the one that stays silent>

