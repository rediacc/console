---
title: Ondersteunde systemen en limieten van checkpoints
description: Ondersteunde besturingssystemen, kernelvereisten en de beperkingen van checkpoint en herstel.
category: Reference
tags:
  - storage
  - account
subcategory: platform
order: 99.3
language: nl
sourceHash: "1915c8ae616f4a08"
---

# Ondersteunde systemen en limieten van checkpoints

Externe machines moeten een van de onderstaande, in CI geteste systemen draaien en een kernel van **6.1 of nieuwer**. De installatie weigert oudere kernels met een duidelijke fout. De lijst komt overeen met de [Vereisten](/nl/docs/requirements).

## Ondersteunde besturingssystemen

| Besturingssysteem | Minimale versie | Standaardkernel |
|---|---|---|
| Ubuntu | 24.04 LTS (aanbevolen) | 6.8 |
| Debian | 13 (Trixie) | 6.12 |
| Fedora | 43 | 6.12 |
| openSUSE Leap | 16.0 | 6.4+ |
| Oracle Linux | 10 (UEK) | UEK 7+ |

Kernel 6.1 brengt verbeteringen in de opslag die van belang zijn voor grote datastores, en is vereist voor de netwerkisolatie die repository's van elkaar scheidt. Rocky Linux 10 en RHEL 10 worden niet ondersteund, omdat hun standaardkernel wordt geleverd zonder een opslagmodule die Rediacc nodig heeft. Oracle Linux 10 werkt omdat de Unbreakable Enterprise Kernel die module bevat.

Alle vijf systemen bieden de kernelfuncties die Rediacc nodig heeft, waaronder cgroups v2. Landlock is vereist: Rediacc weigert shells met repositorysleutels en overdrachten wanneer de sandboxcontrole niet meldt dat het beschikbaar is. Vier systemen schakelen Landlock standaard in. Bij Oracle Linux 10 moet het aan de opstartlijst `lsm=` worden toegevoegd. Zie [Vereisten](/nl/docs/requirements).

## Limieten van checkpoint en herstel

Live migratie met CRIU heeft deze beperkingen:

- **Opt-in.** Alleen containers met het label `rediacc.checkpoint=true` krijgen een checkpoint. Databases en staatloze diensten starten bij het herstel opnieuw op.
- **Kernel.** Linux 6.1 of nieuwer op beide machines.
- **Host-netwerk.** Van containers met aangepaste netwerkconfiguraties kan geen checkpoint worden gemaakt.
- **Geheugen.** Het checkpoint is zo groot als het residente geheugen van het proces. Een proces dat 4 GB cachet, levert een checkpoint van 4 GB op.
- **TCP-verbindingen.** Actieve verbindingen blijven niet behouden. Het herstelde proces ziet gesloten sockets en moet opnieuw verbinding maken.
- **Live fork op dezelfde machine.** `rdc repo fork <name> --tag <tag> --checkpoint` gevolgd door `rdc repo up` werkt terwijl de bovenliggende repository draait. Herstelde processen worden van de adressen van de bovenliggende repository omgeleid naar die van de fork, en het eerste hergebruik van een herstelde TCP-verbinding mislukt nog steeds.

## Gerelateerd

- [Vereisten](/nl/docs/requirements)
- [Limieten en quota](/nl/docs/limits)
