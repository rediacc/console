---
title: "Kubernetes"
description: "Provozujte Kubernetes se stejným modelem repozitářů jako Docker: repozitář je namespace a z běžícího clusteru lze vytvořit fork nebo ho přesunout, a to i s daty."
category: "Guides"
tags:
  - containers
  - migration
subcategory: workloads
order: 6
language: cs
sourceHash: "93422edf05f86ba9"
sourceCommit: "e92a4ac06bbdd6a7f2d67389567b6624fc556e11"
---

# Kubernetes

Clustery Kubernetes se řídí stejným modelem jako repozitáře Docker. Cluster je pojmenovaná sada strojů, repozitář je namespace uvnitř něj a forky kopírují data okamžitě. Z běžícího clusteru včetně dat lze vytvořit fork, nebo ho s krátkým přepnutím přesunout na jiný stroj na stejném úložišti Ceph. Úlohy se v cíli restartují, jde tedy o přepnutí s měřitelnou délkou, nikoli o přesun bez odstávky. Přesun do clusteru na jiném úložišti Ceph je experimentální: příkaz ho podporuje, ale zatím nebyl ověřen od začátku do konce.

Cluster provozuje [k3s](https://k3s.io/), který instaluje a spravuje Rediacc.

## Pojmy

| Pojem | Repozitář Docker | Repozitář Kubernetes |
|---|---|---|
| Kde běží | Izolovaný démon Dockeru | Namespace v clusteru |
| Proměnná prostředí | `DOCKER_HOST` | `KUBECONFIG` |
| Nasazuje | `renet compose` v Rediaccfile | Soubory v `manifests/`, které aplikuje `rdc repo up` |
| Fork | Kopie repozitáře | Kopie namespace a jeho svazků |
| Kopie celého prostředí | Nelze použít | `rdc cluster fork`, `rdc cluster migrate` |

Uzly clusteru jsou zaregistrované jako běžné stroje s názvy `<cluster>-<pool>-<n>`. Příkazy pro stav a terminál na nich fungují beze změny. Zálohy do úložiště zahrnují jen repozitáře Dockeru: repozitáře v clusteru zahrnuté nejsou.

## Vytvoření repozitáře v clusteru

O běhovém prostředí rozhoduje to, kde je repozitář umístěn. Žádný přepínač typu neexistuje.

```bash
rdc repo create orders -m server-1 --size 10G     # Docker repository on a machine
rdc repo create orders --datastore prod --size 10G  # Kubernetes repository: namespace "orders" in cluster "prod"
```

Většina příkazů pro repozitáře repozitář Kubernetes přijímá a jeho umístění si zjistí sama: `fork`, `push`, `pull`, `up`, `down`, `resize`, `sync` a další. Chcete-li použít přímo `kubectl`:

```bash
rdc cluster kubeconfig prod    # fetches and caches the kubeconfig, prints the KUBECONFIG export
```

## Nasazení na clusteru

`rdc repo up` aplikuje každý soubor ve složce `manifests/` repozitáře do jeho namespace a potom spustí `up()` ze souboru Rediaccfile. Podsložky se nečtou. Rediaccfile pro manifesty žádný příkaz nepotřebuje:

```bash
up() { :; }
down() { :; }
```

`KUBECONFIG` je nastaveno v obou funkcích, `DOCKER_HOST` nikoli. Rediaccfile, který obsahuje `renet compose`, je na clusteru odmítnut, takže jeden Rediaccfile nemůže sloužit stroji i clusteru. Rediacc soubor compose na manifesty nepřevádí.

## Fork repozitáře

```bash
rdc repo fork orders --tag joseph
```

Tím vznikne namespace `orders-joseph` ve stejném clusteru, zkopírují se všechny svazky a nasadí se úlohy. S tokenem Cloudflare je URL forku ihned dostupná pod zástupným certifikátem původního repozitáře. Fork vždy kopíruje data a trvá několik sekund bez ohledu na jejich objem. Adresy URL popisuje stránka [Síť](/cs/docs/networking).

## Fork nebo přesun celého clusteru

Operace s celým clusterem se týkají celého prostředí se všemi repozitáři:

```bash
rdc cluster fork prod --to spare --tag staging   # clone onto another cluster's nodes, parent keeps running
rdc cluster migrate prod --to server-2           # stop, attach the volumes on server-2, start again
rdc cluster rehearse prod --on spare             # fork, bring up, check health, discard
```

Kopie je konzistentní jako po pádu, stejně jako po vypnutí a zapnutí napájení. Ve výchozím nastavení drží fork clusteru zápisy v dočasné překryvné vrstvě (`--writes local`). Pro trvalý klon použijte `--writes ceph`. Cílem forku musí být jiný cluster, protože dva clustery nemohou sdílet jednoho hostitele.

## Související

- [Clustery Kubernetes](/cs/docs/kubernetes-clusters): deklarace, zřízení, škálování a snímky
- [Platforma Kubernetes](/cs/docs/kubernetes-platform): úložiště, distribuce, registr a adresy URL
- [Síť](/cs/docs/networking)
- [Architektura](/cs/docs/architecture)
