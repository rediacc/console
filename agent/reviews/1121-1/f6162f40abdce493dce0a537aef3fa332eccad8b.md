# Review f6162f40: feat(chat): a question waits for nothing that nobody asked for

Commit: f6162f40abdce493dce0a537aef3fa332eccad8b
Repo: private/account
Branch: 1121-1
Parent: 915f409df4c2bd68851fcfcafc2c61df34710445
Patch-Id: 970f604752c05420fd2ec0af9f35e1b4c31ccfd2
Reviewed-At: 2026-12-28T11:31:23Z
Model: claude-haiku-5-5
Cost: $0.0110 USD, 1 call(s), 70.6s
Diff: 31044 bytes, 8 files, truncated: no
Unreviewed: (none)
Verdict: findings
Attempt: 1
Labels: bump=patch kind=bug why=Fixes a first question waiting behind the model listing; no new capability, internal ordering change.
Dropped: 0
Body-Sig: 86c5c38009a54da1

## Findings

### f6162f40.1 [medium] web/src/components/ai/chat/ChatSettingsMenu.tsx:138
Anchor: in-diff
Claim: While the listing is unknown the button is rendered (isPending stays true), so when the user opens it and the executor listing comes back with no effort levels and no model name, this early return unmounts the open menu, and no test covers open-then-empty.
Class: other
Resolution: open

### f6162f40.2 [low] web/src/lib/ai/page-reads.ts:219
Anchor: in-diff
Claim: isOpening reads session.getExecSessionId once when the loader is built, whereas the removed check read it at call time; the memo key excludes the session supplier, so a later change in that supplier is no longer seen by the loader.
Class: other
Resolution: open
