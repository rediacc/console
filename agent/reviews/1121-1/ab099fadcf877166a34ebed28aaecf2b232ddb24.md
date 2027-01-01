# Review ab099fad: fix(cli): the SSH alias file does not grow with every write

Commit: ab099fadcf877166a34ebed28aaecf2b232ddb24
Repo: console
Branch: 1121-1
Parent: fd3eac199a478c5a053bc70350838929f61dd9c2
Patch-Id: d5d9b937105f8f07fb409060f2795ca259371469
Reviewed-At: 2026-12-26T21:52:32Z
Model: claude-haiku-5-5
Cost: $0.0029 USD, 1 call(s), 18.1s
Diff: 5128 bytes, 2 files, truncated: no
Unreviewed: (none)
Verdict: findings
Attempt: 1
Labels: bump=patch kind=bug why=Fixes SSH config file growing with blank lines on every write; user-facing via release note.
Dropped: 0
Body-Sig: 8dc84f46622da8f1

## Findings

### ab099fad.1 [medium] packages/cli/src/remote/vscode/sshConfig.ts:119
Anchor: in-diff
Claim: fileOf returns '' when no hosts remain, where the old writer produced '\n'; removing the last alias now writes an empty file, and no test in the diff covers that path.
Class: missing-control-test
Resolution: open
