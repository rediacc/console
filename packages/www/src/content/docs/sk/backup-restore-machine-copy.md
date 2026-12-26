---
title: "Kópie medzi strojmi"
description: "Odošlite repozitár na iný stroj, stiahnite ho späť, zobrazte, čo po odoslaní zostalo, a migrujte repozitár medzi strojmi."
category: "Guides"
tags:
  - backup
  - storage
subcategory: data-protection
order: 7.3
language: sk
sourceHash: "5dd0a8dd9f858783"
---

# Kópie medzi strojmi

`rdc repo push` a `rdc repo pull` kopírujú šifrovaný repozitár cez SSH medzi dvoma strojmi, ktoré už sú v konfigurácii. Samotné kopírovanie nevyužíva žiadny server účtov ani cloudové úložisko. Oba príkazy potrebujú platnú licenciu repozitára a stačí licencia Free ([Čo ktorá operácia vyžaduje](/sk/docs/subscription-licensing-operations)). Ak sa chcete vracať k určitému času v minulosti, použite [snímky](/sk/docs/backup-restore-snapshots).

Každý príkaz pracuje s jedným repozitárom, ktorý určíte odkazom (`name`, `name:tag` alebo `name@machine`). Variant pre všetky repozitáre neexistuje.

## Push

```bash
rdc repo push my-app --to server-1
```

Obraz sa skopíruje s rovnakým GUID, takže ide o zálohu alebo migráciu, nie o fork. Ak chcete nezávislú kópiu, najprv spustite `rdc repo fork` a odošlite fork. Prvý push prenesie celý obraz. Ďalšie posielajú voči ponechanému základnému obrazu iba zmenené bloky, bez akýchkoľvek prepínačov. Kópia sa uloží ako artefakt zálohy, nie ako bežiaci repozitár. Na repozitár ju zmeníte takto:

```bash
rdc backup restore my-app@server-1 --as my-app --machine server-1 --up
```

| Voľba | Účinok |
|--------|--------|
| `--to <remote>`, `--to-machine <machine>` | Cieľ. Názov úložiska sa odmietne |
| `--provision <provider>` | Ak cieľ chýba, vytvorí ho cez poskytovateľa cloudu |
| `--checkpoint` | V tejto verzii sa neprijíma. Aplikácia sa spustí zo svojho disku |
| `--force` | Prepíše existujúcu zálohu |
| `--bwlimit <limit>` | Obmedzenie prenosu, napríklad `10M` |
| `--delta-base <guid>`, `--strategy <auto\|physical\|shared>` | Výslovne určí základný obraz alebo stratégiu prenosu rozdielov blokov |

## Pull

```bash
rdc repo pull my-app --from server-1 --up
```

1. Ak je repozitár pripojený, odpojte ho. Pull odmietne prepísať pripojený repozitár, s výnimkou repozitárov založených na priečinku.
2. Spustite pull. `--from-machine`, `--force`, `--bwlimit`, `--delta-base` a `--strategy` sa správajú rovnako ako pri push.
3. Pridajte `--up`, aby sa repozitár v tom istom príkaze pripojil a nasadil, alebo potom spustite `rdc repo up`.

## Čo po push zostalo

```bash
rdc repo list --machine server-1
```

Kópia sa zobrazí pod vlastným názvom. Druhý riadok s holým GUID je ponechaný základ, vďaka ktorému bude ďalší push prírastkový. `rdc backup list --machine <machine>` číta iba priečinky `hot/` a `cold/` z plánovaných behov, preto odoslanú kópiu nezobrazí.

## Migrácia

```bash
rdc repo migrate my-app@server-1 --to server-2
```

Migrácia prenáša v dvoch fázach: hromadná kópia za chodu repozitára a krátke zastavenie na prenos rozdielov. Repozitár sa presúva, takže zdrojové obrazy sa potom odstránia. Ak si ich chcete ponechať, pridajte `--keep-source`. Push zdroj nemení.

| Voľba | Účinok |
|--------|--------|
| `--provision <provider>` | Vytvorí cieľ cez poskytovateľa, napríklad `hetzner` alebo `linode` |
| `--checkpoint` | V tejto verzii sa neprijíma. Aplikácia sa spustí zo svojho disku |
| `--skip-dns` | Vynechá aktualizáciu záznamov DNS |
| `--bwlimit`, `--delta-base`, `--strategy` | Ako pri push |

## Súvisiace

- [Zálohovanie a obnovenie](/sk/docs/backup-restore)
- [Stiahnutie zálohy](/sk/docs/backup-download)
- [Repozitáre](/sk/docs/repositories)
