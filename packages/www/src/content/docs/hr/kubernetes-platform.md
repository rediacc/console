---
title: "Kubernetes platforma"
description: "Pohrana, podržane distribucije, registar slika, URL-ovi usluga i priloženi softver trećih strana za Rediacc klastere."
category: "Guides"
tags:
  - containers
  - networking
subcategory: workloads
order: 6.5
language: hr
sourceHash: "32691f792ec7f091"
sourceCommit: "e92a4ac06bbdd6a7f2d67389567b6624fc556e11"
---

# Kubernetes platforma

Ova stranica opisuje što Rediacc klaster pruža ispod radnih opterećenja: pohranu, Kubernetes distribuciju, povlačenje slika i URL-ove usluga. Za naredbe pogledajte [Kubernetes](/hr/docs/kubernetes) i [Kubernetes klasteri](/hr/docs/kubernetes-clusters).

## Pohrana

Trajni volumeni svakog repozitorija forkaju se neovisno o ostalima, a fork dijeli nepromijenjene podatke sa svojim izvorom, pa je spreman za nekoliko sekundi. Postoje dva pozadinska sustava:

- **Ceph.** Volumeni su Ceph blok-slike. Rediacc priprema Ceph pool izvan sustava Kubernetes, a svaki klaster i svaki fork dobiva vlastiti imenski prostor radi izolacije. Ceph služi i kao podloga za obične Docker repozitorije.
- **Lokalno.** Bez sustava Ceph svaki se volumen nalazi u spremištu podataka stroja.

Naredbe za spremište podataka pogledajte na stranici [Referenca za poslužitelj: pohrana](/hr/docs/server-reference-storage).

## Distribucija

| Distribucija | Status |
|---|---|
| k3s | Zadana, ugrađena i instalira je Rediacc. Njezini priloženi Traefik i raspoređivač opterećenja isključeni su jer promet vodi Rediacc proxy. |
| Vanjska | Donesite vlastiti kubeconfig. Provjere ispravnosti i pristup preko kubeconfiga rade, a naredbe životnog ciklusa javljaju da se ne primjenjuju. |

Na distribuciji koja ne može ugraditi svoje stanje fork i premještanje klastera ne izvode se, uz jasnu poruku o pogrešci.

## Registar slika

Neobavezna predmemorija za povlačenje na upravljačkim čvorovima izbjegava ograničenja učestalosti i odbijena povlačenja kod izvornih registara. Sprema slike s docker.io, ghcr.io i quay.io. Zrcalo između čvorova omogućuje čvorovima da dijele već povučene slike, a uključuje se s `rdc cluster create --embedded-registry`. Registar je samo predmemorija, a forkovi i premještanja prenose slike koje klaster već ima.

## URL-ovi usluga

URL-ovi Kubernetes repozitorija stavljaju imenski prostor u krajnju lijevu oznaku, a klaster u drugu:

```
{service}--{repo}.{cluster}.{machine}.{base}          repository
{service}--{repo}-{tag}.{cluster}.{machine}.{base}    fork
```

Uz Cloudflare token klaster pokrivaju jedan zamjenski certifikat i jedan DNS zapis. Imenski prostori i forkovi nasljeđuju zamjenski (wildcard) certifikat i DNS zapis izvornika, pa su URL-ovi forkova odmah dostupni. Bez tokena svaka adresa dobiva [vlastiti certifikat](/hr/docs/networking-tls). Usmjerivač otkriva usluge označene vrijednostima `rediacc.*`, što je u sustavu Kubernetes pandan Docker oznakama. Pogledajte [Umrežavanje](/hr/docs/networking).

## Softver trećih strana

Rediacc isporučuje nekoliko binarnih datoteka trećih strana, među njima k3s. Ispišite njihove verzije, licence i URL-ove izvornog koda:

```bash
rdc legal credits
rdc legal credits --licenses    # full license texts
```

## Povezano

- [Kubernetes](/hr/docs/kubernetes)
- [Kubernetes klasteri](/hr/docs/kubernetes-clusters)
- [Arhitektura](/hr/docs/architecture)
