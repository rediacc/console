# Review dbf56bb2: fix(account-web): console pages that run on mount wait for an unlocked session and send its grant

Commit: dbf56bb2e9ad94f55cbcf91eaddc05e5b558abd5
Repo: private/account
Branch: 1121-1
Parent: 68c04c27ccb525fe3809331fac8023cc269105a1
Patch-Id: 07ba03674cdc31af65da9e0a54e924f69074d131
Reviewed-At: 2026-11-30T12:04:11Z
Model: claude-haiku-5-5
Cost: $0.0048 USD, 1 call(s), 40.9s
Diff: 33890 bytes, 10 files, truncated: no
Unreviewed: (none)
Verdict: findings
Attempt: 1
Labels: bump=patch kind=bug why=Fixes on-mount console pages to wait for the unlock and send the grant; user-visible bug fix.
Dropped: 0
Body-Sig: 75d42d7c84a57345

## Findings

### dbf56bb2.1 [medium] web/src/components/console/PolicyRuleEditor.tsx:15
Anchor: in-diff
Claim: The block comment says the empty-allow note turns destructive only after the admin edits the allow list, but the code at line 116 also sets allowTouched when the commands toggle is switched on, so a freshly enabled empty rule turns destructive with no edit.
Class: doc-contradicts-code
Resolution: fixed 7e3a5c3292529989d67a32e7ef36c2b8b0ac8e2b | d778be9d 2026-12-05T09:32:42Z

### dbf56bb2.2 [low] web/src/components/console/__tests__/policy-rule-editor.test.tsx:30
Anchor: in-diff
Claim: No test covers the toggle-on path (onToggle with on=true sets allowTouched), so a regression in that branch would not be caught.
Class: missing-control-test
Resolution: fixed 7e3a5c3292529989d67a32e7ef36c2b8b0ac8e2b | d778be9d 2026-12-05T09:32:47Z

### dbf56bb2.3 [low] web/src/hooks/useCommand.ts:16
Anchor: in-diff
Claim: The doc comment for EXECUTOR_SESSION_UNKNOWN is left orphaned above a blank line and the poll-pacing constants, after the constant itself was removed, so it now describes nothing.
Class: doc-contradicts-code
Resolution: fixed faacb331d5e1cb52b1f0cfc668a60b22207aacbd | d778be9d 2026-12-05T09:30:32Z

### dbf56bb2.4 [low] web/src/hooks/useJobStream.ts:226
Anchor: in-diff
Claim: When the session locks mid-poll, the effect cleanup aborts the in-flight tick, its finally skips setLoading(false), and the returned loading stays true while locked, unlike useResourceList which masks it with !locked.
Class: other
Resolution: fixed 428132c53962e7d58334b2679a2527a221349dde | d778be9d 2026-12-05T09:30:33Z

### dbf56bb2.5 [low] web/src/lib/session-unknown.ts:13
Anchor: in-diff
Claim: isSessionUnknown now matches any object with status 404 and the EXECUTOR_SESSION_UNKNOWN code, not only ConsoleStreamError instances as before, so unrelated errors with that shape trigger a session forget and re-grant.
Class: other
Resolution: not-a-bug | web/src/lib/session-unknown.ts:1-8 documents reading by shape deliberately (no transport import, works under mocked transport), and requires both status 404 and the specific code | d778be9d 2026-12-02T09:14:27Z
