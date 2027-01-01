# Review e35dda51: docs(workstation): section 11 carries its own undo steps

Commit: e35dda51cecca2a4d4dbbb2a56fc2ee1a0840b50
Repo: console
Branch: 1121-1
Parent: 982928cd584352896d87110757c93a4fb4f82ac4
Patch-Id: dcb51dc43a038adddc1b5d6999d1f64b08ae5423
Reviewed-At: 2026-12-03T19:02:10Z
Model: claude-haiku-5-5
Cost: $0.0014 USD, 1 call(s), 8.9s
Diff: 2568 bytes, 1 files, truncated: no
Unreviewed: (none)
Verdict: findings
Attempt: 1
Labels: bump=none kind=docs why=Prose-only runbook edit in docs/; no user-facing product change.
Dropped: 0
Body-Sig: 9f929a2882000c3d

## Findings

### e35dda51.1 [low] docs/workstation-oom-survival.md:286
Anchor: in-diff
Claim: The new sentence says "To undo the four", but it gives undo steps only for items 1-3 (zswap, the second swap file, the watermark). Item 4, the systemd-oomd monitoring change, has no undo step in the sentence.
Class: doc-contradicts-code
Resolution: fixed 2a69475f942b852809be4eff6b866f6e00fb4d05 | d778be9d 2026-12-06T21:42:07Z
