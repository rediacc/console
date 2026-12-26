---
title: Shramba in šifriranje
description: Kako so repozitoriji šifrirani v mirovanju s ključem, shranjenim v strankini konfiguraciji, dve zaledji shrambe podatkov in repozitoriji Kubernetes
category: Concepts
tags:
  - repositories
  - storage
subcategory: architecture
order: 0.1
language: sl
sourceHash: "f5d9b49f65289ae0"
---

# Shramba in šifriranje

Na obeh zaledjih shrambe je vsak repozitorij v mirovanju šifriran z lastnim ključem, ključ pa je shranjen v strankini konfiguraciji. Repozitoriji so v shrambi podatkov posameznega stroja. Ta stran opisuje, kaj šifriranje ščiti, dve zaledji shrambe podatkov in repozitorije Kubernetes. Za celotno zasnovo glejte [Arhitektura](/sl/docs/architecture).

Repozitoriji so shranjeni v shrambi podatkov na strežniku (privzeto `/mnt/rediacc`). Vsak repozitorij:

1. Ima naključno ustvarjeno šifrirno geslo, imenovano ključ diska.
2. Je šifriran kot celota: podatki aplikacije, slike Docker in nosilci.
3. Je odklenjen samo, dokler je priklopljen, in samo s svojim ključem diska.

Ključ diska je shranjen v konfiguraciji CLI in **nikoli** na strežniku, zato, dokler je aplikacija ustavljena in zaklenjena, podatkov brez njega ne more prebrati nihče, niti z dostopom root na strežniku ali s kopijo njegovih diskov. Med delovanjem aplikacije pa jih oseba z dostopom root na strežniku lahko prebere. Če je omogočen samodejni zagon, na strežniku ostane sekundarni ključ, da se repozitorij priklopi ob zagonu sistema. Glejte [Samodejni zagon](/sl/docs/services-autostart).

## Zaledja shrambe

Zaledje izberete enkrat, ko ustvarite shrambo podatkov.

| Zaledje | Kje so podatki | Forki |
|---|---|---|
| **Local** (privzeto) | Shramba podatkov na lastnem disku stroja | Pripravljeni v nekaj sekundah ne glede na velikost, dodaten prostor na disku porabijo samo spremembe v forku |
| **Ceph RBD** | Slika na zunanji gruči Ceph | Enako, poleg tega lahko z `rdc datastore fork` naenkrat forkate celotno shrambo podatkov |

Obe zaledji ponujata enak model repozitorija, zato se ukazi `repo`, varnostne kopije in forki obnašajo enako. Pri Ceph so najemniki znotraj gruče Ceph ločeni drug od drugega. Na obeh zaledjih je vsak repozitorij šifriran z lastnim ključem. Nosilec Ceph pod njimi ni šifriran še enkrat. Za inicializacijo posameznega zaledja glejte [Nastavitev stroja](/sl/docs/setup), za ukaze shrambe podatkov pa [Strežniško referenco](/sl/docs/server-reference).

## Repozitoriji Kubernetes

Stroj lahko gosti tudi **gruče**. Gruča je vsebnik, repozitorij Kubernetes pa je imenski prostor v njej.

- Gruča skupaj s stanjem in podatki se forka in seli kot ena enota.
- Repozitorij Kubernetes je imenski prostor `<repo>` in njegovi nosilci. Trajni nosilci posameznega repozitorija se forkajo neodvisno od drugih.
- `KUBECONFIG` se vstavi na enak način kot `DOCKER_HOST` pri repozitorijih Docker.

`rdc cluster fork` klonira celotno gručo skupaj s podatki, `rdc cluster migrate` pa jo s kratkim preklopom preseli na drug stroj z isto shrambo Ceph. Model, ukaze in izmerjene čase preklopa najdete na strani [Kubernetes](/sl/docs/kubernetes).

## Povezane strani

- [Arhitektura](/sl/docs/architecture)
- [Nastavitev stroja](/sl/docs/setup)
- [Kubernetes](/sl/docs/kubernetes)
