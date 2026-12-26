---
title: "Monitoring: gezondheid van de opslag en scrub"
description: "Lees in het rapport over de opslag het quotum en de gedeelde en terug te winnen ruimte af, en controleer de wekelijkse integriteitsscrub van de datastore."
category: "Guides"
tags:
  - operations
subcategory: operations
order: 9.2
language: nl
sourceHash: "11b9b44331887555"
---

# Monitoring: gezondheid van de opslag en scrub

Een repository neemt alleen schijfruimte in voor de gegevens die ze bevat, en forks delen ongewijzigde gegevens met hun bovenliggende repository. Het rapport over de opslag toont wat elke repository de pool werkelijk kost, en de wekelijkse scrub spoort stille beschadiging op.

## Rapport over de opslag

```bash
rdc machine status server-1 --storage-health
```

| Kolom | Betekenis |
|---|---|
| Quota | Maximale grootte waartoe de repository kan groeien |
| Allocated | Wat de repository nu in de pool inneemt |
| Unique | Gegevens die alleen bij deze repository horen |
| Shared | Gegevens die worden gedeeld met forks en andere verwante repository's |
| Reclaimable | Toegewezen ruimte die niet meer wordt gebruikt; [`rdc repo trim`](/nl/docs/repositories-storage#reclaim-space-with-trim) geeft die terug. `-` als de repository niet is aangekoppeld |
| Discards | Of ruimte die in de repository vrijkomt, teruggaat naar de pool |
| Divergence | Het deel dat alleen bij deze repository hoort |
| Frag | Score voor fragmentatie; alleen ter informatie |

Quotum en toewijzing verschillen met opzet. Een repository met een quotum van 20 GB die 6 GB opslaat, kost de pool ongeveer 6 GB, dus het totale quotum kan groter zijn dan de pool.

Onder de tabel toont een overzicht van de pool de vulgraad en hoeveel ruimte back-upsnapshots vasthouden. Zolang een back-up loopt, blijft de snapshot ervan naar gedeelde gegevens verwijzen, dus verwijderen en trimmen maken minder ruimte vrij totdat de cyclus eindigt. Achtergebleven snapshots van onderbroken back-ups worden automatisch verwijderd, of met `rdc machine prune`. Een tweede overzicht geeft de virtuele grootte, unieke gegevens, gedeelde gegevens en efficiëntie. Een efficiëntie van bijna 100% is normaal bij veel forks van één bovenliggende repository.

De scan duurt 5 tot 15 seconden.

### Over fragmentatie

De kolom Frag geeft bij databases en containers hoge waarden en voorspelt de leessnelheid op SSD's niet. Er is bewust geen opdracht om te defragmenteren: defragmenteren zou forks en snapshots geen gegevens meer laten delen en kan het gebruik van de pool opdrijven.

## Wekelijkse scrub

Elke machine voert wekelijks een integriteitsscrub van haar datastore uit, op zondag om 02:00 uur machinetijd met een willekeurige vertraging van maximaal een uur, met de I/O-prioriteit idle (alleen als de schijf verder niets te doen heeft). Reken op ongeveer 8 minuten per 100 GB op SSD. De planning wordt automatisch ingesteld wanneer de Rediacc-agent wordt geïnstalleerd of bijgewerkt.

Het laatste resultaat verschijnt als `scrub_status` in `rdc machine status server-1 --system --output json`.

| Status | Betekenis |
|---|---|
| `ok` | De laatste scrub vond geen fouten |
| `never_run` | De scrub is ingepland maar heeft nog niet gedraaid |
| `overdue` | De laatste scrub is meer dan 14 dagen geleden |
| `errors_found` | Checksums komen niet overeen; zie `total_errors` en `uncorrectable` |
| `failed` | De scrub eindigde met een fout |

Niet te corrigeren blokken kunnen niet worden gerepareerd, omdat een datastore op één schijf geen tweede kopie heeft. Herstel de getroffen repository vanuit de laatste back-up ([Back-up en herstel](/nl/docs/backup-restore)).

### Nu een scrub uitvoeren

Na een stroomstoring of het migreren van een schijf:

```bash
rdc term connect server-1 -c "sudo systemctl start rediacc-scrub.service"
```

De opdracht eindigt wanneer de scrub klaar is en toont geen resultaat. Lees het resultaat in `scrub_status`.

## Gerelateerd

- [Monitoring](/nl/docs/monitoring)
- [Repository's](/nl/docs/repositories)
- [Limieten en quota](/nl/docs/limits)
