---
title: "Platforma Kubernetes"
description: "Shramba, podprte distribucije, register slik, naslovi URL storitev in priložena programska oprema tretjih oseb za gruče Rediacc."
category: "Guides"
tags:
  - containers
  - networking
subcategory: workloads
order: 6.5
language: sl
sourceHash: "32691f792ec7f091"
sourceCommit: "e92a4ac06bbdd6a7f2d67389567b6624fc556e11"
---

# Platforma Kubernetes

Ta stran opisuje, kaj gruča Rediacc zagotavlja pod delovnimi obremenitvami: shrambo, distribucijo Kubernetes, prenašanje slik in naslove URL storitev. Za ukaze glejte [Kubernetes](/sl/docs/kubernetes) in [Gruče Kubernetes](/sl/docs/kubernetes-clusters).

## Shramba

Trajni nosilci vsakega repozitorija se forkajo neodvisno od drugih, fork pa si nespremenjene podatke deli z izvirnikom, zato je pripravljen v nekaj sekundah. Obstajata dve zaledji:

- **Ceph.** Nosilci so bločne slike Ceph. Rediacc bazen Ceph pripravi zunaj Kubernetes, vsaka gruča in vsak fork pa zaradi izolacije dobi svoj imenski prostor. Ceph je zaledje tudi za navadne repozitorije Docker.
- **Lokalno.** Brez Ceph je vsak nosilec v shrambi podatkov stroja.

Ukaze za shrambo podatkov najdete na strani [Strežniška referenca: shramba](/sl/docs/server-reference-storage).

## Distribucija

| Distribucija | Stanje |
|---|---|
| k3s | Privzeta, vgrajena in jo namesti Rediacc. Priložena Traefik in izravnalnik obremenitve sta onemogočena v korist posredniškega strežnika Rediacc. |
| Zunanja | Uporabite svoj kubeconfig. Preverjanja stanja in dostop prek kubeconfig delujejo, ukazi življenjskega cikla pa sporočijo, da zanje ne veljajo. |

Forkanje in selitev gruče se z jasno napako ne zaženeta na distribuciji, ki ne more vgraditi svojega stanja.

## Register slik

Neobvezni predpomnilnik za prenašanje slik na krmilnih vozliščih prepreči omejitve pogostosti in zavrnjene prenose pri zunanjih registrih. Predpomni docker.io, ghcr.io in quay.io. Zrcalo med enakovrednimi vozlišči omogoča, da si vozlišča delijo že prenesene slike; vklopite ga z `rdc cluster create --embedded-registry`. Register je samo predpomnilnik, forki in premiki pa prenesejo slike, ki jih gruča že ima.

## Naslovi URL storitev

Naslovi URL repozitorijev Kubernetes imajo imenski prostor v skrajno levem delu, gručo pa v drugem:

```
{service}--{repo}.{cluster}.{machine}.{base}          repository
{service}--{repo}-{tag}.{cluster}.{machine}.{base}    fork
```

Z žetonom Cloudflare gručo pokrivata eno nadomestno potrdilo in en zapis DNS. Imenski prostori in forki podedujejo nadomestno potrdilo (wildcard) in zapis DNS izvirnika, zato so naslovi URL forkov takoj dosegljivi. Brez žetona dobi vsak naslov [svoje potrdilo](/sl/docs/networking-tls). Usmerjevalnik odkrije storitve z opombami (annotations) `rediacc.*`, ki so v Kubernetes ustreznica oznak Docker. Glejte [Omrežje](/sl/docs/networking).

## Programska oprema tretjih oseb

Rediacc prilaga več binarnih datotek tretjih oseb, med njimi k3s. Njihove različice, licence in naslove URL izvorne kode izpišete tako:

```bash
rdc legal credits
rdc legal credits --licenses    # full license texts
```

## Povezane strani

- [Kubernetes](/sl/docs/kubernetes)
- [Gruče Kubernetes](/sl/docs/kubernetes-clusters)
- [Arhitektura](/sl/docs/architecture)
