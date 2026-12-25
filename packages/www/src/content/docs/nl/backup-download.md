---
title: "Back-up downloaden"
description: "Kopieer de versleutelde image van een repository naar een lokale map of externe schijf, bewaar één bestand per snapshot of bouw de image zonder machine opnieuw op uit de back-upopslag."
category: "Guides"
tags:
  - backup
  - storage
subcategory: data-protection
order: 8
language: nl
sourceHash: "081d4435f059ca03"
---

# Back-up downloaden

`rdc backup download` bewaart een kopie van de versleutelde image van een repository in een lokale map of op een externe schijf. De kopie is dezelfde versleutelde tekst als op de machine, en de schijfsleutel waarmee u de image opent, blijft in de configuratie. Aanmelden bij [configuratieopslag](/nl/docs/config-storage) is dus de manier om die schijfsleutel veilig te bewaren. Zonder de schijfsleutel kan de image niet worden geopend.

## Downloaden van een machine

```bash
rdc backup download mail@prod --to /mnt/usb
```

1. Koppel de schijf aan. `--to` moet een bestaande, beschrijfbare map zijn; de map wordt nooit aangemaakt.
2. Voer de opdracht uit. Bij elke uitvoering wordt tijdelijk een snapshot van de repository gemaakt, worden de verschillen met rsync verzonden en wordt een sha256 vergeleken met de snapshot op de machine.
3. U vindt de image in `<machine>/<name>.<tag>.<time>.img`, met een bestand `.state.json` ernaast.

Elke uitvoering schrijft een eigen bestand, dus eerdere kopieën blijven bewaard. Voeg `--update` toe om minder te verzenden en ruimte te besparen: de uitvoering zet dan met een rsync-delta de nieuwste eerdere kopie om in de nieuwe snapshot, en op het doel is ruimte nodig voor één kopie in plaats van twee. De oudere kopie bestaat daarna niet meer, en de uitvoer noemt beide snapshots. Met `--update <file>` kiest u een andere kopie. De vrije ruimte wordt eerst gecontroleerd.

Handige opties: `--all -m <machine>` kopieert elke grand-repository op de machine (`--include-forks` voegt de forks toe), `--bwlimit <rate>` begrenst de bandbreedte (`100Mbps`, `12.5M`), `--checkpoint` bevriest eerst de repository, `--retries <n>` stelt het aantal nieuwe pogingen na een netwerkfout in (standaard 3), `--skip-verify` slaat de sha256-vergelijking over en `--skip-space-check` waarschuwt in plaats van te weigeren wanneer de vrije ruimte mogelijk te klein is.

### Onderbroken uitvoeringen

Het statusbestand bevat `status`, dat op `incomplete` (niet bruikbaar) blijft tot een uitvoering is geverifieerd. Voer na een onderbreking dezelfde opdracht opnieuw uit. Alleen de verschillen worden verzonden, en de opdracht eindigt met exitcode 0 zodra de status `complete` is.

### Vereisten en schijven

Voor de overdracht is lokaal rsync 3.1.3 of nieuwer nodig; er is geen terugval op SFTP. Voer op macOS `brew install rsync` uit, omdat de meegeleverde openrsync dit niet kan. Installeer op Windows MSYS2 met rsync, of gebruik de desktopapp. FAT32 kan geen bestand groter dan 4 GiB bevatten, en de uitvoering wordt dan geweigerd. exFAT zonder ondersteuning voor sparse-bestanden slaat de volledige schijnbare grootte op.

## Downloaden uit de back-upopslag

```bash
export REDIACC_TOKEN=<api-token>
rdc backup download mail --store --to /mnt/usb
rdc backup download mail --store --to /mnt/usb --at 2026-10-01T00:00:00Z
```

`--store` bouwt de image opnieuw op uit de chunkopslag, zonder dat er een machine bij betrokken is. U geeft precies één repositorynaam op. De bovenstaande opties voor downloaden van een machine werken hier niet, omdat het ophalen uit de opslag elke chunk verifieert en zelf hervat.

- **Token.** `REDIACC_TOKEN` heeft de rechten `backup:read` en `backup:restore` nodig. Een CLI-login heeft nooit `backup:restore`, dus maak het token als eigenaar of beheerder van de organisatie aan op de pagina API-tokens van het portaal, voor een team.
- **Snapshot.** De nieuwste van de genoemde repository wordt opgehaald. Een fork heeft eigen snapshots, dus geef die op als `name:tag`. Met `--at <time|snapshot>` kiest u een andere, en met `--from <storeId>` leest u uit één met naam genoemde [opslag](/nl/docs/backup-destinations).
- **Script.** Als back-ups van de repository van twee machines komen en `rdc` niet kan bepalen welke bedoeld is, wordt een script geweigerd. Geef de machine eenmaal op, als `mail@<machine>`, en dezelfde opdracht werkt elke nacht. Staat een machine niet in de configuratie, dan toont de melding een code die u in plaats van de naam gebruikt.
- **Hervatten.** Bij een onderbroken download blijft de gedeeltelijke kopie bewaard, en dezelfde opdracht gaat verder.

De image wordt geschreven naar `<dir>/<name>.<tag>.<snapshot>.img`. `<snapshot>` bestaat uit de UTC-tijd en het korte id van de snapshot, zodat elke snapshot een eigen bestand houdt en de ene download nooit een andere wijzigt. Buiten Linux blijft de image versleuteld en kan hij niet lokaal worden geopend. Stuur hem dus met `rdc backup upload` naar een Linux-machine.

Om minder te verzenden en ruimte te besparen, zet `--update <file>` een oudere image in dezelfde map om in de opgehaalde snapshot. De oudere image bestaat daarna niet meer, en de uitvoer noemt beide snapshots.

## Een kopie terug uploaden

```bash
rdc backup upload /mnt/usb/prod/mail.latest.20261001T030000Z.img --to prod --as mail-copy --up
```

`rdc backup upload` stuurt een gedownloade image naar een machine en registreert die als een nieuwe repository. De overdracht wordt na een onderbreking hervat, en de machine controleert de sha256 en bevestigt dat de image een geldige versleutelde repository is voordat hij wordt geplaatst. Het statusbestand naast de image levert de schijfsleutel. Als dat bestand verloren is, noemt `--from-repo <name>` de repository die de schijfsleutel levert. Andere opties: `--as <name>` geeft de repository een naam, `--datastore <name>` kiest de datastore, `--up` start de repository, `--bwlimit` en `--retries` werken als bij downloaden en `--skip-verify` slaat de sha256-vergelijking over.

Een geüploade image bevat de eigen gegevens van de klant die terugkomen. De eerste licentie ervan wacht nooit op het aantal machines, ook niet wanneer de repository dagen later of vanaf een andere computer met dezelfde configuratie start. Als het account de repository niet kent waarvan de image is gekopieerd, telt de licentie als nieuw werk, en `rdc` meldt dat vóór de overdracht. Een oudere `rdc` die de configuratie vóór die eerste licentie wijzigt, laat de herkomst weg, en de licentie telt dan als nieuw werk: werk eerst elke `rdc` bij die de configuratie gebruikt.

## Achtergebleven overdrachtssnapshots

Een overdracht die hard wordt afgebroken, kan haar snapshot achterlaten. `rdc machine prune <machine>` verwijdert die (`--dry-run` toont eerst een lijst).

## Gerelateerd

- [Back-up en herstel](/nl/docs/backup-restore)
- [Kopieën van machine naar machine](/nl/docs/backup-restore-machine-copy)
- [Opschonen](/nl/docs/pruning)
