---
title: "Java4Shell: The CPU Qualified, the Server Had No Java. Qualify Exposure Before Patching."
description: "CVE-2026-114938 needs an AVX-512 VBMI CPU and an affected JDK. Checking every precondition turned a midnight emergency into a read-only check, with nothing to patch and nothing to fork."
author: Rediacc
publishedDate: 2026-11-20
updatedDate: 2026-12-17
category: case-study
tags:
  - security
  - cve
  - java
  - docker
  - case-study
featured: true
language: en
audience: "Teams that run containers on their own servers and triage critical CVEs under time pressure"
readerProblem: "A critical advisory with a matching first precondition looks like an emergency, and patching everything at night carries its own risk."
benefit: "Check every precondition before changing anything, so a team patches what is exposed and leaves the rest alone."
proofSource:
  - packages/www/src/content/blog/en/java4shell-the-cpu-qualified-the-server-had-no-java.md
  - packages/www/src/content/docs/en/security-advisories.md
---

> **TL;DR.** When a critical CVE lands, the first precondition that matches tends to decide the answer, and a team ends up patching in the middle of the night. For Java4Shell our server's CPU qualified, but a probe of all 43 running containers found no Java at all, so the right response was no change to production.
>
> - The CPU check said **exposed**.
> - The runtime check found **0 Java runtimes in 43 containers**, confirmed by a control probe that did find what it should.
> - With nothing vulnerable on the server, there was **nothing to patch and nothing to fork**.

## The problem

On 17 November researchers published **Java4Shell** (CVE-2026-114938), and Oracle and OpenJDK shipped fixes the same day. The bug is a heap out-of-bounds write in the JIT-compiled Base64 decoder of OpenJDK. A remote attacker with no account can turn it into memory corruption and, in the right application, into code execution.

The details that matter for triage:

- **Affected:** OpenJDK 17.0.6 and later, 21, 25 and 27, before the fix builds. Standard Java 8 and Java 11 are not affected.
- **Fixed:** 17.0.21.1, 21.0.13.1, 25.0.5.1 and 27.0.1.1. A runtime that reports `17.0.21` without the `.1` is still vulnerable.
- **Preconditions:** an x86-64 CPU with AVX-512 VBMI, a JIT that has already compiled the decoder, and an app path that decodes Base64 from untrusted input. ARM is not affected.
- **Score:** 9.2 under CVSS 4.0. A proof of concept is public.
- **Mitigation:** start the JVM with `-XX:-UseBASE64Intrinsics`.

A hardware precondition is the easiest to check and the most tempting to stop at. If the CPU qualifies, the instinct is "patch everything Java tonight", and a rushed night-time upgrade is a risk of its own.

## What changes

- **Every precondition gets checked.** The chain breaks at the first link that fails, not at the first one that matches.
- **An empty result gets a control.** A probe that finds nothing is trusted only after the same probe finds something it should.
- **Production changes only when something is exposed.** When the vulnerable component is absent, the work stays read-only. A fork is the safety step before a change; with no change, there is nothing to fork.

## What it looks like

![The three preconditions: the CPU qualifies, the JDK check fails, so the input path is never reached](/img/blog-java4shell-preconditions.svg)

### 1. Does the CPU qualify?

```bash
rdc term connect my-server -c "lscpu | grep -o -w -E 'avx512f|avx512bw|avx512vbmi|bmi2' | sort -u"
# avx512bw avx512f avx512vbmi bmi2
```

All four flags. On this check alone, the server looked exposed.

### 2. Is there any Java to patch?

The second link is an affected JDK. Each repository's containers were asked, one repository at a time through `rdc term connect <repo>`:

```bash
for c in $(docker ps --format '{{.Names}}'); do
  docker exec "$c" sh -c 'command -v java && java -version 2>&1 | head -1
    find / -xdev -name libjvm.so 2>/dev/null | head -2'
done
```

The search for `libjvm.so` catches JVMs bundled inside an app folder and not on the `PATH`, which is how some products ship their JDK. The result was empty in all 43 running containers. The host had no Java either, and stopped repositories held no Java images.

### 3. Prove the empty result

The same loop ran again looking for `python3`, which some of the containers were known to carry. It found Python everywhere it should. The probe works; the server simply had no Java.

### 4. For teams that do run Java: pinned versus floating tags

![Pinned versus floating: the pinned Elasticsearch image kept a 2023 JDK, the floating tags were rebuilt with the fix](/img/blog-java4shell-pinned-vs-floating.svg)

Public images show why the tag matters. Three days after the fix, images on floating major tags (`cassandra:5.0`, `neo4j:5-community`, `solr:9-slim`) had been rebuilt with patched JDKs. An exact pin such as `elasticsearch:8.11.0` still carries the JDK 21.0.1 it was built with in November 2023, and no rebuild of that tag will change it.

Exact pins stay right for apps a team upgrades on purpose, because they make the running version visible. The rule needs a second half: every pin needs an alarm that flags it when it falls behind.

Until a fixed release exists for a pinned product, the JVM flag is the official mitigation. For Elasticsearch it is one more word in `ES_JAVA_OPTS`:

```yaml
environment:
  - "ES_JAVA_OPTS=-Xms${ES_HEAP_SIZE} -Xmx${ES_HEAP_SIZE} -XX:-UseBASE64Intrinsics"
```

![What the flag changes: the JIT keeps the plain Java decoder instead of the AVX-512 intrinsic](/img/blog-java4shell-intrinsic-flag.svg)

A flag in a compose file is a claim until the running JVM confirms it. A node started with these options listed the flag among its JVM arguments:

```bash
curl -s localhost:9200/_nodes/jvm | jq '.nodes[].jvm.input_arguments | map(select(test("BASE64")))'
# ["-XX:-UseBASE64Intrinsics"]
```

## Proof

Measured on our own production server on 20 November:

| Check | Result |
|---|---|
| CPU flags required by the bug | 4 of 4 present |
| Running containers probed | 43 |
| Java runtimes found | 0 |
| Control probe for `python3` | Found where expected |
| Changes made to production | None |

The work was driven by an AI agent (Claude Code) through `rdc`, with access granted by the operator before the session started. Every step on the server was a read.

## Limits

- **This server had no Java; others will.** The result applies to the server that was probed. A team with Java workloads needs the patch or the mitigation flag.
- **A probe only sees what it looks for.** The checks above cover `java` on the `PATH` and bundled `libjvm.so` files. A runtime under another name needs its own search.
- **The mitigation is temporary.** Remove the flag once the vendor's fixed release is deployed.
- **The `-XX:UseAVX=2` alternative is broader.** It turns off every AVX-512 speedup, and an ARM JVM refuses to start with it, which is why the narrower flag is the better default.

## Next step

Rediacc runs this kind of exposure check per team and per repository; the [security advisories guide](/en/docs/security-advisories) shows how a case moves from advisory to verdict.
