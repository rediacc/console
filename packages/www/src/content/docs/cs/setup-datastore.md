---
title: "Datová úložiště"
description: "Určete velikost úložného prostoru, který obsahuje šifrované repozitáře, zvětšete ho a zvolte pro něj backend."
category: "Guides"
tags:
  - getting-started
  - storage
subcategory: setup
order: 3.1
language: cs
sourceHash: "b56c2d2afe204f83"
sourceCommit: "2f862d4996e8bf886c48d1cca4fb1194f1e7fbf7"
---

# Datová úložiště

Datové úložiště je úložný prostor na stroji, který obsahuje jeho šifrované repozitáře. `rdc machine setup` ve výchozím stavu vytvoří místní datové úložiště na vlastním disku serveru. Tento backend vyhovuje téměř každému nasazení na jednom stroji a kromě serveru nic dalšího nepotřebuje.

## Velikost datového úložiště

`--datastore-size` u `rdc machine setup` přijímá procento dostupného disku (`95%`, výchozí) nebo absolutní velikost, například `50G` nebo `1T`. Velikost repozitářů se určuje zvlášť při `repo create` a mohou růst za běhu, takže není potřeba rezervovat místo předem.

Volné místo na stroji zkontrolujete takto:

```bash
rdc machine status server-1 --system
```

## Zvětšení datového úložiště

Velikost dalšího místního datového úložiště, tedy takového, které vypisuje `rdc datastore list`, se mění offline. Zastavte jeho repozitáře, odpojte ho, změňte velikost a znovu ho připojte:

```bash
rdc datastore detach ds-server-1
rdc datastore resize ds-server-1 --size 200G
rdc datastore attach ds-server-1 --to server-1
```

Pokud se změna velikosti přeruší, spusťte stejný příkaz znovu. Dokončí, co zbylo.

Datové úložiště na Ceph lze jen zvětšovat a zvětšuje se, když je připojené. Spusťte toto na stroji, který ho drží:

```bash
sudo renet datastore expand --name ds-server-1 --size 200G
```

Datové úložiště, které vytváří `rdc machine setup`, v tom seznamu není. Zvětšete ho za provozu, přímo na daném stroji:

```bash
sudo renet datastore expand --path /mnt/rediacc --size 200G
```

Svazky repozitářů uvnitř datového úložiště se zvětšují zvlášť pomocí `rdc repo expand` (běžící) nebo `rdc repo resize` (zastavené).

## Ceph pro sdílené úložiště

Pro sdílené nebo horizontálně škálované úložiště vytvořte datové úložiště na externím clusteru Ceph. Datové úložiště pak leží na blokovém obrazu Ceph (RBD), lze ho přesouvat mezi stroji a forky na něm jsou stejně rychlé jako na místním datovém úložišti.

```bash
rdc datastore create ds-server-1 -m server-1 --backend rbd --pool rbd --image datastore-server1 --size 100G
```

| Volba | Popis |
|--------|-------------|
| `--backend <type>` | `local` (na vlastním disku stroje, zůstává na stroji) nebo `rbd` (Ceph, přesouvatelné mezi stroji) |
| `--pool <name>` | Pool Ceph, výchozí je `rbd` |
| `--image <name>` | Název obrazu RBD, výchozí je název datového úložiště |
| `--cluster <name>` | Naváže datové úložiště na cluster Kubernetes; potom obsahuje jen repozitáře Kubernetes |

Konfigurace ukládá jen názvy poolu a obrazu. Klíčenky Ceph zůstávají na strojích.

## Vytvoření repozitáře v pojmenovaném datovém úložišti

```bash
rdc repo create my-app --datastore ds-server-1 --size 10G
```

## Přesun nebo vyřazení datového úložiště

| Úkol | Příkaz |
|------|---------|
| Zobrazit stav | `rdc datastore status <datastore>` |
| Připojit k jinému stroji | `rdc datastore attach <datastore> --to <machine>` |
| Převzít po stroji, který už není | `rdc datastore attach <datastore> --to <machine> --force` |
| Odpojit od jeho stroje | `rdc datastore detach <datastore>` |
| Vytvořit fork datového úložiště | `rdc datastore fork <datastore> --tag <tag>` |
| Odstranit | `rdc datastore delete <datastore>` |

Datové úložiště na Ceph patří vždy jen jednomu stroji. `--force` starý stroj odřízne a ten po návratu nechá datové úložiště na pokoji. K tomu je potřeba aktuální verze na každém stroji, který datové úložiště používá: aktualizujte každý pomocí `rdc machine setup <machine>` a jednou ho restartujte. Starší verze neví, komu datové úložiště patří, a může ho připojit podruhé, což data zničí. Navíc používá jedno spojení Ceph pro všechna svá datová úložiště, takže když ji odříznete od jednoho, zastaví se i ostatní.

Když není žádný stroj zapsán jako vlastník, mohla datové úložiště naposledy používat starší verze a samotné `--force` je odmítnuto. `--old-machine-is-gone` přidejte jen tehdy, když ten stroj zůstane vypnutý nebo už nikdy nespustí svou starou verzi. Fork nelze převzít po stroji, který už není: vytvořte nový fork původního datového úložiště.

Klíč Ceph každého stroje potřebuje oprávnění (caps) `mon 'profile rbd'` a `osd 'profile rbd pool=<pool>'`. S užším klíčem zůstane datové úložiště po restartu odpojené a `--force` je odmítnuto.

## Související

- [Nastavení stroje](/cs/docs/setup): začátek třemi příkazy
- [Architektura](/cs/docs/architecture): srovnání obou backendů
- [Kubernetes](/cs/docs/kubernetes): clustery a trvalé svazky
- [Repozitáře](/cs/docs/repositories): vytváření a změna velikosti repozitářů
