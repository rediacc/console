---
title: "Kubernetes platform"
description: "Tárhely, támogatott disztribúciók, lemezkép-registry, szolgáltatás-URL-ek és a mellékelt külső szoftverek a Rediacc fürtökhöz."
category: "Guides"
tags:
  - containers
  - networking
subcategory: workloads
order: 6.5
language: hu
sourceHash: "32691f792ec7f091"
sourceCommit: "e92a4ac06bbdd6a7f2d67389567b6624fc556e11"
---

# Kubernetes platform

Ez az oldal azt írja le, mit biztosít egy Rediacc fürt a munkaterhelések alatt: tárhelyet, a Kubernetes-disztribúciót, a lemezképek letöltését és a szolgáltatások URL-jeit. A parancsokat lásd: [Kubernetes](/hu/docs/kubernetes) és [Kubernetes-fürtök](/hu/docs/kubernetes-clusters).

## Tárhely

Minden adattár tartós kötetei a többiektől függetlenül forkolhatók, a fork pedig a változatlan adatokon osztozik a forrásával, ezért másodpercek alatt elkészül. Két háttérrendszer létezik:

- **Ceph.** A kötetek Ceph blokklemezképek. A Rediacc a Ceph poolt a Kubernetesen kívül építi ki, és az elkülönítés érdekében minden fürt és minden fork saját névteret kap. A Ceph az egyszerű Docker-adattárak háttértára is lehet.
- **Helyi.** Ceph nélkül minden kötet a gép datastore-ján található.

A datastore parancsait lásd: [Kiszolgálóreferencia: tárhely](/hu/docs/server-reference-storage).

## Disztribúció

| Disztribúció | Állapot |
|---|---|
| k3s | Alapértelmezett, a Rediacc beépítve telepíti. A mellékelt Traefik és terheléselosztó ki van kapcsolva, a szerepüket a Rediacc proxy veszi át. |
| Külső | Saját kubeconfig fájlt kell megadni. Az állapotellenőrzés és a kubeconfig-hozzáférés működik, az életciklus-parancsok pedig jelzik, hogy nem alkalmazhatók. |

A fürt forkolása és költöztetése olyan disztribúción, amely nem tudja beágyazni az állapotát, nem fut le, és egyértelmű hibát ad.

## Lemezkép-registry

A vezérlő csomópontokon lévő választható, átmenő (pull-through) gyorsítótár elkerüli a forrás sebességkorlátait és az elutasított letöltéseket. A docker.io, a ghcr.io és a quay.io tartalmát gyorsítótárazza. Egy peer-to-peer tükör révén a csomópontok megoszthatják a már letöltött lemezképeket; ez az `rdc cluster create --embedded-registry` paranccsal engedélyezhető. A registry csak gyorsítótár, a forkok és az áthelyezések pedig magukkal viszik a fürtben már meglévő lemezképeket.

## Szolgáltatás-URL-ek

A Kubernetes-adattárak URL-jeiben a névtér a bal szélső címkében, a fürt a másodikban szerepel:

```
{service}--{repo}.{cluster}.{machine}.{base}          repository
{service}--{repo}-{tag}.{cluster}.{machine}.{base}    fork
```

Cloudflare-tokennel egy helyettesítő karakteres tanúsítvány és egy DNS-rekord lefedi a fürtöt. A névterek és a forkok öröklik a szülő helyettesítő karakteres tanúsítványát és DNS-rekordját, ezért a fork URL-jei azonnal élnek. Token nélkül minden cím [saját tanúsítványt](/hu/docs/networking-tls) kap. Az útválasztó felfedezi a `rediacc.*` értékekkel ellátott szolgáltatásokat, amelyek a Docker-címkék Kubernetes-megfelelői. Lásd: [Hálózatkezelés](/hu/docs/networking).

## Külső szoftverek

A Rediacc több külső fejlesztésű binárist szállít, köztük a k3s-t. Verzióik, licenceik és forrás-URL-jeik kiírása:

```bash
rdc legal credits
rdc legal credits --licenses    # full license texts
```

## Kapcsolódó oldalak

- [Kubernetes](/hu/docs/kubernetes)
- [Kubernetes-fürtök](/hu/docs/kubernetes-clusters)
- [Architektúra](/hu/docs/architecture)
