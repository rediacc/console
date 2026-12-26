# Review e7b2fadc: feat(ai): the account server tells ops-health when a provider of Rediacc AI refuses us or is down

Commit: e7b2fadccbb4a5f4fa968fe5d52bbce570f09333
Repo: private/account
Branch: 1121-1
Parent: f9359bc253363117a554f476861152f2f74d9f95
Patch-Id: 3c21d29d07c7cd26a9c771d1fcfca91b2dcac335
Reviewed-At: 2026-12-24T22:07:16Z
Model: claude-haiku-5-5
Cost: $0.0022 USD, 1 call(s), 13.4s
Diff: 4960 bytes, 1 files, truncated: no
Unreviewed: (none)
Verdict: findings
Attempt: 1
Labels: bump=none kind=feature why=Internal ops-health alarm for our own operation; no user-facing change (Release-Note: none).
Dropped: 0
Body-Sig: f708d73ffd15f0b6

## Findings

### e7b2fadc.1 [medium] src/services/cron-heartbeat.ts:92
Anchor: in-diff
Claim: The new postProviderNews path and its providerNewsSource branches (company key, region, bench prefix, invalid key or region returning null) are not exercised by any test in this commit, which changes only this file, so a regression in them would not fail the suite; the verified run of 10 tests predates these functions.
Class: missing-control-test
Resolution: open

### e7b2fadc.2 [low] src/services/cron-heartbeat.ts:94
Anchor: in-diff
Claim: providerNewsSource matches REGION against /^[a-z0-9-]{1,20}$/ without lowercasing or replacing characters as heartbeatSource does, so a REGION such as 'EU-West' or 'eu.west' makes the news return null and be dropped silently, while the cron heartbeat for the same Worker is still posted.
Class: other
Resolution: open
