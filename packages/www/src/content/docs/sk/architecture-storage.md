---
title: "Úložisko a šifrovanie"
description: "Ako sa uložené repozitáre šifrujú kľúčom uchovávaným v konfigurácii zákazníka, dva backendy dátového úložiska a repozitáre Kubernetes"
category: Concepts
tags:
  - repositories
  - storage
subcategory: architecture
order: 0.1
language: sk
sourceHash: "f5d9b49f65289ae0"
---

# Úložisko a šifrovanie

Na oboch backendoch úložiska je každý repozitár uložený zašifrovaný vlastným kľúčom a kľúč sa uchováva v konfigurácii zákazníka. Repozitáre sú uložené v dátovom úložisku na každom stroji. Táto stránka opisuje, čo šifrovanie chráni, dva backendy dátového úložiska a repozitáre Kubernetes. Celkový návrh opisuje [Architektúra](/sk/docs/architecture).

Repozitáre sa ukladajú do dátového úložiska servera (predvolene `/mnt/rediacc`). Každý repozitár:

1. Má náhodne vygenerovanú prístupovú frázu, ktorá sa volá kľúč disku.
2. Je zašifrovaný ako celok: údaje aplikácie, obrazy Docker aj zväzky.
3. Je odomknutý iba počas pripojenia a iba svojím kľúčom disku.

Kľúč disku je uložený v konfigurácii CLI a na serveri **nikdy**, takže kým je aplikácia zastavená a zamknutá, nikto bez neho údaje neprečíta, ani s právami root na serveri alebo s kópiou jeho diskov. Kým aplikácia beží, osoba s právami root na serveri to dokáže. Keď je zapnuté automatické spúšťanie, na serveri zostáva sekundárny kľúč, aby sa repozitár pripojil pri štarte. Pozrite si [Automatické spúšťanie](/sk/docs/services-autostart).

## Backendy úložiska

Backend sa vyberá raz, pri vytvorení dátového úložiska.

| Backend | Kde sú údaje | Forky |
|---|---|---|
| **Local** (predvolený) | Dátové úložisko na vlastnom disku stroja | Pripravené za pár sekúnd pri akejkoľvek veľkosti, ďalšie miesto na disku zaberá fork iba podľa toho, ako sa mení |
| **Ceph RBD** | Obraz v externom klastri Ceph | Rovnako, a navyše sa dá celé dátové úložisko forknúť naraz cez `rdc datastore fork` |

Oba backendy ponúkajú rovnaký model repozitárov, takže príkazy `repo`, zálohy a forky sa správajú rovnako. Pri Ceph sú nájomcovia vnútri klastra Ceph od seba izolovaní. Na oboch backendoch je každý repozitár zašifrovaný vlastným kľúčom. Zväzok Ceph pod nimi sa druhýkrát nešifruje. Inicializáciu jednotlivých backendov opisuje [Nastavenie stroja](/sk/docs/setup) a príkazy dátového úložiska [Referencia servera](/sk/docs/server-reference).

## Repozitáre Kubernetes

Stroj môže hostiť aj **klastre**. Kontajnerom je klaster a repozitár Kubernetes je menný priestor v ňom.

- Klaster vrátane svojho stavu a údajov sa forkuje a migruje ako jeden celok.
- Repozitár Kubernetes je menný priestor `<repo>` a jeho zväzky. Trvalé zväzky každého repozitára sa forkujú nezávisle od ostatných.
- `KUBECONFIG` sa vkladá rovnako ako `DOCKER_HOST` pri repozitároch Docker.

`rdc cluster fork` naklonuje celý klaster vrátane údajov a `rdc cluster migrate` ho presunie na iný stroj na rovnakom úložisku Ceph s krátkym prepnutím. Model, príkazy a namerané časy prepnutia opisuje [Kubernetes](/sk/docs/kubernetes).

## Súvisiace

- [Architektúra](/sk/docs/architecture)
- [Nastavenie stroja](/sk/docs/setup)
- [Kubernetes](/sk/docs/kubernetes)
