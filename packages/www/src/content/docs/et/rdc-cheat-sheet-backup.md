---
title: Varundamise spikker
description: "Kiirviide käskudele rdc backup, restore, retention, schedule ja migratsioon."
category: Guides
tags:
  - cli
  - backup
subcategory: cli-tools
order: 3.1
language: et
sourceHash: "5b16280c66b92352"
sourceCommit: "bbb25e931145d48e56ff90f5c1510e65aa8847a5"
---

# Varundamise spikker

Käsud hetktõmmiste, taastamiste, säilituse, ajakavade ja hoidlate masinatevahelise liigutamise jaoks. Hetktõmmised lähevad tükihoidlasse, mis vajab kontoserverit ja litsentsitud hoidlat. Käivita mis tahes käsk lipuga `--help`, et näha kõiki valikuid. Üldised käsud on lehel [RDC CLI petuleht](/et/docs/rdc-cheat-sheet).

## Hetktõmmised ja taastamine

| Käsk | Kirjeldus |
|---------|-------------|
| `rdc backup snapshot <repo>` | Lae üles hetktõmmis: esmalt täielik inventar, hiljem muutunud andmed |
| `rdc backup snapshot <repo> --dry-run` | Teata, mis üles laaditaks |
| `rdc backup manifests <repo> -o json` | Loetle salvestatud hetktõmmised koos hoidla ja masinaga |
| `rdc backup browse <repo>` | Loetle hoidla sisalduvad failid |
| `rdc backup verify <repo>` | Kontrolli varukoopiat tükihoidla vastu |
| `rdc backup usage` | Salvestatud baidid kvoodi vastu |
| `rdc backup restore <repo>@<machine> --as <name> --at <snapshot-id> -m <machine> --up` | Taasta hetktõmmis uue nime all ja käivita see |
| `rdc backup snapshots delete <repo> <snapshot-id>` | Kustuta üks hetktõmmis; järgmine prügikoristus vabastab selle andmed |

## Säilitus

| Käsk | Kirjeldus |
|---------|-------------|
| `rdc backup retention <repo>` | Näita hoidla põlvnemisliinile jõustatud poliitikat |
| `rdc backup retention preview <repo>` | Näita, mida järgmine pühkimine kustutaks |
| `rdc backup retention set <repo> --keep-daily 7` | Deklareeri poliitika; `--stream <id>` piirab selle ühe vooga |
| `rdc backup retention clear <repo>` | Eemalda poliitika, nii et iga hetktõmmis säilitatakse |

## Strateegiad ja ajakavad

Strateegia seob sihtkoha, ajakava ja režiimi. `backup schedule` juurutab seotud strateegiad masinasse taimeritena.

| Käsk | Kirjeldus |
|---------|-------------|
| `rdc backup strategy set <name> --destination <name> --cron <expr> --mode <mode> --enable` | Loo või uuenda strateegiat |
| `rdc backup strategy list`, `show <name>`, `remove <name>` | Uuri või kustuta strateegiaid |
| `rdc backup schedule -m <machine>` | Juuruta strateegiad; `--dry-run` näitab taimereid eelvaates |
| `rdc backup run [<name>] -m <machine>` | Käivita strateegiad kohe |
| `rdc backup status [<name>] -m <machine>` | Taimeri olek, hiljutised tulemused ja hoidlad, mille varukoopia on seiskunud |
| `rdc backup cancel [<name>] -m <machine>` | Tühista töötavad varukoopiad |

## Hoidlate liigutamine masinate vahel

| Käsk | Kirjeldus |
|---------|-------------|
| `rdc repo push <repo> --to <machine>` | Kopeeri teise masinasse varukoopia artefaktina |
| `rdc repo pull <repo>@<machine> --from <machine>` | Tõmba teisest masinast; `--up` käivitab selle |
| `rdc repo migrate <repo> --to <machine>` | Liiguta hoidla ja uuenda DNS |
| `--checkpoint` | Selles versioonis seda vastu ei võeta. Rakendus käivitub oma kettalt |
| `--provision <provider>` | Loo sihtkoht pilveteenuse pakkujas |
| `--bwlimit <limit>` | Piira ülekande ribalaiust, näiteks `10M` |
| `--skip-dns` | Käsul migrate: jäta DNS muutmata |

Pushitud koopia on varukoopia artefakt. Käivita see käsuga `rdc backup restore`.

## Seotud

- [Varundamine ja taastamine](/et/docs/backup-restore)
- [Varunduse sihtkohad](/et/docs/backup-destinations)
- [RDC CLI petuleht](/et/docs/rdc-cheat-sheet)
