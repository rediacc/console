---
title: "Incident Response: Investigate, Declare and Preserve Evidence"
description: "Open an investigation on a repository or machine, verify the evidence, declare an incident to freeze it and start the 24 hour and 72 hour clocks, and export it with rdc."
category: "Guides"
tags:
  - security
  - compliance
subcategory: data-protection
order: 10
language: en
---

# Incident response

This workflow covers an incident inside a customer's own repositories. It reads the records described in [Forensics](/en/docs/forensics). On the accounts that Rediacc hosts, these records are planned and not available yet. Incidents in Rediacc's own systems follow [Security incident response](/en/docs/security-incident-response).

## Access

Investigation needs a paid plan and an owner or admin role. Opening an investigation asks for a recent re-authentication. The investigation then stays open for 60 minutes. Every view is audited. Rediacc support sees the data only under a grant the customer issues, which lasts at most 7 days and can be revoked at any time.

CLI reads need the `forensics:read` scope, and declare and close need `incident:manage`. Owners and admins receive both after an elevated browser approval in the portal.

## Read the timeline

**Investigate** in the portal first asks for an app or a server and for a time. The list marks each one that has sent no records. The page of an app and the page of a server have an **Investigate** button that leads straight to their timeline.

The Investigate page merges one repository or machine into a timeline of audit events, runs, network flows, file opens and anomalies, for a window of up to 31 days. A stretch with no evidence appears as a gap row naming the machine and the reason. The same data is available from the CLI:

```bash
rdc repo flows mail --since 24h
rdc repo opens mail --since 2026-11-20T00:00:00Z --until 2026-11-21T00:00:00Z
```

`--since` and `--until` take an ISO 8601 instant or a span back from now such as `90m`, `24h` or `7d`. The default window is the last 24 hours.

## Verify the evidence

**Verify evidence** recomputes the hash chains for the window in the browser and lists every gap and edit. Evidence above 2 GiB is too large for the browser, so verify it from a directory:

```bash
rdc forensics verify --dir ./incident-evidence
rdc forensics verify --dir ./incident-evidence --machine-key web-1=<public-key-hex>
```

The command exits `1` when it finds a gap or an edit. `--machine-key` supplies a 64-character machine key from outside the directory and can be repeated.

## Declare an incident

Declaring freezes the evidence: the incident is recorded with its window, the declarer and the time of awareness, the window is held against removal, the repository is forked as a snapshot tagged `incident-<id>`, and capture switches to `full`.

```bash
rdc incident declare mail
rdc incident declare mail --since 48h --aware-at 2026-11-20T09:30:00Z
rdc incident status
```

Three clocks start at awareness, which may be set earlier than the declaration and never later:

| Clock | Due |
|---|---|
| Early warning | 24 hours after awareness |
| Notification | 72 hours after awareness |
| Final report | One calendar month after the notification |

`rdc incident status [id]` shows each clock as pending, due within 6 hours, overdue or done.

A failed machine step keeps the record, exits `1` and names the command that repeats only the failed steps:

```bash
rdc incident declare mail --resume <id>
```

`--resume` keeps the original window and awareness, so it excludes `--since`, `--until` and `--aware-at`.

## Export the evidence

```bash
rdc incident export <id> --out ./incident-evidence
```

The export holds the incident record, the timeline and the raw evidence files. Chains are verified on the way, with the result in `verification.json`. The command exits `1` when the evidence shows a gap or an edit. With `--stage`, it writes a signed report instead ([Incident reports](/en/docs/incident-reports)).

## Close an incident

```bash
rdc incident close <id>
```

The hold on the evidence ends 30 days after the close.

## Related

- [Forensics](/en/docs/forensics)
- [Incident reports](/en/docs/incident-reports)
- [Security incident response](/en/docs/security-incident-response)
