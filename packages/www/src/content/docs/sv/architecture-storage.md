---
title: Lagring och kryptering
description: Hur repositoryn krypteras i vila med en nyckel som förvaras i kundens konfiguration, de två typerna av datalager och Kubernetes-repositoryn
category: Concepts
tags:
  - repositories
  - storage
subcategory: architecture
order: 0.1
language: sv
sourceHash: "f5d9b49f65289ae0"
---

# Lagring och kryptering

Med båda lagringstyperna krypteras varje repository i vila med en egen nyckel, och nyckeln förvaras i kundens konfiguration. Repositoryn finns i ett datalager på varje maskin. Den här sidan beskriver vad krypteringen skyddar, de två typerna av datalager och Kubernetes-repositoryn. Den övergripande uppbyggnaden beskrivs i [Arkitektur](/sv/docs/architecture).

Repositoryn lagras i serverns datalager (standard `/mnt/rediacc`). Varje repository:

1. Har en slumpmässigt genererad lösenfras, som kallas disknyckeln.
2. Krypteras i sin helhet: programdata, Docker-avbildningar och volymer.
3. Låses bara upp medan det är monterat, och bara med sin disknyckel.

Disknyckeln lagras i CLI:ts konfiguration och **aldrig** på servern. Så länge appen är stoppad och låst kan därför ingen läsa innehållet utan den, inte ens med root på servern eller en kopia av diskarna. Medan appen körs kan en person med root på servern göra det. Med autostart påslagen ligger en sekundär nyckel kvar på servern så att repositoryt monteras vid uppstart. Se [Autostart vid uppstart](/sv/docs/services-autostart).

## Lagringstyper

Typen väljs en gång, när datalagret skapas.

| Typ | Var data finns | Forkar |
|---|---|---|
| **Local** (standard) | Ett datalager på maskinens egen disk | Klara på några sekunder oavsett storlek, extra diskutrymme bara när forken ändras |
| **Ceph RBD** | En avbildning i ett externt Ceph-kluster | Samma sak, och ett helt datalager kan forkas på en gång med `rdc datastore fork` |

Repositorymodellen är densamma i båda typerna, så `repo`-kommandon, säkerhetskopior och forkar fungerar likadant. Med Ceph är hyresgästerna isolerade från varandra i Ceph-klustret. Varje repository krypteras med en egen nyckel i båda typerna. Ceph-volymen under dem krypteras inte en gång till. Se [Konfigurera en maskin](/sv/docs/setup) för att initiera varje typ och [Serverreferens](/sv/docs/server-reference) för kommandona för datalager.

## Kubernetes-repositoryn

En maskin kan också vara värd för **kluster**. Klustret är behållaren, och ett Kubernetes-repo är ett namespace i det.

- Ett kluster, med tillstånd och data, forkas och migreras som en enhet.
- Ett Kubernetes-repo är namespacet `<repo>` plus dess volymer. De beständiga volymerna i varje repo forkas oberoende av de andra.
- `KUBECONFIG` sätts in på samma sätt som `DOCKER_HOST` för Docker-repositoryn.

`rdc cluster fork` klonar ett helt kluster med data, och `rdc cluster migrate` flyttar det till en annan maskin på samma Ceph-lagring med en kort omkoppling. Se [Kubernetes](/sv/docs/kubernetes) för modellen, kommandona och uppmätta tider för omkopplingen.

## Relaterat

- [Arkitektur](/sv/docs/architecture)
- [Konfigurera en maskin](/sv/docs/setup)
- [Kubernetes](/sv/docs/kubernetes)
