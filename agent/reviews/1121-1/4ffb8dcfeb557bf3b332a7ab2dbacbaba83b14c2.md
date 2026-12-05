# Review 4ffb8dcf: fix(cluster): word the cross-site success line by the detaches that failed

Commit: 4ffb8dcfeb557bf3b332a7ab2dbacbaba83b14c2
Repo: console
Branch: 1121-1
Parent: c21aecee023c2b6a7fd058c177cb5a90e187b81b
Patch-Id: 07d4179da79aac767027bacdf43b4eef91e39d7f
Reviewed-At: 2026-12-05T11:54:15Z
Model: claude-haiku-5-5
Cost: $0.0067 USD, 1 call(s), 22.4s
Diff: 45126 bytes, 2 files, truncated: no
Unreviewed: (none)
Verdict: findings
Attempt: 1
Labels: bump=patch kind=bug why=Success message now reports detach failures accurately; the cross-site success output changes, with a failing-detach test added.
Dropped: 0
Body-Sig: 6249bfd5df8445bc

## Findings

### 4ffb8dcf.1 [low] packages/cli/src/services/cluster/cluster-migrate-cross-site.ts:5
Anchor: in-diff
Claim: The module header says "The source datastores are detached and kept" as an unconditional fact, but after this commit the detach loop can leave some datastores attached (tryStep returns false and stillAttached is filled), so the header no longer describes all outcomes.
Class: doc-contradicts-code
Resolution: fixed 00f3ff219881391ad195d49fb8c73f5bd156373a | d778be9d 2026-12-05T20:26:32Z
