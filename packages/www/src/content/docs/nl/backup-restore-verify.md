---
title: "Back-ups verifiëren en repareren"
description: "Controleer of snapshots te herstellen zijn, bewijs de schijfsleutel, repareer beschadigde chunks, red wat er nog is en lees meldingen over fouten."
category: "Guides"
tags:
  - backup
  - storage
subcategory: data-protection
order: 7.5
language: nl
sourceHash: "c85e91efbd4a61a6"
---

# Back-ups verifiëren en repareren

Een snapshot die is geüpload, is nog geen snapshot die te herstellen is. Elke snapshot heeft een verificatiestatus, en de controles hieronder veranderen die.

| Status | Ingesteld door | Bewijst |
|-------|--------|--------|
| `unverified` | Elke nieuwe snapshot | Nog niets |
| `verified` | De steekproef na een uitvoering, `--deep` of een foutloze `--store`-controle | Het anker of de opgeslagen chunks komen overeen met hun hashes |
| `proven` | `rdc backup check` of `--restore-test` | De schijfsleutel opent echte inhoud |
| `failed` | Elke controle die een probleem vond | Vertrouw er niet op |

Een snapshot met `failed` houdt die status totdat een controle die dezelfde gegevens heeft gelezen, slaagt. Het bewaarbeleid bewaart ook de nieuwste `verified` en de nieuwste `proven` snapshot van elke stroom, en het verwijderen van een van beide wordt geweigerd.

## Een controle uitvoeren

```bash
rdc backup verify my-app --deep
rdc backup verify my-app --store
rdc backup verify my-app --restore-test
rdc backup check my-app
```

- `--deep` berekent op de machine de hash van elke cel opnieuw.
- `--store` laat de server de hash van elke opgeslagen chunk opnieuw berekenen en elke ontbrekende of beschadigde chunk noemen. De controle omvat de repository met haar forks en haar kopieën op andere machines, omdat ze chunks delen.
- `--restore-test` herstelt de snapshot van het anker uit de opslag onder een tijdelijke naam, vergelijkt die en verwijdert de kopie. `--restore-to <machine>` voert dit elders uit wanneer de bron te weinig vrije ruimte heeft.
- `rdc backup check` neemt de nieuwste snapshot van deze repository die van haar machine komt, opent met de schijfsleutel de lijst ervan en herstelt één bestand naar een tijdelijke map. Controleer een fork als `name:tag`. `--path <file>` kiest het bestand. Een snapshot zonder opgeslagen lijst wordt niet `proven`.

De eerste drie kunnen niet worden gecombineerd. Geplande units hebben geen schijfsleutel, dus `check` en `--restore-test` voert u uit vanuit de CLI. Een `check` per maand en een `--restore-test` per kwartaal is een redelijke frequentie.

## Geplande verificatie

`rdc backup schedule` voegt na elke uitvoering een steekproef van willekeurige cellen toe en een dagelijkse timer die per keer één repository volledig verifieert, om de beurt tot alle zijn geweest. Het blok `verify` van een strategie stelt dit in.

## Bewijs het herstel op elke machine

Zolang u op een machine nooit een back-up heeft gemaakt en weer hersteld, heeft die machine geen back-up.

1. Voer `rdc backup snapshot my-app` uit.
2. Bevestig de snapshot met `rdc backup manifests my-app -o json`.
3. Voer `rdc backup restore my-app@server-1 -m server-1 --as my-app-drill --at <snapshot-id>` uit.
4. Vergelijk de kopie en voer daarna `rdc repo delete my-app-drill --yes` uit.

De live repository blijft ongemoeid. Laat een oudere back-upregeling draaien totdat dit is geslaagd.

## Repareren en redden

```bash
rdc backup repair my-app --dry-run
rdc backup repair my-app
rdc backup restore my-app@server-1 -m server-1 --at <snapshot-id> --as my-app-salvage --salvage
```

`repair` laat de server elk beschadigd object opnieuw lezen, verwijdert het alleen als het nog steeds fout is en uploadt de cel opnieuw vanaf het anker van de machine. De opdracht weigert zolang een back-up de lijn vasthoudt, markeert de getroffen snapshots als `failed` en eindigt met een foutcode als in het anker een chunk ontbreekt. `--dry-run` wijzigt niets.

`--salvage` is voor snapshots die niet te repareren zijn. Het herstelt alleen onder een nieuwe naam, schrijft slechte cellen als gaten, noemt ze per bytebereik en eindigt met een foutcode en `restored-damaged`. Een gat in de versleutelingsheader van de repository zorgt dat de image niet meer te openen is, maar een enkel bestand dat niet bij een slechte cel ligt, herstelt u nog met `--path`.

## Sleutels voor de lijsten

De lijsten van snapshots zijn verzegeld met een openbare sleutel die de CLI installeert wanneer de planning wordt uitgerold. `rdc backup toc-key sync my-app --dry-run` controleert die, en `--replace` vervangt een afwijkende sleutel. Een snapshot zonder lijst is nog steeds in zijn geheel te herstellen.

## Meldingen over fouten

Een mislukte snapshot of verificatie, of een stroom die niet meer rapporteert, komt bij het account binnen als één dagelijkse samenvattingsmail per abonnement. U regelt dit met de voorkeur Toestand van back-ups op de pagina Meldingen in het portaal. `rdc machine health` toont een mislukte verificatie en eindigt met een foutcode. Doelen voegen eigen meldingen toe, zie [Back-ups van het kritieke niveau](/nl/docs/backup-restore-critical).

## Gerelateerd

- [Back-up en herstel](/nl/docs/backup-restore)
- [Back-upsnapshots](/nl/docs/backup-restore-snapshots)
