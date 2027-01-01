# Review fb3f2f9f: fix(session): a session that does not say how it signed in is asked to sign in again

Commit: fb3f2f9f805705faacdf8a34ed055dd2cac754ab
Repo: private/account
Branch: 1121-1
Parent: f99313a105fb992dd0f692610908cbfa35197f38
Patch-Id: a8ba9993f7350f2c23736e459fd7629872ae44f7
Reviewed-At: 2026-12-30T15:34:35Z
Model: claude-haiku-5-5
Cost: $0.0099 USD, 1 call(s), 34.4s
Diff: 65444 bytes, 29 files, truncated: no
Unreviewed: (none)
Verdict: findings
Attempt: 1
Labels: bump=patch kind=bug why=Sessions with no recorded sign-in now get a 401 SESSION_REBIND before a credential change; a bug fix with test changes.
Dropped: 0
Body-Sig: cad9158f863e044a

## Findings

### fb3f2f9f.1 [medium] tests/integration/sign-in-names-method.test.ts:34
Anchor: in-diff
Claim: The completeness check only matches call receivers named sessionService, sessions or this, so a new route that calls openSession or createAccessToken through any other variable (svc., auth., service.) is not counted and the test still passes, although its doc says a new opener fails here.
Class: missing-control-test
Resolution: fixed 5cb202734eb32851f5da8aaa747778a751e64559 | d778be9d 2026-12-30T15:44:47Z

### fb3f2f9f.2 [low] tests/integration/identity-first-link.test.ts:200
Anchor: in-diff
Claim: `db.select().from(refreshTokens).all().at(-1)` takes the last row of the whole table with no filter by user, so the social:google assertion can pass on a row written for an earlier session in the same test rather than the one `again` just opened.
Class: missing-control-test
Resolution: fixed 5cb202734eb32851f5da8aaa747778a751e64559 | d778be9d 2026-12-30T15:44:48Z
