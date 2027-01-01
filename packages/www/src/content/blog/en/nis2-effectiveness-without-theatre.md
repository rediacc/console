---
title: "The Annual Pen Test is Compliance Theatre. NIS2 Article 21(2)(f) Just Made That a Problem."
description: "NIS2 asks for evidence that security and recovery measures work on current production. A weekly drill on a fresh production copy turns one annual test into a year of dated records."
author: Rediacc
publishedDate: 2026-05-09
updatedDate: 2026-12-17
category: guide
tags:
  - nis2
  - sre
  - dr-testing
  - effectiveness
  - incident-reporting
featured: false
language: en
audience: "SRE leads, ops managers and security engineers at NIS2 essential or important entities who run recovery and patch drills."
readerProblem: "Auditors ask for evidence that controls work on current production, and the team only has an annual test against stale staging."
benefit: "A weekly drill on a fresh copy of production, with dated records an auditor can re-check, run by one engineer."
proofSource:
  - packages/www/src/content/blog/en/i-tested-rediacc-against-the-pocketos-incident.mdx
  - packages/www/src/content/docs/en/backup-restore-verify.md
  - packages/www/src/content/docs/en/portal-runs.md
  - packages/www/src/content/docs/en/incident-reports.md
  - packages/www/src/content/docs/en/ai-agents-safety-audit.md
  - packages/www/src/content/docs/en/legal-nis2-dora.md
---

> **TL;DR.** Most security teams test recovery once a year, against a staging copy that stopped looking like production months ago, and NIS2 Article 21(2)(f) now asks for evidence that measures are effective. A drill on a fresh copy of production every week replaces that one stale test with a year of dated results.
>
> - **Who it is for:** SRE leads, ops managers and the engineers who run the drills at an essential or important entity.
> - **The problem:** "annual pen test against staging" does not show that a control works on the system that is actually running.
> - **The outcome:** a weekly routine one engineer can run: copy production, test the change, prove the restore, record the result, delete the copy.
> - **One number:** a 128 GB production repository was copied in 7.2 seconds end to end in [our PocketOS test](/en/blog/i-tested-rediacc-against-the-pocketos-incident).

## The problem

Ask a mid-sized SRE team when it last recovered a whole system (apps, databases and configs) and checked that it worked. The common answer is "in last year's tabletop exercise."

NIS2 Article 21(2)(f) asks for "policies and procedures to assess the effectiveness of cybersecurity risk-management measures". It does not say "annual". Article 21(2)(e) adds "security in network and information systems acquisition, development and maintenance, including vulnerability handling and disclosure". Read together, the two measures expect security-relevant changes to be tested against an environment that looks like current production, with evidence that the test produced a result.

Article 21(2)(c) adds backup management and disaster recovery. A backup that was never restored is a control that exists, not a control that has been shown to work. The difference between "we have a backup" and "we restored it last Tuesday and the restored system passed a smoke test" is the difference an auditor now asks about.

### Why staging fails the test

Three things separate staging from production by the time a team tests against it.

**Data shape.** Production has the long tail: the 8,000-character notes field, the legacy row with a NULL, the tenant who imported a whole CRM history. A 1% sample does not carry it.

**Scale.** A query that answers in 50 ms on 10,000 rows can take 8 seconds on 12 million. Exhaustion bugs depend on the data volume.

**Configuration drift.** Production collects environment variables, rotated secrets, renewed certificates and feature flags that were meant to be off. Staging holds last summer's configuration. Security bugs live in exactly those differences.

So a patch that passes on staging, a clean pen test report against staging and a successful restore of staging all say less than they seem to.

### Why teams settle for staging

The tools that test against real data are priced per test. Instant-recovery features from backup vendors mount a backup for a test, but each test is still planned and run by an engineer, so most teams run it once a quarter. Database virtualisation gives realistic database copies but leaves out app services, configs and container state. Masking tools fix the privacy side of test data, not the configuration side. A hand-built "restore to a parallel environment" takes days per drill. When each drill costs more as the environment grows, drills become rare, and rare is not continuous.

## What changes

When a copy of production takes seconds and costs little disk until it diverges, a drill stops being a project. The copy (Rediacc calls it a fork) carries the repository's data, containers, configuration and lifecycle hooks, runs isolated from the original, and is deleted when the drill ends. How forks work is in [Tutorial: Forking](/en/docs/tutorial-forking).

Three things follow for an NIS2 programme:

- **The system under test is current production**, copied minutes before the test, not a staging copy from last summer.
- **Drills can run weekly** without a change window, because the original keeps serving while the copy exists.
- **Credentials for outside services stay out of the copy** when they are kept as repository secrets, so a drill does not call a payment provider or mail relay with live keys ([Repository secrets](/en/docs/repositories-secrets)).

