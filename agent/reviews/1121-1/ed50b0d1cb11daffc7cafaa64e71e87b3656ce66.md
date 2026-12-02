# Review ed50b0d1: docs(plans): resolve the remaining citations in the ask-form, pricing calculator and retro plans

Commit: ed50b0d1cb11daffc7cafaa64e71e87b3656ce66
Repo: console
Branch: 1121-1
Parent: 63648a5b535352f53cee8cd190844cb729e75afe
Patch-Id: 9732d24c86c56d32fb618ed3824ad8f4437d03c6
Reviewed-At: 2026-12-02T13:21:06Z
Model: claude-haiku-5-5
Cost: $0.0059 USD, 1 call(s), 12.1s
Diff: 66038 bytes, 4 files, truncated: no
Unreviewed: (none)
Verdict: findings
Attempt: 1
Labels: bump=none kind=docs why=Plan and index citation repair only; no user-facing code change.
Dropped: 0
Body-Sig: 9efad8262056fba9

## Findings

### ed50b0d1.1 [low] agent/plans/PLAN-stop-hook-retro-20261202.md:357
Anchor: in-diff
Claim: The commit shortens agent ids to 8 hex in this fixture (149b0331944c became 149b0331), but the same fixture bullet still names parent aaa2816321952a5f9, and the next context line (358) keeps <task-id>a82ce149b0331944c</task-id> at full length, so the fixture names one agent in two forms.
Class: other
Resolution: open
