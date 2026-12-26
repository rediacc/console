---
title: "Kopie mezi stroji"
description: "Odešlete repozitář na jiný stroj, stáhněte ho zpět, zjistěte, co po sobě odeslání zanechalo, a migrujte repozitář mezi stroji."
category: "Guides"
tags:
  - backup
  - storage
subcategory: data-protection
order: 7.3
language: cs
sourceHash: "5dd0a8dd9f858783"
---

# Kopie mezi stroji

`rdc repo push` a `rdc repo pull` kopírují šifrovaný repozitář přes SSH mezi dvěma stroji, které už jsou v konfiguraci. Samotné kopírování nevyžaduje server účtů ani cloudové úložiště. Oba příkazy potřebují platnou licenci repozitáře a stačí licence Free ([Co která operace potřebuje](/cs/docs/subscription-licensing-operations)). Potřebujete-li historii stavů v čase, použijte raději [snímky](/cs/docs/backup-restore-snapshots).

Každý příkaz pracuje s jedním repozitářem, který se zadává odkazem (`name`, `name:tag` nebo `name@machine`). Podoba pro všechny repozitáře neexistuje.

## Push

```bash
rdc repo push my-app --to server-1
```

Obraz se zkopíruje se stejným GUID, jde tedy o zálohu nebo migraci, ne o fork. Potřebujete-li nezávislou kopii, spusťte nejdřív `rdc repo fork` a odešlete fork. První odeslání přenese celý obraz. Další odeslání posílají jen změněné bloky oproti uchovanému základnímu obrazu, bez jakýchkoli přepínačů. Kopie na cíli vznikne jako zálohový artefakt, ne jako běžící repozitář. Běžící repozitář z ní vytvoříte takto:

```bash
rdc backup restore my-app@server-1 --as my-app --machine server-1 --up
```

| Volba | Účinek |
|--------|--------|
| `--to <remote>`, `--to-machine <machine>` | Cíl. Název úložiště je odmítnut |
| `--provision <provider>` | Pokud cíl chybí, vytvoří ho u poskytovatele cloudu |
| `--checkpoint` | V této verzi se nepřijímá. Aplikace se spustí ze svého disku |
| `--force` | Přepíše existující zálohu |
| `--bwlimit <limit>` | Omezení rychlosti přenosu, například `10M` |
| `--delta-base <guid>`, `--strategy <auto\|physical\|shared>` | Výslovně určí základní obraz nebo strategii blokového rozdílu |

## Pull

```bash
rdc repo pull my-app --from server-1 --up
```

1. Je-li repozitář připojený, odpojte ho. Pull odmítne přepsat připojený repozitář, s výjimkou repozitářů založených na adresáři.
2. Spusťte pull. `--from-machine`, `--force`, `--bwlimit`, `--delta-base` a `--strategy` fungují stejně jako u push.
3. Přidejte `--up`, chcete-li repozitář připojit a nasadit stejným příkazem, nebo potom spusťte `rdc repo up`.

## Co po sobě push zanechal

```bash
rdc repo list --machine server-1
```

Kopie se zobrazí pod vlastním názvem. Druhý řádek s holým GUID je uchovaný základ, díky kterému je další push přírůstkový. `rdc backup list --machine <machine>` čte jen složky `hot/` a `cold/` z plánovaných běhů, odeslanou kopii tedy nezobrazí.

## Migrace

```bash
rdc repo migrate my-app@server-1 --to server-2
```

Migrace přenáší ve dvou fázích: hromadně zkopíruje data za běhu repozitáře a potom ho krátce zastaví kvůli přenosu rozdílu. Repozitář se přesouvá, takže zdrojové obrazy se poté odstraní. Chcete-li je ponechat, přidejte `--keep-source`. Push zdroj nemění.

| Volba | Účinek |
|--------|--------|
| `--provision <provider>` | Vytvoří cíl u poskytovatele, například `hetzner` nebo `linode` |
| `--checkpoint` | V této verzi se nepřijímá. Aplikace se spustí ze svého disku |
| `--skip-dns` | Přeskočí aktualizaci záznamů DNS |
| `--bwlimit`, `--delta-base`, `--strategy` | Jako u push |

## Související

- [Zálohování a obnova](/cs/docs/backup-restore)
- [Stažení zálohy](/cs/docs/backup-download)
- [Repozitáře](/cs/docs/repositories)
