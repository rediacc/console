## SESSION d778be9d 2026-12-24T22:18:37Z

Branch 1121-1, draft PR #607 (label no-auto-cancel). PUSHED is still d9919a04b4dc. RUN 43 judges dc732a18377b (background bwy6jd5nt, log B/ciquick-43.log, chain ends with "full_check rc="). On the tip beyond it: cyber's ROUND TWO (account 15 commits, console 21, migrations 0240 0241), generated files, small review fixes, e67238a292. THE OPERATOR IS AWAY: no questions, keep them. B/ is .ci/cache/pause/d778be9d, resume.md there has everything, newest last.

## Next action
1. RUN 43 ends: only ci-ops-health may be red (carried). Green -> SHA = .ci/cache/full-check-base (dc732a18377b...): drills ./run.sh drill backup --commit SHA and backup-onprem --commit SHA, push submodules renet, account, ai-lab at the gitlinks OF THAT SHA (not their tips), git push origin SHA:refs/heads/1121-1, tell ai, cyber, partners; ci-trace.py --wait; red_jobs.py collect RUN and mark each red. A red: fix, then run 44 over everything.
2. cyber-r3 (lease) builds two batches on console 2cca0a0313 / account e7b2fadcc. FIRST: money 1-4 (one invoice line to two companies, a refund that dies halfway), suspended company, cap race, journal time of 0241 -> 1783800005117. SECOND: legal_notice override for a late region, withdrawal and country must reach the ledger, releaseDay field so that draft legal dates are never mailed, small review findings. ROUND TWO IS NOT PUSHED before the first batch is in and a fresh reader said yes (money reader a5b9fc690b4b9efe9, consent reader a9eabccbf11d366ba can be resumed).
3. Then: generators (/tmp/gp/new/gen2.sh pattern), checks (/tmp/gp/new/chk.sh), stdio-e2e -u, re-trace of input lists in a CLEAN lease (/tmp/gp/new/tr3.sh pattern), early ci:quick -- --stop-on-cheap-red, run 44 (/tmp/gp/start42.sh, change the log name), push, ONE sha + last migration 0241 to partners, with the word: land only through land_migrations.py (their 0278 before our 0240 would lose user_gone_at).

## Big pieces
- RULE: no production account deploy and no reapply of a real company from the branch before legal_dates --release-day is written, or all customers get mail about draft dates. ops-health is deployed by hand first (no release does it), then account servers, then proxies.
- OpenBao switch: writer ad8e74c3e7ad79d98 builds part one (code only, #179d7b50); plan in resume.md "SWITCH TO BAO, PLAN"; every live step waits for the operator's yes HERE. cyber's live step waits for my word: pushed and writer landed.
- App move (migrate): cyber fixes the reader's points 1-5 and the swap check; NOT landing; first real runs on FRESH throwaway machines once the machine is quiet, first step: does rsync keep nanoseconds.
- AI call log (AC18, #c05888c0): 400 days everywhere, no person in the R2 line, provider cost never to the customer; mine after the push. Languages 31 with partners' landing (#ec3d5d4a). Bench defects #320ffc62, #7368f959. Findings list #29f9c6e2.
- QUESTIONS KEPT for the operator: live OpenBao session; sign-ins together after the push; small budget for the AI soak.
- Never ask again: play button MIDDLE, invitation code, admin by owner, lost keys by level, legal dates +35 days.

## Owed ticks
Sidebar X1 7937e2ed only after a bench deploy from the pushed branch; LV8 ccc9743b, LV9 550602c0, LV6, PC-L1, terms X1, R1 partly proven (B/drills/1121-1-20261224T2040Z-evidence-bench.md); 24 live-owed boxes.
