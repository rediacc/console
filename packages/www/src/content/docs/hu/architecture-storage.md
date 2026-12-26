---
title: Tárhely és titkosítás
description: Hogyan védi az adattárakat nyugalmi állapotban az ügyfél konfigurációjában őrzött titkosítási kulcs, a két datastore-háttér és a Kubernetes-adattárak
category: Concepts
tags:
  - repositories
  - storage
subcategory: architecture
order: 0.1
language: hu
sourceHash: "f5d9b49f65289ae0"
---

# Tárhely és titkosítás

Mindkét tárolási háttéren minden adattár nyugalmi állapotban, saját kulccsal van titkosítva, és a kulcsot az ügyfél konfigurációja őrzi. Az adattárak gépenként egy datastore-on találhatók. Ez az oldal leírja, mit véd a titkosítás, a két datastore-hátteret és a Kubernetes-adattárakat. A teljes felépítést az [Architektúra](/hu/docs/architecture) oldal mutatja be.

Az adattárak a kiszolgáló datastore-ján tárolódnak (alapértelmezés szerint `/mnt/rediacc`). Minden adattár:

1. Véletlenszerűen generált jelmondattal rendelkezik, ez a lemezkulcs.
2. Egészében titkosított: az alkalmazásadatok, a Docker-lemezképek és a kötetek egyaránt.
3. Csak addig van feloldva, amíg csatolva van, és csak a saját lemezkulcsával.

A lemezkulcs a CLI konfigurációjában tárolódik, a kiszolgálón **soha**, ezért amíg az alkalmazás le van állítva és zárolva, nélküle senki sem tudja elolvasni az adatokat, még root jogosultsággal a kiszolgálón vagy a lemezei másolatával sem. Amíg az alkalmazás fut, a kiszolgálón root jogosultsággal rendelkező személy el tudja olvasni őket. Bekapcsolt automatikus indítás esetén egy másodlagos kulcs a kiszolgálón marad, hogy az adattár rendszerindításkor csatolódjon. Lásd [Automatikus indítás](/hu/docs/services-autostart).

## Tárolási hátterek

A hátteret egyszer kell kiválasztani, a datastore létrehozásakor.

| Háttér | Hol vannak az adatok | Forkok |
|---|---|---|
| **Helyi** (alapértelmezett) | Datastore a gép saját lemezén | Mérettől függetlenül másodpercek alatt elkészülnek, és csak a fork változásai foglalnak többlet lemezterületet |
| **Ceph RBD** | Lemezkép egy külső Ceph-fürtön | Ugyanaz, és a teljes datastore egyszerre is forkolható az `rdc datastore fork` paranccsal |

Mindkét háttér ugyanazt az adattármodellt kínálja, ezért a `repo` parancsok, a mentések és a forkok egyformán működnek. Ceph esetén a bérlők a Ceph-fürtön belül el vannak szigetelve egymástól. Mindkét háttéren minden adattár saját kulccsal van titkosítva. Az alattuk lévő Ceph-kötet nincs másodszor is titkosítva. Az egyes hátterek inicializálását a [Gép beállítása](/hu/docs/setup), a datastore parancsait pedig a [Kiszolgálóreferencia](/hu/docs/server-reference) írja le.

## Kubernetes-adattárak

Egy gép **fürtöket** is futtathat. A fürt a keret, a Kubernetes-adattár pedig egy névtér a fürtön belül.

- Egy fürt az állapotával és az adataival együtt egyetlen egységként forkolható és költöztethető.
- A Kubernetes-adattár a `<repo>` névtér és annak kötetei. Az egyes adattárak tartós kötetei egymástól függetlenül forkolhatók.
- A `KUBECONFIG` ugyanúgy kerül beállításra, mint a Docker-adattáraknál a `DOCKER_HOST`.

Az `rdc cluster fork` egy teljes fürtöt klónoz az adataival együtt, az `rdc cluster migrate` pedig rövid átállással egy másik gépre költözteti ugyanazon a Ceph-tárhelyen. A modellt, a parancsokat és a mért átállási időket a [Kubernetes](/hu/docs/kubernetes) oldal írja le.

## Kapcsolódó oldalak

- [Architektúra](/hu/docs/architecture)
- [Gép beállítása](/hu/docs/setup)
- [Kubernetes](/hu/docs/kubernetes)
