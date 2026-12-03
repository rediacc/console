---
title: "Repositooriumid"
description: "Loo, haagi, loetle, hargne ja kustuta LUKS-iga krüptitud hoidlaid kaugmasinates."
category: "Guides"
tags:
  - repositories
  - security
subcategory: workloads
order: 4
language: et
sourceHash: "a55e02da7f8ec219"
sourceCommit: "6c39e8613a8277c7408560ddfe97dc92b0836fea"
---

# Repositooriumid

Hoidla on LUKS-iga krüptitud kettatõmmis kaugmasinas. Haagituna pakub see eraldatud failisüsteemi rakenduse andmetele, hostist eraldi pühendatud Dockeri deemoni ja privaatset loopback-IP-de vahemikku selle teenustele.

## Hoidla loomine

```bash
rdc repo create my-app -m server-1 --size 10G
```

`-m, --machine` ja `--size` (näiteks `5G` või `50G`) on nõutavad. Käsk prindib kolm genereeritud väärtust:

- **Hoidla GUID**: tuvastab masinas krüptitud tõmmise.
- **Mandaat**: salafraas, mis tõmmise avab. See hoitakse kohalikus CLI konfiguratsioonis ja seda masinas ei salvestata.
- **Võrgu ID**: valib hoidla loopback-alamvõrgu.

> **Salvesta mandaat turvaliselt.** Kaotatud mandaat tähendab, et andmeid ei saa taastada.

## Haakimine ja lahtihaakimine

Haakimine on osa juurutusest: `rdc repo up` dekrüptib ja haagib hoidla ning käivitab seejärel selle Rediaccfile'i. Eraldi haakimiskäsku pole.

```bash
rdc repo up my-app --no-start     # mount only, run no up() steps
rdc repo down my-app --unmount    # stop services, unmount, re-encrypt
```

`rdc repo down --checkpoint` loob CRIU kontrollpunkti konteineritest sildiga `rediacc.checkpoint=true` enne lahtihaakimist. Käivitamise ja peatamise kohta vaata [Teenused](/et/docs/services).

## Oleku kontroll ja loetlemine

```bash
rdc repo status my-app
rdc repo list -m server-1
```

Loend näitab veergu `Type`:

| Tüüp | Tähendus |
|---|---|
| `grand` | Ülemise taseme hoidla |
| `fork` | Teise hoidla kirjutamisel kopeeriv hargnemine |
| `unknown` | CLI ei suuda hoidlat klassifitseerida, tavaliselt katkenud toimingu jäägi |

Puhasta tundmatud kirjed käsuga [`rdc machine prune --prune-unknown`](/et/docs/pruning#phase-3---prune-unknown-surgical).

## Hargnemine

Hargnemine on uus hoidla oma GUID-i ja võrgu ID-ga, mis jagab lähtehoidla andmeid kirjutamisel kopeerimise kaudu. Hargnemine võtab igal suurusel umbes sama aja.

```bash
rdc repo fork my-app --tag staging         # creates my-app:staging
rdc repo fork my-app --tag staging --up    # fork, mount and start in one step
rdc repo fork my-app --tag scratch --up --no-wait
```

- Hargnemine jagab lähtehoidla mandaati ja kettaandmeid, failidesse salvestatud mandaadid kaasa arvatud. Vaata [Mida Rediacc ei eralda](/et/docs/ai-agents-safety#what-rediacc-does-not-isolate).
- Saladusi, GPU-lube ja õigusi ei kopeerita. Hargnemine algab ilma nendeta. Vaata [Saladused](/et/docs/repositories-secrets).
- `--no-wait` tagastab, kui konteinerid on käivitunud. Jälgi edenemist käsuga `rdc machine status <machine> --containers`.

Hargnemiste külmutamiseks, nimetamiseks ja liitmiseks git-sissekannete kombel vaata [Git-laadne hargnemine](/et/docs/repo-branching).

## Omandi parandamine

Töökohast üleslaaditud failid saabuvad kohaliku UID-ga. Sea need universaalkasutajale (UID 7111):

```bash
rdc repo admin ownership my-app
```

`--uid <uid>` seab teise omaniku. `--root-owned` annab juurele kuuluvad failid sellele omanikule, koos `--dry-run` eelvaateks ja `--undo` tagasivõtmiseks. [Migratsioonijuhend](/et/docs/migration) näitab, millal seda kasutada.

## Valideerimine ja malli rakendamine

```bash
rdc repo admin validate my-app
rdc repo admin template apply my-app --template my-template --file ./my-template.tar.gz
```

`validate` kontrollib failisüsteemi terviklikkust. `template list` näitab saadaolevaid malle.

## Kustutamine

```bash
rdc repo delete my-app
```

Kustutamine hävitab krüptitud tõmmise ja seda ei saa tagasi võtta. Hargnemise konfiguratsioonikirje arhiveeritakse ja selle saab taastada käsuga `rdc repo admin archive restore`. Grand-hoidla puhul arhiveerib `--archive-config` ka kirje. Lisa `--dry-run` eelvaateks või `--purge-backups`, et selle pilvevarukoopiad kohe kustutada, selle asemel et lasta neil aeguda.

## Seotud

- [Salvestus ja suuruse määramine](/et/docs/repositories-storage): suuruse muutmine, trim ja automaatne kasv
- [Ressursipiirangud](/et/docs/repositories-limits): mälu, CPU, I/O ja RAM-köide
- [Saladused](/et/docs/repositories-secrets): juurutusaja mandaadid
- [Hoidla liigutamine](/et/docs/repositories-migrate): reaalajas migratsioon ja puhastus
- [Teenused](/et/docs/services)
