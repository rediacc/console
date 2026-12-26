# Review bbd4a7db: feat(ops): live-proof checks agent-grant-rehydrate and agent-grant-cascade drive agent grants on a bench

Commit: bbd4a7dbe9d8f6bd5558fdf3f4edc25468310dea
Repo: console
Branch: 1121-1
Parent: 099fc90e1990387048a7b56c902bb6c167eaac88
Patch-Id: e5324012eb910d6395cbc003a31a4ec5e5d7c8b6
Reviewed-At: 2026-12-02T12:43:49Z
Model: claude-haiku-5-5
Cost: $0.0173 USD, 1 call(s), 89.9s
Diff: 61187 bytes, 5 files, truncated: no
Unreviewed: (none)
Verdict: findings
Attempt: 1
Labels: bump=none kind=ci why=CI live-proof tooling and registry checks only; the commit says no customer-facing change.
Dropped: 0
Body-Sig: 55681036cbf0af59

## Findings

### bbd4a7db.1 [medium] .ci/rediacc_ci/ops/agent_grant_proof.py:613
Anchor: in-diff
Claim: cleanup() only logs a revoke that answers a status other than 200 or 404, and main() then still returns 0 with 'held'; a live grant the run minted can outlive a run that exits green, and no test covers this failure path.
Class: swallowed-error
Resolution: fixed 635507fd7e5521b23dc33b9eb844b8f412a2b388 | d778be9d 2026-12-05T13:32:45Z

### bbd4a7db.2 [medium] .ci/rediacc_ci/ops/agent_grant_proof.py:18
Anchor: in-diff
Claim: The docstring promises every grant is revoked 'a failed run included, so no live grant outlives it', but the cascade step timeout (2400 s, against three portal children of up to 1500 s each) or any SIGTERM/SIGKILL from the runner kills the process without running the finally/cleanup, so minted grants stay live.
Class: doc-contradicts-code
Resolution: fixed 635507fd7e5521b23dc33b9eb844b8f412a2b388 | d778be9d 2026-12-05T13:32:46Z

### bbd4a7db.3 [medium] .ci/rediacc_ci/ops/agent_grant_proof.py:770
Anchor: in-diff
Claim: The _reexec refusal that stops a run under another bench's profile has no test in the diff, so removing or inverting it would not fail the suite.
Class: missing-control-test
Resolution: fixed 635507fd7e5521b23dc33b9eb844b8f412a2b388 | d778be9d 2026-12-05T13:32:46Z

### bbd4a7db.4 [low] .ci/rediacc_ci/ops/agent_grant_proof.py:579
Anchor: in-diff
Claim: Bench.row() reads one page of limit=100 and ignores nextCursor, so once the store's grant listing exceeds one page a live grant beyond the first page is reported 'not in the store's listing' and the run fails falsely.
Class: other
Resolution: open

### bbd4a7db.5 [low] .ci/rediacc_ci/ops/agent_grant_proof.py:746
Anchor: in-diff
Claim: open_bench() runs the bench_access add-current subprocess with check=False and never reads its return code, so a failed add is silently dropped and the sign-in proceeds anyway.
Class: swallowed-error
Resolution: open
