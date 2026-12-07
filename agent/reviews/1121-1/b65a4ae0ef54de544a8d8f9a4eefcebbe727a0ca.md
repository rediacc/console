# Review b65a4ae0: fix(hooks): admit the redactor corpus fixtures to the GitLab backup and split them off the key shape

Commit: b65a4ae0ef54de544a8d8f9a4eefcebbe727a0ca
Repo: console
Branch: 1121-1
Parent: 19aa164af590ca6df429ddaf937241a0c66cfbe3
Patch-Id: 6690c7edcbdf30e859adbd5fd0b54b27ca627bb4
Reviewed-At: 2026-12-07T18:35:01Z
Model: claude-haiku-5-5
Cost: $0.0042 USD, 1 call(s), 27.2s
Diff: 7662 bytes, 2 files, truncated: no
Unreviewed: (none)
Verdict: findings
Attempt: 1
Labels: bump=none kind=ci why=Test corpus data and agent git-hook allowlist only; no user-facing CLI or product change.
Dropped: 0
Body-Sig: 806fec74f3a30c95

## Findings

### b65a4ae0.1 [medium] .claude/rediacc_hooks/git/githooks.py:963
Anchor: in-diff
Claim: The pre-push secret scan gains five new admit entries (lines 963-1007) that exempt literals matching secret shapes from refusal, keyed only on sha256 and the corpus.ts path; this widens the allowlist of a guard that refuses pushes, and nothing in the diff checks that the admitted values are synthetic beyond the commit's own assertion.
Class: security
Resolution: not-a-bug | each of the five entries is one exact sha256 on the one path packages/cli/src/services/redact/__tests__/corpus.ts, whose header (corpus.ts:2) states every value is synthetic; the tree no longer carries any of them (split after the prefix in b65a4ae0ef), and test_githook_backup_ref test_the_admitted_fixture_is_gone_from_the_tree fails if one returns | d778be9d 2026-12-07T18:52:00Z

### b65a4ae0.2 [medium] .claude/rediacc_hooks/git/githooks.py:963
Anchor: in-diff
Claim: The five new BACKUP_SECRET_FIXTURES entries change what the push gate admits, but no test is added to confirm each sha256 is admitted at corpus.ts and refused for the same literal at any other path; the verification cites only existing suites (vitest and test_githook_backup_ref).
Class: missing-control-test
Resolution: open
