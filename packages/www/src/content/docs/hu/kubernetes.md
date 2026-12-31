---
title: "Kubernetes"
description: "Futtasson Kubernetest ugyanazzal az adattármodellel, mint a Dockert: az adattár egy névtér, és a futó fürt az adataival együtt forkolható vagy átköltöztethető."
category: "Guides"
tags:
  - containers
  - migration
subcategory: workloads
order: 6
language: hu
sourceHash: "93422edf05f86ba9"
sourceCommit: "e92a4ac06bbdd6a7f2d67389567b6624fc556e11"
---

# Kubernetes

A Kubernetes-fürtök ugyanazt a modellt követik, mint a Docker-adattárak. A fürt gépek névvel ellátott halmaza, az adattár egy névtér benne, a forkok pedig azonnal másolják az adatokat. A futó fürt az adataival együtt forkolható, vagy rövid átállással átköltöztethető egy másik gépre ugyanazon a Ceph-tárhelyen. A munkaterhelések a célgépen újraindulnak, tehát ez mért idejű átállás, nem leállás nélküli költözés. Másik Ceph-tárhelyen lévő fürtre költöztetni csak kísérleti jelleggel lehet: a parancs támogatja, de a teljes folyamat még nincs igazolva.

A fürtön [k3s](https://k3s.io/) fut, amelyet a Rediacc telepít és kezel.

## Fogalmak

| Fogalom | Docker-adattár | Kubernetes-adattár |
|---|---|---|
| Futtatókörnyezet helye | Elkülönített Docker-démon | Névtér egy fürtben |
| Környezeti változó | `DOCKER_HOST` | `KUBECONFIG` |
| Telepítés módja | A Rediaccfile-ban lévő `renet compose` | A `manifests/` mappa fájljai, amelyeket az `rdc repo up` alkalmaz |
| Fork | Az adattár másolata | A névtér és köteteinek másolata |
| A teljes egység másolata | Nem értelmezhető | `rdc cluster fork`, `rdc cluster migrate` |

A fürt csomópontjai közönséges gépekként vannak regisztrálva, `<cluster>-<pool>-<n>` néven. Az állapot- és terminálparancsok változtatás nélkül működnek rajtuk. A mentési tárba készülő mentések csak a Docker-adattárakra terjednek ki: a fürtben lévő adattárak nem szerepelnek bennük.

## Adattár létrehozása fürtben

Az adattár futtatókörnyezetét a helye dönti el. Külön típuskapcsoló nincs.

```bash
rdc repo create orders -m server-1 --size 10G     # Docker repository on a machine
rdc repo create orders --datastore prod --size 10G  # Kubernetes repository: namespace "orders" in cluster "prod"
```

A legtöbb adattárparancs elfogad Kubernetes-adattárat is, és maga állapítja meg a helyét: `fork`, `push`, `pull`, `up`, `down`, `resize`, `sync` és a többi. A `kubectl` közvetlen használatához:

```bash
rdc cluster kubeconfig prod    # fetches and caches the kubeconfig, prints the KUBECONFIG export
```

## Telepítés fürtre

Az `rdc repo up` az adattár `manifests/` mappájának minden fájlját alkalmazza az adattár névterében, majd lefuttatja a Rediaccfile `up()` függvényét. Az almappákat nem olvassa be. A manifestekhez a Rediaccfile-ban nincs szükség parancsra:

```bash
up() { :; }
down() { :; }
```

A `KUBECONFIG` mindkét függvényben be van állítva, a `DOCKER_HOST` viszont nincs. A `renet compose` parancsot tartalmazó Rediaccfile-t a fürt elutasítja, ezért egyetlen Rediaccfile nem szolgálhat ki egy gépet és egy fürtöt is. A Rediacc nem alakít át compose-fájlt manifestekké.

## Adattár forkolása

```bash
rdc repo fork orders --tag joseph
```

Ez ugyanabban a fürtben létrehozza a `orders-joseph` névteret, lemásolja az összes kötetet, és telepíti a munkaterheléseket. Cloudflare-tokennel a fork URL-je azonnal elérhető, a szülő helyettesítő karakteres (wildcard) tanúsítványával. A fork mindig az adatokat is másolja, a forkok pedig az adatmérettől függetlenül másodpercek alatt elkészülnek. Az URL-ekről lásd: [Hálózatkezelés](/hu/docs/networking).

## Teljes fürt forkolása vagy költöztetése

A teljes fürtre vonatkozó műveletek az egész egységre hatnak, minden adattárával együtt:

```bash
rdc cluster fork prod --to spare --tag staging   # clone onto another cluster's nodes, parent keeps running
rdc cluster migrate prod --to server-2           # stop, attach the volumes on server-2, start again
rdc cluster rehearse prod --on spare             # fork, bring up, check health, discard
```

A másolat összeomlás-konzisztens, mint egy áramtalanítás utáni újraindításnál. A fürtfork alapértelmezés szerint ideiglenes átfedő rétegben tartja az írásokat (`--writes local`). Tartós klónhoz adja meg a `--writes ceph` kapcsolót. A fork célja csak másik fürt lehet, mert két fürt nem osztozhat egy gazdagépen.

## Kapcsolódó oldalak

- [Kubernetes-fürtök](/hu/docs/kubernetes-clusters): megadás, kiépítés, skálázás és pillanatképek
- [Kubernetes platform](/hu/docs/kubernetes-platform): tárhely, disztribúció, registry és URL-ek
- [Hálózatkezelés](/hu/docs/networking)
- [Architektúra](/hu/docs/architecture)
