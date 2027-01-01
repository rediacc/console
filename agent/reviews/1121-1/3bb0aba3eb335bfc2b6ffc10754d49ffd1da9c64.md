# Review 3bb0aba3: docs(plans): record the pull-request token lifetime decision in the OpenBao plan

Commit: 3bb0aba3eb335bfc2b6ffc10754d49ffd1da9c64
Repo: console
Branch: 1121-1
Parent: 804bdd7a1beb757603d3f2b4ccead72409d55bb9
Patch-Id: 6aaa467c7358c73ed972b0e2d2d071fde02931ce
Reviewed-At: 2026-12-08T19:36:17Z
Model: claude-haiku-5-5
Cost: $0.0028 USD, 1 call(s), 13.3s
Diff: 13506 bytes, 2 files, truncated: no
Unreviewed: (none)
Verdict: findings
Attempt: 1
Labels: bump=none kind=docs why=Plan decision record and generated INDEX row only; no user-facing or code change.
Dropped: 0
Body-Sig: 13ba3bd71de8eba6

## Findings

### 3bb0aba3.1 [low] agent/plans/PLAN-openbao-migration.md:28
Anchor: in-diff
Claim: The Context bullet still says the pr-safe token role issues tokens of at most 1 h, while the new D1 entry at line 23 records the live role changed to 2 h, so the plan now contradicts itself on the TTL it is meant to record.
Class: doc-contradicts-code
Resolution: open
