# Review 448079ae: feat(account-web): the AI context note card offers a used conversation's note once when it loses focus

Commit: 448079aeaeecc7f9edc8f2a0aac154ed96dac6d1
Repo: private/account
Branch: 1121-1
Parent: 02c933cf2f5bb8806dea1611b2f6deebb4bb4d1f
Patch-Id: d1ab4513cb693f702d191a458326aa7243f7b551
Reviewed-At: 2026-11-30T14:28:18Z
Model: claude-haiku-5-5
Cost: $0.0101 USD, 1 call(s), 45.6s
Diff: 54193 bytes, 14 files, truncated: no
Unreviewed: (none)
Verdict: findings
Attempt: 1
Labels: bump=minor kind=feature why=Adds a new user-facing AI context note offer and a Settings toggle; release note present.
Dropped: 0
Body-Sig: 435616f772edbca7

## Findings

### 448079ae.1 [low] web/src/pages/console/AiChat.tsx:221
Anchor: in-diff
Claim: The page's leave effect calls leaveNote(current.id) in its cleanup on every mount, so under a development StrictMode double mount it leaves the conversation the user is still viewing, and if that conversation's runs are already tracked its one offer is consumed early (production is unaffected).
Class: other
Resolution: fixed 80367692d434d8f8899ba1fd2d9be2298bc3cf4e | d778be9d 2026-12-02T09:14:35Z

### 448079ae.2 [low] web/src/components/ai/feedback/__tests__/leave-hook.test.tsx:191
Anchor: in-diff
Claim: The test 'a run id is the executor job request id of the tool call' only checks runIdOf's own string format and never compares against the request id the server uses, so it cannot fail if the id the card sends stops matching the job request id.
Class: missing-control-test
Resolution: fixed 80367692d434d8f8899ba1fd2d9be2298bc3cf4e | d778be9d 2026-12-02T09:14:35Z
