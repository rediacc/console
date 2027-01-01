---
title: Back-uplimieten en quotum
description: Limieten voor gelijktijdigheid, bewaartermijn en opslagquotum bij back-ups van Rediacc.
category: Reference
tags:
  - storage
  - account
subcategory: platform
order: 99.2
language: nl
sourceHash: "d244d01bbed443e3"
---

# Back-uplimieten en quotum

Back-ups worden begrensd door regels voor gelijktijdigheid, door het bewaarbeleid en door een opslagquotum per abonnement.

## Limieten

| Limiet | Waarde |
|---|---|
| Snapshots per repository | Geen limiet buiten het opslagquotum. Elke snapshot kan apart worden hersteld |
| Gelijktijdige snapshots van één repository | 1. Een tweede uitvoering wordt overgeslagen, niet in de wachtrij gezet. Voer die daarna opnieuw uit |
| Gelijktijdige koude snapshots | 1 per datastore. Een tweede `rdc backup snapshot --cold` wordt direct geweigerd en stopt niets |
| Back-upfrequentie | Geen minimuminterval. Beperk de uploadsnelheid met `rdc backup strategy set <name> --bwlimit "6M"` |
| Back-up tussen machines | Ondersteund. De bestemming heeft genoeg ruimte in de datastore nodig |

## Bewaartermijn

Stel de bewaartermijn in met `rdc backup retention set` en de opties `--keep-last`, `--keep-hourly`, `--keep-daily`, `--keep-weekly`, `--keep-monthly`, `--keep-yearly` of `--keep-within`. De bewaartermijn wordt aan de serverkant afgedwongen. Bekijk het effect van een beleid vooraf met `rdc backup retention preview`. `rdc backup retention clear` verwijdert het beleid, en dan geldt weer de standaard van het abonnement of de server. Elk abonnement heeft een eigen bovengrens voor deze waarden.

## Opslagquotum

Snapshots gaan naar gehoste chunkopslag, per abonnement gemeten in **fysiek unieke opgeslagen bytes**: wat na deduplicatie wordt bewaard. Snapshots die gegevens delen, en repository's in één forkfamilie, tellen die gegevens één keer. Het quotum per abonnement staat op de [prijzenpagina](/nl/pricing). Een abonnement kan een eigen afwijkende waarde hebben, controleer dus de werkelijke waarde:

```bash
rdc backup usage
```

Geregistreerde (gratis) accounts hebben geen gehoste opslag en maken back-ups naar hun eigen S3-opslag.

Het quotum wordt gecontroleerd voordat gegevens worden verplaatst. Een snapshot die het zou overschrijden, wordt geweigerd wanneer de machine om het uploaden vraagt. Precies op het quotum uitkomen mag, één byte erboven wordt geweigerd. Uploads die nog lopen, tellen als gebruikt. Over het quotum gaan verwijdert nooit iets: nieuwe uploads stoppen en bestaande snapshots blijven.

## Als een abonnement verloopt

De back-upopslag wordt alleen-lezen. Bestaande snapshots blijven leesbaar, en er worden geen nieuwe meer geüpload. Eindigt een betaald abonnement en gaat het account over op het Free-abonnement, dan worden de gegevens ten minste **30 dagen** bewaard en daarna verwijderd. Verloopt een abonnement zonder die overgang, dan worden de gegevens **60 dagen** bewaard. Een schorsing op zichzelf verwijdert niets. Een terugbetaling op het abonnement stelt het verwijderen uit.

Kopieën van machine naar machine met `rdc repo push` gebruiken dit quotum niet. Ze komen in de datastore van de bestemming terecht en zijn begrensd door de vrije ruimte daarvan.

## Gerelateerd

- [Back-upbestemmingen](/nl/docs/backup-destinations)
- [Back-up en herstel](/nl/docs/backup-restore)
- [Limieten en quota](/nl/docs/limits)
