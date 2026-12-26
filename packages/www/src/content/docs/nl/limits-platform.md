---
title: Ondersteunde systemen en limieten van checkpoints
description: "Ondersteunde besturingssystemen en kernelvereisten."
category: Reference
tags:
  - storage
  - account
subcategory: platform
order: 99.3
language: nl
sourceHash: "a19b6b4d82c5a57e"
sourceCommit: "3cf5454aa902c899d5c92079ec56bc404d95d727"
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

`--checkpoint` wordt in deze versie niet geaccepteerd. De app start vanaf zijn schijf. Wat dat voor een app betekent, staat in [Regels voor live migratie](/nl/docs/rules-of-rediacc-criu).

## Gerelateerd

- [Vereisten](/nl/docs/requirements)
- [Limieten en quota](/nl/docs/limits)
