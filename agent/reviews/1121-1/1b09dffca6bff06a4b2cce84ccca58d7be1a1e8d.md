# Review 1b09dffc: fix(cli): omit the repo secret digest from agent output

Commit: 1b09dffca6bff06a4b2cce84ccca58d7be1a1e8d
Repo: console
Branch: 1121-1
Parent: 6d04caa13f9ecf29b6e391e50238496dc01809c4
Patch-Id: 23c89d67e23456c0a6717ebc315ee746f4b62285
Reviewed-At: 2026-12-07T21:53:22Z
Model: claude-haiku-5-5
Cost: $0.0033 USD, 1 call(s), 18.8s
Diff: 8541 bytes, 2 files, truncated: no
Unreviewed: (none)
Verdict: findings
Attempt: 1
Labels: bump=patch kind=bug why=Agent-facing get output drops the stable digest, a user-visible CLI output change that fixes a correlation leak.
Dropped: 0
Body-Sig: de5a41c5d4554467

## Findings

### 1b09dffc.1 [low] packages/cli/src/commands/__tests__/repo-secret.test.ts:237
Anchor: in-diff
Claim: The describe title says the human case 'also gets digest-only on get', but the test right below asserts the human output contains both mode and digest, so the title misdescribes the behaviour it pins.
Class: doc-contradicts-code
Resolution: fixed 821162bc81db7554fbe28d0f7fd527b32b240754 | d778be9d 2026-12-08T00:18:10Z
