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
sourceHash: "20ad6aa3bc16b585"
sourceCommit: "65580c4d862ae6ceaadab5ea909951044d4c90b1"
---

# Kubernetes

Kubernetese klastrid järgivad sama mudelit nagu Dockeri hoidlad. Klaster on masinate nimega hulk, hoidla on selle sees olev nimeruum ja hargnemised kopeerivad andmeid kohe. Töötavat klastrit, andmed kaasa arvatud, saab hargneda või liigutada teise masinasse või andmekeskusesse lühikese ümberlülitusega. Töökoormused käivituvad sihtkohas uuesti, seega on see mõõdetud ümberlülitus, mitte seisakuta.

Klaster käitab [k3s](https://k3s.io/), mille paigaldab ja haldab renet.

## Mõisted

| Mõiste | Dockeri hoidla | Kubernetese hoidla |
|---|---|---|
| Käitusaja kodu | Eraldatud Dockeri deemon | Nimeruum klastris |
| Keskkonnamuutuja | `DOCKER_HOST` | `KUBECONFIG` |
| Juurutuse ümbris | `renet compose` | `renet kube` |
| Hargnemine | Hoidla koopia | Nimeruumi ja selle köidete koopia |
| Terve koha koopia | Ei kehti | `rdc cluster fork`, `rdc cluster migrate` |

Klastri sõlmed registreeritakse tavaliste masinatena nimega `<cluster>-<pool>-<n>`. Oleku, terminali ja varukoopia käsud töötavad neil muutmata kujul.

## Hoidla loomine klastris

Hoidla kodu otsustab selle käitusaja. Tüübilippu pole.

```bash
rdc repo create shop -m server-1 --size 10G     # Docker repository on a machine
rdc repo create shop --datastore prod --size 10G  # Kubernetes repository: namespace "shop" in cluster "prod"
```

Enamik hoidlakäske aktsepteerib Kubernetese hoidlat ja lahendab selle paigutuse ise: `fork`, `push`, `pull`, `up`, `down`, `resize`, `sync` ja teised. `kubectl` otse kasutamiseks:

```bash
rdc cluster kubeconfig prod    # fetches and caches the kubeconfig, prints the KUBECONFIG export
```

## Mõlema käitusaja toetamine Rediaccfile'is

Hoidla liigutamine Dockeri ja Kubernetese vahel toetub konventsioonile, mitte manifestide teisendamisele. Hoidla, mis pakub mõlemat teed funktsioonides `up()` ja `down()`, liigub vabalt mõlemas suunas. `KUBECONFIG` seatakse klastri sihtmärgil ja `DOCKER_HOST` masina sihtmärgil.

```bash
up() {
  if [ -n "$KUBECONFIG" ]; then
    renet kube apply -f manifests/
  else
    renet compose -- up -d
  fi
}
```

Hoidlast, millel puudub sihtkoha käitusaeg, keeldutakse pärast andmeülekannet teatega, mis nimetab puuduva tee. Midagi ei rikuta.

## Hoidla hargnemine

```bash
rdc repo fork shop --tag joseph
```

See loob samas klastris nimeruumi `shop-joseph`, kloonib iga köite kirjutamisel kopeerivalt ja juurutab töökoormused. Hargnemise URL on kohe elus lähtehoidla metamärgisertifikaadi all. Hargnemised kopeerivad alati andmeid ja võtavad sekundeid, olenemata andmete mahust. URL-ide kohta vaata [Võrgundus](/et/docs/networking).

## Terve klastri hargnemine või liigutamine

Terve klastri toimingud tegutsevad kogu kohaga koos kõigi selle hoidlatega:

```bash
rdc cluster fork prod --to spare --tag staging   # clone onto another cluster's nodes, parent keeps running
rdc cluster migrate prod --to spare              # move with hot pre-copy, then a short stop-and-restart
rdc cluster rehearse prod --on spare             # fork, bring up, check health, discard
```

Koopia on krahhikindel, sama mis toitetsükkel. Vaikimisi hoiab klastri hargnemine kirjutused ajutises kattes (`--writes local`). Anna `--writes ceph` püsiva kloonimise jaoks. Sihtkoht peab olema teine klaster, sest kaks klastrit ei saa jagada ühte hosti.

## Seotud

- [Kubernetese klastrid](/et/docs/kubernetes-clusters): deklareeri, loo, skaleeri ja tee hetktõmmis
- [Kubernetese platvorm](/et/docs/kubernetes-platform): salvestus, distributsioon, register ja URL-id
- [Võrgundus](/et/docs/networking)
- [Arhitektuur](/et/docs/architecture)
