# Review beb494b1: test(account): keep the suite off the network and off git history

Commit: beb494b1ffeb58bb44aadf6d5b879aa7bbfe7b0a
Repo: private/account
Branch: 1121-1
Parent: 6db7d77784ba0d955af8a632b5e97125da676eae
Patch-Id: e50164763071686377e7c14dc7f0f329360b8ee8
Reviewed-At: 2026-12-01T05:00:30Z
Model: claude-haiku-5-5
Cost: $0.0043 USD, 1 call(s), 19.7s
Diff: 3526 bytes, 2 files, truncated: no
Unreviewed: (none)
Verdict: findings
Attempt: 1
Labels: bump=none kind=none why=Test-only isolation from DNS and git history; no user-facing change.
Dropped: 0
Body-Sig: e93caefaae885311

## Findings

### beb494b1.1 [medium] tests/integration/rotation/rotate-rotation-cf-flow.test.ts:22
Anchor: in-diff
Claim: The comment says any other command the flow shells out to fails loudly, but the vi.mock only replaces execSync; a call through execFileSync, spawnSync or exec still runs real git and reads the checkout's history, which is what the comment says is being prevented.
Class: doc-contradicts-code
Resolution: fixed 9e4f79ac400f2756d06c37c240f18261d67dff79 | d778be9d 2026-12-01T05:08:20Z

### beb494b1.2 [low] tests/integration/cron-wiring.test.ts:176
Anchor: in-diff
Claim: The comment calls the fetch stub 'a recorder', but the stub at line 177 records nothing (it returns new Response('ok') and keeps no calls), so the test cannot check that the heartbeat was posted.
Class: doc-contradicts-code
Resolution: fixed 9e4f79ac400f2756d06c37c240f18261d67dff79 | d778be9d 2026-12-01T05:08:21Z

### beb494b1.3 [low] tests/integration/cron-wiring.test.ts:179
Anchor: in-diff
Claim: vi.unstubAllGlobals() clears every global stubbed in the file, not only the fetch stub this case adds, so any stubGlobal set by another test or hook in the file is removed when this test finishes.
Class: other
Resolution: fixed 9e4f79ac400f2756d06c37c240f18261d67dff79 | d778be9d 2026-12-01T05:08:21Z
