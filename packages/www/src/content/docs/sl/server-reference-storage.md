---
title: "Strežniška referenca: shramba"
description: "Zaledja shrambe podatkov na strežniku: lokalni disk ali Ceph, koliko na vsakem stanejo forki in ukaz za uvedbo na vozliščih gruče."
category: "Concepts"
tags:
  - operations
  - storage
subcategory: architecture
order: 3.2
language: sl
sourceHash: "fbbb0debae14fc8c"
---

# Strežniška referenca: shramba

Shramba podatkov vsebuje repozitorije stroja. Je lokalna, na lastnem disku stroja (privzeto), ali pa jo podpira zunanja gruča Ceph. Zaledje izberete ob ustvarjanju shrambe podatkov. Ukazi za repozitorije se na obeh obnašajo enako. Za pregled ukazov glejte [Strežniška referenca: ukazi](/sl/docs/server-reference-commands).

## Inicializirajte shrambo podatkov

```bash
# Local backend (default)
rdc datastore create ds-server-1 -m server-1 --size 50G

# Ceph backend: the datastore lives on an image in an external Ceph cluster
rdc datastore create ds-server-1 -m server-1 --backend rbd --pool rbd --image {name} --size 50G
```

Možnosti ter ukaza za premik in upokojitev so na strani [Shrambe podatkov](/sl/docs/setup-datastore).

## Kako se forki razlikujejo

- **Lokalno:** vsak repozitorij se forka posebej z `rdc repo fork`.
- **Ceph:** repozitoriji se forkajo enako, z `rdc datastore fork {datastore} --tag {tag}` pa je mogoče naenkrat forkati tudi celotno shrambo podatkov.

Na obeh si fork nespremenjene podatke deli z izvirnikom, zato je ne glede na velikost pripravljen v nekaj sekundah in zasede dodaten prostor na disku le, ko se spreminja. Model opisuje [Arhitektura](/sl/docs/architecture).

Na obeh zaledjih je vsak repozitorij šifriran z lastnim ključem. Nosilec Ceph pod njimi ni šifriran še enkrat. Poraba pomnilnika vozlišča na zaledju Ceph sledi lastnim nastavitvam gruče Ceph. Drug stroj lahko isto shrambo podatkov priklopi samo za branje, kar je primerno za razširjanje, pri katerem gre večinoma za branje.

## Paketi Ceph na openSUSE Leap

Na openSUSE Leap 16.0 Rediacc namesti točno določeno gradnjo `ceph-common` in `cephadm` iz izvornega repozitorija OBS. OBS hrani samo zadnjo gradnjo, zato ta izgine, ko OBS znova gradi. Za namestitev iz kopije vpišite en naslov URL v prvo vrstico datoteke `/etc/rediacc/ceph-zypper-mirror`:

```bash
echo 'https://mirror.example.com/ceph-squid/16.0/' | sudo tee /etc/rediacc/ceph-zypper-mirror
```

Zrcalo mora repozitorij OBS streči nespremenjen, ker preverjanje podpisov ostane vklopljeno. Znova podpisan repozitorij je zavrnjen. Spremenljivka okolja `REDIACC_CEPH_ZYPPER_MIRROR` ima prednost pred datoteko, neveljavna vrednost pa se prezre z vrstico v dnevniku.

## Vozlišča gruče

Na vozlišču gruče ni treba ničesar tipkati. `rdc repo up` datoteke v mapi `manifests/` repozitorija uveljavi v njegovem imenskem prostoru. Za uporabo `kubectl` ga zaženite na delovni postaji s kubeconfig gruče:

```bash
rdc cluster kubeconfig prod          # prints an export line for KUBECONFIG; run that line
kubectl get pods --namespace orders    # the namespace has the name of the repository
```

Potek dela za uporabnika je opisan v [Kubernetes](/sl/docs/kubernetes) in ga vodijo `rdc cluster` ter ukazi za repozitorije.

## Povezane strani

- [Strežniška referenca](/sl/docs/server-reference)
- [Platforma Kubernetes](/sl/docs/kubernetes-platform)
- [Nastavitev stroja](/sl/docs/setup)
