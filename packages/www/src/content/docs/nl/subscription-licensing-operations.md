---
title: "Wat elke bewerking nodig heeft"
description: "Welke repositorybewerkingen een geldige licentie nodig hebben, wat blijft werken na het einde van een abonnement, en hoe licentiefouten worden hersteld."
category: "Guides"
tags:
  - account
subcategory: account
order: 7.2
language: nl
sourceHash: "2aae94fb62c6febe"
---

# Wat elke bewerking nodig heeft

Een repositorylicentie koppelt één repository aan één machine en één abonnement. Bewerkingen worden op een van vier niveaus gecontroleerd, en het niveau bepaalt wat een verlopen licentie of een vervallen abonnement tegenhoudt.

| Niveau | Bewerkingen | Verloop gecontroleerd |
|---|---|---|
| Provisioning | `repo create`, `repo fork`, `repo commit` | Ja, en eerst wordt een licentie uitgegeven |
| Full | `repo resize`, `repo expand`, `repo merge`, `repo promote`, `repo push`, `repo pull`, `repo migrate`, geplande back-ups | Ja |
| Operate | `repo up`, `repo up --all`, `repo exec`, autostart bij herstart | Nee |
| None | `repo down`, `repo delete`, opdrachten die alleen opsommen of lezen | Geen licentie nodig |

Handtekeningen, de binding aan de machine en de binding aan de repository worden op elk niveau afgedwongen. Alleen de tijdvensters zijn voor operate versoepeld, dus een verlopen licentie kan nooit verhinderen dat een repository draait of wordt afgesloten.

Een machine boven de limiet van het abonnement neemt geen nieuw werk aan; wat draait, blijft draaien. Zie [Machines en clusters](/nl/docs/subscription-licensing-slots).

## Na het einde van een abonnement

Draaiende repository's blijven werken. Voor al het andere gelden twee regels:

- **Bewerkingen die de accountserver nodig hebben** stoppen direct, omdat de server weigert te ondertekenen: `create`, `fork` en elke vernieuwing of verlenging.
- **Bewerkingen die alleen een geldige geïnstalleerde licentie nodig hebben** blijven werken tot die definitief verloopt: `resize`, `expand` en back-upoverdracht. De licentie van een repository verloopt definitief 60 dagen na de einddatum van het abonnement. De licentie van een fork is hoogstens 7 dagen geldig, dus machines met veel forks zijn afhankelijk van [zelfstandige verlenging](/nl/docs/subscription-licensing-renewal).

Een vervallen abonnement stopt dus de groei van het machinepark onmiddellijk, en de groei van bestaande repository's na 60 dagen.

## Offline machines

De validatie gebeurt op de machine, dus opdrachten uitvoeren vereist geen verbinding met de accountserver. De verificatie van de handtekening kan niet worden uitgeschakeld. Een verlopen licentie moet worden vervangen vóór `resize` of `expand`, vanaf het werkstation of doordat de machine zelf verlengt.

## Een VM verplaatsen

Een machine-id wordt afgeleid van hardware-identificaties en verandert wanneer een provider een VM migreert. Een licentie wordt geaccepteerd tot 40 dagen na de dag waarop ze is uitgegeven, ook als het machine-id niet meer overeenkomt. Een vernieuwing binnen die termijn koppelt haar aan het nieuwe id. Bij een abonnement dat kosteloos wordt verstrekt aan een organisatie die nog nooit heeft betaald, is die respijtperiode 72 uur. Binnen die termijn blijven repository's draaien zonder handmatige stap, en na de vernieuwing telt de verplaatste machine als dezelfde machine voor het [aantal machines](/nl/docs/subscription-licensing-slots). Controleer dit met `rdc machine status <machine> --system --licenses`.

## Herstellen van fouten

| Resultaat | Gedrag |
|---|---|
| `missing` | `rdc` autoriseert indien nodig, vernieuwt de licenties en probeert het één keer opnieuw. Normaal bij het eerste gebruik in een net geforkte datastore |
| `expired` | `rdc` vernieuwt de licenties en probeert het één keer opnieuw |
| `machine_mismatch` | Mislukt; geef opnieuw uit vanaf de huidige machine |
| `repository_mismatch` | Mislukt; vernieuw de licenties expliciet met `rdc plan refresh` |
| `identity_mismatch` | Mislukt; de repository komt niet overeen met de geïnstalleerde licentie, bijvoorbeeld een bestand dat uit een andere datastore is gekopieerd |
| `invalid_signature`, `sequence_regression` | Mislukt als integriteitsprobleem |
| `cert_expired` | Elke bewerking van de niveaus Provisioning en Full mislukt, terwijl `repo up` en autostart blijven werken. Verleng het delegatiecertificaat |
| `cert_invalid` | Mislukt; geef het certificaat opnieuw uit nadat u de overschreden limiet heeft opgelost |

Mislukte gevallen tellen niet mee voor de vernieuwingen of uitgiften van het account.

## Gerelateerd

- [Abonnement en licenties](/nl/docs/subscription-licensing)
- [Licentieketen en delegatie](/nl/docs/license-chain)
- [Repository's](/nl/docs/repositories)
