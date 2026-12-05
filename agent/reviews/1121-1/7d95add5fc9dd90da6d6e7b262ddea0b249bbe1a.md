# Review 7d95add5: fix(scripts): corrected-box masking, route-binding scope, lockfile selection, and gate controls

Commit: 7d95add5fc9dd90da6d6e7b262ddea0b249bbe1a
Repo: console
Branch: 1121-1
Parent: 009ba5dcf751d16b85ef2b78b1a52e3e841d3659
Patch-Id: 9c1319184fea97513f9ac7171f26aca8e5bf4ce1
Reviewed-At: 2026-12-02T10:13:20Z
Model: claude-haiku-5-5
Cost: $0.0096 USD, 1 call(s), 44.9s
Diff: 46069 bytes, 12 files, truncated: no
Unreviewed: (none)
Verdict: findings
Attempt: 1
Labels: bump=none kind=bug,ci why=Fixes gate and script controls only (CI gates and scripts, no user-facing change per release note).
Dropped: 0
Body-Sig: a04afb69c0a0eb3f

## Findings

### 7d95add5.1 [medium] scripts/lib/corrected-box.ts:4
Anchor: in-diff
Claim: The header says the validator skips only the superseded box line and its continuation lines, but the new findCorrectedBoxes end: k (line 43) also blanks tick records and sub-lines between the box and its correction, so those lines are no longer validated for rdc commands.
Class: doc-contradicts-code
Resolution: fixed 6fc7b4a9cb21e94a601157ddb1f72c4469583575 | d778be9d 2026-12-05T17:19:11Z

### 7d95add5.2 [low] scripts/ci-runner/select.ts:208
Anchor: in-diff
Claim: The K8 comment says only a lockfile reached by the gate's paths is in its hash, but byPaths now also passes s.leaves to lockfileReachedBy, so the comment no longer describes the code.
Class: doc-contradicts-code
Resolution: open

### 7d95add5.3 [low] scripts/gates/check-account-client-routes.ts:227
Anchor: in-diff
Claim: ambiguous is file-wide, so any function parameter with the same name as a module const makes every use of that const, including unshadowed top-level uses, evaluate to null; a route called through that const is then no longer resolved.
Class: other
Resolution: open
