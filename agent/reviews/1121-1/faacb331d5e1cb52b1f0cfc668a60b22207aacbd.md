# Review faacb331: fix(account-web): hooks and the config session provider, shortest idle lock until the policy is known, StrictMode-safe dismiss

Commit: faacb331d5e1cb52b1f0cfc668a60b22207aacbd
Repo: private/account
Branch: 1121-1
Parent: 0ba4f47136b0f0d0166953cb07441f7dde257f79
Patch-Id: 92019dba0625cabe75738649916cfb9558213137
Reviewed-At: 2026-12-02T10:14:43Z
Model: claude-haiku-5-5
Cost: $0.0072 USD, 1 call(s), 36.0s
Diff: 32486 bytes, 15 files, truncated: no
Unreviewed: (none)
Verdict: findings
Attempt: 1
Labels: bump=patch kind=bug why=Fixes a silent failed unlock, the idle lock default, a StrictMode double onDismiss and a stuck loading flag. Session idle behaviour changes for users whose policy read fails.
Dropped: 0
Body-Sig: d36b8a3c92a32aa8

## Findings

### faacb331.1 [low] web/src/hooks/load-failures.tsx:8
Anchor: in-diff
Claim: The comment says the reporting effect always runs before a page's own effects, so the page gets the banner as well as its message. Effects run in declaration order within one component, so that holds only when the page calls usePolling or useApi above its own useEffect; a page that calls the hook below an effect that reads error gets no banner from that read.
Class: doc-contradicts-code
Resolution: fixed 2d0497262b9aec8a9065aa9d304316d03be66cda | d778be9d 2026-12-05T13:35:00Z
