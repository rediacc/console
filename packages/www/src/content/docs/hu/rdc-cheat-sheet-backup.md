---
title: Biztonsági mentési puskalap
description: "Gyors referencia az rdc biztonsági mentési, visszaállítási, megőrzési, ütemezési és átköltöztetési parancsaihoz."
category: Guides
tags:
  - cli
  - backup
subcategory: cli-tools
order: 3.1
cardGrid: true
language: hu
sourceHash: "22a622101e3c983b"
---

# Biztonsági mentési puskalap

Parancsok pillanatképekhez, visszaállításhoz, megőrzéshez, ütemezéshez és az adattárak gépek közötti áthelyezéséhez. A pillanatképek a darabtárba (chunk store) kerülnek, amelyhez fiókkiszolgáló és licencelt adattár szükséges. Bármely parancsot a `--help` kapcsolóval futtatva megkapja az összes lehetőséget. Az általános parancsok az [RDC CLI puskalapon](/hu/docs/rdc-cheat-sheet) találhatók.

## Pillanatképek és visszaállítás

| Parancs | Leírás |
|---------|-------------|
| `rdc backup snapshot <repo>` | Pillanatkép feltöltése: először a teljes leltár, utána a megváltozott adatok |
| `rdc backup snapshot <repo> --dry-run` | Jelentés arról, mi kerülne feltöltésre |
| `rdc backup manifests <repo> -o json` | A tárolt pillanatképek listázása az adattárukkal és gépükkel |
| `rdc backup browse <repo>` | Az adattárban lévő fájlok listázása |
| `rdc backup verify <repo>` | A biztonsági mentés ellenőrzése a darabtárral szemben |
| `rdc backup usage` | Tárolt bájtok a kvótához képest |
| `rdc backup restore <repo>@<machine> --as <name> --at <snapshot-id> -m <machine> --up` | Pillanatkép visszaállítása új néven és elindítása |
| `rdc backup snapshots delete <repo> <snapshot-id>` | Egy pillanatkép törlése; a következő szemétgyűjtés felszabadítja az adatait |

## Megőrzés

| Parancs | Leírás |
|---------|-------------|
| `rdc backup retention <repo>` | Az adattár leszármazási vonalára érvényes irányelv megjelenítése |
| `rdc backup retention preview <repo>` | Megmutatja, mit törölne a következő takarítás |
| `rdc backup retention set <repo> --keep-daily 7` | Irányelv megadása; a `--stream <id>` egyetlen folyamra korlátozza |
| `rdc backup retention clear <repo>` | Az irányelv eltávolítása, így minden pillanatkép megmarad |

## Stratégiák és ütemezések

A stratégia egy célhelyet, egy ütemezést és egy módot köt össze. A `backup schedule` a kötött stratégiákat időzítőként telepíti a gépre.

| Parancs | Leírás |
|---------|-------------|
| `rdc backup strategy set <name> --destination <name> --cron <expr> --mode <mode> --enable` | Stratégia létrehozása vagy módosítása |
| `rdc backup strategy list`, `show <name>`, `remove <name>` | Stratégiák megtekintése vagy törlése |
| `rdc backup schedule -m <machine>` | Stratégiák telepítése; a `--dry-run` előnézetet ad az időzítőkről |
| `rdc backup run [<name>] -m <machine>` | Stratégiák futtatása azonnal |
| `rdc backup status [<name>] -m <machine>` | Az időzítők állapota, a legutóbbi eredmények és a leállt mentésű adattárak |
| `rdc backup cancel [<name>] -m <machine>` | Futó biztonsági mentések megszakítása |

## Adattárak áthelyezése gépek között

| Parancs | Leírás |
|---------|-------------|
| `rdc repo push <repo> --to <machine>` | Másolás másik gépre mentési artefaktumként |
| `rdc repo pull <repo>@<machine> --from <machine>` | Lekérés másik gépről; az `--up` elindítja |
| `rdc repo migrate <repo> --to <machine>` | Adattár áthelyezése és a DNS frissítése |
| `--checkpoint` | Push, pull vagy migrate esetén: a folyamatok memóriaállapotának megőrzése |
| `--provision <provider>` | A célgép létrehozása felhőszolgáltatónál |
| `--bwlimit <limit>` | Az átviteli sávszélesség korlátozása, például `10M` |
| `--skip-dns` | Migrate esetén: a DNS változatlan marad |

Az átküldött másolat mentési artefaktum. Az `rdc backup restore` paranccsal indíthatja el.

## Kapcsolódó oldalak

- [Biztonsági mentés és visszaállítás](/hu/docs/backup-restore)
- [Mentési célhelyek](/hu/docs/backup-destinations)
- [RDC CLI puskalap](/hu/docs/rdc-cheat-sheet)
