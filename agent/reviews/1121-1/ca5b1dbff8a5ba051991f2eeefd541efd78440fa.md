# Review ca5b1dbf: fix(config): a cached config of an older build keeps every AI provider it holds

Commit: ca5b1dbff8a5ba051991f2eeefd541efd78440fa
Repo: console
Branch: 1121-1
Parent: 27fbb0f9c9cdf79e0628c0d646b99bf4c204ac30
Patch-Id: 056cf6c0037de0169d3991b2ef4a726b1a4ac64e
Reviewed-At: 2026-12-25T11:17:00Z
Model: claude-haiku-5-5
Cost: $0.0051 USD, 1 call(s), 30.0s
Diff: 11775 bytes, 4 files, truncated: no
Unreviewed: (none)
Verdict: findings
Attempt: 1
Labels: bump=patch kind=bug why=Fixes how a cached config from an older build is read; the release note says none, but the read path changes for affected builds.
Dropped: 0
Body-Sig: 840ea139f4828e1f

## Findings

### ca5b1dbf.1 [medium] packages/shared/src/config-schema/normalize.ts:29
Anchor: in-diff
Claim: The union `{ ...aiProviders, ...own }` resurrects a provider that an older build deleted from `ai.providers` while the `aiProviders` section still holds it, because that build keeps the unknown section unchanged; the cached file shows it again until the next pull. The old code dropped the section whenever `ai.providers` was non-empty, and no test covers a deletion made in the old build itself (the test covers only a deletion made elsewhere, cleared by the pull).
Class: missing-control-test
Resolution: fixed 3c4de0d2651afcd74f959a9afd17f66f5ec30e2f | d778be9d 2026-12-25T11:47:44Z
