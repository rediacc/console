---
title: "Kopier mellem maskiner"
description: "Send et repository til en anden maskine, hent det tilbage, se hvad et push efterlod, og migrer et repository mellem maskiner."
category: "Guides"
tags:
  - backup
  - storage
subcategory: data-protection
order: 7.3
language: da
sourceHash: "5dd0a8dd9f858783"
---

# Kopier mellem maskiner

`rdc repo push` og `rdc repo pull` kopierer et krypteret repository mellem to maskiner, der allerede findes i konfigurationen, over SSH. Selve kopieringen involverer ingen kontoserver og intet cloudlager. Begge kommandoer kræver en gyldig repository-licens, og en Free-licens er nok ([Hvad hver handling kræver](/da/docs/subscription-licensing-operations)). Til historik på bestemte tidspunkter skal du bruge [snapshots](/da/docs/backup-restore-snapshots) i stedet.

Hver kommando virker på ét repository, angivet ved ref (`name`, `name:tag` eller `name@machine`). Der findes ingen variant, der tager alle repositories på én gang.

## Push

```bash
rdc repo push my-app --to server-1
```

Imaget kopieres med samme GUID, så det er en sikkerhedskopi eller en migrering, ikke en fork. Vil du have en uafhængig kopi, så kør først `rdc repo fork`, og push forken. Det første push overfører hele imaget. Senere pushes sender kun ændrede blokke mod et bevaret basisimage, uden flag. Kopien lander som et backupartefakt, ikke som et kørende repository. Gør den til et repository med:

```bash
rdc backup restore my-app@server-1 --as my-app --machine server-1 --up
```

| Valgmulighed | Virkning |
|--------|--------|
| `--to <remote>`, `--to-machine <machine>` | Destination. Navnet på et lager afvises |
| `--provision <provider>` | Opret målet via en cloududbyder, hvis det mangler |
| `--checkpoint` | Accepteres ikke i denne version. Appen starter fra sin disk |
| `--force` | Overskriv en eksisterende sikkerhedskopi |
| `--bwlimit <limit>` | Loft for overførslen, for eksempel `10M` |
| `--delta-base <guid>`, `--strategy <auto\|physical\|shared>` | Vælg basisimaget eller strategien for blokdelta udtrykkeligt |

## Pull

```bash
rdc repo pull my-app --from server-1 --up
```

1. Afmontér repositoryet, hvis det er monteret. Pull nægter at overskrive et monteret repository, undtagen mappebaserede.
2. Kør pull. `--from-machine`, `--force`, `--bwlimit`, `--delta-base` og `--strategy` svarer til push.
3. Angiv `--up` for at montere og udrulle i samme kommando, eller kør `rdc repo up` bagefter.

## Se, hvad et push efterlod

```bash
rdc repo list --machine server-1
```

Kopien vises under sit eget navn. En anden række med en rå GUID er den bevarede base, der gør det næste push inkrementelt. `rdc backup list --machine <machine>` læser kun mapperne `hot/` og `cold/` fra planlagte kørsler, så den viser ikke en pushet kopi.

## Migrer

```bash
rdc repo migrate my-app@server-1 --to server-2
```

Migreringen overfører i to faser: en hovedkopiering, mens repositoryet kører, og et kort stop til deltaet. Den flytter repositoryet, så kildeimagerne slettes bagefter. Angiv `--keep-source` for at beholde dem. Push lader kilden være urørt.

| Valgmulighed | Virkning |
|--------|--------|
| `--provision <provider>` | Opret målet via en udbyder som `hetzner` eller `linode` |
| `--checkpoint` | Accepteres ikke i denne version. Appen starter fra sin disk |
| `--skip-dns` | Spring opdatering af DNS-poster over |
| `--bwlimit`, `--delta-base`, `--strategy` | Som for push |

## Relateret

- [Sikkerhedskopiering og gendannelse](/da/docs/backup-restore)
- [Download af sikkerhedskopier](/da/docs/backup-download)
- [Repositories](/da/docs/repositories)
