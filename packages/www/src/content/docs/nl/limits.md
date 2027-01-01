---
title: Limieten en quota
description: >-
  Referentie voor de limieten, maxima en quota die gelden voor Rediacc-repository's,
  diensten, netwerk en opslag.
category: Reference
tags:
  - storage
  - account
subcategory: platform
order: 99
language: nl
sourceHash: "086b080b3a432228"
sourceCommit: "2f862d4996e8bf886c48d1cca4fb1194f1e7fbf7"
---

# Limieten en quota

Deze pagina verzamelt de limieten die een deployment bepalen. Drie zijn hard en groeien niet mee met de hardware: 61 diensten per repository, minimaal een Linux 6.1-kernel en de grens van Let's Encrypt voor het aantal certificaten per domein. Al het andere is zacht en groeit mee met de machine. De cijfers die van het abonnement afhangen (repositorygrootte, gebruikers, repository's, gehoste back-upopslag) staan op de [prijzenpagina](/nl/pricing).

## Diensten per repository

Een repository draait tot **61 diensten** tegelijk. Elke dienst krijgt een eigen privé-IP-adres, en het adresblok van een repository heeft 61 plaatsen. Als u de grens bereikt, wijst dat meestal op een probleem in de architectuur: verplaats sidecars en monitoringagents naar een aparte repository, of verminder het aantal onafhankelijke processen.

## Repository's en forks

Er is geen harde bovengrens voor het aantal repository's per machine. Schijf, RAM en CPU zijn bepalend:

| Middel | Effect |
|---|---|
| Schijf | Elke repository is versleuteld en opgeslagen in de datastorepool, en alle repository's moeten erin passen |
| RAM | Elke draaiende repository start een eigen Docker-daemon en eigen containers |
| CPU | Gelijktijdig starten, back-ups maken en forken geven tijdelijk extra belasting |

Machines met 32 GB RAM en 500 GB opslag draaien doorgaans 100 repository's of meer. Ook voor forks is er geen limiet. Een fork deelt ongewijzigde gegevens met zijn bron, heeft eigen adressen en een eigen Docker-daemon, en gebruikt alleen schijfruimte voor gegevens die na het aanmaken zijn geschreven.

## Datastore en repositorygrootte

De datastore is een pool met een vaste grootte die bij de inrichting van de machine wordt aangemaakt. Deze groeit nooit vanzelf.

- Het aanbevolen minimum is 50 GB, en het maximum is de schijf.
- [Vergroot de pool](/nl/docs/setup-datastore#grow-a-datastore) met de hand. De pool uit de machine-installatie groeit terwijl hij in gebruik is, een extra lokale offline.
- De pool heeft **Linux-kernel 6.1 of nieuwer** nodig.

Elke repository heeft een maximale grootte die bij het aanmaken wordt ingesteld, standaard 10 GB. Wijzig deze handmatig met `rdc repo resize`, of stel een [automatisch groottebeleid](/nl/docs/repositories-storage#automatic-size-policy) in, zodat de machine de repository online vergroot tot een expliciet maximum. Alleen repository's groeien automatisch, nooit de pool. Een repository neemt alleen de ruimte in die is beschreven, en [`repo trim`](/nl/docs/repositories-storage#reclaim-space-with-trim) geeft vrijgekomen ruimte terug aan de pool. De quota kunnen samen groter zijn dan de pool, houd dus het [rapport over de gezondheid van de opslag](/nl/docs/monitoring#storage-health) in de gaten.

## CLI

| Limiet | Waarde |
|---|---|
| Gelijktijdige `rdc`-opdrachten per machine | Onbeperkt; elke opdracht opent een eigen SSH-verbinding |
| Repository's die tegelijk starten (`repo up --all`) | Standaard 3, instelbaar met `--concurrency` |
| Duur van een `rdc`-sessie | Geen time-out |

## Gerelateerd

- [Poorten, routes en certificaten](/nl/docs/limits-networking)
- [Back-uplimieten en quotum](/nl/docs/limits-backups)
- [Ondersteunde systemen en limieten van checkpoints](/nl/docs/limits-platform)
- [Vereisten](/nl/docs/requirements)
