# Review fdac4bac: fix(chat): a chat is not shared with a member who could not read it, whichever way it is asked

Commit: fdac4bac8f0bba13b3938e8b6ef8d2af9a6a958b
Repo: private/account
Branch: 1121-1
Parent: 35a99898598e494da3f5b373bd9f60dd2991d4ae
Patch-Id: 568cbbf491e92fe61bc5e9d2f63ba61ce1f2e002
Reviewed-At: 2026-12-31T13:57:49Z
Model: claude-haiku-5-5
Cost: $0.0038 USD, 1 call(s), 19.3s
Diff: 14993 bytes, 5 files, truncated: no
Unreviewed: (none)
Verdict: findings
Attempt: 1
Labels: bump=patch kind=bug why=Server now refuses to share a chat with a member who cannot unlock the vault; a fix to existing behaviour, not a new capability.
Dropped: 0
Body-Sig: b218f3221fc1b5df

## Findings

### fdac4bac.1 [low] src/routes/console-ai.ts:2061
Anchor: in-diff
Claim: A second grant to a member who already holds a share but has since lost vault access now returns 409 and leaves their access unchanged; no test covers this re-grant path (the new test only grants a member who never had vault access).
Class: missing-control-test
Resolution: open
