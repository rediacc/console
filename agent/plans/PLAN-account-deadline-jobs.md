# PLAN: backup retention preview and store verify run as background jobs instead of hitting the account server's 20-second request limit

Status: approved -- operator decision ASKED:2026-12-17T15:06Z (9): "yes, plan them as background jobs".
Depends-On: no-dep -- the job machinery (services/jobs and the ticket shape) already exists; both boxes start now.
Owner: d778be9d.
First-Seen: 2026-12-17.
Updated: 2026-12-17.
Priority: P2 -- both commands fail today for any store bigger than a toy one, with the server's 504 "deadline" after about 20 s.
Concurrency: parallel -- DJ1 (retention preview) and DJ2 (store verify) touch different account routes and CLI commands; DJ3 after both.
Owns: agent/plans/PLAN-account-deadline-jobs.md, private/account/src/routes/backup*.ts, private/account/src/services/jobs/**, packages/cli/src/commands/backup*.ts, packages/cli/src/services/backup/**
Live-Proof: bench, hostinger -- the account routes deploy to bench, and the store sizes that hit the limit exist only on the production machine reached through eu-bench.

## Rulings

- R1. Operator decision ASKED:2026-12-17T15:06Z: the retention preview and the store verify become background jobs.
- R2. The account answers 202 with a job id, and `rdc` polls until the job ends, printing progress, the same shape the existing jobs use (search services/jobs and the ticket routes first; no second job system).

## Context

The 2026-12-17 hand-drill runs saw `backup retention preview mail` and `backup verify demo-heartbeat@hostinger --store` fail with a bare "deadline" after about 20 s: the account's request deadline (`API_REQUEST_DEADLINE_MS = 20_000`, private/account/src/middleware/deadline.ts:81) answers 504 before the work ends. The CLI now names the step and the cause (entry 2406), but the work itself still cannot finish.

## Boxes

### Phase 1 -- the two commands run as jobs

Wire: none -- the jobs are reached through the existing rdc commands, so the code is live as soon as it deploys; no separate switch.

- [ ] DJ1 [writer] Retention preview as a job: the account route starts the preview as a background job and answers 202 with its id; `rdc backup retention preview` polls it and prints the same result as today, with progress. Tests: the route answers 202, the poll returns the finished preview, and a failed job prints its error. Accept: the account route tests and the CLI backup tests rc 0.
- [ ] DJ2 [writer] Store verify as a job: `backup verify <repo> --store` starts the server-side re-hash as a job and polls it, the same way as DJ1. Tests as DJ1. Accept: the account route tests and the CLI backup tests rc 0.
- [ ] DJ3 [live] On hostinger through eu-bench, with the account deployed to bench: `backup retention preview mail` and `backup verify demo-heartbeat@hostinger --store` finish with a result, not a deadline. Target hostinger.
  Depends on: DJ1, DJ2.
- [x] LP-bench [live] Fresh bench receipt through worklist.py --live-proof, after this plan's bench-deployable boxes land.
  Accept: live-proof bench account-smoke
    (ticked) 2026-12-22T06:39:28Z by d778be9d: live-proof lp-1f5505f09942 bench account-smoke rc=0, bench Worker version 113ecf4d deployed from the proof snapshot
- [x] LP-hostinger [live] Fresh hostinger receipt through worklist.py --live-proof, after this plan's hostinger-deployable boxes land.
  Accept: live-proof hostinger renet-live machine=hostinger
    (ticked) 2026-12-22T07:49:44Z by d778be9d: live-proof lp-269c8efb0614 VERIFIED hostinger renet-live rc=0 at the proof snapshot (proof cycle 4 hostinger rerun)
