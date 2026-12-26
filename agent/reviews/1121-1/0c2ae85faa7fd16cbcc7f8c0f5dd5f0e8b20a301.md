# Review 0c2ae85f: fix(web): a hosted AI client can be authorized again

Commit: 0c2ae85faa7fd16cbcc7f8c0f5dd5f0e8b20a301
Repo: private/account
Branch: 1121-1
Parent: c314f6edcf50215a1cd79d4a803322c23dffaa5b
Patch-Id: 24d51eb0c3d6af51d40306a35193d8763e5ac7f5
Reviewed-At: 2026-12-25T08:20:30Z
Model: claude-haiku-5-5
Cost: $0.0109 USD, 1 call(s), 58.8s
Diff: 43140 bytes, 17 files, truncated: no
Unreviewed: (none)
Verdict: findings
Attempt: 1
Labels: bump=patch kind=bug why=Restores the hosted AI client authorization flow that the page's CSP blocked; no new capability.
Dropped: 0
Body-Sig: c30058b273d056b8

## Findings

### 0c2ae85f.1 [medium] tests/integration/security-headers.test.ts:6
Anchor: in-diff
Claim: The header comment says the account Worker sends the constant byte-equal, but the Worker test in this commit now expects consoleCspFor(host), which is a per-host policy, so the comment no longer describes what the Worker sends.
Class: doc-contradicts-code
Resolution: fixed bcbf0009994ba78efd03c2d0d86505e3c4ee28bd | d778be9d 2026-12-25T08:25:08Z

### 0c2ae85f.2 [medium] web/src/pages/__tests__/mcp-authorize.test.tsx:285
Anchor: in-diff
Claim: The test titled 'the page's own policy admits every call this page makes' only checks that consoleCspFor(...) output contains the MCP origin; it never reads a served header or the page's fetch, so it passes regardless of what policy the page is actually served with.
Class: missing-control-test
Resolution: fixed bcbf0009994ba78efd03c2d0d86505e3c4ee28bd | d778be9d 2026-12-25T08:25:08Z

### 0c2ae85f.3 [medium] web/src/pages/__tests__/mcp-authorize.test.tsx:278
Anchor: in-diff
Claim: The 'no answer' test rejects every fetch, so it only exercises the initial /authorize/request load; a network failure or 5xx on /authorize/complete (the new requestUnanswered path in submit) has no test that it stays on the page with the 'did not answer' text.
Class: missing-control-test
Resolution: fixed bcbf0009994ba78efd03c2d0d86505e3c4ee28bd | d778be9d 2026-12-25T08:25:08Z

### 0c2ae85f.4 [low] web/src/pages/McpAuthorize.tsx:78
Anchor: in-diff
Claim: If the host answers with a redirectTo that is not an absolute URL, new URL(redirectTo) throws a TypeError that is caught and reported as 'did not answer', although the host did answer.
Class: other
Resolution: fixed bcbf0009994ba78efd03c2d0d86505e3c4ee28bd | d778be9d 2026-12-25T08:25:08Z
