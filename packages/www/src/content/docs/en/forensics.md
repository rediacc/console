---
title: "Forensics: Evidence From Inside a Compromised Repository"
description: "Record network flows and sensitive file opens per repository at a chosen capture level, kept as signed, chained evidence that survives a compromise."
category: "Guides"
tags:
  - security
  - compliance
subcategory: data-protection
order: 9
language: en
---

# Forensics

Forensics answers two questions after software inside a repository is compromised: when was data taken, and which data. Rediacc cannot close a hole in third-party software, so it records evidence that survives the compromise. A collector on the machine writes the records outside the repository, and they are shipped to storage that the customer's administrators cannot modify. On the accounts that Rediacc hosts, this storage is planned and not available yet, so no records are kept there.

Records prove volume, destination and timing, not content. The [incident workflow](/en/docs/incident-response) reads them, and [incident reports](/en/docs/incident-reports) turn them into signed documents for a regulator.

## What is recorded

Capture is per repository.

| Record | Content |
|---|---|
| Network flow | Time, process, destination address and port, protocol, bytes out and in, DNS name, ASN and country when known |
| File open | Time, process and path, for a path on the sensitive list |
| Heartbeat | A signed marker in every batch, so a stopped collector shows as a gap and not as silence |

The default sensitive list covers `.env` files, keys, certificates, password databases and database dumps. A repository can extend or replace the list. Payloads and file contents are never recorded.

## Set the capture level

Each repository has one level. A higher level records everything a lower one does.

| Level | Recorded |
|---|---|
| `basic` | A summary every 5 minutes per destination, port and protocol |
| `standard` | A flow record every minute, with process and DNS name |
| `full` | Standard, plus file opens on sensitive paths |

```bash
rdc forensics level mail standard
```

The level is capped at what the plan includes, and a plan without a forensics quota records nothing. Forensics is for paid plans only, and an upgrade starts with no history. The forensics quota of a plan is a quarter of its backup storage quota ([Pricing](/en/pricing)).

A repository whose outbound traffic jumps far above its own norm switches to `full` for 24 hours automatically ([Forensics: detection](/en/docs/forensics-detection)).

## Quota and retention

When the quota is full, the oldest records are removed first. The newest 7 days are locked and never removed. If locked records alone exceed the quota, new batches are refused, and the level drops to `basic` when the projected ingest would not fit. Owners and admins are notified at 80 percent of the quota, at the drop to `basic` and at a refusal.

Records inside a declared incident are held until 30 days after the incident closes ([Incident response](/en/docs/incident-response)).

## Integrity

Records ship in batches every 30 seconds. Each batch is signed by the machine and chained to the one before, so a removed or edited batch breaks the chain. The machine can add records but cannot overwrite or delete them. Batches wait locally during a connectivity loss. Daily audit files chain the same way.

`rdc forensics verify` and the **Verify evidence** button on the investigation page recompute the chains and list every gap or edit.

## What Rediacc can read

The account server reads destinations, ports, process names, DNS names, byte counts and sensitive file paths, because the timeline and detection need them. Inbound client addresses are stored truncated and deleted in full after 30 days, and the chain still verifies. Outbound destinations stay whole, because they are the evidence.

Customers read records through an investigation, which needs a paid plan, an owner or admin role and a recent re-authentication. Every view is audited. Rediacc support sees forensics data only under a time-limited grant that the customer issues. Processing terms are in the [data processing agreement](/en/data-processing-agreement).

## Related

- [Forensics: detection](/en/docs/forensics-detection)
- [Incident response](/en/docs/incident-response)
- [Incident reports](/en/docs/incident-reports)
