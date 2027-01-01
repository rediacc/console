# Review fecc3eeb: feat(ai): the chat installs a tested app by a form, and an AI reads what an app needs in the words of that form

Commit: fecc3eebf041ffbf6ccf49ee6902ecfab68bf9e9
Repo: console
Branch: 1121-1
Parent: b306fbbc5b048f219e71058d988c1856e2ffa5f5
Patch-Id: d1e0ef9a7d7e01046ead942a2a9e0036d9e556b9
Reviewed-At: 2026-12-27T19:19:56Z
Model: claude-haiku-5-5
Cost: $0.0076 USD, 1 call(s), 36.3s
Diff: 35940 bytes, 15 files, truncated: no
Unreviewed: (none)
Verdict: findings
Attempt: 1
Labels: bump=minor kind=feature why=Adds a chat install of a tested app by a form, a new passkey rule for secret answers, and the search/form catalogue wiring.
Dropped: 0
Body-Sig: d7670ee59c3dc22a

## Findings

### fecc3eeb.1 [medium] packages/cli/src/services/ai/form-tool.ts:180
Anchor: in-diff
Claim: With askForOriginals set, policyProblem returns null for every AGENT_OPT_IN_MISSING denial, and checkContext in ai-form-routes.ts:532 sets askForOriginals on every submit, so a submitted install of a new or changed original passes the form check even where the organization's policy lacks the grand-repo opt-in; the check that refuses it is no longer reached on submit unless the executor re-checks it (not visible in this diff).
Class: security
Resolution: not-a-bug | packages/cli/src/services/serve/ai-form-routes.ts:523: only a person's own session submits a form, the policy is asked before the opt-in and stays a refusal, and the passkey of the new original is judged per command at packages/cli/src/services/serve/ai-form-routes.ts:359; packages/cli/src/services/ai/tools/run.ts:108 has the same rule for a single command | d778be9d 2026-12-27T20:15:09Z

### fecc3eeb.2 [medium] packages/cli/src/services/serve/__tests__/ai-form-route.test.ts:826
Anchor: in-diff
Claim: vi.restoreAllMocks() runs only at the end of the test body, so if any earlier expect fails, the formBlueprints.offered and asksOf spies stay in place and leak into later tests in the file.
Class: seam-not-restored
Resolution: open
