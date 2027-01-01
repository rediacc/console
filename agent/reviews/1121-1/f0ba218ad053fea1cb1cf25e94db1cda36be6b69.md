# Review f0ba218a: docs(plans): the first steps of the older sprint are ticked, each from its own checks on the landed state

Commit: f0ba218ad053fea1cb1cf25e94db1cda36be6b69
Repo: console
Branch: 1121-1
Parent: 7563256588cd421cc4af454654fa06c27a09fd85
Patch-Id: 49cd97738441595b895e83ee9e53bff4c2d3827e
Reviewed-At: 2026-12-26T08:18:36Z
Model: claude-haiku-5-5
Cost: $0.0059 USD, 1 call(s), 19.6s
Diff: 59999 bytes, 5 files, truncated: no
Unreviewed: (none)
Verdict: findings
Attempt: 1
Labels: bump=none kind=docs why=Records of plan ticks only; no user-facing code change.
Dropped: 0
Body-Sig: 315fa3958e7b09fd

## Findings

### f0ba218a.1 [low] agent/plans/PLAN-dora-incident-reporting.md:296
Anchor: in-diff
Claim: The DR18 tick note says the DORA profile is 'not the add-on entitlement as the box text says', but the DR18 box text never mentions an add-on entitlement; it says 'whether any affected org is on the DORA profile' and 'the DORA contact from the org's DORA settings'. The note misdescribes the box it corrects.
Class: doc-contradicts-code
Resolution: open
