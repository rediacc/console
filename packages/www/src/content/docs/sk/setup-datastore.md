---
title: "Dátové úložiská"
description: "Nastavte veľkosť, rozšírte a vyberte backend pre pool úložiska so šifrovanými repozitármi."
category: "Guides"
tags:
  - getting-started
  - storage
subcategory: setup
order: 3.1
language: sk
sourceHash: "8b5c69a747065ee2"
---

# Dátové úložiská

Dátové úložisko je pool úložiska na stroji, v ktorom sú jeho šifrované repozitáre. `rdc machine setup` predvolene vytvorí lokálne dátové úložisko na vlastnom disku servera. Tento backend vyhovuje takmer každému nasadeniu na jednom stroji a nepotrebuje nič okrem servera.

## Veľkosť dátového úložiska

`--datastore-size` pri `rdc machine setup` prijíma percento dostupného disku (`95%`, predvolené) alebo absolútnu veľkosť, napríklad `50G` alebo `1T`. Veľkosť repozitárov sa určuje samostatne pri `repo create` a dá sa zväčšiť aj za behu, takže netreba rezervovať vopred viac, ako potrebujete.

Voľné miesto na stroji zistíte takto:

```bash
rdc machine status server-1 --system
```

## Rozšírenie dátového úložiska

Veľkosť zmeníte za behu a uvediete názov dátového úložiska, ktorý vypíše `rdc datastore list`:

```bash
rdc datastore resize ds-server-1 --size 200G
```

Zväzky repozitárov vnútri dátového úložiska sa zväčšujú samostatne príkazom `rdc repo expand` (bežiace) alebo `rdc repo resize` (zastavené).

## Ceph pre zdieľané úložisko

Ak potrebujete zdieľané alebo horizontálne škálovateľné úložisko, vytvorte dátové úložisko na externom klastri Ceph. Dátové úložisko potom leží na blokovom obraze Ceph (RBD), dá sa presúvať medzi strojmi a forky na ňom sú rovnako rýchle ako na lokálnom dátovom úložisku.

```bash
rdc datastore create ds-server-1 -m server-1 --backend rbd --pool rbd --image datastore-server1 --size 100G
```

| Voľba | Popis |
|--------|-------------|
| `--backend <type>` | `local` (na vlastnom disku stroja, zostáva na stroji) alebo `rbd` (Ceph, presúvateľné medzi strojmi) |
| `--pool <name>` | Pool Ceph, predvolene `rbd` |
| `--image <name>` | Názov obrazu RBD, predvolene názov dátového úložiska |
| `--cluster <name>` | Naviaže dátové úložisko na klaster Kubernetes. Potom obsahuje iba repozitáre Kubernetes |

Konfigurácia ukladá iba názvy poolu a obrazu. Súbory keyring systému Ceph zostávajú na strojoch.

## Vytvorenie repozitára v konkrétnom dátovom úložisku

```bash
rdc repo create my-app --datastore ds-server-1 --size 10G
```

## Presun alebo vyradenie dátového úložiska

| Úloha | Príkaz |
|------|---------|
| Zobraziť stav | `rdc datastore status <datastore>` |
| Pripojiť k inému stroju | `rdc datastore attach <datastore> --to <machine>` |
| Odpojiť od jeho stroja | `rdc datastore detach <datastore>` |
| Vytvoriť fork dátového úložiska | `rdc datastore fork <datastore> --tag <tag>` |
| Odstrániť | `rdc datastore delete <datastore>` |

## Súvisiace

- [Nastavenie stroja](/sk/docs/setup): začiatok v troch príkazoch
- [Architektúra](/sk/docs/architecture): porovnanie oboch backendov
- [Kubernetes](/sk/docs/kubernetes): klastre a trvalé zväzky
- [Repozitáre](/sk/docs/repositories): vytváranie a zmena veľkosti repozitárov
