# Review 0ba3cbea: fix(account-web): ConfigEditor ignores a grant for another config, subscription issuance input is validated; admin tests

Commit: 0ba3cbea986c7f1aa1bc81dd704ed2bc6e62ea82
Repo: private/account
Branch: 1121-1
Parent: d0ae36921880ec57d3d9269aa141b0043bb09b89
Patch-Id: ce04c9b4d548dc967f16d5d46b27dd359f536d8d
Reviewed-At: 2026-12-02T10:21:10Z
Model: claude-haiku-5-5
Cost: $0.0079 USD, 1 call(s), 33.1s
Diff: 40632 bytes, 20 files, truncated: no
Unreviewed: (none)
Verdict: findings
Attempt: 1
Labels: bump=patch kind=bug,docs why=Fixes config-editor stale grant unmasking and adds a user-visible validation message for invalid issuance input; no new capability.
Dropped: 0
Body-Sig: b5979d16c521b8c9

## Findings

### 0ba3cbea.1 [medium] web/src/pages/console/__tests__/config-editor.test.tsx:195
Anchor: in-diff
Claim: The member test now checks only that the reveal control with the one testid 'reveal-leaf-/credentials/cfDnsApiToken' is absent, replacing the role-name check that failed on any reveal/show button, so a member reveal control under another testid or on another leaf would pass.
Class: missing-control-test
Resolution: fixed 2d03f27ee381ab7b4962d08fdeba13efd43c8473 | d778be9d 2026-12-05T09:31:21Z
