# Review a3183b2f: feat(animations): cow-clone family component and repo fork fixture

Commit: a3183b2fbdce80adebaa0aa9648f2ebce2d8472a
Repo: .claude/worktrees/d778be9d-990/private/account
Branch: 1121-1
Parent: bf797a2af42ebbe8fe2a7a848059555dfafc2709
Patch-Id: e95df08c7f9fd9dc3988d872df631ae933f37618
Reviewed-At: 2026-12-08T17:20:57Z
Model: claude-haiku-5-5
Cost: $0.0109 USD, 1 call(s), 66.3s
Diff: 30267 bytes, 5 files, truncated: no
Unreviewed: (none)
Verdict: findings
Attempt: 1
Labels: bump=none kind=feature why=Internal run-animation component and fixture; commit says Release-Note none.
Dropped: 0
Body-Sig: f206d4b445a01513

## Findings

### a3183b2f.1 [medium] web/src/components/console/animations/families/cow-clone.tsx:72
Anchor: in-diff
Claim: A cancelled run that already reached the reflink step hides the fork card (forkShown ignores linkReached for 'cancelled'), while a failed run after the same step shows it, and the cancelled copy says 'A partly created fork may remain.'
Class: other
Resolution: open

### a3183b2f.2 [low] web/src/components/console/animations/families/__tests__/cow-clone.test.tsx:107
Anchor: in-diff
Claim: The test named 'the pending fork breathes' renders the 'active' scenario, whose stage is 'linking' (the fork is no longer pending), so the name misdescribes what is checked.
Class: doc-contradicts-code
Resolution: open

### a3183b2f.3 [low] web/src/components/console/animations/families/fixtures/cow-clone/repo-fork.json:224
Anchor: in-diff
Claim: In the 'succeeded' scenario the run_data events with seq 17 and 18 precede the result with seq 16 in array order, so any replay that trusts array order sees out-of-sequence events; no test checks the succeeded names to catch it.
Class: other
Resolution: open

### a3183b2f.4 [low] web/src/i18n/locales/en/console.json:1858
Anchor: in-diff
Claim: The new animations.cowClone.* keys and the re-added animations.repoFork.* keys are appended after animations.steps.unmount.title, breaking the alphabetical order the rest of the file keeps; any key-order check would flag it.
Class: other
Resolution: not-a-bug | private/account/web/src/i18n/locales/en/console.json:1, The file has no alphabetical order to break. | d778be9d 2026-12-27T21:58:07Z
