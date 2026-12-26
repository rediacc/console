# Review 381dea7a: fix(hub): a hub session ends 24 hours after the sign-in, and hub signout ends it now

Commit: 381dea7aada34a5a340afdac22fc32e6aaea2ab4
Repo: private/renet
Branch: 1121-1
Parent: 296d02c5bd26fcb0bde3b32f2ad59fa5a2d466db
Patch-Id: aa7b3bb7ad8a6318985937460e769397cca1140a
Reviewed-At: 2026-12-25T16:51:58Z
Model: claude-haiku-5-5
Cost: $0.0109 USD, 1 call(s), 58.2s
Diff: 36639 bytes, 9 files, truncated: no
Unreviewed: (none)
Verdict: findings
Attempt: 1
Labels: bump=minor kind=bug,feature why=New renet hub signout command and 24-hour session expiry, which is a changed user-facing behaviour.
Dropped: 0
Body-Sig: 0805bb007c8bae66

## Findings

### 381dea7a.1 [medium] pkg/hub/sessions.go:150
Anchor: in-diff
Claim: Delete discards save()'s error with `_ = s.save()`; when the rewrite and the removal of the outdated file both fail, a web logout is reported as done, and the signed-out session returns after a restart because the file still holds it.
Class: swallowed-error
Resolution: open

### 381dea7a.2 [medium] pkg/hub/admin_sessions.go:205
Anchor: in-diff
Claim: The non-WebSocket branch of endWithSession, which sets a passed write deadline so that an expired session cuts a response, has no test; TestActiveSessionEndsAfterItsCookie only calls GetFromRequest, so this new behaviour can regress unnoticed.
Class: missing-control-test
Resolution: open

### 381dea7a.3 [low] pkg/hub/admin.go:271
Anchor: in-diff
Claim: The shared do() now maps every HTTP 500 from any local-socket call to ErrAdminNotWritten, so a 500 from a status or stop call would be reported as 'session file not written'.
Class: other
Resolution: open
