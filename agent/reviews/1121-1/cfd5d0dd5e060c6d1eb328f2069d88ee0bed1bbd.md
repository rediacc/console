# Review cfd5d0dd: fix(account): one bundler builds the Node server entries, and a test resolves both bundles without an image

Commit: cfd5d0dd5e060c6d1eb328f2069d88ee0bed1bbd
Repo: private/account
Branch: 1121-1
Parent: 94037bcab0b828b387ef8474c78bb95ac1a252a8
Patch-Id: 82a022120f6a576e7d13bc9c7cdf9a4080d5204f
Reviewed-At: 2026-12-22T22:51:29Z
Model: claude-haiku-5-5
Cost: $0.0059 USD, 1 call(s), 39.4s
Diff: 9036 bytes, 4 files, truncated: no
Unreviewed: (none)
Verdict: findings
Attempt: 1
Labels: bump=none kind=bug,ci why=Build and test fix for the account server bundle; no user-facing behaviour change, and the release note is none.
Dropped: 0
Body-Sig: ee06f5c8477e68c2

## Findings

### cfd5d0dd.1 [medium] tests/integration/onprem-bundle.test.ts:35
Anchor: in-diff
Claim: The test's only Workers-only guard is a regex naming two files (entry/cloudflare.ts and detect-wasm-worker.ts), so a different Workers-only source file reached by either bundle passes, although the commit message and the test comment say the test refuses a Workers-only source file.
Class: missing-control-test
Resolution: not-a-bug | a cloudflare: import other than the shimmed one fails the build itself, private/account/scripts/onprem-bundle.ts:18 | d778be9d 2026-12-23T00:14:07Z

### cfd5d0dd.2 [low] tests/integration/onprem-bundle.test.ts:20
Anchor: in-diff
Claim: isBuiltin treats any bare import whose first path segment matches a builtin name (for example process, events, buffer or punycode) as a Node builtin, so an npm package with one of those names left external would pass the externals check.
Class: missing-control-test
Resolution: fixed 730f01370352efe6796670eb64c3ad9a4fd793bd | d778be9d 2026-12-23T00:14:20Z

### cfd5d0dd.3 [low] scripts/onprem-bundle.ts:86
Anchor: in-diff
Claim: The CLI guard compares resolve(process.argv[1]) with the import.meta.url path; if the script is run through a symlink or a symlinked checkout the guard is false, the script exits 0 without bundling, and the failure only surfaces later as a missing dist/bundle.js.
Class: other
Resolution: fixed 730f01370352efe6796670eb64c3ad9a4fd793bd | d778be9d 2026-12-23T00:14:21Z

### cfd5d0dd.4 [low] scripts/onprem-bundle.ts:6
Anchor: in-diff
Claim: The header says both Dockerfiles run this file, but this diff changes only the root Dockerfile, which bundles only the node entry; the on-premise image's bundling is not shown as switched to this script.
Class: doc-contradicts-code
Resolution: not-a-bug | both files run the script: private/account/Dockerfile:96 and Dockerfile:90 | d778be9d 2026-12-23T00:14:07Z
