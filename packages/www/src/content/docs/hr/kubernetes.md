---
title: "Kubernetes"
description: "Pokrenite Kubernetes s istim modelom repozitorija kao Docker: repozitorij je imenski prostor, a pokrenuti klaster može se forkati ili premjestiti zajedno s podacima."
category: "Guides"
tags:
  - containers
  - migration
subcategory: workloads
order: 6
language: hr
sourceHash: "93422edf05f86ba9"
sourceCommit: "e92a4ac06bbdd6a7f2d67389567b6624fc556e11"
---

# Kubernetes

Kubernetes klasteri slijede isti model kao Docker repozitoriji. Klaster je imenovani skup strojeva, repozitorij je imenski prostor unutar njega, a forkovi kopiraju podatke trenutačno. Pokrenuti klaster, zajedno s podacima, može se forkati ili premjestiti na drugi stroj na istoj Ceph pohrani uz kratko prebacivanje. Radna opterećenja ponovno se pokreću na odredištu, pa je riječ o prebacivanju s izmjerenim trajanjem, a ne o premještanju bez zastoja. Premještanje u klaster na drugoj Ceph pohrani eksperimentalno je: naredba ga podržava, ali nije dokazano od početka do kraja.

Klaster koristi [k3s](https://k3s.io/), koji instalira i kojim upravlja Rediacc.

## Pojmovi

| Pojam | Docker repozitorij | Kubernetes repozitorij |
|---|---|---|
| Okruženje izvođenja | Izolirani Docker daemon | Imenski prostor u klasteru |
| Varijabla okruženja | `DOCKER_HOST` | `KUBECONFIG` |
| Način postavljanja | `renet compose` u datoteci Rediaccfile | Datoteke u `manifests/`, koje primjenjuje `rdc repo up` |
| Fork | Kopija repozitorija | Kopija imenskog prostora i njegovih volumena |
| Kopija cijelog okruženja | Nije primjenjivo | `rdc cluster fork`, `rdc cluster migrate` |

Čvorovi klastera registriraju se kao obični strojevi s nazivom `<cluster>-<pool>-<n>`. Naredbe za status i terminal rade na njima bez promjena. Sigurnosne kopije u spremište obuhvaćaju samo Docker repozitorije: repozitoriji u klasteru nisu uključeni.

## Stvaranje repozitorija u klasteru

Okruženje u kojem repozitorij nastaje određuje način njegova izvođenja. Ne postoji zastavica za vrstu.

```bash
rdc repo create orders -m server-1 --size 10G     # Docker repository on a machine
rdc repo create orders --datastore prod --size 10G  # Kubernetes repository: namespace "orders" in cluster "prod"
```

Većina naredbi za repozitorije prihvaća Kubernetes repozitorij i sama pronalazi gdje se nalazi: `fork`, `push`, `pull`, `up`, `down`, `resize`, `sync` i ostale. Za izravnu upotrebu alata `kubectl`:

```bash
rdc cluster kubeconfig prod    # fetches and caches the kubeconfig, prints the KUBECONFIG export
```

## Postavljanje na klaster

`rdc repo up` primjenjuje svaku datoteku iz mape `manifests/` repozitorija na njegov imenski prostor, a zatim izvodi `up()` iz datoteke Rediaccfile. Podmape se ne čitaju. Datoteci Rediaccfile za manifeste ne treba nikakva naredba:

```bash
up() { :; }
down() { :; }
```

`KUBECONFIG` je postavljen u obje funkcije, a `DOCKER_HOST` nije. Rediaccfile koji sadrži `renet compose` u klasteru se odbija, pa jedan Rediaccfile ne može služiti i stroju i klasteru. Rediacc ne pretvara compose datoteku u manifeste.

## Forkanje repozitorija

```bash
rdc repo fork orders --tag joseph
```

Time se u istom klasteru stvara imenski prostor `orders-joseph`, kopira se svaki volumen i postavljaju se radna opterećenja. Uz Cloudflare token URL forka odmah je aktivan pod zamjenskim (wildcard) certifikatom izvornika. Forkovi uvijek kopiraju podatke i traju nekoliko sekundi, bez obzira na količinu podataka. URL-ovi su opisani na stranici [Umrežavanje](/hr/docs/networking).

## Forkanje ili premještanje cijelog klastera

Operacije na cijelom klasteru djeluju na cijelo okruženje sa svim njegovim repozitorijima:

```bash
rdc cluster fork prod --to spare --tag staging   # clone onto another cluster's nodes, parent keeps running
rdc cluster migrate prod --to server-2           # stop, attach the volumes on server-2, start again
rdc cluster rehearse prod --on spare             # fork, bring up, check health, discard
```

Kopija je dosljedna kao nakon pada sustava, to jest kao nakon nestanka i povratka struje. Fork klastera zadano drži zapisivanja u privremenom sloju (`--writes local`). Za trajni klon proslijedite `--writes ceph`. Odredište forka mora biti drugi klaster, jer dva klastera ne mogu dijeliti isto računalo domaćin.

## Povezano

- [Kubernetes klasteri](/hr/docs/kubernetes-clusters): deklariranje, priprema, skaliranje i snimke stanja
- [Kubernetes platforma](/hr/docs/kubernetes-platform): pohrana, distribucija, registar i URL-ovi
- [Umrežavanje](/hr/docs/networking)
- [Arhitektura](/hr/docs/architecture)
