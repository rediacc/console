---
title: "nginx2root and the PHP RCEs: Patching a Production Server in One Evening, Fork First"
description: "Two critical security releases in two days. Of 43 containers, 6 were truly exposed. The risky upgrade was rehearsed on a copy with real data, and production was patched the same evening."
author: Rediacc
publishedDate: 2026-11-20
updatedDate: 2026-12-17
category: case-study
tags:
  - security
  - cve
  - nginx
  - php
  - case-study
featured: true
language: en
audience: "Teams that run their own web apps and must patch fast when a critical CVE lands"
readerProblem: "A critical advisory turns every container into an emergency, and the riskiest upgrade has to be tested on data nobody can afford to break."
benefit: "Patch the truly exposed containers first, and rehearse the risky upgrade on a full copy of production before production changes."
proofSource:
  - packages/www/src/content/blog/en/patching-nginx2root-and-php-fork-first.md
  - packages/www/src/content/docs/en/repositories-storage.md
  - packages/www/src/content/docs/en/tutorial-forking.mdx
---

> **TL;DR.** When nginx and PHP both shipped critical fixes in the same week, a team running its own web apps faced a list of 43 containers and one evening. Sorting vulnerable from exposed cut the emergency to 6 containers, the riskiest upgrade was rehearsed on a full copy of production first, and everything was patched the same night with no data loss.
>
> - **43 containers** checked in minutes by asking each one what it runs.
> - **13** ran an old version. Only **6** were reachable by an attacker.
> - The riskiest upgrade, eight releases of database migrations, ran on a **copy with real data** first.
> - A disk that filled up mid-download was grown online in **3.9 seconds**, with the app still serving.

## The problem

On 18 November nginx shipped fixes for **nginx2root** (CVE-2026-123007 and four sibling remote code execution bugs). The headline bug sits in HTTP/2 flow control, scores 9.2 under CVSS 4.0, and affects nginx from 1.9.5 to 1.31.8 with HTTP/2 turned on. The others need HTTP/3 behind a proxy, the mail proxy, or the resolver used with `mirror`. A public proof of concept appeared the same day.

On 19 November PHP shipped 8.5.13, 8.4.28, 8.3.37 and 8.2.36. The worst bugs, in session handling and the timezone cache, can end in code execution. A second group affects PHP-FPM only.

Two advisories in two days on a server with many apps is a familiar trap. Every container with nginx or PHP looks like an emergency, and the upgrade that carries the most risk is the one with the least time for testing.

## What changes

- **Triage by exposure, not by version.** Vulnerable means the code has the bug. Exposed means an attacker can reach it. Only exposed containers are tonight's work.
- **A rehearsal on real data.** A fork is a full copy of an app with its data, made in seconds and isolated from production. A risky upgrade runs there first; production only sees steps that already worked.
- **A rollback point before every change.** A fork taken just before the upgrade is the way back if the upgrade goes wrong.

## What it looks like

### 1. Ask every container what it runs

Image tags do not say which PHP is inside, and a distribution package can report the same nginx version before and after a security fix. So each running container was asked directly, one repository at a time:

```bash
rdc term connect orders -c 'for c in $(docker ps --format "{{.Names}}"); do
  echo "$c: $(docker exec "$c" sh -c "nginx -v 2>&1; php -v 2>/dev/null | head -1")"
done'
```

![Triage funnel: 43 containers, 13 with nginx or PHP, 13 on an old version, 6 exposed](/img/blog-cve-triage-funnel.svg)

13 containers held nginx or PHP, and all 13 were older than the fix. That looked like 13 emergencies.

### 2. Separate vulnerable from exposed

![Traffic path: visitors use HTTPS and HTTP/2 to the reverse proxy, which forwards plain HTTP/1.1 to each app](/img/blog-cve-traffic-path.svg)

The reverse proxy in front of the apps ends TLS and HTTP/2 and talks to each app over plain HTTP/1.1. The nginx configs inside the apps had no HTTP/2, no HTTP/3, no `mirror` and no mail proxy, so nginx2root had no way in. Those containers moved to "patch this week".

The PHP bugs ride inside ordinary web requests. Three public web apps ran PHP as an Apache module, faced the internet and were one patch release behind. Their 6 containers went first. Because none used PHP-FPM, the FPM-only bugs did not apply.

### 3. Find the official fix

Web articles disagreed about which images were fixed. The registry settles it: official PHP-based images record `PHP_VERSION` in their image config, which can be read without downloading the image. For a fix that ships as a distribution package, the package build inside the image is the only reliable answer (`dpkg-query -W nginx`), because the version string does not change.

### 4. Rehearse the risky upgrade on a fork

The small patch releases were low risk. One app, the `accounting` system, needed an eight-release jump with database migrations on real financial data. That one got a rehearsal:

![Fork-first rollout: rollback point, test fork, upgrade and check, then production](/img/blog-cve-fork-first-rollout.svg)

```bash
rdc repo fork accounting --tag cve-test
rdc repo up accounting:cve-test --no-start   # mount only, start nothing yet
```

Before starting the fork, its scheduler and job queues were switched off in the compose file, so a copy of real data could not send real emails to real customers. Then the fork ran the full upgrade: migrations finished cleanly, the health endpoint answered, and the login page loaded on the fork's own URL. The new image also turned out to carry the patched nginx package, the one question the release notes could not answer.

Had the image still carried the old package, the plan was to delete the fork and wait for the next build, with production never restarted for an upgrade that fixed nothing.

### 5. Production, one app at a time

Each app followed the same routine: fork a rollback point, pin the exact fixed tag, pull, deploy with `rdc repo up <app> -y`, run the app's own upgrade step, then verify from inside (versions, migrations) and outside (the public URL).

When one image download failed with `no space left on device`, the repository was grown with the app still serving:

```bash
rdc repo expand website --size 12G
# Repository expanded (3.9s)
```

## Proof

Measured on our own production server on 20 November:

| Measure | Result |
|---|---|
| Containers checked | 43 |
| Running an old nginx or PHP | 13 |
| Actually exposed | 6 |
| Apps patched that evening | 4 |
| Time until each app's containers were back up | 6 to 66 s |
| Online repository growth, 8 GB to 12 GB | 3.9 s |
| Containers running with no failing health check afterwards | 43 of 43 |

The whole run, from reading the advisories to the last check, was driven by an AI agent (Claude Code) working through `rdc`, with production access granted by the operator before the session started. The agent experimented on copies; production only saw steps that had already worked.

## Limits

- **The rollback points were never tested.** Every upgrade worked, so the forks taken before each change were never restored. A rollback that has never been rehearsed is a plan, not a guarantee.
- **Copies of running apps are crash-consistent.** A fork taken while an app runs holds the same state as after a power cut. Databases recover from that, but a clean shutdown first gives a cleaner copy.
- **A fork rehearses software, not the kernel.** Forks share the host's kernel, so a kernel or OS update cannot be tested this way.
- **Triage depends on the network path.** The "not exposed" verdict held because HTTP/2 stopped at the proxy. A different setup needs its own check.
- **Floating tags hide stale images.** `docker compose up -d` does not pull an image it already has, so a floating tag can point at the fix while the server keeps the old one. Pinning exact tags makes the running version visible.

## Next step

The fork-first routine starts with the [forking tutorial](/en/docs/tutorial-forking): one fork, one upgrade, one comparison.
