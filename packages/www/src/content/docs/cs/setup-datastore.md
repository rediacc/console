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
sourceHash: "8b5c69a747065ee2"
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

Velikost změníte za provozu, datové úložiště zadáte názvem, který vypíše `rdc datastore list`:

```bash
rdc datastore resize ds-server-1 --size 200G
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
| Odpojit od jeho stroje | `rdc datastore detach <datastore>` |
| Vytvořit fork datového úložiště | `rdc datastore fork <datastore> --tag <tag>` |
| Odstranit | `rdc datastore delete <datastore>` |

## Související

- [Nastavení stroje](/cs/docs/setup): začátek třemi příkazy
- [Architektura](/cs/docs/architecture): srovnání obou backendů
- [Kubernetes](/cs/docs/kubernetes): clustery a trvalé svazky
- [Repozitáře](/cs/docs/repositories): vytváření a změna velikosti repozitářů
