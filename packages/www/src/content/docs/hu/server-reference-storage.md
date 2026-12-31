---
title: "Kiszolgálóreferencia: tárhely"
description: "A datastore háttérrendszerei egy kiszolgálón: helyi lemez vagy Ceph, mennyi erőforrást igényelnek a forkok az egyes esetekben, és a fürtcsomópontok telepítőparancsa."
category: "Concepts"
tags:
  - operations
  - storage
subcategory: architecture
order: 3.2
language: hu
sourceHash: "fbbb0debae14fc8c"
---

# Kiszolgálóreferencia: tárhely

A datastore egy gép adattárait tartalmazza. Lehet helyi, a gép saját lemezén (ez az alapértelmezés), vagy külső Ceph-fürt által biztosított. A háttérrendszert a datastore létrehozásakor kell kiválasztani. Az adattár-parancsok mindkettőn ugyanúgy viselkednek. A parancsok áttekintését lásd: [Kiszolgálóreferencia: parancsok](/hu/docs/server-reference-commands).

## Datastore inicializálása

```bash
# Local backend (default)
rdc datastore create ds-server-1 -m server-1 --size 50G

# Ceph backend: the datastore lives on an image in an external Ceph cluster
rdc datastore create ds-server-1 -m server-1 --backend rbd --pool rbd --image {name} --size 50G
```

A kapcsolók, valamint az áthelyező és megszüntető parancsok a [Datastore-ok](/hu/docs/setup-datastore) oldalon találhatók.

## Miben különböznek a forkok

- **Helyi:** minden adattárat külön forkol az `rdc repo fork` paranccsal.
- **Ceph:** az adattárak ugyanúgy forkolhatók, és egy egész datastore egyszerre is forkolható az `rdc datastore fork {datastore} --tag {tag}` paranccsal.

A fork mindkét esetben megosztja a változatlan adatokat a forrásával, ezért mérettől függetlenül másodpercek alatt elkészül, és csak a változásokkal arányosan foglal további lemezterületet. A modellről lásd az [Architektúra](/hu/docs/architecture) oldalt.

Mindkét háttérrendszeren minden adattár saját kulccsal van titkosítva. Az alattuk lévő Ceph-kötet nincs másodszor is titkosítva. A Ceph háttérrendszeren a csomópont memóriahasználata a Ceph-fürt saját hangolását követi. Egy második gép csak olvasásra csatlakoztathatja ugyanazt a datastore-t, ami a főként olvasást végző horizontális bővítéshez illik.

## Ceph-csomagok openSUSE Leapen

Az openSUSE Leap 16.0 rendszeren a Rediacc a `ceph-common` és a `cephadm` egy rögzített buildjét telepíti a hivatalos (upstream) OBS-tárolóból. Az OBS csak a legutóbbi buildjét tartja meg, ezért a rögzített build eltűnik, amikor az OBS újraépíti. Ha másolatból szeretne telepíteni, adjon meg egy URL-t az `/etc/rediacc/ceph-zypper-mirror` első sorában:

```bash
echo 'https://mirror.example.com/ceph-squid/16.0/' | sudo tee /etc/rediacc/ceph-zypper-mirror
```

A tükörnek módosítatlanul kell kiszolgálnia az OBS-tárolót, mert az aláírás-ellenőrzés bekapcsolva marad. Az újra aláírt tárolót a rendszer elutasítja. A `REDIACC_CEPH_ZYPPER_MIRROR` környezeti változó felülírja a fájlt, az érvénytelen értéket pedig a rendszer egy naplósorral figyelmen kívül hagyja.

## Fürtcsomópontok

Fürtcsomóponton semmit nem kell begépelni. Az `rdc repo up` az adattár `manifests/` mappájának fájljait az adattár névterében alkalmazza. A `kubectl` használatához a munkaállomáson futtassa azt a fürt kubeconfig fájljával:

```bash
rdc cluster kubeconfig prod          # prints an export line for KUBECONFIG; run that line
kubectl get pods --namespace orders    # the namespace has the name of the repository
```

A felhasználói munkafolyamat a [Kubernetes](/hu/docs/kubernetes) oldalon található, az `rdc cluster` és az adattár-parancsok vezérlik.

## Kapcsolódó oldalak

- [Kiszolgálóreferencia](/hu/docs/server-reference)
- [Kubernetes platform](/hu/docs/kubernetes-platform)
- [Gép beállítása](/hu/docs/setup)
