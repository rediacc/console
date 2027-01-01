# Review 4b8dc3af: fix(ci): the reds that came with today's landings: record readers, a fixed width, the mail hashes, an unused name

Commit: 4b8dc3affeb740baae7ad1add548fc88a2faeedf
Repo: console
Branch: 1121-1
Parent: fb5fba3c025b37dcce1e30961bead1ef9240680e
Patch-Id: b3e9b933ea7b2c5e78aa6826108a76a1424ea902
Reviewed-At: 2026-12-23T20:38:09Z
Model: claude-haiku-5-5
Cost: $0.0062 USD, 1 call(s), 37.9s
Diff: 15973 bytes, 8 files, truncated: no
Unreviewed: (none)
Verdict: findings
Attempt: 1
Labels: bump=none kind=ci why=CI policy and gate wiring plus an internal helper move; no user-facing change.
Dropped: 0
Body-Sig: 4547d6640ace676b

## Findings

### 4b8dc3af.1 [low] private/account:1
Anchor: in-diff
Claim: The commit bumps the private/account submodule pointer from 955bea37 to bf18e029, but the commit message does not mention it, so the pulled-in private commit is unreviewed here and the record-paths notReaders reason relies on it.
Class: other
Resolution: open

### 4b8dc3af.2 [low] .ci/policy/record-paths.json:1964
Anchor: in-diff
Claim: The commit message says check:test-workers is a reader of the two records its lock entry lists, but the evidence string says the lock entry lists `.ci/config`, a directory, not a record path, so the stated reader link cannot be checked against this text.
Class: doc-contradicts-code
Resolution: open

### 4b8dc3af.3 [low] scripts/lib/doc-providers.ts:2565
Anchor: in-diff
Claim: The diff removes the `machinesCell` export from doc-providers.ts; any remaining importer of that path (not visible in this diff) fails at import time once this lands.
Class: other
Resolution: open
