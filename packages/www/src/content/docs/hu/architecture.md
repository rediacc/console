---
title: Architektúra
description: "Mit ad a Rediacc minden adattárnak: a CLI és a kiszolgálón futó ügynök, adattáranként elszigetelt Docker-démon és titkosítás, és hogy hol található a konfiguráció"
category: Concepts
tags:
  - repositories
  - containers
subcategory: architecture
order: 0
language: hu
sourceHash: "0044f3aacab2aaa9"
---

# Architektúra

A Rediacc két, egymással SSH-n keresztül beszélő részből áll: az üzemeltető munkaállomásán futó `rdc` CLI-ből és az egyes kiszolgálókon futó Rediacc-ügynökből. Ez az oldal leírja, hogyan osztják meg a munkát, milyen elszigetelést kap minden adattár, és hol található a konfiguráció.

## A teljes rendszer

A forgalom az internetről egy fordított proxyn keresztül jut el a kiszolgálón lévő adattárakhoz. Minden adattár saját, elszigetelt egység:

- **Saját Docker-démon.** A konténerek, lemezképek, hálózatok és kötetek egyetlen adattárhoz tartoznak.
- **Saját privát hálózati tartomány.** Minden szolgáltatás saját címet kap, és a különböző adattárak konténerei nem érik el egymást.
- **Saját titkosítási kulcs.** Az adattár nyugalmi állapotban titkosított, és a kulcsot az ügyfél konfigurációja őrzi.

A fordított proxy (Traefik) minden adattárban felismeri a futó konténereket, és kézi proxybeállítás nélkül hozzájuk irányítja a nyilvános forgalmat. Lásd [Hálózatkezelés](/hu/docs/networking).

## Két eszköz

- Az **rdc** macOS-en, Linuxon és Windowson fut. Beolvassa a helyi konfigurációt, SSH-n keresztül kapcsolódik a kiszolgálókhoz, és vezérli a Rediacc-ügynököt.
- A **Rediacc-ügynök** a kiszolgálón fut root jogosultsággal. Ez kezeli a titkosított adattárakat, azok Docker-démonjait, a szolgáltatások összehangolását és a fordított proxyt. Az `rdc` telepíti és tartja naprakészen.

Minden `rdc` parancs SSH-n keresztül végzi a munkáját, ezért nem kell külön, SSH-n keresztül bejelentkezni a kiszolgálóra. A két rész feladatmegosztásáról lásd: [A CLI és a kiszolgálón futó ügynök](/hu/docs/cli-and-server-agent). Helyi tesztfürthöz lásd: [Kísérleti virtuális gépek](/hu/docs/experimental-vms).

## A rediacc felhasználó

Az `rdc machine setup` létrehoz egy `rediacc` rendszerfelhasználót, amely az adattárfájlok tulajdonosa, és a Rediaccfile függvényeit futtatja. Ezzel a felhasználóval senki sem jelentkezik be. Az `rdc` a beállított SSH-felhasználóval kapcsolódik (például `deploy`), az adattárakkal végzett munka pedig `rediacc` néven fut.

1. Az SSH-felhasználónak `sudo` jogosultság kell.
2. Minden adattáradat tulajdonosa a `rediacc`, bármelyik SSH-felhasználó kezeli is.
3. A Rediaccfile `up()` és `down()` függvénye `rediacc` néven fut.

## Docker-elszigetelés

Amikor egy adattár elindul, saját Docker-démont kap:

- A különböző adattárak konténerei nem látják egymást.
- Minden adattárnak saját lemezkép-gyorsítótára, hálózatai és kötetei vannak.
- A gazdagép saját Docker-démonja, ha van, elkülönülve marad.

A Rediaccfile függvényei és az adattár shelljei automatikusan a megfelelő démont érik el, mert a `DOCKER_HOST` már be van állítva. A démon adatai a titkosított adattáron belül vannak, így el vannak szigetelve a gazdagéptől és a többi adattártól.

Egy AI-ügynök, amely az `rdc term connect <repo>` paranccsal lép be egy adattárba, ugyanezt az elszigetelést kapja: emelt jogosultság nélküli `rediacc` munkamenetet, amely arra az egy adattárra és annak démonjára korlátozódik. A fork-first (előbb fork) munkafolyamat minden feladatnak saját forkot ad, ezért az ügynök soha nem nyúl grand (éles) adattárhoz. Lásd [AI-ügynökök biztonsága és védőkorlátai](/hu/docs/ai-agents-safety).

## A konfiguráció felépítése

A CLI teljes állapota egyetlen JSON-fájl a `~/.config/rediacc/` könyvtárban, például `rediacc.json`. Az alapértelmezett konfiguráció az első használatkor jön létre, névvel ellátott konfigurációt pedig az `rdc config init <name>` készít. A közvetlen SSH-hoz nincs szükség külső szolgáltatásra. A választható [titkosított konfigurációszinkronizálás](/hu/docs/config-storage) ugyanezt a fájlt csapatonként tárolja. A fájl szakaszait és a biztonságos szerkesztést [A konfiguráció felépítése](/hu/docs/architecture-config) oldal írja le.

## További részletek

- [Tárhely és titkosítás](/hu/docs/architecture-storage): titkosított adattárak, tárolási hátterek és Kubernetes-adattárak
- [A konfiguráció felépítése](/hu/docs/architecture-config): a konfigurációs fájl és a szerkesztése

## Kapcsolódó oldalak

- [A CLI és a kiszolgálón futó ügynök](/hu/docs/cli-and-server-agent)
- [Kiszolgálóreferencia](/hu/docs/server-reference)
- [Biztonsági modell](/hu/docs/security-model)
