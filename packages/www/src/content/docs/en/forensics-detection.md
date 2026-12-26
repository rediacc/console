---
title: "Forensics: Detection"
description: "How forensics flags abnormal traffic, switches a repository to full capture, and alerts owners and admins."
category: "Guides"
tags:
  - security
  - compliance
subcategory: data-protection
order: 9.1
language: en
---

# Forensics: detection

Capture alone shows what happened after someone looks. Detection looks at the records as they arrive, so a repository that starts moving data out is flagged while it happens. Each repository is compared with its own history, never with a fixed threshold for all. On the accounts that Rediacc hosts, detection is planned and not available yet.

## The spike trigger

On every capture level, a trigger watches outbound bytes per minute. When one minute rises above ten times the repository's own moving average, and above 50 MiB, the repository switches to `full` capture for 24 hours. The trigger needs 24 hours of observation first. A firing minute does not feed the average, so one exfiltration cannot raise the baseline that should catch the next.

The trigger runs on the machine, so it reacts at once, even offline.

## Server-side detectors

The account server runs its own detectors on incoming records, so detection survives a compromised machine. No language model reads individual records.

| Detector | Looks for |
|---|---|
| Hour-of-week baselines | Bytes, connections, destinations, DNS names and processes outside the repository's usual rhythm for that hour |
| Flow novelty | A flow unlike the flows seen before |
| Batch outliers | A batch of flows that scores as an outlier, with the features that drove the score |
| First seen | A process opening a sensitive file it has not opened before |

Each finding lists the reasons that produced it, and its explanation is built from those reasons.

## Alerts

A finding becomes a portal notification and an email to owners, admins and the security contact. A finding on an offline machine switches that machine's repository to `full` and is delivered when connectivity returns, with its original detection time.

## Detector updates

Detector parameters ship as signed bundles, and an unsigned or older bundle is refused. Air-gapped installs receive the same signed bundle with `rdc server bundle`, unless `--no-models` is passed.

## Next steps

1. Open an investigation on the repository to see the flagged flows in the timeline.
2. Declare an incident to freeze the evidence ([Incident response](/en/docs/incident-response)).

## Related

- [Forensics](/en/docs/forensics)
- [Incident response](/en/docs/incident-response)
