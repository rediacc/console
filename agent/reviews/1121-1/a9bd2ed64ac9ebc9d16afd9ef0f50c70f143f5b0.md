# Review a9bd2ed6: fix(mcp): a change of the config is handed over also when a call passed its window, and the page says where to see who asks

Commit: a9bd2ed64ac9ebc9d16afd9ef0f50c70f143f5b0
Repo: console
Branch: 1121-1
Parent: fecc3eebf041ffbf6ccf49ee6902ecfab68bf9e9
Patch-Id: 2ecbda7f4866f81b9a054161ee43ea812bec1c85
Reviewed-At: 2026-12-27T19:19:21Z
Model: claude-haiku-5-5
Cost: $0.0081 USD, 1 call(s), 33.4s
Diff: 83338 bytes, 8 files, truncated: yes
Unreviewed: packages/shared/src/mcp-host/approve-page/texts.ts
Verdict: findings
Attempt: 1
Labels: bump=none kind=bug why=Fixes handover of late config changes; the affected function is not released yet (Release-Note: none).
Dropped: 0
Body-Sig: b84499dac407e3b1

## Findings

### a9bd2ed6.1 [medium] packages/cli/src/services/serve/delete-check.ts:39
Anchor: in-diff
Claim: The guard `!entry.livesHere` was removed, so an app that lives on its machine with no older disk beside it now gets its end-of-week returned as kept-deleted, and the refusal says it is deleted already; whether olderDiskOf covers this case cannot be seen in the diff, and no test covers a live entry without an older disk.
Class: other
Resolution: open

### a9bd2ed6.2 [medium] packages/cli/src/services/serve/mcp-call-route.ts:552
Anchor: in-diff
Claim: The audit write for a dropped late change runs inside busy.track, whose rejection is swallowed by the trailing .catch(() => undefined), so if deps.audit fails or is absent the config_change_dropped record is lost silently, which defeats the commit's stated purpose.
Class: swallowed-error
Resolution: open
