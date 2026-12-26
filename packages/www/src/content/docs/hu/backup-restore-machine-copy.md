---
title: "Gépek közötti másolás"
description: "Küldjön adattárat másik gépre, kérje le onnan, nézze meg, mit hagyott ott a küldés, és költöztessen adattárat gépek között."
category: "Guides"
tags:
  - backup
  - storage
subcategory: data-protection
order: 7.3
language: hu
sourceHash: "5dd0a8dd9f858783"
---

# Gépek közötti másolás

Az `rdc repo push` és az `rdc repo pull` SSH-n keresztül másol titkosított adattárat két, a konfigurációban már szereplő gép között. A másolásban sem a fiókkiszolgáló, sem felhőtárhely nem vesz részt. Mindkét parancshoz érvényes adattárlicenc kell, a Free licenc is elegendő ([Mi kell az egyes műveletekhez](/hu/docs/subscription-licensing-operations)). Időpont szerinti előzményekhez inkább a [pillanatképeket](/hu/docs/backup-restore-snapshots) használja.

Mindegyik parancs egyetlen adattárra hat, amelyet hivatkozással címez meg (`name`, `name:tag` vagy `name@machine`). Nincs olyan formája, amely az összes adattárra vonatkozna.

## Küldés

```bash
rdc repo push my-app --to server-1
```

A lemezkép azonos GUID-dal másolódik, tehát ez biztonsági mentés vagy költöztetés, nem fork. Független másolathoz először futtassa az `rdc repo fork` parancsot, és a forkot küldje el. Az első küldés a teljes lemezképet viszi át. A későbbi küldések csak a megváltozott blokkokat küldik egy megtartott alaplemezképhez képest, kapcsolók nélkül. A másolat mentési artefaktumként érkezik meg, nem futó adattárként. Futó adattár így lesz belőle:

```bash
rdc backup restore my-app@server-1 --as my-app --machine server-1 --up
```

| Kapcsoló | Hatás |
|--------|--------|
| `--to <remote>`, `--to-machine <machine>` | Cél. A tárhelynevet a parancs elutasítja |
| `--provision <provider>` | A célgép létrehozása felhőszolgáltatón keresztül, ha hiányzik |
| `--checkpoint` | Ez a verzió nem fogadja el. Az alkalmazás a saját lemezéről indul |
| `--force` | Meglévő mentés felülírása |
| `--bwlimit <limit>` | Átviteli korlát, például `10M` |
| `--delta-base <guid>`, `--strategy <auto\|physical\|shared>` | Az alaplemezkép vagy a blokkszintű delta stratégia kifejezett megadása |

## Lekérés

```bash
rdc repo pull my-app --from server-1 --up
```

1. Ha az adattár csatolva van, válassza le. A lekérés nem írja felül a csatolt adattárat, a könyvtáralapúak kivételével.
2. Futtassa a lekérést. A `--from-machine`, a `--force`, a `--bwlimit`, a `--delta-base` és a `--strategy` ugyanúgy működik, mint a küldésnél.
3. Az `--up` kapcsolóval egy paranccsal csatolhatja és telepítheti, vagy futtassa utána az `rdc repo up` parancsot.

## Mit hagyott ott a küldés

```bash
rdc repo list --machine server-1
```

A másolat a saját neve alatt jelenik meg. A nyers GUID-ot mutató második sor a megtartott alap, amely a következő küldést növekményessé teszi. Az `rdc backup list --machine <machine>` csak az ütemezett futások `hot/` és `cold/` mappáit olvassa, ezért az elküldött másolatot nem mutatja.

## Költöztetés

```bash
rdc repo migrate my-app@server-1 --to server-2
```

A költöztetés két fázisban visz át adatot: tömeges másolás, miközben az adattár fut, majd rövid leállás a különbség átviteléhez. Az adattár átköltözik, ezért a forrás lemezképei utána törlődnek. Megtartásukhoz adja meg a `--keep-source` kapcsolót. A küldés érintetlenül hagyja a forrást.

| Kapcsoló | Hatás |
|--------|--------|
| `--provision <provider>` | A célgép létrehozása szolgáltatón keresztül, például `hetzner` vagy `linode` |
| `--checkpoint` | Ez a verzió nem fogadja el. Az alkalmazás a saját lemezéről indul |
| `--skip-dns` | A DNS-rekordok frissítésének kihagyása |
| `--bwlimit`, `--delta-base`, `--strategy` | Ugyanaz, mint a küldésnél |

## Kapcsolódó oldalak

- [Biztonsági mentés és visszaállítás](/hu/docs/backup-restore)
- [Biztonsági mentés letöltése](/hu/docs/backup-download)
- [Adattárak](/hu/docs/repositories)
