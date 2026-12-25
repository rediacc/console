---
title: Konfigurációtár
description: A CLI konfigurációinak titkosított szinkronizálása eszközök és csapattagok között, feloldókulcsokkal, jóváhagyásokkal és csapatonkénti konfigurációkkal
category: Guides
tags:
  - account
  - security
subcategory: account
order: 8
language: hu
sourceHash: "1ee5ff3f323743c4"
---

# Konfigurációtár

A konfigurációtár szinkronban tartja a szervezet CLI-konfigurációit az eszközök és a csapattagok között. A konfigurációkat feltöltés előtt az eszköz titkosítja, így a kiszolgáló csak titkosított adatot tárol, és sosem birtokol olyan kulcsot, amely bármelyiket megnyitná. A [Biztonság](/hu/docs/config-storage-security) oldal leírja, mi ellen véd ez, és mi ellen nem.

## Hogyan működik

- **Szervezeti kulcs.** Alapértelmezés szerint egyetlen kulcs titkosítja minden csapat konfigurációit. Minden tagnak van egy lepecsételt másolata.
- **Feloldási módok.** Egy feloldókulcs, vagyis egy passkey, amely megnyitja a széfet, vagy a helyreállítási kód. Bármelyik megnyitja a konfigurációt.
- **Jóváhagyó kulcsok.** Bármilyen passkey. A veszélyes parancsokat írja alá, a konfigurációt sosem nyitja meg.

A feloldás eszközönként történik. Egyetlen feloldás után a napi CLI-munkához nem kell a passkey-t érinteni.

## Beállítás

Előfeltételek: kétlépcsős hitelesítés a fiókon, PRF-támogatású passkey-szolgáltató (vagy telefon QR-kóddal), valamint Chrome 133+, Edge 133+, Firefox 130+ vagy Safari 17+.

1. Nyissa meg a portál beállításai között a **Széf** oldalt, és kattintson a **Széf beállítása** gombra.
2. Regisztráljon egy feloldókulcsot, és kattintson a **Konfigurációtár létrehozása** gombra.
3. Mentse el a **helyreállítási készletet**. A beállítás nélküle nem fejeződik be.
4. Adjon hozzá egy második feloldókulcsot, hogy egy eszköz elvesztése ne zárja ki Önt.
5. Csatlakoztassa a CLI-t:

```bash
rdc vault enable
```

A parancs egy linket és egy párosítókódot ír ki. Nyissa meg a linket egy ugyanazon fiókba bejelentkezett böngészőben, erősítse meg a kódot, és oldja fel a tárat. A részletek a [Regisztrálás és szinkronizálás](/hu/docs/config-storage-sync) oldalon találhatók.

## Feloldókulcsok és jóváhagyó kulcsok

Alapértelmezés szerint egy passkey mindkét feladatot ellátja, ha képes feloldani. Egy tag vagy az egész szervezet megkövetelhet külön jóváhagyó kulcsot. A passkey-kompatibilitásról és a helyreállítási készletről a [Kulcsok és helyreállítás](/hu/docs/config-storage-keys) oldal szól.

## Jóváhagyások

A veszélyes parancs adatot módosít vagy töröl egy gépen vagy adattárban.

- **Biztonságos mód (alapértelmezett).** Minden veszélyes parancs a jóváhagyó kulcs egy érintését kéri, amely az adott parancsra egyszer érvényes.
- **Veszélyes engedélyezés.** Alapértelmezés szerint ki van kapcsolva. Egy tulajdonos vagy adminisztrátor engedélyezi a szervezet számára, majd egy tag 15 perctől 8 óráig bekapcsolja. Amíg le nem jár, egy sáv jelzi.
- **Nem terjed ki rá.** A grand adattárak és a teljes adattárak törlése a Veszélyes engedélyezés bekapcsolt állapotában is kérdez, és a Veszélyes engedélyezés nem terjed ki az AI által javasolt parancsokra. Az AI egyes lépések előtt megkérdezi a tagot, más lépések pedig kérdés nélkül is futhatnak.

## Konfigurációk csapatonként

Egy szervezeti beállítás határozza meg, hány konfigurációja lehet egy csapatnak. Ezt egy tulajdonos vagy adminisztrátor a Széf oldalon módosíthatja, a személyazonossága megerősítése után.

| Beállítás | Viselkedés |
|---|---|
| **Egy** (alapértelmezett) | Minden csapatnak egyetlen konfigurációja van. |
| **Több** | Egy csapatnak egynél több is lehet. |

