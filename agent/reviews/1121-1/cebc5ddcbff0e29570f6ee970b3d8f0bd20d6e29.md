# Review cebc5ddc: fix(cli): refuse grep -d recurse and option-forming globs in the read-only judgment

Commit: cebc5ddcbff0e29570f6ee970b3d8f0bd20d6e29
Repo: console
Branch: 1121-1
Parent: dd72cd5109695cc46f4d31a76baa75bc8d8214d5
Patch-Id: eb5477db2735320fdf3e62cbd6a29f08c800c523
Reviewed-At: 2026-12-07T00:05:45Z
Model: claude-haiku-5-5
Cost: $0.0106 USD, 1 call(s), 76.5s
Diff: 17559 bytes, 3 files, truncated: no
Unreviewed: (none)
Verdict: findings
Attempt: 1
Labels: bump=none kind=bug why=Internal guard module fix with no user-facing caller until GR16; the value-slot gap is a bypass in an internal gate.
Dropped: 0
Body-Sig: f2565778e8f41d87

## Findings

### cebc5ddc.1 [high] packages/cli/src/services/guard/shell/readonly.ts:794
Anchor: in-diff
Claim: A brace or glob word in an unpinned option's value slot is never checked for option-forming expansion: takeValue hands it to checkValue, which only compares pinned options, so `grep -e {x,-r} /` is judged read-only while the shell expands it to `grep -e x -r /`, a recursive walk from /. No test covers a brace or glob value, so the gap is untested.
Class: security
Resolution: fixed f173fba8ac6fad9256d9dce015e965c89dcace9d | d778be9d 2026-12-07T00:32:00Z

### cebc5ddc.2 [low] packages/cli/src/services/guard/shell/readonly.ts:17
Anchor: in-diff
Claim: The header says a glob is accepted only when its expansion cannot begin with `-`, but a literal leading `-` (e.g. `-*` after `--`) is listed as an accepted case, so the comment states a guarantee the code does not enforce.
Class: doc-contradicts-code
Resolution: fixed f173fba8ac6fad9256d9dce015e965c89dcace9d | d778be9d 2026-12-07T00:32:01Z
