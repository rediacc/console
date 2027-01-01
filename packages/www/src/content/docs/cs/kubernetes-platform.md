---
title: "Platforma Kubernetes"
description: "Úložiště, podporované distribuce, registr obrazů, URL služeb a přibalený software třetích stran v clusterech Rediacc."
category: "Guides"
tags:
  - containers
  - networking
subcategory: workloads
order: 6.5
language: cs
sourceHash: "32691f792ec7f091"
sourceCommit: "e92a4ac06bbdd6a7f2d67389567b6624fc556e11"
---

# Platforma Kubernetes

Tato stránka popisuje, co cluster Rediacc poskytuje úlohám, které na něm běží: úložiště, distribuci Kubernetes, stahování obrazů a URL služeb. Příkazy najdete na stránkách [Kubernetes](/cs/docs/kubernetes) a [Clustery Kubernetes](/cs/docs/kubernetes-clusters).

## Úložiště

Trvalé svazky každého repozitáře se forkují nezávisle na ostatních a fork sdílí se zdrojem nezměněná data, takže je připravený za pár sekund. Existují dva backendy:

- **Ceph.** Svazky jsou blokové obrazy Ceph. Rediacc zřizuje pool Ceph mimo Kubernetes a každý cluster i každý fork dostane kvůli izolaci vlastní jmenný prostor. Ceph slouží jako úložiště i obyčejným repozitářům Dockeru.
- **Místní.** Bez Ceph leží každý svazek v datovém úložišti stroje.

Příkazy pro datové úložiště popisuje [Referenční příručka serveru: úložiště](/cs/docs/server-reference-storage).

## Distribuce

| Distribuce | Stav |
|---|---|
| k3s | Výchozí a vestavěná, instaluje ji Rediacc. Přibalený Traefik a load balancer jsou vypnuté ve prospěch proxy Rediacc. |
| Externí | Dodáte vlastní kubeconfig. Kontroly stavu a přístup ke kubeconfigu fungují a příkazy životního cyklu oznámí, že se na ni nevztahují. |

Na distribuci, která neumí vestavět svůj stav, se fork ani migrace clusteru nespustí a příkaz skončí srozumitelnou chybou.

## Registr obrazů

Volitelná průchozí mezipaměť na řídicích uzlech předchází limitům četnosti a odmítnutým stažením u zdrojových registrů. Ukládá obrazy z docker.io, ghcr.io a quay.io. Peer-to-peer zrcadlo umožňuje uzlům sdílet už stažené obrazy a zapíná se pomocí `rdc cluster create --embedded-registry`. Registr je jen mezipaměť a forky i přesuny přenášejí obrazy, které cluster už má.

## URL služeb

URL repozitářů Kubernetes mají jmenný prostor v krajní levé části názvu a cluster ve druhé:

```
{service}--{repo}.{cluster}.{machine}.{base}          repository
{service}--{repo}-{tag}.{cluster}.{machine}.{base}    fork
```

S tokenem Cloudflare pokrývá celý cluster jeden zástupný certifikát a jeden záznam DNS. Jmenné prostory a forky dědí zástupný certifikát a záznam DNS původního repozitáře, takže URL forků fungují okamžitě. Bez tokenu dostane každá adresa [vlastní certifikát](/cs/docs/networking-tls). Router vyhledává služby s anotacemi `rediacc.*`, což je v Kubernetes obdoba štítků Dockeru. Viz [Síť](/cs/docs/networking).

## Software třetích stran

Rediacc dodává několik binárních souborů třetích stran, mezi nimi k3s. Jejich verze, licence a adresy zdrojových kódů vypíšete takto:

```bash
rdc legal credits
rdc legal credits --licenses    # full license texts
```

## Související

- [Kubernetes](/cs/docs/kubernetes)
- [Clustery Kubernetes](/cs/docs/kubernetes-clusters)
- [Architektura](/cs/docs/architecture)
