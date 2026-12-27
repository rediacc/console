# Review ebd2cf5d: test(cli): a refusal through the daemon client is tested on every platform

Commit: ebd2cf5d7aa614aa6bdd0d36c6a4cea1a361abc7
Repo: console
Branch: 1121-1
Parent: 5ff084bb87840da748b0a4acb54019ec76a57d54
Patch-Id: d9e8adfd4beb66f8e629b9c3254160e699d71ebb
Reviewed-At: 2026-12-27T17:50:10Z
Model: claude-haiku-5-5
Cost: $0.0022 USD, 1 call(s), 15.8s
Diff: 2486 bytes, 1 files, truncated: no
Unreviewed: (none)
Verdict: findings
Attempt: 1
Labels: bump=none kind=none why=Test-only change; no user-facing behaviour changed.
Dropped: 0
Body-Sig: 120b378def024f28

## Findings

### ebd2cf5d.1 [low] packages/cli/src/services/executor/__tests__/daemon-client.test.ts:643
Anchor: in-diff
Claim: On a platform without the daemon, `calls` comes from fallbackExecutor() but that executor is never passed to daemonClient (the `refusing` stand-in is used instead), so `expect(calls).toEqual([])` is always true on that branch and cannot detect a fallback call there.
Class: missing-control-test
Resolution: open
