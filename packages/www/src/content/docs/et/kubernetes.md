---
title: "Kubernetes"
description: "Käivita Kubernetes sama hoidlamudeliga nagu Docker: hoidla on nimeruum ja töötavat klastrit saab andmetega koos hargneda või liigutada."
category: "Guides"
tags:
  - containers
  - migration
subcategory: workloads
order: 6
language: et
sourceHash: "93422edf05f86ba9"
sourceCommit: "e92a4ac06bbdd6a7f2d67389567b6624fc556e11"
---

# Kubernetes

Kubernetese klastrid järgivad sama mudelit nagu Dockeri hoidlad. Klaster on masinate nimega hulk, hoidla on selle sees olev nimeruum ja hargnemised kopeerivad andmeid kohe. Töötavat klastrit, andmed kaasa arvatud, saab hargneda või liigutada lühikese ümberlülitusega teise masinasse samal Ceph-salvestusel. Töökoormused käivituvad sihtkohas uuesti, seega on see mõõdetud ümberlülitus, mitte seisakuta. Teisaldamine klastrisse teisel Ceph-salvestusel on eksperimentaalne: käsk toetab seda, kuid see pole algusest lõpuni tõestatud.

Klaster käitab [k3s](https://k3s.io/), mille paigaldab ja haldab Rediacc.

## Mõisted

| Mõiste | Dockeri hoidla | Kubernetese hoidla |
|---|---|---|
| Käitusaja kodu | Eraldatud Dockeri deemon | Nimeruum klastris |
| Keskkonnamuutuja | `DOCKER_HOST` | `KUBECONFIG` |
| Juurutaja | `renet compose` Rediaccfile'is | Kaustas `manifests/` olevad failid, mille rakendab `rdc repo up` |
| Hargnemine | Hoidla koopia | Nimeruumi ja selle köidete koopia |
| Terve koha koopia | Ei kehti | `rdc cluster fork`, `rdc cluster migrate` |

Klastri sõlmed registreeritakse tavaliste masinatena nimega `<cluster>-<pool>-<n>`. Oleku ja terminali käsud töötavad neil muutmata kujul. Varundused salvestuskohta hõlmavad ainult Dockeri hoidlaid: klastris olevad hoidlad ei ole kaasatud.

## Hoidla loomine klastris

Hoidla kodu otsustab selle käitusaja. Tüübilippu pole.

```bash
rdc repo create orders -m server-1 --size 10G     # Docker repository on a machine
rdc repo create orders --datastore prod --size 10G  # Kubernetes repository: namespace "orders" in cluster "prod"
```

Enamik hoidlakäske aktsepteerib Kubernetese hoidlat ja lahendab selle paigutuse ise: `fork`, `push`, `pull`, `up`, `down`, `resize`, `sync` ja teised. `kubectl` otse kasutamiseks:

```bash
rdc cluster kubeconfig prod    # fetches and caches the kubeconfig, prints the KUBECONFIG export
```

## Juurutamine klastrisse

`rdc repo up` rakendab hoidla kaustas `manifests/` oleva iga faili hoidla nimeruumi ja seejärel käivitab Rediaccfile'i funktsiooni `up()`. Alamkaustu ei loeta. Rediaccfile ei vaja manifestide jaoks ühtegi käsku:

```bash
up() { :; }
down() { :; }
```

`KUBECONFIG` on seatud mõlemas funktsioonis, `DOCKER_HOST` aga mitte. Rediaccfile, mis sisaldab käsku `renet compose`, lükatakse klastris tagasi, seega ei saa üks Rediaccfile teenindada nii masinat kui ka klastrit. Rediacc ei teisenda compose-faili manifestideks.

## Hoidla hargnemine

```bash
rdc repo fork orders --tag joseph
```

See loob samas klastris nimeruumi `orders-joseph`, kopeerib iga köite ja juurutab töökoormused. Cloudflare'i tokeniga on hargnemise URL kohe elus lähtehoidla metamärgisertifikaadi all. Hargnemised kopeerivad alati andmeid ja võtavad sekundeid, olenemata andmete mahust. URL-ide kohta vaata [Võrgundus](/et/docs/networking).

## Terve klastri hargnemine või liigutamine

Terve klastri toimingud tegutsevad kogu kohaga koos kõigi selle hoidlatega:

```bash
rdc cluster fork prod --to spare --tag staging   # clone onto another cluster's nodes, parent keeps running
rdc cluster migrate prod --to server-2           # stop, attach the volumes on server-2, start again
rdc cluster rehearse prod --on spare             # fork, bring up, check health, discard
```

Koopia on krahhikindel, sama mis toitetsükkel. Vaikimisi hoiab klastri hargnemine kirjutused ajutises kattes (`--writes local`). Anna `--writes ceph` püsiva kloonimise jaoks. Hargnemise sihtkoht peab olema teine klaster, sest kaks klastrit ei saa jagada ühte hosti.

## Seotud

- [Kubernetese klastrid](/et/docs/kubernetes-clusters): deklareeri, loo, skaleeri ja tee hetktõmmis
- [Kubernetese platvorm](/et/docs/kubernetes-platform): salvestus, distributsioon, register ja URL-id
- [Võrgundus](/et/docs/networking)
- [Arhitektuur](/et/docs/architecture)
