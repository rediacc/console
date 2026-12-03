---
title: "Security Advisories: Checks and Fixes"
description: "The exposure check and the fix strategies the agent offers for an affected repository, what each does to data, and the questions asked before a rehearsal fork."
category: Guides
tags:
  - account
  - security
subcategory: account
order: 15.1
language: en
---

# Security advisories: checks and fixes

The exposure check says whether a repository is affected. When it is, the agent offers the strategies that fit, the recommended one first, as one question card with a field for an own answer. Data loss is stated on every option. A team admin answers the card ([Security advisories](/en/docs/security-advisories#approvals)).

## Exposure check

```bash
rdc advisory check RDC-2026-0001 my-app@server-1
```

The check runs the advisory's probe against containers, with no model call. A probe reads a version, an environment value, a configuration match or a container's exposure, using allowlisted binaries only, and its signature is verified first. Each container gets one verdict.

| Verdict | Meaning |
|---|---|
| Exposed | Affected and reachable |
| Vulnerable, unreachable | Affected but not reachable |
| Unaffected | Not affected |
| Unknown | Could not be read; never treated as safe |

The command exits `1` when a repository could not be read.

## Strategies

| Strategy | What happens | Data loss |
|---|---|---|
| Rehearse on a fork, then apply in place | The fix runs on a fork first, then on the repository after a snapshot. Recommended | None on success. A rollback loses later writes |
| In place with a snapshot | Snapshot, apply, verify. For patch-level bumps | A rollback loses later writes |
| Fix on a fork, then promote | The fork is promoted and the old data kept as a backup fork | Writes between the fork and the promote. The card states the gap in minutes |
| Promote with a write freeze | Writes freeze, a final fork is fixed and promoted, then writes resume | None. Downtime equals the freeze |
| Promote with catch-up | Changes since the fork are merged before the promote | Possible, because the merge works on files. Off for repositories with database volumes |
| Blue-green by route switch | Traffic switches to the fixed fork and can switch back at once | Writes the fork did not see |
| Canary | A weighted share of traffic goes to the fixed image first. Cluster repositories only | None |
| Backup first | Back up, apply in place, restore on failure | A restore loses later writes |
| Mitigate without upgrade | A configuration change removes the trigger | Availability, not data |
| Skip, snooze or accept risk | The case state changes with a reason | None |

## Before a rehearsal fork

The agent asks two questions, and the narrowest choice is recommended:

1. **Network egress** of the fork: registry only, registry plus listed hosts, open internet, or none.
2. **Data mount**: whether the fork's data is mounted read-only.

The main fix prompt appears read-only in the chat as "Prompt from Rediacc, revision N".

## Choosing

- Prefer the rehearsal when the repository holds data that cannot be rebuilt.
- Use a write freeze when no write may be lost and a short downtime is acceptable.
- Use mitigation when no fixed version exists yet.

## Related

- [Security advisories](/en/docs/security-advisories)
- [Forks](/en/docs/repositories)
- [Backup and restore](/en/docs/backup-restore)
