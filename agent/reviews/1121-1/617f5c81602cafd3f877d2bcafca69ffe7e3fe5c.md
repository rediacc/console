# Review 617f5c81: fix(portal): the console starts no read the member policy refuses on a machine

Commit: 617f5c81602cafd3f877d2bcafca69ffe7e3fe5c
Repo: private/account
Branch: 1121-1
Parent: c1526d56d15fc97b2977435076db27449f6047aa
Patch-Id: 336ae2e54a57816928ea29830e23c20e92fd2ff6
Reviewed-At: 2026-12-23T02:34:50Z
Model: claude-haiku-5-5
Cost: $0.0037 USD, 1 call(s), 14.1s
Diff: 19786 bytes, 7 files, truncated: no
Unreviewed: (none)
Verdict: findings
Attempt: 1
Labels: bump=patch kind=bug why=Stops web console reads the member policy refuses on machine and run pages; test changes ride along.
Dropped: 0
Body-Sig: d5bd55dae9a19552

## Findings

### 617f5c81.1 [medium] tests/integration/agent-grants-two-factor-suspended.test.ts:44
Anchor: in-diff
Claim: The POST /agent-grants control is now 404 instead of a success status, and 404 is also what an unknown route or a missing config would return, so the 'answers the same admin once two-factor is on' check cannot show the store accepted the createBody request (its configId 'cfg-org' is not shown in the diff).
Class: missing-control-test
Resolution: open
