---
title: "Kubernetes-plattformen"
description: "Lagring, distributioner som stöds, avbildningsregister, URL:er för tjänster och medföljande programvara från tredje part för Rediacc-kluster."
category: "Guides"
tags:
  - containers
  - networking
subcategory: workloads
order: 6.5
language: sv
sourceHash: "32691f792ec7f091"
sourceCommit: "e92a4ac06bbdd6a7f2d67389567b6624fc556e11"
---

# Kubernetes-plattformen

Den här sidan beskriver vad ett Rediacc-kluster erbjuder under arbetslasterna: lagring, Kubernetes-distributionen, hämtning av avbildningar och URL:er för tjänster. Kommandon finns i [Kubernetes](/sv/docs/kubernetes) och [Kubernetes-kluster](/sv/docs/kubernetes-clusters).

## Lagring

Varje repositorys beständiga volymer forkas oberoende av andra repositoryn, och en fork delar oförändrade data med sin källa, så den är klar på några sekunder. Det finns två backendar:

- **Ceph.** Volymerna är Ceph-blockavbildningar. Rediacc provisionerar Ceph-poolen utanför Kubernetes, och varje kluster och varje fork får en egen namnrymd för isolering. Ceph används också för vanliga Docker-repositoryn.
- **Lokal.** Utan Ceph ligger varje volym i maskinens datalager.

Kommandona för datalagret finns i [serverreferensen](/sv/docs/server-reference-storage).

## Distribution

| Distribution | Status |
|---|---|
| k3s | Standard, inbäddad och installerad av Rediacc. Dess medföljande Traefik och lastbalanserare är avstängda till förmån för Rediaccs proxy. |
| Extern | Använd en egen kubeconfig. Hälsokontroller och åtkomst via kubeconfig fungerar, medan livscykelkommandon meddelar att de inte kan användas. |

Forkning och migrering av kluster nekas med ett tydligt fel på en distribution som inte kan bädda in sitt tillstånd.

## Avbildningsregister

En valfri pull-through-cache på kontrollnoderna undviker anropsgränser och nekade hämtningar hos källan. Den cachar docker.io, ghcr.io och quay.io. En spegel mellan noderna gör att de kan dela avbildningar som redan har hämtats. Den aktiveras med `rdc cluster create --embedded-registry`. Registret är bara en cache, och forkar och flyttar tar med sig de avbildningar som klustret redan har.

## URL:er för tjänster

URL:er för Kubernetes-repositoryn har namnrymden längst till vänster i domännamnet och klustret i nästa del:

```
{service}--{repo}.{cluster}.{machine}.{base}          repository
{service}--{repo}-{tag}.{cluster}.{machine}.{base}    fork
```

Med en Cloudflare-token täcker ett wildcard-certifikat och en DNS-post klustret. Namnrymder och forkar ärver originalets wildcard-certifikat och DNS-post, så URL:er för forkar fungerar direkt. Utan token får varje adress [ett eget certifikat](/sv/docs/networking-tls). Routern upptäcker tjänster som har annoteringar med `rediacc.*`-värden, Kubernetes motsvarighet till Docker-etiketter. Se [Nätverk](/sv/docs/networking).

## Programvara från tredje part

Rediacc levererar flera binärfiler från tredje part, bland annat k3s. Skriv ut deras versioner, licenser och URL:er till källan:

```bash
rdc legal credits
rdc legal credits --licenses    # full license texts
```

## Relaterat

- [Kubernetes](/sv/docs/kubernetes)
- [Kubernetes-kluster](/sv/docs/kubernetes-clusters)
- [Arkitektur](/sv/docs/architecture)
