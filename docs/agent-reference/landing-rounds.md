# Landing rounds: the order, the one full check and the red GitHub jobs

The detail behind steps 7 and 8 of `/r-writers`, which `/r-sprint`, `/r-afk` and `/r-proof` use too. A method marked (measured) was seen in this repository's own runs.

## Order and preparation

Large leases and side sessions land in one order, fixed early and written down with the shas, and with who must deploy or land what first.

- The next lease is brought onto the tip while the full check of the one before it runs, so its conflicts are solved in time that is otherwise a wait. A generated file is never merged by hand: it is generated once after the last pick.
- Nothing is committed or picked in a tree whose landing runs. The commits wait in a list.
- A side session refreshes once, onto ONE named sha, when its turn comes, not after each landing before it.
- A change that can lose data, open access or charge a customer gets a fresh reader before it lands, and again after its fixes: an agent that has not seen the work, is given the diff and not the conclusion, and is asked for the worst case. The lead checks the worst claims in the code (measured: such readers found real data loss that every test had passed).

## The full check

- One full check for the whole batch: `python3 scripts/dev/full_check.py run --log <file>` in the background. It asks what is cheap first (uncommitted code, missing reviews, red GitHub jobs without a mark, findings from outside, the tests of the changed files, each changed test file alone) and starts `npm run ci:quick` only when nothing stops it (measured: an error found in minutes instead of at the end of the run). No other test run on this machine goes beside it but one: `npm run vm:check -- --commit <sha> --changed`, when the push range touches the VM trigger paths.
- The push of exactly the tested commit. Commits made during the run wait for the next one.
- GitHub, at the first red and not at the next push: `.ci/scripts/ci/ci-trace.py --wait` as a background call ends at the first failed job, then `python3 scripts/dev/red_jobs.py collect <run>` records every red one. Each gets its cause and a mark (`fixed`, `outside`, `open`), and a job that cannot run on this machine says why. The label `no-auto-cancel` on the draft PR lets every job report, so one run shows all errors. A job red on GitHub and green here points at something only this machine has: a folder, an identity, a tool, a private checkout.

While the full check runs, the lead prepares the next landing, reads reports and answers questions. An agent that reads the run starts no second one. A red it prints on the way is fixed at once, not at its end. A red that GitHub sees too is repaired, never added to `carried-reds.json`.

The reviews of a landed batch and its structural proofs start with the last pick, not with the full check. Beside them runs one early `npm run ci:quick -- --stop-on-cheap-red`: its short checks show the small reds within minutes (measured), the authors fix theirs while the reviews go on, and the one full check starts from a clean state. A blocking review finding goes to the author of the lease in one message, with the question whether it is a defect or intended. An accept command is taken from `package.json` or the plan, never typed from memory: a script name that no longer exists proves nothing.