## What it looks like

A weekly routine for one production repository, run by one engineer. The repository here is called `orders`.

**1. Copy production.** The tag carries the ISO week, so the record reads itself.

```bash
rdc repo fork orders --tag drill-2026w19
rdc repo up orders:drill-2026w19
```

**2. Apply the change under test on the copy.**

```bash
rdc term connect orders:drill-2026w19 -c "apt-get install -y openssl=3.5.5-1"
```

The session runs inside the copy only. Isolation between repositories is described in [Architecture](/en/docs/architecture).

**3. Run the team's smoke test against the copy's own URL.** This step belongs to the team: health endpoint, login, one real transaction.

**4. Prove the restore.** Restoring a snapshot under a throwaway name and comparing it shows that the backup opens and matches:

```bash
rdc backup verify orders --restore-test
rdc backup check orders
```

`--restore-test` restores the snapshot under a temporary name, compares it and deletes the copy. `rdc backup check orders` opens a recent snapshot with the passphrase and restores one file. A snapshot that passes is marked `proven` ([Verify and Repair Backups](/en/docs/backup-restore-verify)).

**5. Record and clean up.**

```bash
rdc repo delete orders:drill-2026w19 -y
```

When the drill runs through the web console or with `rdc --proxy`, every step appears in the organization's [Runs history](/en/docs/portal-runs) with its result, so the fork, the test session, the verify and the delete form one dated trail. Separately, config changes, refusals and reveals made through `rdc` are written to a local log file, chained line by line, that `rdc config audit verify` checks ([Audit log](/en/docs/ai-agents-safety-audit)).

One engineer running this weekly ends the year with 52 dated drill records instead of one.

### When an incident happens

NIS2 Article 23 sets three deadlines: an early warning within 24 hours, a notification within 72 hours, and a final report within one month after that notification. The clock runs while the team is still restoring service.

The usual tradeoff is restore to serve customers, or freeze to keep evidence. A copy removes the tradeoff: fork the compromised repository to keep its state for analysis, and bring up service from the last clean backup next to it.

```bash
rdc repo fork orders --tag forensic-2026-05-09
rdc repo pull orders:serving-2026-05-09 --from offsite
rdc repo up orders:serving-2026-05-09
```

On paid plans, a declared incident starts the 24 hour and 72 hour clocks, and the month for the final report counts from the notification. The three staged reports as signed JSON, STIX 2.1 or PDF are planned and not available yet on the accounts that Rediacc hosts ([Incident reports](/en/docs/incident-reports)). Network flow records are planned and not available yet on the accounts that Rediacc hosts. They show volume and destination, not content ([Forensics](/en/docs/forensics)).

## Proof

- **Copy speed:** a 128 GB production repository was forked in 7.2 seconds end to end, on a production machine with a nearly full disk ([PocketOS test](/en/blog/i-tested-rediacc-against-the-pocketos-incident)). Other hardware and repository layouts give other numbers; the drill routine should be timed on the team's own largest repository.
- **Restore evidence:** a snapshot is `proven` only after `rdc backup check orders` or `--restore-test` opened real content with the passphrase ([Verify and Repair Backups](/en/docs/backup-restore-verify)).
- **Tamper evidence:** the local audit log chains each line to the one before, so an edited or deleted line breaks the chain from that point on ([Audit log](/en/docs/ai-agents-safety-audit)).

## Limits

| What Rediacc gives | What stays with the team |
|---|---|
| A fresh, isolated copy of production for each drill | The pen test itself: a red team or a testing firm still does the testing |
| Restore tests that mark a snapshot `proven` | The smoke tests and what "working" means for each app |
| A dated history of every command run through the web console or `--proxy` | The runbooks: when to fork, fail over, tell customers, call law enforcement |
| Incident clocks and signed staged report drafts (paid plans) | Deciding whether an incident is reportable, and filing it with the authority |
| Planned for paid plans: flow records and anomaly notices on repositories with capture enabled | A SIEM and a 24x7 SOC: no Splunk, Datadog or Sentinel connector ships today |

Two more limits. A fork shares the host's kernel, so kernel and OS upgrades are not tested this way. And a copy made while the app runs is crash-consistent, the same state as after a power cut, so database recovery on start is part of what the drill tests.

If the answer to "who runs the SIEM, the SOC and the Article 23 filing" is "nobody yet", that conversation comes before any drill tooling.

## Next step

Read the per-article map in [NIS2 and DORA](/en/docs/legal-nis2-dora), then run step 1 of the routine on one repository with [Tutorial: Forking](/en/docs/tutorial-forking). The procurement view is in the [supply chain post](/en/blog/nis2-supply-chain-self-hosted), and the budget view is in [the real bill](/en/blog/nis2-the-real-bill).
