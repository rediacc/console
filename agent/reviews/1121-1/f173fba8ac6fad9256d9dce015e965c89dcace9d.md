# Review f173fba8: fix(cli): refuse glob and brace words that start with a dash in the read-only judgment

Commit: f173fba8ac6fad9256d9dce015e965c89dcace9d
Repo: console
Branch: 1121-1
Parent: b9e632a4300f2fdce9af9122eef2201885c74c46
Patch-Id: 527278e321f9b2afd4f2af737c739bcf7c9deb53
Reviewed-At: 2026-12-07T00:42:40Z
Model: claude-haiku-5-5
Cost: $0.0043 USD, 1 call(s), 26.5s
Diff: 7852 bytes, 3 files, truncated: no
Unreviewed: (none)
Verdict: findings
Attempt: 1
Labels: bump=none kind=bug why=Internal guard tightening with no user-facing change; the module has no caller until GR16.
Dropped: 0
Body-Sig: 8c02267e494e8468

## Findings

### f173fba8.1 [low] packages/cli/src/services/guard/shell/readonly.ts:750
Anchor: in-diff
Claim: The comment says echo 'prints its arguments whatever they are', but the new early return at line 751 exempts echo from the leading-dash check, and echo does parse -n, -e and -E as options; the verdict is still harmless because echo writes no files.
Class: doc-contradicts-code
Resolution: open