- Azok a szervezetek, amelyeknél egy csapatnak már több konfigurációja volt, **Több** beállítással indulnak. Az **Egy** beállításra való visszaváltás nem lehetséges, amíg bármely csapatnak egynél több van.
- A csapat első konfigurációja az **alapértelmezett**, és ezt nyitja meg a konzol. Az alapértelmezett törlése a csapat legrégebbi megmaradt konfigurációját lépteti elő.
- **Egy** beállítás mellett az `rdc vault enable` egy már konfigurációval rendelkező csapatnál felajánlja a csatlakozást. Terminál nélkül a konfiguráció azonosítóját megnevező hibával lép ki. A csatlakozáshoz futtassa újra a `--config-id <id>` kapcsolóval.

## A konfigurációk elnevezése

Egy konfigurációnak lehet neve, például `prod-eu`. A nevet feltöltés előtt a böngésző vagy a CLI titkosítja, így a kiszolgáló csak titkosított adatot tárol, és sosem olvassa. A nevek egy csapaton belül egyediek, a kis- és nagybetűk, valamint a felesleges szóközök figyelembevétele nélkül, hosszuk pedig 1–64 karakter. A név nélküli konfiguráció a rövid azonosítóját mutatja.

```bash
rdc vault enable --name prod-eu
```

- **Létező név.** A CLI kérdés nélkül csatlakozik a csapat ilyen nevű konfigurációjához.
- **Új név.** A CLI létrehoz egy ilyen nevű konfigurációt.
- **Foglalt név.** A parancs kilép, és megnevezi a meglévő konfiguráció azonosítóját. Válasszon másik nevet, vagy a csatlakozáshoz adja meg a `--config-id <id>` kapcsolót.
- **Alapértelmezés.** `--name` nélkül a CLI a helyi konfiguráció nevét használja.

A portálon az **Elnevezés** egy névtelen konfigurációnak ad nevet, az átnevezés pedig megváltoztatja. A kulcscsere minden nevet újratitkosít.

## Más tagok módosításai

Ha egy másik tag feltölt, a portál öt percen belül, fókuszba kerüléskor pedig azonnal értesül az új verzióról, és minden olvasó látja, ki írta.

- **Felugró értesítés.** A feloldott portál magától betölti az újabb verziót, és értesítést mutat, például `v43 by <name>, 2 min ago: machines/x changed`, az első két módosított útvonallal és a többi számával.
- **Zárolva.** A zárolt portál nem tölt be semmit, és verziónként egyszer a `Config changed (v43 by <name>). Unlock to load.` üzenetet mutatja.
- **Egyesítés a szerkesztőben.** A konfigurációszerkesztő sosem írja felül a mentetlen módosításokat. Sávban jelzi, hogy van újabb verzió, és mentéskor egyesíti a kettőt: a különböző mezők szerkesztései összeadódnak, a mindkét oldalon módosított mezőt pedig felsorolja, hogy soronként megtarthassa a saját szerkesztését, vagy átvehesse a másik verziót. A mentés addig le van tiltva, amíg minden sorban nem választott, és az eredmény át nem megy a sémaellenőrzésen.
- **CLI.** Az `rdc vault status` a gyorsítótárazott és a kiszolgálón lévő verziót mutatja, azzal, hogy ki és mikor írta. Offline a `serverVersion: unknown` sort írja ki. Ha egy feltöltés három próbálkozás után is ütközik, megnevezi a kiszolgálón lévő verziót és szerzőjét, és az `rdc vault refresh` parancsra utal.

## Csapatelkülönítés

A csapatonkénti külön széfre való átállás ebben a verzióban nem érhető el.

A szervezet tulajdonosa minden csapatnak saját konfigurációtárat és kulcsot adhat. A tulajdonos passkey-vel erősíti meg, majd nyitva tartja az oldalt, amíg a böngésző minden csapat konfigurációinak összes mentett verzióját az adott csapat új kulcsa alá helyezi. A végén egyszer megjelenik egy helyreállítási készlet, amely minden új tárat megnyit. Aki a módosítás előtt birtokolta a szervezeti kulcsot, az megtartja, így amit már megszerzett, az olvasható marad; az elkülönítés az ezután írtakat védi.

## Még nem érhető el

Másik alapértelmezett konfiguráció kiválasztása a portálon még nem érhető el. Amíg a csapatelkülönítés nincs bekapcsolva, minden csapat konfigurációi egy közös szervezeti kulcson osztoznak, a csapatokra szűkítés pedig kiszolgálóoldali hozzáférés-szabályozás, nem kriptográfiai elkülönítés.

## Kapcsolódó oldalak

- [Kulcsok és helyreállítás](/hu/docs/config-storage-keys): passkey-k, helyreállítási készlet, tagok és kulcscsere
- [Regisztrálás és szinkronizálás](/hu/docs/config-storage-sync): grafikus felület nélküli regisztráció, offline olvasás, verziók
- [Biztonság](/hu/docs/config-storage-security): védelem, korlátok és hibaelhárítás
- [Biztonsági modell](/hu/docs/security-model): ki mit láthat
- [Webkonzol](/hu/docs/web-console): feloldás a böngészőben
