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
sourceHash: "b56c2d2afe204f83"
sourceCommit: "2f862d4996e8bf886c48d1cca4fb1194f1e7fbf7"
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

Veľkosť ďalšieho lokálneho dátového úložiska, teda takého, ktoré vypisuje `rdc datastore list`, sa mení offline. Zastavte jeho repozitáre, odpojte ho, zmeňte veľkosť a znova ho pripojte:

```bash
rdc datastore detach ds-server-1
rdc datastore resize ds-server-1 --size 200G
rdc datastore attach ds-server-1 --to server-1
```

Ak sa zmena veľkosti preruší, spustite rovnaký príkaz znova. Dokončí, čo zostalo.

Dátové úložisko na Ceph sa dá iba zväčšovať a zväčšuje sa, keď je pripojené. Spustite toto na stroji, ktorý ho drží:

```bash
sudo renet datastore expand --name ds-server-1 --size 200G
```

Dátové úložisko, ktoré vytvára `rdc machine setup`, v tom zozname nie je. Zväčšite ho za behu, priamo na danom stroji:

```bash
sudo renet datastore expand --path /mnt/rediacc --size 200G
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
| Prevziať od stroja, ktorý už neexistuje | `rdc datastore attach <datastore> --to <machine> --force` |
| Odpojiť od jeho stroja | `rdc datastore detach <datastore>` |
| Vytvoriť fork dátového úložiska | `rdc datastore fork <datastore> --tag <tag>` |
| Odstrániť | `rdc datastore delete <datastore>` |

Dátové úložisko na Ceph patrí vždy iba jednému stroju. `--force` starý stroj odreže a ten po návrate nechá dátové úložisko na pokoji. Na to je potrebná aktuálna verzia na každom stroji, ktorý dátové úložisko používa: aktualizujte každý cez `rdc machine setup <machine>` a raz ho reštartujte. Staršia verzia nevie, komu dátové úložisko patrí, a môže ho pripojiť druhýkrát, čo údaje zničí. Navyše používa jedno pripojenie Ceph pre všetky svoje dátové úložiská, takže keď ju odrežete od jedného, zastavia sa aj ostatné.

Keď nie je ako vlastník zapísaný žiadny stroj, mohla dátové úložisko naposledy používať staršia verzia a samotné `--force` je odmietnuté. `--old-machine-is-gone` pridajte iba vtedy, keď ten stroj zostane vypnutý alebo už nikdy nespustí svoju starú verziu. Fork nemožno prevziať od stroja, ktorý už neexistuje: vytvorte nový fork z jeho rodiča.

Kľúč Ceph každého stroja potrebuje oprávnenia (caps) `mon 'profile rbd'` a `osd 'profile rbd pool=<pool>'`. S užším kľúčom zostane dátové úložisko po reštarte odpojené a `--force` je odmietnuté.

## Súvisiace

- [Nastavenie stroja](/sk/docs/setup): začiatok v troch príkazoch
- [Architektúra](/sk/docs/architecture): porovnanie oboch backendov
- [Kubernetes](/sk/docs/kubernetes): klastre a trvalé zväzky
- [Repozitáre](/sk/docs/repositories): vytváranie a zmena veľkosti repozitárov
