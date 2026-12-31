---
title: "Geplande back-ups"
description: "Definieer back-upstrategieën met een naam, koppel ze aan machines, rol ze uit als planningen op de machine en voer back-ups uit, bekijk of annuleer ze."
category: "Guides"
tags:
  - backup
  - storage
subcategory: data-protection
order: 7.7
language: nl
sourceHash: "936f111711ac67ed"
---

# Geplande back-ups

Een strategie is een planning met een naam, een back-upmodus, een optionele bandbreedtelimiet, repositoryfilters en een bewaarbeleid. Strategieën worden aan machines gekoppeld, en een deployment zet de gekoppelde strategieën om in geplande timers op de machine.

Een veelgebruikte opzet is een hot strategie per uur voor elke originele repository, plus een wekelijkse koude strategie voor repository's die [applicatieconsistente snapshots](/nl/docs/backup-restore-cold) nodig hebben. Gedeelde cellen worden één keer opgeslagen.

## Een strategie definiëren

```bash
rdc backup strategy set hourly-hot --destination hosted --cron "0 * * * *" --mode hot --bwlimit 20M --enable
rdc backup strategy set weekly-cold --destination hosted --cron "15 3 * * 0" --mode cold --include orders,mail --enable
```

| Optie | Effect |
|--------|--------|
| `--destination <name>` | Een label voor de bestemming. Voeg `--target <storeId>` toe om een opslag te kiezen, zie [Back-upbestemmingen](/nl/docs/backup-destinations) |
| `--cron <expression>` | Planning, zoals `"0 2 * * *"` |
| `--mode <hot\|cold>` | Back-upmodus |
| `--bwlimit`, `--read-bwlimit`, `--cpu-limit` | Limieten voor upload, schijflezen en CPU. `none` wist de laatste twee |
| `--include <repos>`, `--exclude <repos>` | Filters, gescheiden door komma's. Als u er een instelt, wordt de andere gewist, en `none` wist een filter |
| `--include-forks`, `--no-include-forks` | Ook een back-up maken van de forks van elke repository die de strategie omvat. Standaard uit |
| `--retention <spec>` | Bijvoorbeeld `last=7,daily=7,weekly=4,monthly=6`. `none` verwijdert het. Zie [Een beleid vastleggen](/nl/docs/backup-restore-retention#declare-a-policy) voor de apps waarvoor het geldt |
| `--rpo`, `--repo-rpo`, `--repo-cell-size` | Zie [Back-ups van het kritieke niveau](/nl/docs/backup-restore-critical) |
| `--enable`, `--disable` | De strategie in- of uitschakelen |

Onbekende namen worden geweigerd wanneer de strategie wordt opgeslagen.

Toon en bekijk strategieën met `rdc backup strategy list` en `rdc backup strategy show <name>`. Verwijder ze met `rdc backup strategy remove <name>`, voeg `--unbind` toe om ze van elke machine te halen, of `--destination <name>` om slechts één bestemming te verwijderen.

## Originelen en forks

Een strategie maakt back-ups van originelen. Een fork is een kopie om in te werken, dus een back-up ervan is optioneel. Zonder `--include` omvat een strategie alles op de datastore behalve de forks die in de configuratie zijn vastgelegd. Een repository die de configuratie niet kent, blijft inbegrepen.

| Back-up van | Gebruik |
|------------|-----|
| Eén origineel | `--include orders` |
| Eén fork | `--include orders:test` |
| Een origineel en zijn forks | `--include 'orders:*'` |
| Alle forks | `--include-forks` |

`--include` beperkt een strategie tot de namen die erin staan. Wilt u één fork toevoegen aan een strategie die alles omvat, geef de fork dan een doel met `--repo-rpo orders:test=24h`, of gebruik een tweede strategie. `--exclude orders` laat het origineel weg, en `--exclude 'orders:*'` ook de forks ervan.

Als u met rdc op een computer een fork maakt, verwijdert of promoveert, wordt de uitgerolde planning bijgewerkt. Ze blijft zoals ze is na een opdracht die via de gehoste dienst liep, terwijl er een back-up loopt, en als de timers geen accountserver noemen. rdc meldt dat dan, en `rdc backup schedule -m server-1` werkt de planning bij. Na een promotie behoudt het origineel zijn back-ups, nu met de gepromoveerde gegevens.

Als in de configuratie het origineel wordt verwijderd of een fork een andere naam krijgt, kan de fork een origineel worden dat de timers nog steeds weglaten. `rdc backup status` noemt zo'n app en eindigt met exitcode 1.

Een planning die met rdc 4.0.1 is uitgerold, maakt ook back-ups van forks. Voer na de update één keer `rdc backup schedule -m server-1` uit, met de configuratie waarmee de planning is uitgerold. De opdracht toont eerst de originelen die blijven en de forks die worden weggelaten, en `--dry-run` toont hetzelfde zonder iets te wijzigen. Forks waarvan tot dan toe een back-up werd gemaakt, worden met hun id's in een waarschuwing genoemd, omdat een andere configuratie een ervan als origineel kan hebben. Al opgeslagen snapshots worden niet verwijderd.

Werk rdc bij op elke computer die de configuratie deelt voordat u `--include-forks` gebruikt: rdc 4.0.1 laat die instelling vallen wanneer het de configuratie opslaat.

## Koppelen en uitrollen

Een strategie die aan geen machine is gekoppeld, wordt nooit uitgerold. Koppelen wijzigt alleen de lokale configuratie, dus de machine blijft onaangeraakt tot een deployment.

1. Koppel: `rdc backup strategy bind hourly-hot --machine server-1`. Ongedaan maken doet u met `unbind`.
2. Bekijk het voorbeeld: `rdc backup schedule -m server-1 --dry-run`. Het toont elke strategie als `created`, `updated`, `unchanged` of `removed`.
3. Rol uit: `rdc backup schedule -m server-1`. Voer dit opnieuw uit na elke wijziging van een strategie of koppeling. Nadat de laatste strategie is uitgeschakeld of ontkoppeld, verwijdert de opdracht de timers van de machine. Zolang u de opdracht niet uitvoert, blijven ze lopen. De opdracht vraagt eerst om bevestiging, omdat dit elke geplande back-up daar stopt en timers van een andere configuratie er hetzelfde uit kunnen zien. Een script bevestigt dit met `--adopt-origin`.

De deployment raakt alleen planningen waarvan de inhoud is gewijzigd, dus een herhaling doet niets. Als er een back-up draait voor een strategie die gaat veranderen, stopt de deployment met de hint om die back-up te annuleren of `--force` mee te geven. Met `--force` wordt de wijziging bij de volgende tik toegepast, zonder de lopende uitvoering af te breken. `--reset-failed` wist na een geslaagde deployment de registratie op de machine van eerder mislukte uitvoeringen. Deze optie staat standaard uit, zodat eerdere mislukkingen zichtbaar blijven voor de waarschuwingen.

De uitrol vergelijkt de nieuwe timers met die op de machine. Elk origineel waarvan minder vaak een back-up zou worden gemaakt, wordt genoemd, met het langste interval of het aantal back-ups per week, ervoor en erna. Meerdere back-ups binnen een uur tellen als één. Een mens krijgt dit te horen en de uitrol gaat door, maar een AI-agent wordt geweigerd. Een tijd die op de machine zelf is ingesteld met `systemctl edit`, blijft van kracht en wordt niet vergeleken.


## Uitvoeren, bekijken en annuleren

```bash
rdc backup run weekly-cold -m server-1
rdc backup status -m server-1
rdc backup cancel weekly-cold -m server-1
```

`run` start nu een back-up, ook als er geen timers zijn uitgerold. `status` toont de timers, recente resultaten en één rij per bestemming, en noemt elke repository waarvan de eigen back-up is gestopt. Een fork die onder geen enkele planning valt, wordt als optioneel vermeld en geldt niet als bevinding. Laat de naam van de strategie weg om de opdracht voor alle strategieën uit te voeren.

## Grote repository's uit frequente strategieën houden

Een grote repository die volledig opnieuw kan worden opgebouwd, of een repository waarvan de back-up langer dan het interval zou duren, hoort via `--include` in een wekelijkse strategie, omdat elke timer die tijdens een te lange uitvoering afgaat, vervalt ([Koude snapshots](/nl/docs/backup-restore-cold)). Alleen van de ruwe bronbestanden een back-up maken is vaak genoeg.

## Ruimte in de pool en onderbrekingen

Elke uitvoering werkt vanuit een momentopname van de datastore, zodat de gegevens consistent zijn terwijl repository's blijven schrijven. Tot de uitvoering eindigt, houdt die snapshot gedeelde blokken vast, waardoor verwijderingen en [trims](/nl/docs/repositories-storage#reclaim-space-with-trim) minder ruimte vrijmaken. Het [rapport over de opslaggezondheid](/nl/docs/monitoring#storage-health) toont hoeveel er vastgehouden wordt. Een stop of herstart breekt de overdracht af, en de volgende uitvoering gaat verder vanaf de cellen die al zijn opgeslagen.

## Gerelateerd

- [Back-up en herstel](/nl/docs/backup-restore)
- [Back-upbestemmingen](/nl/docs/backup-destinations)
- [Bewaarbeleid en opslag](/nl/docs/backup-restore-retention)
