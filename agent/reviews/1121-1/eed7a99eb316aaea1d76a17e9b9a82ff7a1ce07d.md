# Review eed7a99e: fix(login-bench): pin the bench login to the org that owns the config store

Commit: eed7a99eb316aaea1d76a17e9b9a82ff7a1ce07d
Repo: console
Branch: 1121-1
Parent: 63a401a182ad99a4001c57d9cfc4a09d6026eadb
Patch-Id: e92e3b5ce17fc9d4e9bf563aa8483ebfecf3821a
Reviewed-At: 2026-12-18T13:52:58Z
Model: claude-haiku-5-5
Cost: $0.0150 USD, 1 call(s), 65.9s
Diff: 79757 bytes, 24 files, truncated: no
Unreviewed: (none)
Verdict: findings
Attempt: 1
Labels: bump=minor kind=bug,feature,docs why=Adds the new `rdc auth login --org` / REDIACC_LOGIN_ORG capability and pins the bench login org; the bench login fix is internal.
Dropped: 0
Body-Sig: 60a6044ad3ed003c

## Findings

### eed7a99e.1 [medium] .ci/rediacc_ci/ops/login_bench.py:918
Anchor: in-diff
Claim: store_org returns None on any OSError, ValueError, KeyError or TypeError, so a missing, unreadable or malformed bench-store-orgs.json, or a mistyped region key, silently pins nothing; the login then runs unpinned and the post-login org check in _login_locked is skipped, so the original agent-org incident can recur with no error.
Class: swallowed-error
Resolution: open

### eed7a99e.2 [low] .ci/rediacc_ci/ops/login_bench.py:30
Anchor: in-diff
Claim: The CONCURRENT RUNS paragraph says a config whose token answers `rdc auth status` is reused, but token_reusable also refuses a token whose token file names another org than the store's pin, so the documented reuse rule is broader than the code.
Class: doc-contradicts-code
Resolution: open

### eed7a99e.3 [low] packages/cli/src/commands/auth.ts:282
Anchor: in-diff
Claim: With --token or --token-env, readPasswordLoginInput returns undefined before reaching resolvePasswordLoginInput, so a passed --org is silently ignored with no error, although the option is documented as binding the login to that org.
Class: other
Resolution: open
