# Review 292e26a5: chore(tutorials): re-record tutorial-monitoring and tutorial-backup-restore on the current CLI

Commit: 292e26a5bea6ec302adb89ef9c7c2d7f0bbc5c0e
Repo: console
Branch: 1121-1
Parent: 73f8bb0bd7d235efe56eeb829f1ec80477a5adc5
Patch-Id: 8baadec6bee901a015bec3c1fbfb410682ef4f5a
Reviewed-At: 2026-12-01T08:45:29Z
Model: claude-haiku-5-5
Cost: $0.0111 USD, 1 call(s), 19.8s
Diff: 218097 bytes, 32 files, truncated: yes
Unreviewed: packages/www/public/assets/tutorials/tutorial-monitoring.cast, packages/www/src/data/tutorial-timeline/tr/tutorial-monitoring.json, packages/www/src/data/tutorial-timeline/zh/tutorial-backup-restore.json, packages/www/src/data/tutorial-timeline/zh/tutorial-monitoring.json, packages/www/src/data/tutorial-transcripts/en/tutorial-backup-restore.json, packages/www/src/data/tutorial-transcripts/en/tutorial-monitoring.json, scripts/gates/check-vocabulary-parity.ts
Verdict: findings
Attempt: 1
Labels: bump=patch kind=docs why=Re-records tutorial casts and timelines; user-facing tutorial content changes only, no code path changed except the gate exclusion removal.
Dropped: 0
Body-Sig: 7b995505a3068488

## Findings

### 292e26a5.1 [high] packages/www/src/data/tutorial-timeline/de/tutorial-monitoring.json:839
Anchor: in-diff
Claim: Only step 05 changed in the de timeline; steps 01-04 keep pre-re-record replay times (e.g. step 05 replayStartSec stays 23.990538 while en moved it to 35.337667), so the German tutorial replays windows that no longer match the re-recorded cast and step windows overlap. The same stale pattern appears in all 12 non-English monitoring and backup-restore timelines.
Class: other
Resolution: fixed 716d8dfb4d1d1e3698f594c6aed85b599524e0e9 | d778be9d 2026-12-02T08:57:29Z

### 292e26a5.2 [high] packages/www/src/data/tutorial-timeline/de/tutorial-backup-restore.json:1772
Anchor: in-diff
Claim: Only step 08 changed in the de backup-restore timeline; replayStartSec for step 08 stays 45.900768 while en moved it to 50.444457, and steps 01-07 keep old timings, so playback of the German tutorial seeks to the wrong cast moments for the new recording.
Class: other
Resolution: fixed 716d8dfb4d1d1e3698f594c6aed85b599524e0e9 | d778be9d 2026-12-02T08:57:29Z
