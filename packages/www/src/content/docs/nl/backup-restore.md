---
title: "Back-up en herstel"
description: "Maak snapshots van versleutelde repository's in chunkopslag, waarbij alleen gewijzigde cellen worden geüpload en elke snapshot rechtstreeks wordt hersteld, of bewaar een kopie op een andere machine."
category: "Guides"
tags:
  - backup
  - storage
subcategory: data-protection
order: 7
language: nl
sourceHash: "0d2da61a5cca09fd"
---

# Back-up en herstel

Rediacc maakt back-ups van versleutelde repository's en herstelt ze op dezelfde of een andere machine. Wat de machine verlaat, is versleutelde tekst, en voor het herstel is de schijfsleutel van de repository uit de configuratie nodig.

Er zijn twee onafhankelijke wegen. Een back-up via de ene weg is geen back-up via de andere.

| Weg | Opdracht | Gebruik |
|------|---------|-----|
| Snapshots in chunkopslag | `rdc backup snapshot` | Een geschiedenis om naar terug te gaan. De hoofdweg |
| Een kopie op een andere machine | `rdc repo push`, `rdc repo pull` | De huidige toestand op hardware die u zelf beheert. Geen cloudaccount |

## Een snapshot maken

```bash
rdc backup snapshot my-app
rdc backup manifests my-app
rdc backup usage
```

De eerste uitvoering uploadt elke geschreven cel. Latere uitvoeringen uploaden alleen cellen die de opslag nog niet heeft, en elke snapshot wordt rechtstreeks hersteld, zonder keten van incrementele back-ups. Snapshots hebben een accountserver nodig die de machine kan bereiken en een repository met licentie. Ontbreekt een van beide, dan wordt de opdracht geweigerd, ook met `--dry-run`. Zie [Snapshots](/nl/docs/backup-restore-snapshots).

## Herstellen

`rdc backup restore` maakt van een back-up een werkende repository. Het is dezelfde opdracht voor chunkopslag en voor een kopie die een push op een machine heeft achtergelaten.

**De eerste regel van herstel:** werk nooit op de enige kopie van een klant. Maak eerst een kopie en herstel op een nieuwe plek.

```bash
rdc backup restore my-app@server-1 -m server-1 --as my-app-yesterday --at <snapshot-id> --up
rdc backup restore my-app@server-1 --as my-app --machine server-1 --up
```

1. Toon de volledige snapshot-id's met `rdc backup manifests my-app -o json`; de tabel toont een korte vorm. De lijst bevat ook de snapshots van forks van de repository en van machines waarop de repository eerder stond, elk met repository en machine.
2. Kies het moment met `--at`, dat een snapshot-id of een tijd volgens RFC 3339 aanneemt. Bij een tijd wordt de nieuwste snapshot van deze repository van deze machine op of vóór dat moment gekozen. Is er geen eerdere snapshot, dan wordt de tijd geweigerd. Voordat het herstel iets leest, meldt het van welke repository, machine en tijd de snapshot is. Is de snapshot van een andere repository, zoals een fork, dan vraagt het eerst om bevestiging, en zonder terminal stopt het.
3. Geef het resultaat een naam met `--as`. Een herstel onder een nieuwe naam overschrijft niets, en een naam die al bestaat, wordt geweigerd.
4. Voeg `--up` toe om de repository na de overdracht te deployen.

Voordat er iets wordt geplaatst, probeert het herstel de samengestelde image te openen met de schijfsleutel uit de configuratie. Bij een fout wordt niets geplaatst en blijft de download klaarstaan voor een nieuwe poging. `--allow-unopenable` plaatst een image van vóór een wijziging van de schijfsleutel.

Geheimen die in Rediacc zijn opgeslagen, komen niet terug met een herstel: laat `--up` weg, stel ze opnieuw in met `rdc repo secret set <repo> --key <KEY> --value - --current ""` en start daarna de repository met `rdc repo up <repo>`. Zie [Repositorygeheimen](/nl/docs/repositories-secrets).

| Optie | Effect |
|------|--------|
| `--from <storeId>` | Eén genoemde opslag lezen, zonder terugval. Zie [Back-upbestemmingen](/nl/docs/backup-destinations) |
| `--any-stream` | Bij `--at` ook de back-ups van forks en andere machines tonen en vragen welke u wilt gebruiken. Zonder terminal stopt de opdracht na de lijst, en bij een snapshot-id bevestigt de optie dat een andere repository bedoeld is |
| `--path <file-or-dir>` | Alleen dat pad herstellen, met `--at` |
| `--to <dir>` | Bij `--path`: waar het moet worden geplaatst |
| `--no-seed` | Elke chunk uit de opslag ophalen, wat bewijst dat de opslag leesbaar is |
| `--salvage` | Doorgaan voorbij verloren chunks, met `--as`. Zie [Verifiëren en repareren](/nl/docs/backup-restore-verify) |

[Configuratieopslag](/nl/docs/config-storage) brengt de schijfsleutel terug op een nieuwe machine.

Een back-up gaat alleen open met de schijfsleutel van haar repository, en het account heeft die nooit in leesbare vorm. De schijfsleutel staat in de configuratie van het werkstation dat de repository heeft gemaakt.

- **Met configuratieopslag.** Voer `rdc auth login` uit, dan `rdc vault enable`, voeg de nieuwe machine toe en herstel. Een ontgrendelsleutel of de herstelcode opent de opslag.
- **Zonder die opslag.** Kopieer het configuratiebestand van het oude werkstation, of een back-up van dat bestand, naar de configuratiemap en geef het op met `--config <name>`. Is er geen kopie meer, dan kan niemand de back-ups openen. `rdc vault enable` voorkomt dit, mits het vóór het verlies is uitgevoerd.

## Bewaarbeleid

De server ruimt snapshots op volgens een bewaarbeleid per afstammingslijn van een repository. Stel er een in met `rdc backup retention set my-app --keep-daily 7 --keep-weekly 4`. De regels, voorbeelden en het uitgesteld verwijderen staan op [Bewaarbeleid en opslag](/nl/docs/backup-restore-retention).

## Gehoste back-upopslag

De pagina Opslag in het portaal, op `/account/backup-storage`, toont het gebruik van de gehoste back-up ten opzichte van de ruimte van het abonnement en de repository's die het gebruiken. Een machine met een gratis licentie heeft geen gehoste back-up. Boven de toegestane ruimte blijven bestaande back-ups bewaard en worden nieuwe uploads geblokkeerd totdat het gebruik daalt of het abonnement groter wordt.

## In dit onderdeel

- [Snapshots](/nl/docs/backup-restore-snapshots): werking, kosten en limieten.
- [Koude snapshots](/nl/docs/backup-restore-cold): uitvoeringen die consistent zijn voor de applicatie.
- [Kopieën van machine naar machine](/nl/docs/backup-restore-machine-copy): pushen, pullen en migreren.
- [Bewaarbeleid en opslag](/nl/docs/backup-restore-retention): beleid, uitgesteld verwijderen, gebruik.
- [Verifiëren en repareren](/nl/docs/backup-restore-verify): de controles, de schijfsleutel testen, gegevens redden.
- [Back-ups van het kritieke niveau](/nl/docs/backup-restore-critical): doelen, hooks, celgrootte.
- [Geplande back-ups](/nl/docs/backup-restore-schedules): strategieën en timers.

## Gerelateerd

- [Back-upbestemmingen](/nl/docs/backup-destinations)
- [Back-up downloaden](/nl/docs/backup-download)
- [Opschonen](/nl/docs/pruning)
