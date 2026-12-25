---
title: "Shrambe podatkov"
description: "Določite velikost in zaledje bazena shrambe, ki hrani šifrirane repozitorije, in ga po potrebi povečajte."
category: "Guides"
tags:
  - getting-started
  - storage
subcategory: setup
order: 3.1
language: sl
sourceHash: "8b5c69a747065ee2"
---

# Shrambe podatkov

Shramba podatkov je bazen shrambe na stroju, ki hrani njegove šifrirane repozitorije. `rdc machine setup` privzeto ustvari lokalno shrambo podatkov na strežnikovem disku. To zaledje ustreza skoraj vsaki uvedbi na enem stroju in ne potrebuje ničesar razen strežnika.

## Velikost shrambe podatkov

`--datastore-size` pri `rdc machine setup` sprejme odstotek razpoložljivega diska (`95%`, privzeto) ali absolutno velikost, kot je `50G` ali `1T`. Velikost repozitorijev določite posebej ob `repo create` in jih lahko povečate med delovanjem, zato prostora ni treba dodeliti na zalogo.

Prosti prostor na stroju preverite z:

```bash
rdc machine status server-1 --system
```

## Povečanje shrambe podatkov

Velikost spremenite med delovanjem, pri čemer navedete shrambo podatkov, ki jo izpiše `rdc datastore list`:

```bash
rdc datastore resize ds-server-1 --size 200G
```

Nosilci repozitorijev znotraj shrambe podatkov se povečujejo posebej z `rdc repo expand` (delujoč) ali `rdc repo resize` (ustavljen).

## Ceph za skupno shrambo

Če potrebujete skupno ali razširljivo shrambo, shrambo podatkov ustvarite na zunanji gruči Ceph. Shramba podatkov je na bločni sliki Ceph (RBD), jo je mogoče prestavljati med stroji in forki na njej so enako hitri kot na lokalni shrambi podatkov.

```bash
rdc datastore create ds-server-1 -m server-1 --backend rbd --pool rbd --image datastore-server1 --size 100G
```

| Možnost | Opis |
|--------|-------------|
| `--backend <type>` | `local` (na disku stroja, ostane na stroju) ali `rbd` (Ceph, prestavljivo med stroji) |
| `--pool <name>` | Bazen Ceph, privzeto `rbd` |
| `--image <name>` | Ime slike RBD, privzeto ime shrambe podatkov |
| `--cluster <name>` | Veže shrambo podatkov na gručo Kubernetes; nato hrani samo repozitorije Kubernetes |

Konfiguracija hrani samo imeni bazena in slike. Datoteke s ključi Ceph (keyring) ostanejo na strojih.

## Ustvarjanje repozitorija na imenovani shrambi podatkov

```bash
rdc repo create my-app --datastore ds-server-1 --size 10G
```

## Premik ali ukinitev shrambe podatkov

| Naloga | Ukaz |
|------|---------|
| Prikaz stanja | `rdc datastore status <datastore>` |
| Priklop na drug stroj | `rdc datastore attach <datastore> --to <machine>` |
| Odklop od njenega stroja | `rdc datastore detach <datastore>` |
| Fork shrambe podatkov | `rdc datastore fork <datastore> --tag <tag>` |
| Izbris | `rdc datastore delete <datastore>` |

## Povezane strani

- [Nastavitev stroja](/sl/docs/setup) za začetek s tremi ukazi
- [Arhitektura](/sl/docs/architecture) za primerjavo obeh zaledij
- [Kubernetes](/sl/docs/kubernetes) za gruče in trajne nosilce
- [Repozitoriji](/sl/docs/repositories) za ustvarjanje in spreminjanje velikosti repozitorijev
