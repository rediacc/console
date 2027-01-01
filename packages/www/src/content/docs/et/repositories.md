---
title: "Repositooriumid"
description: "Loo, haagi, loetle, hargne ja kustuta krüptitud hoidlaid kaugmasinates."
category: "Guides"
tags:
  - repositories
  - security
subcategory: workloads
order: 4
language: et
sourceHash: "94cbfa44c159155a"
sourceCommit: "f76712c379583efb3f7cb266bd190d4ee5221a65"
---

# Repositooriumid

Hoidla on krüptitud, eraldatud üksus kaugmasinas, millel on oma võti, mida hoitakse kliendi konfiguratsioonis. Haagituna pakub see eraldatud failisüsteemi rakenduse andmetele, hostist eraldi pühendatud Dockeri deemoni ja privaatset võrguvahemikku, kus igal teenusel on oma aadress.

## Hoidla loomine

```bash
rdc repo create my-app -m server-1 --size 10G
```

`-m, --machine` ja `--size` (näiteks `5G` või `50G`) on nõutavad. Käsk genereerib hoidla väärtused, sealhulgas:

- **Hoidla GUID**: tuvastab hoidla masinas.
- **Kettavõti**: salafraas, mis avab hoidla ketta ja selle varukoopiad. Seda hoitakse kliendi konfiguratsioonis väljal `credential` ja masinas seda ei salvestata.

> **Salvesta kettavõti turvaliselt.** Kaotatud kettavõti tähendab, et andmeid ei saa taastada.

## Haakimine ja lahtihaakimine

Haakimine on osa juurutusest: `rdc repo up` dekrüptib ja haagib hoidla ning käivitab seejärel selle Rediaccfile'i. Eraldi haakimiskäsku pole.

```bash
rdc repo up my-app --no-start     # mount only, run no up() steps
rdc repo down my-app --unmount    # stop services, unmount, re-encrypt
```

Selles versioonis valikut `--checkpoint` vastu ei võeta. Rakendus käivitub oma kettalt. Käivitamise ja peatamise kohta vaata [Teenused](/et/docs/services).

## Oleku kontroll ja loetlemine

```bash
rdc repo status my-app
rdc repo list -m server-1
```

Loend näitab veergu `Type`:

| Tüüp | Tähendus |
|---|---|
| `grand` | Ülemise taseme hoidla |
| `fork` | Teise hoidla hargnemine |
| `unknown` | CLI ei suuda hoidlat klassifitseerida, tavaliselt katkenud toimingu jäägi |

Puhasta tundmatud kirjed käsuga [`rdc machine prune --prune-unknown`](/et/docs/pruning#delete-unknown-images-with---prune-unknown).

## Hargnemine

Hargnemine on uus, iseseisev hoidla oma GUID-i ja oma võrguvahemikuga. See jagab muutmata andmeid lähtehoidlaga, nii et see on valmis sekunditega olenemata suurusest ja võtab lisaketta ruumi ainult siis, kui see muutub.

```bash
rdc repo fork my-app --tag staging         # creates my-app:staging
rdc repo fork my-app --tag staging --up    # fork, mount and start in one step
rdc repo fork my-app --tag staging --to server-1 --up    # the same on another machine
rdc repo fork my-app --tag scratch --up --no-wait
```

- Hargnemine algab lähtehoidla kettavõtme ja andmetega, failidesse salvestatud mandaadid kaasa arvatud. Vaata [Mida Rediacc ei eralda](/et/docs/ai-agents-safety#what-rediacc-does-not-isolate).
- Saladusi, GPU-lube ja õigusi ei kopeerita. Hargnemine algab ilma nendeta. Vaata [Saladused](/et/docs/repositories-secrets).
- `--no-wait` tagastab, kui konteinerid on käivitunud. Jälgi edenemist käsuga `rdc machine status <machine> --containers`.

Hargnemiste külmutamiseks, nimetamiseks ja liitmiseks git-sissekannete kombel vaata [Git-laadne hargnemine](/et/docs/repo-branching).

## Omandi parandamine

Töökohast üleslaaditud failid säilitavad kohaliku kasutaja omandi. Anna need universaalsele kasutajale `rediacc`:

```bash
rdc repo admin ownership my-app
```

`--uid <uid>` seab teise omaniku. `--root-owned` annab juurele kuuluvad failid sellele omanikule, koos `--dry-run` eelvaateks ja `--undo` tagasivõtmiseks. [Migratsioonijuhend](/et/docs/migration) näitab, millal seda kasutada.

## Valideerimine ja malli rakendamine

```bash
rdc repo admin validate my-app
rdc repo admin template apply my-app --template my-template --file ./my-template.json
```

`validate` kontrollib failisüsteemi terviklikkust. `template list` näitab saadaolevaid malle.

## Kustutamine

```bash
rdc repo delete my-app
```

Rakendus peatatakse ja selle masin hoiab ketast vähemalt 7 päeva. Selle ajani saab rakenduse tagasi koos andmete, saladuste ja pilvevarukoopiatega:

```bash
rdc repo deleted list
rdc repo undelete my-app
```

Hargnemine kustutatakse kohe ja selle andmeid ei saa tagasi tuua. Inimene saab ka rakenduse kohe kustutada, lipuga `--now` terminalis. AI agent ei saa.

Lisa `--dry-run` eelvaateks. Koos lipuga `--now` lisa `--purge-backups`, et selle pilvevarukoopiad kustutataks pärast [kustutamise viivitust](/et/docs/backup-restore-retention#delayed-destruction) (vaikimisi 7 päeva), selle asemel et lasta neil aeguda.

## Seotud

- [Salvestus ja suuruse määramine](/et/docs/repositories-storage): suuruse muutmine, trim ja automaatne kasv
- [Ressursipiirangud](/et/docs/repositories-limits): mälu, CPU, I/O ja RAM-köide
- [Saladused](/et/docs/repositories-secrets): juurutusaja mandaadid
- [Hoidla liigutamine](/et/docs/repositories-migrate): liigutamise käik ja puhastus
- [Teenused](/et/docs/services)
